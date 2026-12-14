/**
 * Regels voor het verwerken van een vakfoto-analyse (zuivere functies, los te testen).
 */
import type { DoosZonderCodeT } from './aiSchema';
import type { ProductInfo } from './products';
import type { Doos, DoosStatus } from './types';

export interface Oordeel {
  elastiek: boolean;
  zekerheid: number;
}

export function oordeelNaarStatus(o: Oordeel, drempel: number): DoosStatus {
  if (o.zekerheid < drempel) return 'twijfel';
  return o.elastiek ? 'aangebroken' : 'vol';
}

/**
 * Past een AI-oordeel toe op een doosje. Komt een doosje in meerdere foto's voor,
 * dan telt het oordeel met de hoogste zekerheid. Een handmatige keuze blijft staan.
 */
export function verwerkOordeel(d: Doos, o: Oordeel, drempel: number): Partial<Doos> | undefined {
  if (d.handmatig) return undefined;
  const heeftOordeel = d.statusZekerheid !== undefined && d.status !== 'nieuw' && d.status !== 'onbekend';
  if (heeftOordeel && o.zekerheid <= (d.statusZekerheid ?? 0)) return undefined;
  const status = oordeelNaarStatus(o, drempel);
  const patch: Partial<Doos> = { status, statusZekerheid: o.zekerheid, elastiek: o.elastiek };
  if (status === 'aangebroken' && d.telStatus === 'niet_nodig') patch.telStatus = 'wachtrij';
  if (status === 'vol' && d.telStatus === 'wachtrij') patch.telStatus = 'niet_nodig';
  return patch;
}

// ---- Doosjes zonder code koppelen aan producten --------------------------------------

export function normRvgCijfers(s?: string): string {
  return (s ?? '')
    .toUpperCase()
    .replace(/^RVG\s*/, '')
    .replace(/[^A-Z0-9]/g, '');
}

function woorden(s: string): string[] {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w));
}

function getallen(s?: string): number[] {
  return [...(s ?? '').replace(',', '.').matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
}

/** Eén product, of meerdere GTIN's met hetzelfde ZI-nummer, telt als uniek. */
function uniek(kandidaten: ProductInfo[]): ProductInfo | undefined {
  if (kandidaten.length === 0) return undefined;
  const zis = new Set(kandidaten.map((p) => p.zi ?? `gtin:${p.gtin}`));
  return zis.size === 1 ? kandidaten[0] : undefined;
}

/**
 * Zoekt het product bij wat de AI van een doosje las: voorkeur RVG-nummer,
 * anders naam + sterkte + verpakkingsgrootte. Alleen bij een unieke match.
 */
export function matchProduct(
  g: { naam?: string; sterkte?: string; verpakking?: string; rvg?: string },
  producten: ProductInfo[],
): ProductInfo | undefined {
  const aantal = getallen(g.verpakking)[0];
  const rvg = normRvgCijfers(g.rvg);
  if (rvg) {
    let k = producten.filter((p) => normRvgCijfers(p.rvg) === rvg);
    if (k.length > 1 && aantal) {
      const metAantal = k.filter((p) => p.verpakking === aantal);
      if (metAantal.length) k = metAantal;
    }
    const u = uniek(k);
    if (u) return u;
  }
  const w = woorden(g.naam ?? '');
  if (w.length === 0) return undefined;
  const sterkte = getallen(g.sterkte)[0];
  let k = producten.filter((p) => {
    const pw = new Set(woorden(p.naam));
    if (!w.every((x) => pw.has(x))) return false;
    if (sterkte !== undefined && !getallen(p.naam).includes(sterkte)) return false;
    return true;
  });
  if (k.length > 1 && aantal) k = k.filter((p) => p.verpakking === aantal);
  return uniek(k);
}

/** Sleutel waarmee zonder-code-doosjes per product worden geteld. */
export function zonderCodeSleutel(d: { gtin?: string; gelezen?: { naam?: string; rvg?: string } }, zi?: string): string {
  if (zi) return `zi:${zi}`;
  if (d.gtin) return `gtin:${d.gtin}`;
  const rvg = normRvgCijfers(d.gelezen?.rvg);
  if (rvg) return `rvg:${rvg}`;
  const w = woorden(d.gelezen?.naam ?? '');
  return w.length ? `naam:${w.slice(0, 2).join(' ')}` : 'onbekend';
}

export interface ZonderCodeVondst {
  item: DoosZonderCodeT;
  product?: ProductInfo;
  sleutel: string;
}

/**
 * Ontdubbelen: per vak en product geldt het hoogste aantal dat in één foto is gezien.
 * Geeft de vondsten die als nieuw doosje moeten worden toegevoegd.
 */
export function nieuweZonderCode(bestaand: Doos[], vondsten: ZonderCodeVondst[], sleutelVan: (d: Doos) => string): ZonderCodeVondst[] {
  const telBestaand = new Map<string, number>();
  for (const d of bestaand) {
    const k = sleutelVan(d);
    telBestaand.set(k, (telBestaand.get(k) ?? 0) + 1);
  }
  const perSleutel = new Map<string, ZonderCodeVondst[]>();
  for (const v of vondsten) perSleutel.set(v.sleutel, [...(perSleutel.get(v.sleutel) ?? []), v]);
  const toevoegen: ZonderCodeVondst[] = [];
  for (const [k, lijst] of perSleutel) {
    const al = telBestaand.get(k) ?? 0;
    if (lijst.length > al) toevoegen.push(...[...lijst].sort((a, b) => b.item.zekerheid - a.item.zekerheid).slice(0, lijst.length - al));
  }
  return toevoegen;
}

function binnen(p: { x: number; y: number }, box: number[] | undefined, marge = 4): boolean {
  if (!box || box.length !== 4) return false;
  const [x, y, b, h] = box;
  return p.x >= x - marge && p.x <= x + b + marge && p.y >= y - marge && p.y <= y + h + marge;
}

/**
 * Welk open zonder-code-doosje wordt vervangen door een net gescande code?
 * Eerst: zelfde product én de code ligt binnen het kader. Dan: zelfde product, het oudste.
 */
export function kiesTeVervangen(open: Doos[], product: ProductInfo, puntPct?: { x: number; y: number }): Doos | undefined {
  const rvg = normRvgCijfers(product.rvg);
  const pw = new Set(woorden(product.naam));
  const zelfde = open.filter((d) => {
    if (d.soort !== 'zonder_code') return false;
    if (d.gtin) return d.gtin === product.gtin;
    if (rvg && normRvgCijfers(d.gelezen?.rvg) === rvg) return true;
    const w = woorden(d.gelezen?.naam ?? '');
    return w.length > 0 && w.every((x) => pw.has(x));
  });
  if (zelfde.length === 0) return undefined;
  if (puntPct) {
    const opPlek = zelfde.find((d) => binnen(puntPct, d.box));
    if (opPlek) return opPlek;
  }
  return [...zelfde].sort((a, b) => a.gescand - b.gescand)[0];
}

/** Doosje zonder leesbare code dat ook niet aan de opdruk is herkend: omdraaien en de code scannen. */
export function moetOmdraaien(d: Pick<Doos, 'soort' | 'herkendAanOpdruk'>): boolean {
  return d.soort === 'zonder_code' && !d.herkendAanOpdruk;
}
