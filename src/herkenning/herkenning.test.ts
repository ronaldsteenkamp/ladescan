import { describe, expect, it } from 'vitest';
import type { Gs1Data } from '../lib/gs1';
import { gtin14 } from '../test/fixtures';
import { schatVerschuiving, type GrijsBeeld } from './beweging';
import { ontleedKolom, zoekDoosjes } from './doosjes';
import { KolomVolger } from './volger';

const A = gtin14('0871000000001');
const code = (serial?: string, gtin = A): Gs1Data => ({
  type: serial ? 'gs1' : 'ean',
  gtin,
  serial,
  ais: {},
  warnings: [],
  raw: `${gtin}${serial ?? ''}`,
});

/** vaste "ruis" met structuur, zodat een verschoven uitsnede te vergelijken is */
function tafereel(dx: number, dy: number, b = 120, h = 160): GrijsBeeld {
  const px = new Uint8Array(b * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < b; x++) {
      const X = x + dx + 500,
        Y = y + dy + 500;
      px[y * b + x] = 128 + 60 * Math.sin(X / 7) * Math.cos(Y / 11) + 50 * Math.sin(Y / 5 + Math.sin(Y / 31) * 3) + 15 * Math.sin(X / 3.1);
    }
  return { b, h, px };
}

describe('beweging', () => {
  it.each([
    [0, 0],
    [0, 9],
    [0, -14],
    [6, 3],
  ])('herkent een verschuiving van %i, %i', (dx, dy) => {
    // het tafereel schuift omhoog als de camera omlaag gaat
    const m = schatVerschuiving(tafereel(0, 0), tafereel(dx, dy));
    expect(m.dx).toBeCloseTo(-dx, 0);
    expect(m.dy).toBeCloseTo(-dy, 0);
  });
  it('ziet geen beweging in een egaal beeld', () => {
    const egaal = { b: 100, h: 100, px: new Uint8Array(10_000).fill(90) };
    expect(schatVerschuiving(egaal, egaal)).toEqual({ dx: 0, dy: 0, zeker: 0 });
  });
});

/** grijze lade (100 × 200) met kleurbeeld erbij; `streep` zet rijen y0..y1 op een kleur */
function lade() {
  const b = 100,
    h = 200;
  const rgba = new Uint8ClampedArray(b * h * 4);
  const streep = (y0: number, y1: number, k: number[], x0 = 0, x1 = b) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) rgba.set([...k, 255], (y * b + x) * 4);
  };
  streep(0, h, [90, 88, 84]);
  /** bedrukt doosje: licht, met een paar regels "tekst" */
  const doos = (y0: number, y1: number) => {
    streep(y0, y1, [240, 238, 230], 5, 95);
    for (let y = y0 + 6; y < y1 - 6; y += 8) for (let x = 15; x < 80; x += 6) streep(y, y + 2, [40, 50, 60], x, x + 3);
  };
  const beeld = () => {
    const px = new Uint8Array(b * h);
    for (let i = 0; i < px.length; i++) px[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;
    return ontleedKolom({ b, h, px }, 10, 90, rgba);
  };
  return { streep, doos, beeld };
}

describe('doosjes zoeken', () => {
  it('vindt bedrukte doosjes tussen rechte randen, en niets in een egaal beeld', () => {
    const l = lade();
    l.doos(20, 60);
    expect(l.beeld().doosjes).toEqual([expect.objectContaining({ x: 10, b: 80, h: 40 })]);
    expect(zoekDoosjes({ b: 100, h: 120, px: new Uint8Array(12_000).fill(60) }, 10, 90)).toEqual([]);
  });
  it('een egaal stuk tussen randen is lege lade, geen doosje', () => {
    const l = lade();
    l.streep(20, 60, [200, 198, 190]);
    expect(l.beeld().doosjes).toEqual([]);
  });
  it('een gekleurd elastiekje dwars over een doosje maakt er geen twee van', () => {
    const l = lade();
    l.doos(20, 100);
    l.streep(56, 62, [200, 60, 40], 5, 95);
    expect(l.beeld().doosjes).toEqual([expect.objectContaining({ y: 19, h: 80 })]);
  });
  it('een smalle grijze strook over de hele kolom is een schotje; een gekleurde niet', () => {
    const l = lade();
    l.doos(10, 60);
    l.streep(100, 106, [205, 202, 194]);
    l.doos(140, 190);
    const r = l.beeld();
    expect(r.doosjes).toHaveLength(2);
    expect(r.schotjes).toEqual([{ y: 99, h: 6 }]);
    const k = lade();
    k.streep(100, 106, [220, 40, 40]);
    expect(k.beeld().schotjes).toEqual([]);
  });
});

describe('doosjes volgen', () => {
  const op = (serial: string | undefined, x: number, y: number, gtin?: string) => ({
    data: code(serial, gtin),
    midden: { x, y },
    maat: 40,
  });

  it('telt een doosje één keer, ook als het beeld schuift', () => {
    const v = new KolomVolger();
    expect(v.codes([op('S1', 100, 400)], { ...v.offset }, 0)).toHaveLength(1);
    v.beweeg(0, -200);
    expect(v.codes([op('S1', 100, 200), op('S2', 100, 400)], { ...v.offset }, 100)).toHaveLength(1);
    expect(v.dozen.map((d) => Math.round(d.plek.y))).toEqual([400, 600]);
  });
  it('zet een fout in de beweging recht met een bekende code', () => {
    const v = new KolomVolger();
    v.codes([op('S1', 100, 400)], { ...v.offset }, 0);
    v.beweeg(0, -150); // in werkelijkheid 200
    v.codes([op('S1', 100, 200), op('S2', 100, 400)], { ...v.offset }, 100);
    expect(v.dozen[1].plek.y).toBeCloseTo(600);
    expect(v.offset.y).toBeCloseTo(200);
  });
  it('onthoudt waar de code in het beeld echt stond, ook als de plek in de kolom afwijkt', () => {
    const v = new KolomVolger();
    v.codes([op('S1', 100, 300)], { ...v.offset }, 0);
    v.codes([op('S2', 100, 500)], { ...v.offset }, 100); // na een ongeziene beweging
    v.codes([op('S1', 100, 200), op('S2', 100, 540)], { ...v.offset }, 200);
    expect(v.dozen.map((d) => d.beeld)).toEqual([
      { x: 100, y: 200 },
      { x: 100, y: 540 },
    ]);
  });
  it('streepjescode naast de DataMatrix van hetzelfde doosje is geen tweede doosje', () => {
    const v = new KolomVolger();
    v.codes([op(undefined, 160, 400), op('S1', 100, 400)], { ...v.offset }, 0);
    v.codes([op(undefined, 160, 400), op('S1', 100, 400)], { ...v.offset }, 100);
    expect(v.dozen).toHaveLength(1);
    expect(v.dozen[0].soort).toBe('code');
  });
  it('een doosje zonder code verschijnt na een paar beelden, maar telt pas na een tik', () => {
    const v = new KolomVolger();
    const k = { x: 0, y: 100, b: 300, h: 80 };
    v.rechthoeken([k], v.offset, 0);
    expect(v.zichtbaar()).toHaveLength(0);
    for (let i = 1; i < 8; i++) v.rechthoeken([k], v.offset, i * 100);
    expect(v.zichtbaar()).toHaveLength(1);
    expect(v.dozen[0].telt).toBe(false);
    v.tik(v.dozen[0].id, 800);
    expect(v.dozen[0]).toMatchObject({ telt: true, status: 'vol' });
    // daarna alsnog de code gelezen: hetzelfde doosje
    v.codes([op('S1', 150, 140)], v.offset, 900);
    expect(v.dozen).toHaveLength(1);
    expect(v.dozen[0]).toMatchObject({ soort: 'code', status: 'vol', handmatig: true });
  });
  it('een doosje met code telt meteen als vol; een streepjescode na twee keer lezen', () => {
    const v = new KolomVolger();
    v.codes([op('S1', 100, 100), op(undefined, 100, 2000)], v.offset, 0);
    expect(v.dozen.map((d) => [d.soort, d.telt, d.status])).toEqual([
      ['code', true, 'vol'],
      ['ean', false, 'vol'],
    ]);
    v.codes([op(undefined, 100, 2000)], v.offset, 100);
    expect(v.dozen[1].telt).toBe(true);
  });
  it('aangebroken: de code laten zien wijst precies dat doosje aan', () => {
    const v = new KolomVolger();
    v.codes([op('S1', 100, 100), op('S2', 100, 400)], v.offset, 0);
    const uit = v.markeerAangebroken(code('S2'), 10);
    expect(uit.soort).toBe('gemarkeerd');
    expect(v.dozen.map((d) => d.status)).toEqual(['vol', 'aangebroken']);
    expect(v.markeerAangebroken(code('S2'), 20).soort).toBe('al');
    v.ongedaan(uit.doos.id, false);
    expect(v.dozen[1].status).toBe('vol');
  });
  it('aangebroken: een doosje dat bij het filmen niet gezien is, komt erbij en vervangt een aangetikt doosje zonder code', () => {
    const v = new KolomVolger();
    v.codes([op('S1', 100, 100)], v.offset, 0);
    const uit = v.markeerAangebroken(code('S9'), 10);
    expect(uit.soort).toBe('nieuw');
    expect(v.dozen.filter((d) => d.telt)).toHaveLength(2);
    v.ongedaan(uit.doos.id, true);
    expect(v.dozen).toHaveLength(1);
    // aangetikt doosje zonder code van hetzelfde product: dat is dit doosje
    const k = { x: 0, y: 300, b: 300, h: 80 };
    for (let i = 0; i < 6; i++) v.rechthoeken([k], v.offset, 100 + i * 100);
    const los = v.dozen.find((d) => d.soort === 'los')!;
    v.tik(los.id, 800);
    los.gtin = A;
    v.markeerAangebroken(code('S8'), 900);
    expect(v.dozen.filter((d) => d.telt).map((d) => [d.soort, d.status])).toEqual([
      ['code', 'vol'],
      ['code', 'aangebroken'],
    ]);
  });
  it('aangebroken: met alleen een streepjescode telt een vol doosje van dat product als aangebroken', () => {
    const v = new KolomVolger();
    v.codes([op(undefined, 100, 100), op(undefined, 100, 400)], v.offset, 0);
    v.codes([op(undefined, 100, 100), op(undefined, 100, 400)], v.offset, 100);
    v.markeerAangebroken(code(), 200);
    v.markeerAangebroken(code(), 300);
    expect(v.dozen.map((d) => d.status)).toEqual(['aangebroken', 'aangebroken']);
  });
  it('een rechthoek die maar even te zien is, telt niet', () => {
    const v = new KolomVolger();
    v.rechthoeken([{ x: 0, y: 100, b: 300, h: 80 }], v.offset, 0);
    v.rechthoeken([], v.offset, 1000);
    expect(v.dozen).toHaveLength(0);
  });
  it('een rechthoek over een doosje met code is dat doosje', () => {
    const v = new KolomVolger();
    v.codes([op('S1', 150, 140)], v.offset, 0);
    for (let i = 1; i < 8; i++) v.rechthoeken([{ x: 0, y: 100, b: 300, h: 80 }], v.offset, i * 100);
    expect(v.dozen).toHaveLength(1);
    expect(v.dozen[0].kader).toMatchObject({ y: 100 });
  });
  it('schotjes worden vakgrenzen als ze een paar keer op dezelfde plek staan', () => {
    const v = new KolomVolger();
    v.schotjes([{ y: 500, h: 6 }], v.offset, 0, 30);
    expect(v.vakgrenzen()).toEqual([]);
    v.beweeg(0, -100);
    v.schotjes([{ y: 404, h: 6 }], v.offset, 100, 30);
    v.schotjes([{ y: 398, h: 6 }], v.offset, 200, 30);
    expect(v.vakgrenzen()).toHaveLength(1);
    expect(v.vakgrenzen()[0]).toBeCloseTo(503, -1);
    // eenmalig iets: verdwijnt weer
    v.schotjes([{ y: 100, h: 6 }], v.offset, 300, 30);
    v.schotjes([], v.offset, 1000, 30);
    expect(v.schotLijnen).toHaveLength(1);
  });
});
