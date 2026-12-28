/** Alleen voor de tests: tekent tekst als een venster zoals AniTa, met een verzonnen lettertype van blokjes. */
import { TEKENS, type Beeld } from './schermlezer';

export const [CB, CH] = [11, 20];
const blok = (n: number, x: number, y: number) => {
  if (x < 1 || x > 8 || y < 2 || y > 13) return 0;
  const i = ((y - 2) >> 1) * 4 + ((x - 1) >> 1);
  return ((n * 2654435761 + i * 40503 * (n + 7)) >>> (i % 13)) & 1;
};
export function nepLetters([cb, ch] = [CB, CH]): Beeld {
  const b: Beeld = { breed: cb * 94, hoog: ch, px: new Uint8Array(cb * 94 * ch) };
  for (let n = 0; n < 94; n++)
    for (let y = 0; y < CH; y++) for (let x = 0; x < CB; x++) b.px[y * b.breed + n * cb + x] = 255 * blok(n, x, y);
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
/** De Print- en filemanager: titelbalk, dan 25 regels met vakjes van 13 × 30; de regel met > is gekleurd. */
export function nepVensterNieuw(regels: string[]): Beeld {
  const [cb, ch, breed, hoog] = [13, 30, 13 * 80 + 5, 30 * 25 + 29];
  const b: Beeld = { breed, hoog, px: new Uint8Array(breed * hoog).fill(120) };
  b.px.fill(53, 0, breed * 25);
  for (let r = 0; r < 25; r++)
    for (let k = 0; k < 80; k++) {
      const n = TEKENS.indexOf(regels[r]?.[k] ?? ' ');
      const grond = regels[r]?.[2] === '>' && k > 1 ? 90 : 0;
      for (let y = 0; y < ch; y++)
        for (let x = 0; x < cb; x++) b.px[(25 + r * ch + y) * breed + 1 + k * cb + x] = n >= 0 && blok(n, x, y) ? 192 : grond;
    }
  return b;
}
