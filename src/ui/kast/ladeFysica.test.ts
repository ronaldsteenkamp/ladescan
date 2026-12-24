import { describe, expect, it } from 'vitest';
import { glij, lijn, metRek, sluitNaLoslaten } from './ladeFysica';
import { LADE } from './ladeWaarden';

describe('glij', () => {
  it('begint op plek en snelheid, en eindigt precies op het doel, stil en zonder uitloop', () => {
    const g = glij(0, 1, 1.4, 640);
    expect(g.pos(0)).toBe(0);
    expect(g.snelheid(0)).toBeCloseTo(1.4, 9);
    expect(g.pos(640)).toBe(1);
    expect(g.snelheid(640)).toBeCloseTo(0, 9);
    for (let t = 0; t <= 640; t += 5) expect(g.pos(t)).toBeLessThanOrEqual(1);
    expect(g.snelheid(200)).toBeCloseTo((g.pos(200.01) - g.pos(199.99)) / 0.00002, 3);
  });
  it('omkeren halverwege: plek en snelheid lopen door', () => {
    const heen = glij(0, 1, 1.4, 640);
    for (const t of [160, 320, 480]) {
      const terug = glij(heen.pos(t), 0, heen.snelheid(t), 400);
      expect(terug.pos(0)).toBeCloseTo(heen.pos(t), 9);
      expect(terug.snelheid(0)).toBeCloseTo(heen.snelheid(t), 9);
      expect(terug.pos(400)).toBe(0);
    }
  });
});

it('lijn: vanaf halverwege duurt de crossfade ook half zo lang', () => {
  const l = lijn(0.5, 0, 150);
  expect(l.duur).toBe(75);
  expect(l.pos(0)).toBe(0.5);
  expect(l.pos(75)).toBe(0);
});

it('metRek: binnen de grenzen exact, daarbuiten steeds stugger', () => {
  expect(metRek(200, 500)).toBe(200);
  expect(metRek(-20, 500)).toBeGreaterThan(-20);
  expect(metRek(-10_000, 500)).toBeGreaterThan(-LADE.rek);
  expect(metRek(501, 500)).toBeLessThan(501);
});

it('loslaten: de snelheid beslist, anders de plek', () => {
  expect(sluitNaLoslaten(20, 1, 1, 600)).toBe(true);
  expect(sluitNaLoslaten(400, -1, 1, 600)).toBe(false);
  expect(sluitNaLoslaten(60, 0, 1, 600)).toBe(false);
  expect(sluitNaLoslaten(300, 0, 1, 600)).toBe(true);
  expect(sluitNaLoslaten(0, 0, 0.3, 600)).toBe(true);
});
