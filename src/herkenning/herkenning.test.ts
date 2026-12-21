import { describe, expect, it } from 'vitest';
import type { Gs1Data } from '../lib/gs1';
import { gtin14 } from '../test/fixtures';
import { schatVerschuiving, type GrijsBeeld } from './beweging';
import { zoekDoosjes } from './doosjes';
import { CODE_PX, zoekElastiek, type KleurBeeld } from './elastiek';
import { uitsnede } from './uitsnede';
import { KolomVolger, SCORE_AANGEBROKEN, SCORE_VOL } from './volger';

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

describe('doosjes zoeken', () => {
  it('vindt de stukken tussen rechte randen, en niets in een egaal beeld', () => {
    const b = 100,
      h = 120,
      px = new Uint8Array(b * h).fill(60);
    for (let y = 20; y < 50; y++) px.fill(200, y * b, y * b + b);
    expect(zoekDoosjes({ b, h, px }, 10, 90)).toEqual([expect.objectContaining({ x: 10, b: 80, h: 30 })]);
    expect(zoekDoosjes({ b, h, px: new Uint8Array(b * h).fill(60) }, 10, 90)).toEqual([]);
  });
});

/** wit doosje met een zwart-witte code in het midden, en daarna wat `teken` erop zet */
function doos(teken?: (zet: (x: number, y: number, k: number[]) => void) => void): [KleurBeeld, { x: number; y: number }] {
  const b = 112,
    h = 64;
  const rgba = new Uint8ClampedArray(b * h * 4).fill(255);
  const zet = (x: number, y: number, k: number[]) => rgba.set([...k, 255], (y * b + x) * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) zet(x, y, [236, 234, 226]);
  for (let y = -8; y < 8; y++) for (let x = -8; x < 8; x++) if ((x * 7 + y * 13) % 3) zet(56 + x, 32 + y, [20, 20, 20]);
  teken?.(zet);
  return [
    { b, h, rgba },
    { x: 56, y: 32 },
  ];
}

describe('elastiekje', () => {
  const band = (y: number, dik: number, kleur: number[], van = 0, tot = 112) =>
    doos((zet) => {
      for (let x = van; x < tot; x++) for (let k = 0; k < dik; k++) zet(x, y + k + Math.round(x / 40), kleur);
    });
  it('kaal doosje: geen elastiekje', () => expect(zoekElastiek(...doos())).toBeLessThan(SCORE_VOL));
  it('gekleurde, iets scheve band over het doosje', () => {
    expect(zoekElastiek(...band(12, 3, [196, 140, 80]))).toBeGreaterThan(SCORE_AANGEBROKEN);
    expect(zoekElastiek(...band(48, 4, [200, 40, 50]))).toBeGreaterThan(SCORE_AANGEBROKEN);
  });
  it('staande band', () => {
    const d = doos((zet) => {
      for (let y = 0; y < 64; y++) for (let k = 0; k < 3; k++) zet(24 + k, y, [30, 90, 190]);
    });
    expect(zoekElastiek(...d)).toBeGreaterThan(SCORE_AANGEBROKEN);
  });
  const geen = { links: false, rechts: false, boven: false, onder: false };
  it('een band die niet langs de code loopt: twijfel zolang het doosje ernaast onbekend is, daarna telt hij', () => {
    // schuin over de hoek linksonder
    const hoek = doos((zet) => {
      for (let i = 0; i < 40; i++) for (let k = 0; k < 4; k++) if (i + k < 40) zet(i + k, 24 + i, [200, 40, 50]);
    });
    expect(zoekElastiek(...hoek)).toBeGreaterThan(SCORE_AANGEBROKEN);
    // staande band om wat het doosje eronder kan zijn
    const b = 112,
      h = 128;
    const [boven, code] = doos();
    const rgba = new Uint8ClampedArray(b * h * 4);
    rgba.set(boven.rgba);
    for (let y = 64; y < h; y++) {
      rgba.copyWithin(y * b * 4, 0, b * 4);
      for (let k = 0; k < 3; k++) rgba.set([30, 90, 190, 255], (y * b + 24 + k) * 4);
    }
    const score = zoekElastiek({ b, h, rgba }, code, geen);
    expect(score).toBeGreaterThan(SCORE_VOL);
    expect(score).toBeLessThan(SCORE_AANGEBROKEN);
    expect(zoekElastiek({ b, h, rgba }, code, { ...geen, onder: true })).toBeGreaterThan(SCORE_AANGEBROKEN);
  });
  it('een band langs of over de code telt ook zonder bekende buren', () => {
    const [beeld, code] = band(12, 3, [196, 140, 80]);
    expect(zoekElastiek(beeld, code, geen)).toBeGreaterThan(SCORE_AANGEBROKEN);
  });
  it.each([-9, -4, 5, 9])('een staande band vlak langs of over de code (%i px ernaast) telt ook zonder bekende buren', (naast) => {
    // de code staat vlak onder de bovenrand: boven de code is geen band te zien, eronder wel
    const b = 112,
      h = 72;
    const rgba = new Uint8ClampedArray(b * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < b; x++) {
        const inCode = Math.abs(x - 56) < 8 && Math.abs(y - 12) < 8 && (x * 7 + y * 13) % 3;
        const opBand = Math.abs(x - 56 - naast) < 2;
        rgba.set([...(opBand ? [30, 90, 190] : inCode ? [20, 20, 20] : [236, 234, 226]), 255], (y * b + x) * 4);
      }
    expect(zoekElastiek({ b, h, rgba }, { x: 56, y: 12 }, geen)).toBeGreaterThan(SCORE_AANGEBROKEN);
  });
  it('grijze of zwarte streep is een kier tussen doosjes, geen elastiekje', () => {
    expect(zoekElastiek(...band(12, 5, [109, 106, 99]))).toBeLessThan(SCORE_VOL);
    expect(zoekElastiek(...band(12, 3, [15, 15, 15]))).toBeLessThan(SCORE_VOL);
  });
  it('kier met daarnaast de gekleurde rand van het volgende doosje is geen elastiekje', () => {
    const d = doos((zet) => {
      for (let x = 0; x < 112; x++) {
        for (let y = 50; y < 55; y++) zet(x, y, [109, 106, 99]);
        for (let y = 55; y < 57; y++) zet(x, y, [91, 140, 58]);
      }
    });
    expect(zoekElastiek(...d)).toBeLessThan(SCORE_VOL);
  });
  it('kier met gekleurde rand is bij geen enkele stand van de camera een elastiekje', () => {
    const wit = [242, 239, 230],
      kier = [109, 106, 99],
      rand = [91, 140, 58];
    for (let fase = 0; fase < 1; fase += 0.05) {
      for (const schaal of [0.8, 0.92, 1, 1.03, 1.15]) {
        // kier 4,3 en rand 1,5 pixel hoog bij schaal 1: de overgangen vallen midden in een pixel
        const a = 50 + fase,
          b = a + 4.3 * schaal,
          c = b + 1.5 * schaal;
        const d = doos((zet) => {
          for (let y = 48; y < 62; y++) {
            const deel = (van: number, tot: number) => Math.max(0, Math.min(y + 1, tot) - Math.max(y, van));
            const k = deel(a, b),
              r = deel(b, c);
            const kleur = wit.map((w, i) => Math.round(w * (1 - k - r) + kier[i] * k + rand[i] * r)) as [number, number, number];
            for (let x = 0; x < 112; x++) zet(x, y, kleur);
          }
        });
        expect(zoekElastiek(...d), `fase ${fase.toFixed(2)}, schaal ${schaal}`).toBeLessThan(SCORE_VOL);
      }
    }
  });
  it('kort gekleurd streepje (opdruk) telt niet', () =>
    expect(zoekElastiek(...band(12, 3, [200, 40, 50], 10, 10 + CODE_PX))).toBeLessThan(SCORE_VOL));
});

describe('uitsnede rond een code', () => {
  const p = { x: 900, y: 500 };
  it('stopt halverwege de buren', () => {
    expect(
      uitsnede(
        p,
        100,
        [
          { x: 0, y: 300 },
          { x: 10, y: -200 },
        ],
        1280,
        960,
      ),
    ).toEqual({ x0: 500, x1: 1280, y0: 400, y1: 650, compleet: true, grens: { links: false, rechts: false, boven: true, onder: true } });
  });
  it('is niet compleet als het doosje nog maar half in beeld is', () => {
    expect(uitsnede({ x: 900, y: 860 }, 100, [], 1280, 960)?.compleet).toBe(false);
    expect(uitsnede({ x: 900, y: 800 }, 100, [], 1280, 960)?.compleet).toBe(true);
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
  it('buren: alleen de afstand tot doosjes die samen in beeld waren, ook als de beweging kwijt is', () => {
    const v = new KolomVolger();
    v.codes([op('S1', 100, 300), op('S2', 100, 640)], { ...v.offset }, 0);
    // snelle beweging die niet gezien is: S3 lijkt vlak onder S1 te liggen
    v.codes([op('S3', 100, 400)], { ...v.offset }, 100);
    expect(v.buren(v.dozen[0].id)).toEqual([{ x: 0, y: 340 }]);
    expect(v.buren(v.dozen[2].id)).toEqual([]);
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
  it('half in beeld: geen elastiekje gezien zegt dan nog niet dat het doosje vol is', () => {
    const v = new KolomVolger();
    const [d] = v.codes([op('S1', 100, 400)], v.offset, 0);
    for (let i = 0; i < 5; i++) v.elastiek(d.id, 0, false);
    expect(d.status).toBe('twijfel');
    for (let i = 0; i < 3; i++) v.elastiek(d.id, 1, false);
    expect(d.status).toBe('aangebroken');
  });
  it('streepjescode naast de DataMatrix van hetzelfde doosje is geen tweede doosje', () => {
    const v = new KolomVolger();
    v.codes([op(undefined, 160, 400), op('S1', 100, 400)], { ...v.offset }, 0);
    v.codes([op(undefined, 160, 400), op('S1', 100, 400)], { ...v.offset }, 100);
    expect(v.dozen).toHaveLength(1);
    expect(v.dozen[0].soort).toBe('code');
  });
  it('een rechthoek verschijnt pas na een paar beelden en telt pas na een tik', () => {
    const v = new KolomVolger();
    const k = { x: 0, y: 100, b: 300, h: 80 };
    v.rechthoeken([k], v.offset, 0);
    expect(v.zichtbaar()).toHaveLength(0);
    for (let i = 1; i < 6; i++) v.rechthoeken([k], v.offset, i * 100);
    expect(v.zichtbaar()).toHaveLength(1);
    expect(v.dozen.filter((d) => d.telt)).toHaveLength(0);
    v.tik(v.dozen[0].id, 700);
    expect(v.dozen[0]).toMatchObject({ telt: true, status: 'vol' });
    // daarna alsnog de code gelezen: hetzelfde doosje
    v.codes([op('S1', 150, 140)], v.offset, 800);
    expect(v.dozen).toHaveLength(1);
    expect(v.dozen[0]).toMatchObject({ soort: 'code', status: 'vol', handmatig: true });
  });
  it('elastiekje: pas na een paar oordelen, en een tik gaat voor', () => {
    const v = new KolomVolger();
    const [d] = v.codes([op('S1', 100, 400)], v.offset, 0);
    expect(d.status).toBe('twijfel');
    v.elastiek(d.id, 1);
    v.elastiek(d.id, 1);
    expect(d.status).toBe('twijfel');
    v.elastiek(d.id, 1);
    expect(d.status).toBe('aangebroken');
    v.tik(d.id, 0);
    for (let i = 0; i < 9; i++) v.elastiek(d.id, 1);
    expect(d.status).toBe('vol');
  });
});
