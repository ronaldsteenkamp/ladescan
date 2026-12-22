/**
 * Doosjes en schotjes in een gefilmde kolom zoeken, op het toestel, ook als de code van een doosje niet in beeld is (veel
 * doosjes staan met de code opzij of omlaag). Eerste versie zonder model: een doosje ligt tussen twee rechte randen die
 * (bijna) de hele breedte van de kolom beslaan, en is bedrukt. Een leeg stuk lade is egaal: dat is geen doosje.
 * Een schotje is een smalle, egale, grijze strook over de hele breedte; een smalle gekleurde strook is een elastiekje.
 * Later te vervangen door een getraind model: houd dan `DoosjesZoeker` aan.
 */
import type { GrijsBeeld } from './beweging';

export interface Kader {
  x: number;
  y: number;
  b: number;
  h: number;
}

/** schotje: bovenkant en dikte, in pixels van het beeld */
export interface Schot {
  y: number;
  h: number;
}

export interface KolomDelen {
  doosjes: Kader[];
  schotjes: Schot[];
}

/** Zoekt doosjes en schotjes tussen `links` en `rechts` (pixels in het beeld). `rgba`: hetzelfde beeld in kleur. */
export type DoosjesZoeker = (beeld: GrijsBeeld, links: number, rechts: number, rgba?: Uint8ClampedArray) => KolomDelen;

/** helderheidssprong die als rand geldt */
const RAND = 18;
/** deel van de kolombreedte dat een rand moet beslaan */
const DEKKING = 0.6;
/** een schotje loopt van wand tot wand: zijn randen beslaan (bijna) de hele kolom */
const SCHOT_DEKKING = 0.9;
/** in delen van de beeldhoogte */
const DUN = 0.05;
const MIN_SCHOT = 0.006;
const MIN_DOOS = 0.08;
const MAX_DOOS = 0.7;
/** deel van een rij met scherpe overgangen (letters, code, plaatje): dan is het bedrukt */
const DRUK = 0.03;
/** verzadiging vanaf waar een smalle strook een gekleurd elastiekje is */
const KLEURRIJK = 0.25;

type Soort = 'doos' | 'schot' | 'band' | 'kier' | 'leeg';

export const ontleedKolom: DoosjesZoeker = (g, links, rechts, rgba) => {
  const x0 = Math.max(0, Math.round(links)),
    x1 = Math.min(g.b - 1, Math.round(rechts));
  const breedte = x1 - x0;
  if (breedte < 10) return { doosjes: [], schotjes: [] };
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

  /** hoogste deel van een rij met scherpe overgangen, binnen y0..y1 */
  const druk = (y0: number, y1: number) => {
    let max = 0;
    for (let y = y0; y < y1; y++) {
      let n = 0;
      for (let x = x0; x < x1; x++) if (Math.abs(g.px[y * g.b + x + 1] - g.px[y * g.b + x]) > RAND) n++;
      max = Math.max(max, n / breedte);
    }
    return max;
  };
  const verzadiging = (y0: number, y1: number) => {
    if (!rgba || y1 <= y0) return 0;
    let som = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * g.b + x) * 4;
        const max = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
        som += max ? (max - Math.min(rgba[i], rgba[i + 1], rgba[i + 2])) / max : 0;
      }
    return som / ((y1 - y0) * breedte);
  };

  const stukken: { y: number; h: number; soort: Soort }[] = [];
  for (let i = 1; i < randen.length; i++) {
    const y = randen[i - 1],
      h = randen[i] - y;
    let soort: Soort;
    if (h < g.h * DUN) {
      // binnenkant zonder de randen zelf, die zijn onscherp
      const b0 = y + 2,
        b1 = randen[i] - 1;
      if (verzadiging(b0, Math.max(b0 + 1, b1)) > KLEURRIJK) soort = 'band';
      else if (h >= g.h * MIN_SCHOT && Math.min(dekking[y], dekking[randen[i]]) >= SCHOT_DEKKING && (b1 <= b0 || druk(b0, b1) < DRUK))
        soort = 'schot';
      else soort = 'kier';
    } else if (h < g.h * MIN_DOOS || h > g.h * MAX_DOOS) soort = 'kier';
    else {
      const rand = Math.max(2, Math.round(h * 0.1));
      soort = druk(y + rand, y + h - rand) >= DRUK ? 'doos' : 'leeg';
    }
    stukken.push({ y, h, soort });
  }

  // een elastiekje dwars over een doosje deelt het in tweeën: dat blijft één doosje
  for (let i = 0; i + 2 < stukken.length; i++) {
    const [a, band, b] = [stukken[i], stukken[i + 1], stukken[i + 2]];
    if (a.soort !== 'doos' || band.soort !== 'band' || (b.soort !== 'doos' && b.soort !== 'kier')) continue;
    const h = b.y + b.h - a.y;
    if (h > g.h * MAX_DOOS) continue;
    stukken.splice(i, 3, { y: a.y, h, soort: 'doos' });
  }

  return {
    doosjes: stukken.filter((s) => s.soort === 'doos').map((s) => ({ x: x0, y: s.y, b: breedte, h: s.h })),
    schotjes: stukken.filter((s) => s.soort === 'schot').map(({ y, h }) => ({ y, h })),
  };
};

/** Alleen de doosjes. */
export const zoekDoosjes = (g: GrijsBeeld, links: number, rechts: number, rgba?: Uint8ClampedArray): Kader[] =>
  ontleedKolom(g, links, rechts, rgba).doosjes;
