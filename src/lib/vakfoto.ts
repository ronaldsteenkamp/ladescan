/**
 * Vakfoto: codes lezen in de foto, nummers tekenen, naar de AI sturen en het antwoord verwerken.
 * Werkt de AI niet, dan krijgen de doosjes "aangebroken: onbekend" en blijft het tellen gewoon werken.
 */
import { aiStaat, TijdelijkeFout, vraagAnalyse } from './ai';
import type { VakAntwoord, VakContext } from './aiSchema';
import { annoteer, middelpunt, verkleind, type Nummer, type Punt } from './beeld';
import { registreerScan, updateDoos } from './counting';
import { dataChanged, getDb, uid } from './db';
import { boxKey, parseCode } from './gs1';
import { alleProducten, getProduct, type ProductInfo } from './products';
import { getInstellingen } from './settings';
import type { AiTaak, Doos, Foto } from './types';
import { leesVakNaam, normLadeBereik, vakNaam } from './lade';
import { kiesTeVervangen, matchProduct, nieuweZonderCode, verwerkOordeel, zonderCodeSleutel, type ZonderCodeVondst } from './vakanalyse';
import type { Detectie, Scanner } from '../scan/scanner';

export interface GenummerdeCode { nr: number; hoeken: Punt[]; text: string; doosId?: string; naam?: string }

export interface ZonderCodeWeergave {
  box: number[];
  naam: string;
  elastiek: boolean;
  zekerheid: number;
  doosId?: string;
  /** naam van het product als het aan de opdruk is herkend (dan hoeft het niet omgedraaid) */
  herkend?: string;
}

export interface VakfotoResultaat {
  fotoId?: string;
  /** afmetingen van het werkbeeld waarin de codes zijn gelezen */
  breedte: number;
  hoogte: number;
  codes: GenummerdeCode[];
  zonderCode: ZonderCodeWeergave[];
  aiStatus: 'klaar' | 'wacht' | 'fout' | 'geen_ai';
  melding?: string;
  /** geannoteerde foto zoals verstuurd (voor de testpagina) */
  beeld: Blob;
  antwoord?: VakAntwoord;
  duurMs: number;
  pogingen?: number;
}

const WERK_MAX = 2600;

/** Verkleint grote foto's (12 MP) tot een werkbaar formaat. */
export async function werkbeeld(bron: ImageBitmap): Promise<ImageBitmap> {
  const s = Math.min(1, WERK_MAX / Math.max(bron.width, bron.height));
  if (s >= 1) return bron;
  return createImageBitmap(bron, { resizeWidth: Math.round(bron.width * s), resizeHeight: Math.round(bron.height * s), resizeQuality: 'high' });
}

/** Leesvolgorde: rij voor rij, van links naar rechts. */
export function nummerVolgorde(dets: Detectie[], hoogte: number): Detectie[] {
  const rij = hoogte / 8;
  return [...dets].sort((a, b) => {
    const pa = middelpunt(a.hoeken), pb = middelpunt(b.hoeken);
    const ra = Math.floor(pa.y / rij), rb = Math.floor(pb.y / rij);
    return ra !== rb ? ra - rb : pa.x - pb.x;
  });
}

/** Koppelt de codes in de foto aan doosjes in dit vak (registreert nieuwe codes meteen). */
async function koppelCodes(dets: Detectie[], hoogte: number, tellingId: string | undefined, vakId: string | undefined): Promise<GenummerdeCode[]> {
  const db = await getDb();
  const vakDozen = vakId ? await db.getAllFromIndex('dozen', 'vak', vakId) : [];
  const eanPerGtin = new Map<string, Doos[]>();
  for (const d of vakDozen.filter((x) => x.soort === 'ean').sort((a, b) => a.gescand - b.gescand)) {
    eanPerGtin.set(d.gtin!, [...(eanPerGtin.get(d.gtin!) ?? []), d]);
  }
  const uit: GenummerdeCode[] = [];
  const gezien = new Set<string>();
  let nr = 0;
  for (const det of nummerVolgorde(dets, hoogte)) {
    if (gezien.has(det.text)) continue;
    gezien.add(det.text);
    const r = parseCode(det.text);
    if (!r.ok) continue;
    const p = await getProduct(r.data.gtin);
    let doosId: string | undefined;
    const sleutel = boxKey(r.data);
    if (tellingId && vakId) {
      if (sleutel) {
        const u = await registreerScan(r.data, tellingId, vakId);
        if (u.soort === 'ander_vak') continue; // staat in een ander vak: niet beoordelen
        if (u.soort === 'nieuw' || u.soort === 'al_gescand') doosId = u.doos.id;
        if (u.soort === 'nieuw') await vervangZonderCode(vakId, p);
      } else {
        doosId = eanPerGtin.get(r.data.gtin)?.shift()?.id;
      }
    }
    uit.push({ nr: ++nr, hoeken: det.hoeken, text: det.text, doosId, naam: p.onbekend ? undefined : p.naam });
  }
  return uit;
}

/** Zet doosjes die nog geen oordeel hebben op "aangebroken: onbekend". */
async function markeerOnbekend(ids: (string | undefined)[]): Promise<void> {
  const db = await getDb();
  for (const id of ids) {
    if (!id) continue;
    const d = await db.get('dozen', id);
    if (d && d.status === 'nieuw') await db.put('dozen', { ...d, status: 'onbekend' });
  }
  dataChanged();
}

/** Doosjes zonder code voor de weergave, met het product als dat aan de opdruk is herkend. */
export function zonderCodeWeergave(a: VakAntwoord, producten: ProductInfo[], drempel: number): ZonderCodeWeergave[] {
  return a.doosjes_zonder_code.map((z) => {
    const p = z.product_zekerheid >= drempel ? matchProduct(z, producten) : undefined;
    return { box: z.box, naam: p?.naam ?? (z.naam || 'onbekend product'), elastiek: z.elastiek, zekerheid: z.zekerheid, herkend: p?.naam };
  });
}

/**
 * Ladeletters uit de vakfoto: heeft het vak nog geen lade-/vaklabel, dan krijgt het de naam "Lade EMTR – vak N".
 * Geeft de ladenaam terug als die is toegepast.
 */
export async function noemVakNaarLade(vakId: string, ladeLabel: string): Promise<string | undefined> {
  const lade = normLadeBereik(ladeLabel);
  if (!lade) return undefined;
  const db = await getDb();
  const v = await db.get('vakken', vakId);
  if (!v || v.label) return undefined;
  const nr = leesVakNaam(v.naam)?.nr ?? 1;
  let naam = vakNaam(lade, nr);
  const alle = await db.getAllFromIndex('vakken', 'telling', v.tellingId);
  if (alle.some((x) => x.id !== v.id && x.naam === naam)) {
    const hoogste = Math.max(0, ...alle.map((x) => leesVakNaam(x.naam)).filter((x) => x?.lade === lade).map((x) => x!.nr));
    naam = vakNaam(lade, hoogste + 1);
  }
  await db.put('vakken', { ...v, naam, label: `lade:${lade}` });
  dataChanged();
  return lade;
}

/** Verwerkt een (gecontroleerd) AI-antwoord: elastiek per nummer en doosjes zonder code. */
export async function pasAnalyseToe(
  a: VakAntwoord,
  nrNaarDoos: Record<number, string>,
  opties: { tellingId?: string; vakId?: string; fotoId?: string },
): Promise<ZonderCodeWeergave[]> {
  const db = await getDb();
  const drempel = getInstellingen().drempel;
  for (const o of a.doosjes_met_nummer) {
    const id = nrNaarDoos[o.nr];
    const d = id ? await db.get('dozen', id) : undefined;
    if (!d) continue;
    const patch = verwerkOordeel(d, o, drempel);
    const fotoIds = opties.fotoId ? [...new Set([...(d.fotoIds ?? []), opties.fotoId])] : d.fotoIds;
    await db.put('dozen', { ...d, ...(patch ?? {}), fotoIds });
  }

  const producten = [...(await alleProducten()).values()];
  const weergave = zonderCodeWeergave(a, producten, drempel);
  if (opties.tellingId && opties.vakId && a.doosjes_zonder_code.length) {
    const perGtin = new Map(producten.map((p) => [p.gtin, p]));
    const sleutelVan = (d: Doos) => zonderCodeSleutel(d, d.gtin ? perGtin.get(d.gtin)?.zi : undefined);
    const vondsten: ZonderCodeVondst[] = a.doosjes_zonder_code.map((item) => {
      const product = matchProduct(item, producten);
      const gelezen = { naam: item.naam, sterkte: item.sterkte, verpakking: item.verpakking, rvg: item.rvg };
      return { item, product, sleutel: zonderCodeSleutel({ gtin: product?.gtin, gelezen }, product?.zi) };
    });
    const bestaand = (await db.getAllFromIndex('dozen', 'vak', opties.vakId)).filter((d) => d.soort === 'zonder_code');
    for (const v of nieuweZonderCode(bestaand, vondsten, sleutelVan)) {
      const twijfel = v.item.zekerheid < drempel;
      const status = twijfel ? 'twijfel' : v.item.elastiek ? 'aangebroken' : 'vol';
      const d: Doos = {
        id: uid(),
        tellingId: opties.tellingId,
        vakId: opties.vakId,
        soort: 'zonder_code',
        gtin: v.product?.gtin,
        status,
        statusZekerheid: v.item.zekerheid,
        elastiek: v.item.elastiek,
        telStatus: status === 'aangebroken' ? 'wachtrij' : 'niet_nodig',
        gescand: Date.now(),
        box: v.item.box,
        herkendAanOpdruk: !!v.product && v.item.product_zekerheid >= drempel,
        gelezen: { naam: v.item.naam, sterkte: v.item.sterkte, verpakking: v.item.verpakking, rvg: v.item.rvg },
        fotoIds: opties.fotoId ? [opties.fotoId] : [],
      };
      await db.put('dozen', d);
      const w = weergave.find((x) => x.box === v.item.box);
      if (w) w.doosId = d.id;
    }
  }
  dataChanged();
  return weergave;
}

/** Een net gescande code vervangt een open "zonder code"-doosje van hetzelfde product in dit vak. */
export async function vervangZonderCode(vakId: string, product: ProductInfo, puntPct?: { x: number; y: number }): Promise<Doos | undefined> {
  const db = await getDb();
  const open = (await db.getAllFromIndex('dozen', 'vak', vakId)).filter((d) => d.soort === 'zonder_code');
  if (!open.length) return undefined;
  const weg = kiesTeVervangen(open, product, puntPct);
  if (weg) {
    await db.delete('dozen', weg.id);
    dataChanged();
  }
  return weg;
}

/**
 * Volledige vakfoto-analyse. Met `tellingId`/`vakId` wordt het resultaat opgeslagen;
 * zonder (testpagina) wordt alleen geanalyseerd.
 */
export async function analyseerVakfoto(
  bron: ImageBitmap,
  scanner: Scanner,
  opties: { tellingId?: string; vakId?: string; metAi?: boolean } = {},
): Promise<VakfotoResultaat> {
  const t0 = performance.now();
  const beeld = await werkbeeld(bron);
  const dets = await scanner.leesBeeld(beeld);
  const codes = await koppelCodes(dets, beeld.height, opties.tellingId, opties.vakId);
  const nummers: Nummer[] = codes.map((c) => ({ nr: c.nr, hoeken: c.hoeken }));
  const geannoteerd = await annoteer(beeld, nummers);
  const context: VakContext = { nummers: codes.map((c) => ({ nr: c.nr, naam: c.naam })) };
  const nrNaarDoos: Record<number, string> = {};
  for (const c of codes) if (c.doosId) nrNaarDoos[c.nr] = c.doosId;

  const basis = { breedte: beeld.width, hoogte: beeld.height, codes, zonderCode: [] as ZonderCodeWeergave[], beeld: geannoteerd.blob };
  const opslaan = !!(opties.tellingId && opties.vakId);

  // Foto lokaal bewaren (verkleind) om later terug te kijken
  let fotoId: string | undefined;
  if (opslaan && getInstellingen().fotosBewaren) {
    const db = await getDb();
    const bm = await createImageBitmap(geannoteerd.blob);
    const foto: Foto = {
      id: uid(),
      tellingId: opties.tellingId!,
      vakId: opties.vakId!,
      gemaakt: Date.now(),
      soort: 'vak',
      blob: await verkleind(bm, 1280, 0.72),
      breedte: geannoteerd.breedte,
      hoogte: geannoteerd.hoogte,
      nummers: codes.map((c) => { const m = middelpunt(c.hoeken); return { nr: c.nr, doosId: c.doosId, x: (m.x / beeld.width) * 100, y: (m.y / beeld.height) * 100 }; }),
      aiStatus: 'wacht',
    };
    await db.put('fotos', foto);
    fotoId = foto.id;
  }
  const zetFoto = async (patch: Partial<Foto>) => {
    if (!fotoId) return;
    const db = await getDb();
    const f = await db.get('fotos', fotoId);
    if (f) await db.put('fotos', { ...f, ...patch });
  };

  const staat = aiStaat();
  if (opties.metAi === false || staat === 'geen_instelling') {
    await markeerOnbekend(codes.map((c) => c.doosId));
    await zetFoto({ aiStatus: 'geen_ai' });
    return { ...basis, fotoId, aiStatus: 'geen_ai', melding: 'Analyse staat uit: vol of aangebroken is onbekend en verkeerd liggende doosjes worden niet gezocht.', duurMs: performance.now() - t0 };
  }

  const zetInWachtrij = async (reden: string): Promise<VakfotoResultaat> => {
    await markeerOnbekend(codes.map((c) => c.doosId));
    if (opslaan) {
      const taak: AiTaak = {
        id: uid(), gemaakt: Date.now(), soort: 'vak', fotoId: fotoId ?? '', tellingId: opties.tellingId!, vakId: opties.vakId!,
        beeld: geannoteerd.blob, context, nrNaarDoos, pogingen: 0,
      };
      await (await getDb()).put('aiWachtrij', taak);
    }
    return { ...basis, fotoId, aiStatus: 'wacht', melding: `${reden} De analyse wordt verstuurd zodra je weer online bent.`, duurMs: performance.now() - t0 };
  };

  if (staat === 'offline') return zetInWachtrij('Geen verbinding.');
  try {
    const r = await vraagAnalyse('vak', geannoteerd.blob, context);
    if (!r.ok) {
      await markeerOnbekend(codes.map((c) => c.doosId));
      await zetFoto({ aiStatus: 'fout', aiFout: r.fout });
      return { ...basis, fotoId, aiStatus: 'fout', melding: `Analyse mislukt: ${r.fout}`, duurMs: performance.now() - t0 };
    }
    const antwoord = r.antwoord as VakAntwoord;
    const zonderCode = opslaan
      ? await pasAnalyseToe(antwoord, nrNaarDoos, { tellingId: opties.tellingId, vakId: opties.vakId, fotoId })
      : zonderCodeWeergave(antwoord, [...(await alleProducten()).values()], getInstellingen().drempel);
    await zetFoto({ aiStatus: 'klaar', analyse: antwoord });
    const lade = opslaan ? await noemVakNaarLade(opties.vakId!, antwoord.lade_label) : normLadeBereik(antwoord.lade_label);
    const ladeMelding = lade ? `Ladeletters gelezen: ${lade}${opslaan ? ` (vak heet nu Lade ${lade})` : ''}` : undefined;
    return { ...basis, fotoId, zonderCode, aiStatus: 'klaar', antwoord, pogingen: r.pogingen, melding: ladeMelding, duurMs: performance.now() - t0 };
  } catch (e) {
    if (e instanceof TijdelijkeFout) return zetInWachtrij(e.message + '.');
    throw e;
  }
}

/** Verstuurt vakfoto's die offline zijn gemaakt. Stopt bij de eerste tijdelijke fout. */
let wachtrijBezig = false;
export async function verwerkWachtrij(): Promise<number> {
  if (wachtrijBezig || aiStaat() !== 'aan') return 0;
  wachtrijBezig = true;
  let klaar = 0;
  try {
    const db = await getDb();
    const taken = (await db.getAll('aiWachtrij')).sort((a, b) => a.gemaakt - b.gemaakt);
    for (const t of taken) {
      try {
        const r = await vraagAnalyse('vak', t.beeld, t.context);
        const f = t.fotoId ? await db.get('fotos', t.fotoId) : undefined;
        if (r.ok) {
          const antwoord = r.antwoord as VakAntwoord;
          await pasAnalyseToe(antwoord, t.nrNaarDoos, { tellingId: t.tellingId, vakId: t.vakId, fotoId: t.fotoId || undefined });
          await noemVakNaarLade(t.vakId, antwoord.lade_label);
          if (f) await db.put('fotos', { ...f, aiStatus: 'klaar', analyse: antwoord });
        } else if (f) {
          await db.put('fotos', { ...f, aiStatus: 'fout', aiFout: r.fout });
        }
        await db.delete('aiWachtrij', t.id);
        klaar++;
      } catch (e) {
        if (e instanceof TijdelijkeFout) break;
        throw e;
      }
    }
  } finally {
    wachtrijBezig = false;
    dataChanged();
  }
  return klaar;
}

export async function wachtrijLengte(): Promise<number> {
  return (await getDb()).count('aiWachtrij');
}

export async function zetHandmatig(doosId: string, status: 'vol' | 'aangebroken'): Promise<void> {
  const db = await getDb();
  const d = await db.get('dozen', doosId);
  if (!d) return;
  const telStatus = status === 'aangebroken' ? (d.telStatus === 'niet_nodig' ? 'wachtrij' : d.telStatus) : d.telStatus === 'wachtrij' ? 'niet_nodig' : d.telStatus;
  await updateDoos(doosId, { status, handmatig: true, statusZekerheid: 1, telStatus });
}
