/**
 * Waar de lade in beeld staat, zonder DOM. Het is een echte ruimte met één kijker:
 *  - uittrekken: de kijker staat recht voor de kast, met de ogen boven de lade. De lade schuift over zijn eigen diepte
 *    naar voren; het front blijft rechtop en wordt groter en lager, erachter zie je in de bak.
 *  - kantelen: de kijker buigt over de lade heen tot hij er recht boven staat.
 * De lade zit steeds met één punt vast aan de opening (het anker). Wat nog binnen is, ligt achter dat punt en valt weg
 * achter een masker op de bovenrand van de opening.
 *
 * Coördinaten: x en y in px vanaf het midden van de onderrand van de open lade; z naar de kijker toe.
 */
import { klem, meng, vloeiend, type Verloop } from './ladeFysica';
import type { SchuifWaarden } from './ladeWaarden';

/** hoogte van de wanden in de bak (--lade-wand-hoogte) */
export const WAND = 46;
/** het front zit zoveel px vóór de voorwand */
export const FRONT_DIKTE = 2;
/** kijkafstand van het bovenaanzicht (--perspectief) */
export const PERSPECTIEF = 1100;

/** Eén keer gemeten vóór de beweging. Schermmaten in px. */
export interface Plaats {
  /** open lade: midden, onderrand, breedte en hoogte */
  midden: number;
  onder: number;
  breedte: number;
  hoogte: number;
  /** ladefront in de kast */
  frontMidden: number;
  frontBoven: number;
  frontBreedte: number;
  frontHoogte: number;
  schermHoogte: number;
}

export interface Camera {
  /** verdwijnpunt */
  vx: number;
  vy: number;
  perspectief: number;
  /** anker: het punt van de bodem in het vlak van de opening */
  ax: number;
  ay: number;
  schaal: number;
  /** 90 = recht van voren, 0 = recht van boven */
  hoek: number;
  /** zoveel px (op ware grootte) steekt de lade uit de kast */
  uit: number;
  /** deel van de lade dat uit de kast is, en deel van het kantelen (0–1) */
  u: number;
  k: number;
}

/** Deel van het kantelen (0–1) bij voortgang p. */
export function kantel(p: number, w: SchuifWaarden): number {
  const q = klem((p - w.kantelVanaf) / (1 - w.kantelVanaf));
  return q * q * (2 - q);
}

export function camera(p: number, m: Plaats, w: SchuifWaarden): Camera {
  const a = klem(p / w.uitTot);
  // vlot weg en rustig tot stilstand; bij het sluiten andersom, maar daar remt de beweging zelf al af
  const u = a + 0.5 * a * (1 - a);
  const k = kantel(p, w);
  // zolang de lade nog in de kast zit, draait hij alleen om de rand van de opening; pas daarna komt hij naar je toe
  const naar = vloeiend(k, kantel(w.uitTot, w), 1);
  const hoek = 90 * (1 - k);
  const s0 = m.frontBreedte / m.breedte;
  const dx = m.frontMidden - m.midden;
  const diepte = m.hoogte * s0;
  // onderaan het scherm minder ver laten zakken, zodat het front in beeld blijft
  const ruimte = m.schermHoogte - 10 - m.frontBoven - m.frontHoogte * w.dichterbij;
  const zakken = klem(Math.min(w.inkijk, diepte * 0.95), 0, Math.max(40, ruimte));
  const ooghoogte = zakken / (w.dichterbij - 1);
  const boven = m.frontBoven - m.onder;
  // steeds hetzelfde deel groter per stap: dat oogt als gelijkmatig dichterbij komen
  const schaal = s0 * Math.pow(1 / s0, naar);
  const [oog, afstand] = [boven - ooghoogte, (diepte * w.dichterbij) / (w.dichterbij - 1)];
  // de bovenrand van de bak blijft bij het draaien precies op de bovenrand van de opening
  const r = (hoek * Math.PI) / 180;
  const vast = oog + (boven - oog) * (1 - (WAND * schaal * Math.cos(r)) / afstand) + WAND * schaal * Math.sin(r);
  return {
    vx: meng(dx, 0, naar),
    vy: meng(oog, -m.hoogte / 2, naar),
    perspectief: meng(afstand, PERSPECTIEF, naar),
    ax: meng(dx, 0, naar),
    ay: meng(vast, -m.hoogte, naar),
    schaal,
    hoek,
    uit: meng(-FRONT_DIKTE, m.hoogte, u),
    u,
    k,
  };
}

const n = (x: number) => +x.toFixed(4);

/** Alles in één transform met steeds dezelfde stappen, zodat de browser er vloeiend tussen kan rekenen. */
export function cameraTransform(c: Camera, y: number): string {
  return (
    `translate(${n(c.vx)}px, ${n(c.vy + y)}px) perspective(${n(c.perspectief)}px) translate(${n(c.ax - c.vx)}px, ${n(c.ay - c.vy)}px) ` +
    `scale3d(${n(c.schaal)}, ${n(c.schaal)}, ${n(c.schaal)}) rotateX(${n(c.hoek)}deg) translateY(${n(c.uit)}px)`
  );
}

/** Waar een punt van de lade op het scherm komt; `f` is de vergroting door het perspectief. */
export function projecteer(c: Camera, x: number, y: number, z: number): { x: number; y: number; f: number } {
  const r = (c.hoek * Math.PI) / 180;
  const l = y + c.uit;
  const [py, pz] = [(l * Math.cos(r) - z * Math.sin(r)) * c.schaal, (l * Math.sin(r) + z * Math.cos(r)) * c.schaal];
  const f = c.perspectief / (c.perspectief - pz);
  return { x: c.vx + (c.ax - c.vx + x * c.schaal) * f, y: c.vy + (c.ay - c.vy + py) * f, f };
}

/** Bovenrand van het masker (scherm-y): de rand van de opening. Is de lade er helemaal uit, dan gaat het masker open. */
export function maskerBoven(c: Camera, m: Plaats, w: SchuifWaarden): number {
  const rand = m.onder + projecteer(c, 0, -c.uit, WAND).y;
  const uit = kantel(w.uitTot, w);
  return Math.max(0, Math.min(m.frontBoven, rand)) * (1 - vloeiend(c.k, uit, uit + 0.2));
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
