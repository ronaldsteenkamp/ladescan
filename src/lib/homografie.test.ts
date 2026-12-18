import { describe, expect, it } from 'vitest';
import { geschatteVerhouding, homografie, pasToe, scherpte, warp } from './homografie';

describe('homografie', () => {
  it('beeldt de vier hoeken exact af', () => {
    const van = [
      { x: 10, y: 20 },
      { x: 200, y: 5 },
      { x: 220, y: 180 },
      { x: 0, y: 160 },
    ];
    const naar = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
      { x: 0, y: 80 },
    ];
    const h = homografie(van, naar);
    for (let i = 0; i < 4; i++) {
      const p = pasToe(h, van[i]);
      expect(p.x).toBeCloseTo(naar[i].x, 6);
      expect(p.y).toBeCloseTo(naar[i].y, 6);
    }
  });
  it('drie punten op één lijn geeft een fout', () => {
    const p = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ];
    expect(() => homografie(p, p)).toThrow();
  });
  it('warp van een rechthoek is een uitsnede', () => {
    const w = 4,
      h = 4;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) data[i * 4] = i * 10;
    const uit = warp(
      { data, width: w, height: h },
      [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 4 },
        { x: 0, y: 4 },
      ],
      4,
      4,
    );
    expect(uit[0]).toBe(0);
    expect(uit[(1 * 4 + 2) * 4]).toBe(60);
  });
  it('scherpte: rand scherper dan vlak', () => {
    const vlak = new Array(100).fill(128);
    const rand = Array.from({ length: 100 }, (_, i) => (i % 10 < 5 ? 0 : 255));
    expect(scherpte(rand, 10, 10)).toBeGreaterThan(scherpte(vlak, 10, 10));
  });
  it('verhouding', () => {
    expect(
      geschatteVerhouding([
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        { x: 200, y: 100 },
        { x: 0, y: 100 },
      ]),
    ).toBeCloseTo(2);
  });
});
