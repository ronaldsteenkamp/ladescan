import { describe, expect, it } from 'vitest';
import type { Gs1Data } from '../lib/gs1';
import { gtin14 } from '../test/fixtures';
import { KolomVolger } from './volger';

const code = (serial: string): Gs1Data => ({ type: 'gs1', gtin: gtin14('0871000000001'), serial, ais: {}, warnings: [], raw: serial });
const HOOGTE = 1000;

/** Filmt een kolom met een doosje om de 300 pixels. `route`: cameraplekken; `meet`: wat de bewegingsmeting ervan maakt. */
function film(aantal: number, route: number[], meet: (echt: number, i: number) => number): KolomVolger {
  const v = new KolomVolger();
  let cam = route[0];
  route.forEach((y, i) => {
    if (i) v.beweeg(0, -meet(y - cam, i), 1, HOOGTE);
    cam = y;
    const zichtbaar = Array.from({ length: aantal }, (_, n) => n).filter((n) => n * 300 - y > 0 && n * 300 - y < HOOGTE);
    v.codes(
      zichtbaar.map((n) => ({ data: code(`S${n}`), midden: { x: 200, y: n * 300 - y }, maat: 40 })),
      { ...v.offset },
      i * 200,
    );
  });
  return v;
}
const volgorde = (v: KolomVolger) => [...v.dozen].sort((a, b) => a.plek.y - b.plek.y).map((d) => d.sleutel!.split('S')[1]);
const stappen = (van: number, tot: number, stap: number) =>
  Array.from({ length: Math.floor(Math.abs(tot - van) / stap) + 1 }, (_, i) => van + Math.sign(tot - van) * i * stap);

describe('ruimtelijke kaart', () => {
  it('beweging kwijt bij een sprong: na teruglopen klopt de volgorde en de afstand weer', () => {
    // van doosje 0 ineens naar het einde (de meting ziet bijna niets), en dan rustig terug
    const v = film(12, [-100, ...stappen(2500, -100, 130)], (echt, i) => (i === 1 ? 40 : echt));
    v.plaats();
    expect(volgorde(v)).toEqual(Array.from({ length: 12 }, (_, i) => String(i)));
    const y = [...v.dozen].map((d) => d.plek.y).sort((a, b) => a - b);
    for (let i = 1; i < y.length; i++) expect(Math.abs(y[i] - y[i - 1] - 300)).toBeLessThan(15);
  });
  it('een meting die steeds te weinig beweging ziet, wordt rechtgezet', () => {
    const v = film(20, stappen(-100, 5100, 120), (echt) => echt * 0.7);
    v.plaats();
    const op = [...v.dozen].sort((a, b) => a.plek.y - b.plek.y);
    expect(volgorde(v)).toEqual(Array.from({ length: 20 }, (_, i) => String(i)));
    expect(op[19].plek.y - op[0].plek.y).toBeGreaterThan(19 * 300 * 0.97);
  });
  it('lang filmen blijft snel, en nog een keer uitrekenen verandert niets', () => {
    const heen = stappen(-100, 5100, 20);
    const v = film(20, [...heen, ...[...heen].reverse()], (echt) => echt);
    const t = performance.now();
    v.plaats();
    expect(performance.now() - t).toBeLessThan(3000);
    const voor = v.dozen.map((d) => Math.round(d.plek.y));
    v.plaats();
    expect(v.dozen.map((d) => Math.round(d.plek.y))).toEqual(voor);
    expect(volgorde(v)).toEqual(Array.from({ length: 20 }, (_, i) => String(i)));
  });
  it('een doosje dat alleen is opgepakt, krijgt geen verzonnen plek', () => {
    const v = film(3, [-100], () => 0);
    v.plaats();
    expect(v.markeerAangebroken(code('X'), 1).doos.zonderPlek).toBe(true);
    expect(v.markeerAangebroken(code('S1'), 2).doos.zonderPlek).toBeFalsy();
  });
});
