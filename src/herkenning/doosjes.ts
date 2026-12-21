/**
 * Doosjes zonder leesbare code zoeken, op het toestel. Eerste versie zonder model: een doosje ligt tussen twee rechte
 * randen die (bijna) de hele breedte van de kolom beslaan. Dat geeft ook wel eens een leeg stuk lade; daarom telt een
 * gevonden rechthoek nooit vanzelf mee. Later te vervangen door een getraind model: houd dan `DoosjesZoeker` aan.
 */
import type { GrijsBeeld } from './beweging';

export interface Kader {
  x: number;
  y: number;
  b: number;
  h: number;
}

/** Zoekt doosjes tussen `links` en `rechts` (pixels in het beeld). */
export type DoosjesZoeker = (beeld: GrijsBeeld, links: number, rechts: number) => Kader[];

/** helderheidssprong die als rand geldt */
const RAND = 18;
/** deel van de kolombreedte dat een rand moet beslaan */
const DEKKING = 0.6;

export const zoekDoosjes: DoosjesZoeker = (g, links, rechts) => {
  const x0 = Math.max(0, Math.round(links)),
    x1 = Math.min(g.b, Math.round(rechts));
  const breedte = x1 - x0;
  if (breedte < 10) return [];
  const dekking = new Float32Array(g.h);
  for (let y = 1; y < g.h - 1; y++) {
    let op = 0,
      neer = 0;
    for (let x = x0; x < x1; x++) {
      const d = g.px[(y + 1) * g.b + x] - g.px[(y - 1) * g.b + x];
      if (d > RAND) op++;
      else if (d < -RAND) neer++;
    }
    dekking[y] = Math.max(op, neer) / breedte;
  }
  const randen: number[] = [];
  for (let y = 1; y < g.h - 1; y++) {
    if (dekking[y] < DEKKING) continue;
    const vorige = randen[randen.length - 1];
    if (vorige !== undefined && y - vorige <= 3) {
      if (dekking[y] > dekking[vorige]) randen[randen.length - 1] = y;
    } else randen.push(y);
  }
  const uit: Kader[] = [];
  for (let i = 1; i < randen.length; i++) {
    const h = randen[i] - randen[i - 1];
    if (h >= g.h * 0.08 && h <= g.h * 0.7) uit.push({ x: x0, y: randen[i - 1], b: breedte, h });
  }
  return uit;
};
