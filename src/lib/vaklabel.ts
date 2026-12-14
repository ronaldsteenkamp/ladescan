/**
 * Vaklabel scannen: een foto van de voorkant van het vak kiest (of maakt) het juiste vak.
 * 1) Staat er een code op het label (QR, Code 128, DataMatrix, EAN), dan telt die.
 *    Een productcode (GTIN) koppelt het vak aan dat product.
 * 2) Anders leest de AI de tekst van het label (vakaanduiding of productnaam).
 */
import { aiStaat, TijdelijkeFout, vraagAnalyse } from './ai';
import type { LabelAntwoord } from './aiSchema';
import { verkleind } from './beeld';
import { nieuwVak, vakken } from './counting';
import { normLadeBereik, vakVoorLade } from './lade';
import { dataChanged, getDb } from './db';
import { parseCode } from './gs1';
import { getProduct } from './products';
import type { Vak } from './types';
import { LABEL_FORMATEN, type Scanner } from '../scan/scanner';
import { werkbeeld } from './vakfoto';

export type LabelUitkomst =
  { ok: true; vak: Vak; nieuw: boolean; bron: 'code' | 'ai'; tekst: string; lade?: string } | { ok: false; fout: string };

export function normLabel(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Zoekt het vak met dit label of deze naam in de telling, of maakt het aan. */
export async function kiesOfMaakVak(tellingId: string, labelSleutel: string, naam: string): Promise<{ vak: Vak; nieuw: boolean }> {
  const lijst = await vakken(tellingId);
  const n = normLabel(naam);
  const bestaand = lijst.find((v) => v.label === labelSleutel) ?? lijst.find((v) => normLabel(v.naam) === n);
  if (bestaand) {
    if (!bestaand.label) {
      await (await getDb()).put('vakken', { ...bestaand, label: labelSleutel });
      dataChanged();
    }
    return { vak: bestaand, nieuw: false };
  }
  const v = await nieuwVak(tellingId, naam);
  const metLabel = { ...v, label: labelSleutel };
  await (await getDb()).put('vakken', metLabel);
  dataChanged();
  return { vak: metLabel, nieuw: true };
}

/** Bepaalt sleutel en naam bij een gelezen code op een vaklabel. */
export async function uitCode(tekst: string): Promise<{ sleutel: string; naam: string }> {
  const r = parseCode(tekst);
  if (r.ok) {
    const p = await getProduct(r.data.gtin);
    return { sleutel: `gtin:${r.data.gtin}`, naam: p.onbekend ? `Vak GTIN ${r.data.gtin}` : p.naam };
  }
  // eslint-disable-next-line no-control-regex -- stuurtekens uit gescande codes weghalen
  const schoon = tekst.replace(/[\u0000-\u001f]/g, ' ').trim();
  return { sleutel: `code:${schoon}`, naam: schoon.length <= 40 ? schoon : `${schoon.slice(0, 37)}…` };
}

/** Foto van de ladevoorkant: verder in het laatste vak van die lade, of "Lade A–C – vak 1" aanmaken. */
export async function kiesOfMaakLadeVak(tellingId: string, lade: string, vakNr?: number): Promise<{ vak: Vak; nieuw: boolean }> {
  const k = vakVoorLade(await vakken(tellingId), lade, vakNr);
  if (k.bestaand) return { vak: k.bestaand, nieuw: false };
  const v = await nieuwVak(tellingId, k.naam);
  const metLabel = { ...v, label: `lade:${lade}` };
  await (await getDb()).put('vakken', metLabel);
  dataChanged();
  return { vak: metLabel, nieuw: true };
}

export async function herkenVaklabel(bron: ImageBitmap, scanner: Scanner, tellingId: string): Promise<LabelUitkomst> {
  const beeld = await werkbeeld(bron);
  const codes = await scanner.leesBeeld(beeld, LABEL_FORMATEN);
  if (codes.length) {
    // grootste code = waarschijnlijk die van het label
    const opp = (h: { x: number; y: number }[]) => Math.abs((h[1].x - h[0].x) * (h[3].y - h[0].y));
    const code = [...codes].sort((a, b) => opp(b.hoeken) - opp(a.hoeken))[0];
    const { sleutel, naam } = await uitCode(code.text);
    const k = await kiesOfMaakVak(tellingId, sleutel, naam);
    return { ok: true, ...k, bron: 'code', tekst: naam };
  }
  if (aiStaat() !== 'aan') return { ok: false, fout: 'Geen code op het label gevonden. Kies het vak met de hand; de analyse staat uit.' };
  try {
    const r = await vraagAnalyse('label', await verkleind(beeld, 1600, 0.85));
    if (!r.ok) return { ok: false, fout: `Label niet gelezen: ${r.fout}` };
    const a = r.antwoord as LabelAntwoord;
    const lade = normLadeBereik(a.lade);
    if (lade) {
      const nr = /^\d{1,3}$/.test(a.vak.trim()) ? Number(a.vak.trim()) : undefined;
      const k = await kiesOfMaakLadeVak(tellingId, lade, nr);
      return { ok: true, ...k, bron: 'ai', tekst: `Lade ${lade}`, lade };
    }
    const naam = (a.vak || a.product).trim();
    if (!naam) return { ok: false, fout: 'Geen vakaanduiding of productnaam op het label gevonden.' };
    const k = await kiesOfMaakVak(tellingId, `tekst:${normLabel(naam)}`, naam);
    return { ok: true, ...k, bron: 'ai', tekst: naam };
  } catch (e) {
    if (e instanceof TijdelijkeFout) return { ok: false, fout: `${e.message}. Probeer het opnieuw of kies het vak met de hand.` };
    throw e;
  }
}
