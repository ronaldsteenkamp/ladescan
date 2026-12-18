/**
 * Perspectief rechttrekken: homografie uit 4 hoekpunten en een warp van pixels (zuiver, zonder DOM).
 * Gebruikt voor de foto van de ladekast: de vier hoeken van de kast worden een rechthoek.
 */

export interface P {
  x: number;
  y: number;
}

/** 3×3-matrix (rij voor rij, h[8] = 1) die `van[i]` op `naar[i]` afbeeldt. */
export function homografie(van: P[], naar: P[]): number[] {
  if (van.length !== 4 || naar.length !== 4) throw new Error('Vier punten nodig');
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = van[i];
    const { x: u, y: v } = naar[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  const h = losOp(A);
  return [...h, 1];
}

/** Gauss-eliminatie met pivotering op een uitgebreide 8×9-matrix. */
function losOp(M: number[][]): number[] {
  const n = 8;
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
    if (Math.abs(M[p][k]) < 1e-12) throw new Error('Punten liggen op één lijn');
    [M[k], M[p]] = [M[p], M[k]];
    for (let i = k + 1; i < n; i++) {
      const f = M[i][k] / M[k][k];
      for (let j = k; j <= n; j++) M[i][j] -= f * M[k][j];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x;
}

export function pasToe(h: number[], p: P): P {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w };
}

/**
 * Rechtgetrokken beeld van `bron` (RGBA) binnen de vier hoeken (lb, rb, ro, lo, in pixels),
 * als doelbeeld van `breedte` × `hoogte`. Bilineair bemonsterd.
 */
export function warp(
  bron: { data: Uint8ClampedArray; width: number; height: number },
  hoeken: P[],
  breedte: number,
  hoogte: number,
): Uint8ClampedArray {
  // van doel naar bron: zo krijgt elke doelpixel precies één waarde
  const h = homografie(
    [
      { x: 0, y: 0 },
      { x: breedte, y: 0 },
      { x: breedte, y: hoogte },
      { x: 0, y: hoogte },
    ],
    hoeken,
  );
  const uit = new Uint8ClampedArray(breedte * hoogte * 4);
  const { data, width: bw, height: bh } = bron;
  for (let y = 0; y < hoogte; y++) {
    for (let x = 0; x < breedte; x++) {
      const w = h[6] * (x + 0.5) + h[7] * (y + 0.5) + h[8];
      const sx = (h[0] * (x + 0.5) + h[1] * (y + 0.5) + h[2]) / w - 0.5;
      const sy = (h[3] * (x + 0.5) + h[4] * (y + 0.5) + h[5]) / w - 0.5;
      const x0 = Math.max(0, Math.min(bw - 1, Math.floor(sx)));
      const y0 = Math.max(0, Math.min(bh - 1, Math.floor(sy)));
      const x1 = Math.min(bw - 1, x0 + 1);
      const y1 = Math.min(bh - 1, y0 + 1);
      const fx = Math.max(0, Math.min(1, sx - x0));
      const fy = Math.max(0, Math.min(1, sy - y0));
      const o = (y * breedte + x) * 4;
      for (let c = 0; c < 4; c++) {
        const a = data[(y0 * bw + x0) * 4 + c] * (1 - fx) + data[(y0 * bw + x1) * 4 + c] * fx;
        const b = data[(y1 * bw + x0) * 4 + c] * (1 - fx) + data[(y1 * bw + x1) * 4 + c] * fx;
        uit[o + c] = a * (1 - fy) + b * fy;
      }
    }
  }
  return uit;
}

/** Scherpte van een grijswaardenbeeld: variantie van de Laplaciaan (hoger = scherper). Voor het beste videoframe. */
export function scherpte(grijs: Uint8ClampedArray | number[], breedte: number, hoogte: number): number {
  let som = 0,
    som2 = 0,
    n = 0;
  for (let y = 1; y < hoogte - 1; y++)
    for (let x = 1; x < breedte - 1; x++) {
      const i = y * breedte + x;
      const l = grijs[i - 1] + grijs[i + 1] + grijs[i - breedte] + grijs[i + breedte] - 4 * grijs[i];
      som += l;
      som2 += l * l;
      n++;
    }
  if (!n) return 0;
  const gem = som / n;
  return som2 / n - gem * gem;
}

/** Verhouding breedte/hoogte van de rechtgetrokken kast, geschat uit de hoekpunten. */
export function geschatteVerhouding(h: P[]): number {
  const d = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
  const b = (d(h[0], h[1]) + d(h[3], h[2])) / 2;
  const v = (d(h[0], h[3]) + d(h[1], h[2])) / 2;
  return v ? b / v : 1;
}
