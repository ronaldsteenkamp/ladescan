import { describe, expect, it } from 'vitest';
import { middenDeel, scherpte } from './scherpeFoto';

describe('scherpe foto', () => {
  it('neemt het midden met de verhouding van de video', () => {
    expect(middenDeel(3000, 4000, 1440, 1920)).toEqual({ x: 0, y: 0, b: 3000, h: 4000 });
    expect(middenDeel(2250, 4000, 1440, 1920)).toEqual({ x: 0, y: 500, b: 2250, h: 3000 });
  });
  it('een gedraaide foto is niet bruikbaar', () => {
    expect(middenDeel(4000, 3000, 1440, 1920)).toBeUndefined();
    expect(middenDeel(0, 0, 1440, 1920)).toBeUndefined();
  });
  it('een harde rand is scherper dan een verloop', () => {
    const rij = (px: number[]) => {
      const d = new Uint8ClampedArray(px.length * 4 * 4);
      for (let y = 0; y < 4; y++) px.forEach((v, x) => d.set([v, v, v, 255], (y * px.length + x) * 4));
      return scherpte(d, px.length, 4);
    };
    expect(rij([0, 0, 0, 200, 200, 200])).toBeGreaterThan(rij([0, 40, 80, 120, 160, 200]));
  });
});
