import { describe, expect, it } from 'vitest';
import type { VakStand } from './kast';
import type { ProductInfo } from './products';
import type { Doos, InventarisRegel } from './types';
import { artikelenInVak, huidigeInstelling, wensenInVak, zekerIntnr } from './wensartikel';
import type { Wens } from './wensen';

const product = (gtin: string, zi?: string, naam = `Testamol ${gtin}`): ProductInfo => ({
  gtin,
  zi,
  naam,
  onbekend: false,
  handmatig: false,
});
const producten = new Map(
  [product('1', '90000011'), product('2', '90000011'), product('3', '90000028'), product('4'), { ...product('5'), onbekend: true }].map(
    (p) => [p.gtin, p],
  ),
);
const vak = (gtins: string[], dozen: [string | undefined, Doos['status']][] = []) =>
  ({ vak: { gtins }, dozen: dozen.map(([gtin, status]) => ({ gtin, status })) }) as unknown as VakStand;
const wens = (w: Partial<Wens>): Wens => ({ id: 'w1', minimum: 2, wijze: 'A', hoeveelheid: 5, gemaakt: 1, gewijzigd: 1, ...w });

describe('artikelen in een vak', () => {
  it('telt per artikel; twee GTIN’s met hetzelfde ZI-nummer zijn één artikel', () => {
    const s = vak(
      ['1', '3'],
      [
        ['1', 'vol'],
        ['2', 'aangebroken'],
        ['3', 'onbekend'],
        [undefined, 'vol'],
      ],
    );
    expect(artikelenInVak(s, producten)).toEqual({
      artikelen: [
        { gtin: '1', zi: '90000011', naam: 'Testamol 1', vol: 1, aangebroken: 1 },
        { gtin: '3', zi: '90000028', naam: 'Testamol 3', vol: 1, aangebroken: 0 },
      ],
      onbekend: [],
    });
  });
  it('ook een leeg vak dat zijn product kent; een onbekende GTIN is geen artikel', () => {
    expect(artikelenInVak(vak(['4', '5', '6']), producten)).toEqual({
      artikelen: [{ gtin: '4', naam: 'Testamol 4', vol: 0, aangebroken: 0 }],
      onbekend: ['5', '6'],
    });
    expect(artikelenInVak(vak([]), producten)).toEqual({ artikelen: [], onbekend: [] });
  });
  it('geeft de geldende wensen, elk één keer; van een ander merk niet', () => {
    const w = wens({ zi: '90000011' });
    expect(wensenInVak(vak(['1', '2', '3']), producten, [w, wens({ id: 'w2', zi: '90000028', ingetrokken: 3 })])).toEqual([w]);
    expect(wensenInVak(vak(['3']), producten, [w])).toEqual([]);
  });
});

describe('hoe het nu in Pharmacom staat', () => {
  const regel = (r: Partial<InventarisRegel>) => ({ intnr: 'T0001', lokatie: 'LK', minVoorraad: 1, ...r }) as InventarisRegel;
  it('intern nummer alleen als er precies één bij het ZI-nummer hoort', () => {
    const m = new Map([
      ['T0001', '90000011'],
      ['T0002', '90000028'],
      ['T0003', '90000028'],
    ]);
    expect(zekerIntnr('90000011', m)).toBe('T0001');
    expect(zekerIntnr('90000028', m)).toBeUndefined();
    expect(zekerIntnr('90000099', m)).toBeUndefined();
    expect(zekerIntnr(undefined, m)).toBeUndefined();
  });
  it('leest minimum en bestelwijze; onbekend als lokaties elkaar tegenspreken', () => {
    const a = regel({ bestelwijze: 'H', bestelhoeveelheid: 2 });
    expect(huidigeInstelling('T0001', [a, { ...a, lokatie: 'OW' }])).toEqual({ minimum: 1, wijze: 'H', hoeveelheid: 2 });
    expect(huidigeInstelling('T0001', [a, { ...a, lokatie: 'OW', minVoorraad: 3 }])).toBeUndefined();
    expect(huidigeInstelling('T0009', [a])).toBeUndefined();
    expect(huidigeInstelling(undefined, [a])).toBeUndefined();
  });
});
