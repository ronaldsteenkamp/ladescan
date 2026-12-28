/**
 * Koppelfoto: codes lezen in een foto, nummers tekenen en de AI de opdruk laten lezen van doosjes met een onbekende GTIN
 * (Producten → Koppelen met foto's). Er wordt niets geteld en de foto wordt niet bewaard.
 */
import { aiStaat, TijdelijkeFout, vraagAnalyse } from './ai';
import type { VakAntwoord } from './aiSchema';
import { annoteer, middelpunt } from './beeld';
import { foutTekst, logRegel } from './fouten';
import { parseCode } from './gs1';
import { koppelUitAntwoord, type Koppeltelling } from './gtinkoppeling';
import { getProduct } from './products';
import { DREMPEL } from './settings';
import type { Detectie, Scanner } from '../scan/scanner';

export interface KoppelfotoUitslag {
  /** geldige codes op de foto */
  codes: number;
  /** daarvan zonder product of zonder ZI-nummer: alleen daarvoor kijkt de AI mee */
  onbekend: number;
  koppeling?: Koppeltelling;
  /** de AI kon de foto niet bekijken */
  mislukt: boolean;
}

const WERK_MAX = 2600;

/** Verkleint grote foto's (12 MP) tot een werkbaar formaat. */
async function werkbeeld(bron: ImageBitmap): Promise<ImageBitmap> {
  const s = Math.min(1, WERK_MAX / Math.max(bron.width, bron.height));
  if (s >= 1) return bron;
  return createImageBitmap(bron, {
    resizeWidth: Math.round(bron.width * s),
    resizeHeight: Math.round(bron.height * s),
    resizeQuality: 'high',
  });
}

/** Leesvolgorde: rij voor rij, van links naar rechts. */
export function nummerVolgorde(dets: Detectie[], hoogte: number): Detectie[] {
  const rij = hoogte / 8;
  return [...dets].sort((a, b) => {
    const pa = middelpunt(a.hoeken),
      pb = middelpunt(b.hoeken);
    const ra = Math.floor(pa.y / rij),
      rb = Math.floor(pb.y / rij);
    return ra !== rb ? ra - rb : pa.x - pb.x;
  });
}

export async function analyseerKoppelfoto(bron: ImageBitmap, scanner: Scanner): Promise<KoppelfotoUitslag> {
  const beeld = await werkbeeld(bron);
  const codes: { nr: number; hoeken: Detectie['hoeken']; gtin: string; naam?: string; lezen: boolean }[] = [];
  const gezien = new Set<string>();
  for (const det of nummerVolgorde(await scanner.leesBeeld(beeld), beeld.height)) {
    if (gezien.has(det.text)) continue;
    gezien.add(det.text);
    const r = parseCode(det.text);
    if (!r.ok) continue;
    const p = await getProduct(r.data.gtin);
    codes.push({ nr: codes.length + 1, hoeken: det.hoeken, gtin: r.data.gtin, naam: p.onbekend ? undefined : p.naam, lezen: !p.zi });
  }
  const onbekend = codes.filter((c) => c.lezen);
  const uit = { codes: codes.length, onbekend: onbekend.length };
  if (!onbekend.length) return { ...uit, mislukt: false };
  if (aiStaat() !== 'aan') return { ...uit, mislukt: true };

  try {
    const { blob } = await annoteer(beeld, codes);
    const r = await vraagAnalyse('vak', blob, {
      nummers: codes.map((c) => ({ nr: c.nr, naam: c.naam, ...(c.lezen ? { lezen: true } : {}) })),
    });
    if (!r.ok) {
      logRegel('waarschuwing', `Koppelfoto: analyse mislukt (${r.code ?? ''}): ${r.fout}`);
      return { ...uit, mislukt: true };
    }
    const nrNaarGtin = Object.fromEntries(onbekend.map((c) => [c.nr, c.gtin]));
    return { ...uit, mislukt: false, koppeling: await koppelUitAntwoord(r.antwoord as VakAntwoord, nrNaarGtin, DREMPEL) };
  } catch (e) {
    if (!(e instanceof TijdelijkeFout)) throw e;
    logRegel('waarschuwing', `Koppelfoto: ${foutTekst(e)}`);
    return { ...uit, mislukt: true };
  }
}
