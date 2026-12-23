/** Alleen voor de tests: tekent tekst als een venster zoals AniTa, met een verzonnen lettertype van blokjes. */
import { TEKENS, type Beeld } from './schermlezer';

export const [CB, CH] = [11, 20];
const blok = (n: number, x: number, y: number) => {
  if (x < 1 || x > 8 || y < 2 || y > 13) return 0;
  const i = ((y - 2) >> 1) * 4 + ((x - 1) >> 1);
  return ((n * 2654435761 + i * 40503 * (n + 7)) >>> (i % 13)) & 1;
};
export function nepLetters(): Beeld {
  const b: Beeld = { breed: CB * 94, hoog: CH, px: new Uint8Array(CB * 94 * CH) };
  for (let n = 0; n < 94; n++)
    for (let y = 0; y < CH; y++) for (let x = 0; x < CB; x++) b.px[y * b.breed + n * CB + x] = 255 * blok(n, x, y);
  return b;
}
export function nepVenster(regels: string[], { voor = 192, grond = 0 } = {}): Beeld {
  const [breed, hoog] = [CB * 80 + 40, CH * 24 + 60];
  const b: Beeld = { breed, hoog, px: new Uint8Array(breed * hoog).fill(128) };
  for (let r = 0; r < 24; r++)
    for (let k = 0; k < 80; k++) {
      const n = TEKENS.indexOf(regels[r]?.[k] ?? ' ');
      for (let y = 0; y < CH; y++)
        for (let x = 0; x < CB; x++)
          b.px[(40 + r * CH + y) * breed + 20 + k * CB + x] = n >= 0 && blok(n, x, y) ? voor : r === 0 ? 0 : grond;
    }
  return b;
}
