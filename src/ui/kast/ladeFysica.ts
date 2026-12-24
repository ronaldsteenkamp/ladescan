/** Rekenwerk voor de lade, zonder DOM: verloop in de tijd, slepen en loslaten. Waar de lade in beeld staat: ladeGeometrie.ts. */
import { LADE } from './ladeWaarden';

export interface Verloop {
  /** positie op tijdstip t (ms) */
  pos(t: number): number;
  /** snelheid op tijdstip t, per seconde */
  snelheid(t: number): number;
  /** ms tot de beweging stilligt */
  duur: number;
}

/**
 * Van `van` naar `naar` met beginsnelheid `v0` (per seconde), die aan het eind precies stilligt: zonder uitloop, stuiter of
 * sprong. Plek en snelheid zijn op elk moment bekend, dus omkeren loopt gewoon door.
 */
export function glij(van: number, naar: number, v0: number, duur: number): Verloop {
  const d = naar - van;
  if (duur <= 0) return { pos: () => naar, snelheid: () => 0, duur: 0 };
  const T = duur / 1000;
  // harder dan dit zou hij voorbij het doel schieten
  const V = d >= 0 ? Math.min(v0 * T, 3 * d) : Math.max(v0 * T, 3 * d);
  const [a, b, c] = [10 * d - 6 * V, -15 * d + 8 * V, 6 * d - 3 * V];
  return {
    pos: (t) => {
      const q = klem(t / duur);
      return q >= 1 ? naar : van + q * (V + q * q * (a + q * (b + q * c)));
    },
    snelheid: (t) => {
      const q = klem(t / duur);
      return (V + q * q * (3 * a + q * (4 * b + q * 5 * c))) / T;
    },
    duur,
  };
}

/** Rechte lijn, voor de crossfade bij "Beweging verminderen". */
export function lijn(van: number, naar: number, volleDuur: number): Verloop {
  const duur = Math.abs(naar - van) * volleDuur;
  const v = duur ? (naar - van) / duur : 0;
  return { pos: (t) => (t >= duur ? naar : van + v * t), snelheid: () => v * 1000, duur };
}

export const klem = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x));

/** Van a naar b, voor deel t. */
export const meng = (a: number, b: number, t: number) => a + (b - a) * t;

/** 0 vóór `van`, 1 na `tot`, daartussen vloeiend. */
export function vloeiend(x: number, van: number, tot: number): number {
  const t = klem((x - van) / (tot - van));
  return t * t * (3 - 2 * t);
}

/** Slepen: tussen 0 en `max` precies de vinger; daarbuiten geeft de lade steeds minder mee. */
export function metRek(y: number, max: number): number {
  const rek = (d: number) => LADE.rek * (1 - 1 / (d / (LADE.rek * 2) + 1));
  if (y < 0) return -rek(-y);
  return y > max ? max + rek(y - max) : y;
}

/** Loslaten: dicht of open? `v` in px/ms, omlaag is positief; `p` is de voortgang toen je de lade vastpakte. */
export function sluitNaLoslaten(y: number, v: number, p: number, hoogte: number): boolean {
  if (Math.abs(v) > LADE.veegSnelheid) return v > 0;
  return p < 0.5 || y + v * LADE.veegVooruit > hoogte * LADE.sluitVanaf;
}
