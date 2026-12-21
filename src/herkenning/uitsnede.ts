/** Het stuk beeld rond een code waarin de app naar het elastiekje van dat doosje zoekt. */
import type { Grens } from './elastiek';
import type { Plek } from './volger';

/** zoveel codebreedtes rond de code zoekt de app naar een elastiekje */
const VENSTER = 4;
/** zoveel codebreedtes rond de code moeten in beeld zijn om te kunnen zeggen dat er géén elastiekje om zit */
const NODIG = 1.25;

export interface Uitsnede {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** het doosje is ver genoeg in beeld om het "vol" te noemen */
  compleet: boolean;
  grens: Grens;
}

/**
 * Niet verder dan halverwege het volgende doosje. Het gevonden kader is hier niet bruikbaar: een elastiekje heeft zelf ook een
 * rechte rand en knipt de doos daar af. `midden`: waar de code in dit beeld staat; `buren`: afstand tot de doosjes eromheen.
 */
export function uitsnede(midden: Plek, maat: number, buren: Plek[], b: number, h: number): Uitsnede | undefined {
  const { x, y } = midden;
  const u = { x0: x - VENSTER * maat, x1: x + VENSTER * maat, y0: y - VENSTER * maat, y1: y + VENSTER * maat };
  const grens: Grens = { links: false, rechts: false, boven: false, onder: false };
  for (const { x: dx, y: dy } of buren) {
    if (Math.abs(dy) >= Math.abs(dx)) {
      if (dy > 0) {
        u.y1 = Math.min(u.y1, y + dy / 2);
        grens.onder = true;
      } else {
        u.y0 = Math.max(u.y0, y + dy / 2);
        grens.boven = true;
      }
    } else if (dx > 0) {
      u.x1 = Math.min(u.x1, x + dx / 2);
      grens.rechts = true;
    } else {
      u.x0 = Math.max(u.x0, x + dx / 2);
      grens.links = true;
    }
  }
  const breed = u.x1 - u.x0,
    hoog = u.y1 - u.y0;
  const n = NODIG * maat;
  const compleet = Math.max(u.x0, x - n) >= 0 && Math.max(u.y0, y - n) >= 0 && Math.min(u.x1, x + n) <= b && Math.min(u.y1, y + n) <= h;
  u.x0 = Math.max(0, u.x0);
  u.y0 = Math.max(0, u.y0);
  u.x1 = Math.min(b, u.x1);
  u.y1 = Math.min(h, u.y1);
  // in een van beide richtingen voor meer dan de helft buiten beeld: daar valt niets over te zeggen
  if (u.x1 - u.x0 < Math.max(maat, breed / 2) || u.y1 - u.y0 < Math.max(maat, hoog / 2)) return undefined;
  return { ...u, compleet, grens };
}
