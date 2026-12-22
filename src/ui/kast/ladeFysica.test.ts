import { describe, expect, it } from 'vitest';
import { ladeTransform, lijn, metRek, sluitNaLoslaten, veer } from './ladeFysica';
import { LADE } from './ladeWaarden';

const m = { dx: -40, dy: -300, schaal: 0.22, hoogte: 600 };

describe('veer', () => {
  for (const [naam, w] of [
    ['open', LADE.veerOpen],
    ['dicht', LADE.veerDicht],
    ['kritisch', { stijfheid: 100, demping: 20, massa: 1 }],
    ['zwaar gedempt', { stijfheid: 200, demping: 40, massa: 1 }],
  ] as const) {
    it(`${naam}: begint met de meegegeven plek en snelheid en eindigt in rust`, () => {
      const v = veer(0.3, 1, 2.5, w, 0.001);
      expect(v.pos(0)).toBeCloseTo(0.3, 9);
      expect(v.snelheid(0)).toBeCloseTo(2.5, 9);
      expect(v.duur).toBeLessThan(1500);
      expect(Math.abs(v.pos(v.duur) - 1)).toBeLessThanOrEqual(0.001);
      // de snelheid is echt de afgeleide van de plek
      expect(v.snelheid(120)).toBeCloseTo((v.pos(120.01) - v.pos(119.99)) / 0.00002, 3);
    });
  }

  it('de lade stuitert niet: hooguit een heel kleine uitloop', () => {
    for (const w of [LADE.veerOpen, LADE.veerDicht]) {
      const v = veer(0, 1, 0, w, 0.001);
      const top = Math.max(...Array.from({ length: 150 }, (_, i) => v.pos(i * 10)));
      expect(top).toBeLessThan(1.01);
    }
  });

  it('omkeren halverwege: plek en snelheid lopen door', () => {
    const heen = veer(0, 1, 0, LADE.veerOpen, 0.001);
    const terug = veer(heen.pos(90), 0, heen.snelheid(90), LADE.veerDicht, 0.001);
    expect(terug.pos(0)).toBeCloseTo(heen.pos(90), 9);
    expect(terug.snelheid(0)).toBeCloseTo(heen.snelheid(90), 9);
  });
});

it('lijn: vanaf halverwege duurt de crossfade ook half zo lang', () => {
  const l = lijn(0.5, 0, 150);
  expect(l.duur).toBe(75);
  expect(l.pos(0)).toBe(0.5);
  expect(l.pos(75)).toBe(0);
});

describe('ladeTransform', () => {
  it('begint op het front in de kast en eindigt precies plat', () => {
    expect(ladeTransform(0, 0, m)).toBe('translate(-40px, -300px) scale(0.22) rotateX(84deg) scaleY(1) scaleZ(1)');
    expect(ladeTransform(1, 0, m)).toBe('translate(0px, 0px) scale(1) rotateX(0deg) scaleY(1) scaleZ(1)');
    // helemaal open zijn het pad om te openen en dat om te sluiten gelijk
    expect(ladeTransform(1, 0, m, 1)).toBe(ladeTransform(1, 0, m));
  });

  it('een open lade volgt de vinger 1:1', () => {
    expect(ladeTransform(1, 123, m)).toBe('translate(0px, 123px) scale(1) rotateX(0deg) scaleY(1) scaleZ(1)');
  });

  it('sluiten: eerst helemaal plat, dan pas de kast in', () => {
    const stand = (p: number) =>
      ladeTransform(p, 0, m, 1)
        .match(/-?[\d.]+/g)!
        .map(Number);
    expect(LADE.platBij).toBeGreaterThanOrEqual(LADE.uittrekkenTot);
    const plat = stand(LADE.platBij);
    // het front staat recht: geen hoek achterover meer
    expect(plat[3]).toBe(90);
    expect(LADE.hoekDicht).toBe(90);
    expect(plat[4]).toBeLessThan(0.02);
    // tot hier staat hij nog helemaal uitgetrokken; daarna verandert alleen de plek en de schaal
    expect(plat[2]).toBeCloseTo(m.schaal * LADE.schaalUittrekken, 3);
    for (let p = 0; p < LADE.platBij; p += 0.05) expect(stand(p).slice(3)).toEqual(plat.slice(3));
  });

  it('valt tussen uittrekken en kantelen niet stil', () => {
    const stand = (p: number) =>
      ladeTransform(p, 0, m)
        .match(/-?[\d.]+/g)!
        .map(Number);
    for (let p = 0; p < 0.99; p += 0.02) {
      const [a, b] = [stand(p), stand(p + 0.02)];
      expect(b[2]).toBeGreaterThan(a[2]);
      expect(b[3]).toBeLessThan(a[3]);
    }
  });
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
