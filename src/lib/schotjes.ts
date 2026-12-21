/**
 * Schotjes in de lade: de AI geeft de vakken tussen de schotjes als kaders op de vakfoto.
 * Hier (zuiver) wordt bepaald in welk vak een doosje ligt, voor het voorstel van de vakindeling.
 */
import type { DoosPlek, FotoPunt } from './types';

/** Bruikbare kaders, binnen de foto geknipt. Minder dan twee vakken: geen schotjes, dus geen indeling. */
export function schoneVakken(vakken?: { box: number[] }[]): number[][] {
  const uit: number[][] = [];
  for (const { box } of vakken ?? []) {
    if (box.length !== 4 || box.some((n) => !Number.isFinite(n))) continue;
    const x = Math.max(0, box[0]);
    const y = Math.max(0, box[1]);
    const b = Math.min(100, box[0] + box[2]) - x;
    const h = Math.min(100, box[1] + box[3]) - y;
    if (b >= 2 && h >= 2) uit.push([x, y, b, h]);
  }
  return uit.length >= 2 ? uit : [];
}

/** Het vak tussen de schotjes waar dit punt in ligt (bij overlap het kleinste); buiten alle vakken: undefined. */
export function plekVan(punt: FotoPunt, vakken: number[][], foto: number): DoosPlek | undefined {
  let beste = -1;
  vakken.forEach(([x, y, b, h], i) => {
    if (punt.x < x || punt.x > x + b || punt.y < y || punt.y > y + h) return;
    if (beste < 0 || b * h < vakken[beste][2] * vakken[beste][3]) beste = i;
  });
  if (beste < 0) return undefined;
  const links = Math.min(...vakken.map((v) => v[0]));
  const breedte = Math.max(...vakken.map((v) => v[0] + v[2])) - links;
  const [x, y, b, h] = vakken[beste];
  const mx = x + b / 2;
  // een vak over (bijna) de hele breedte hoort niet bij links of rechts
  const kolom = b > breedte * 0.65 ? undefined : mx < links + breedte / 2 ? 0 : 1;
  return { foto, schotvak: beste, ...(kolom === undefined ? {} : { kolom }), x: mx, y: y + h / 2 };
}
