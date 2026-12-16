import { describe, expect, it } from 'vitest';
import { maakOverzicht, overzichtCsv, type ProductRegel } from './overzicht';
import type { ProductInfo } from './products';
import type { Doos, InventarisRegel, Vak } from './types';
import { heeftVerschil, koppel, metStand, rvgSleutel, vergelijk, verschilTekst, voorgesteldeLokaties } from './voorraadvergelijking';

let n = 0;
const doos = (p: Partial<Doos>): Doos => ({
  id: `d${++n}`,
  tellingId: 't',
  vakId: 'v1',
  soort: 'gs1',
  status: 'vol',
  telStatus: 'niet_nodig',
  gescand: n,
  ...p,
});
const prod = (p: Partial<ProductInfo>): ProductInfo => ({ gtin: '0', naam: '', onbekend: false, handmatig: false, ...p });
const V: Vak[] = [{ id: 'v1', tellingId: 't', naam: 'Lade A', volgorde: 1, gemaakt: 0 }];
const inv = (p: Partial<InventarisRegel>): InventarisRegel => ({
  lokatie: 'LK',
  intnr: 'X0000',
  naam: '',
  vol: 0,
  los: 0,
  opRecept: 0,
  minVoorraad: 0,
  ...p,
});

// Verzonnen producten
const P = new Map<string, ProductInfo>([
  ['A', prod({ gtin: 'A', naam: 'Testamol 500 mg 50 tabletten', zi: '90000011', rvg: '99001', verpakking: 50 })],
  ['B', prod({ gtin: 'B', naam: 'Fictivastatine 20 mg 30 tabletten', zi: '90000028', rvg: 'RVG 099002', verpakking: 30 })],
  ['C', prod({ gtin: 'C', naam: 'PROEFSIROOP DRANK 5MG/ML FLACON 100ML', zi: '90000042', verpakking: 100 })],
  ['D', prod({ gtin: 'D', naam: 'Nergensol 5 mg', zi: '90000099', rvg: '99007' })],
]);

function regels(dozen: Doos[]): ProductRegel[] {
  return maakOverzicht(dozen, P, V);
}
const zi = (r: ProductRegel[], z: string) => r.find((x) => x.zi === z)!.sleutel;

describe('RVG-sleutel', () => {
  it('eerste getal zonder voorloopnullen; EU-nummers en leeg tellen niet', () => {
    expect(rvgSleutel('RVG 012345//67')).toBe('12345');
    expect(rvgSleutel('99002')).toBe('99002');
    expect(rvgSleutel('EU/1/99/003')).toBeUndefined();
    expect(rvgSleutel(undefined)).toBeUndefined();
    expect(rvgSleutel('000')).toBeUndefined();
  });
});

describe('koppelen van Pharmacom-artikelen aan de telling', () => {
  const r = regels([doos({ gtin: 'A' }), doos({ gtin: 'B' }), doos({ gtin: 'C' }), doos({ gtin: 'D' })]);

  it('1. intern nummer → ZI via het assortiment', () => {
    const k = koppel(r, [inv({ intnr: 'T0001', naam: 'iets anders' })], new Map([['T0001', '90000011']]));
    expect(k.get('T0001')).toEqual({ sleutel: zi(r, '90000011'), koppeling: 'intnr' });
  });

  it('2. kontrolenummer als RVG + zelfde verpakking (voorloopnullen en "RVG" genegeerd)', () => {
    const k = koppel(r, [inv({ intnr: 'T0002', kontr: '99002', verpakking: 30 })], new Map());
    expect(k.get('T0002')).toEqual({ sleutel: zi(r, '90000028'), koppeling: 'rvg' });
    // andere verpakking: geen koppeling
    expect(koppel(r, [inv({ intnr: 'T0002', kontr: '99002', verpakking: 90 })], new Map()).has('T0002')).toBe(false);
  });

  it('verpakking onbekend aan de kant van de telling telt als passend', () => {
    const k = koppel(r, [inv({ intnr: 'T0007', kontr: '99007', verpakking: 20 })], new Map());
    expect(k.get('T0007')?.koppeling).toBe('rvg');
  });

  it('3. exacte naam (hoofdletters en spaties genegeerd) + verpakking', () => {
    const k = koppel(
      r,
      [inv({ intnr: 'T0003', kontr: 'T0003', naam: 'Proefsiroop  drank 5mg/ml flacon 100ml', verpakking: 100 })],
      new Map(),
    );
    expect(k.get('T0003')).toEqual({ sleutel: zi(r, '90000042'), koppeling: 'naam' });
  });

  it('kontrolenummer gelijk aan het interne nummer is geen RVG', () => {
    const r2 = regels([doos({ gtin: 'A' })]);
    const k = koppel(r2, [inv({ intnr: '99001', kontr: '99001', verpakking: 50 })], new Map());
    expect(k.size).toBe(0);
  });

  it('twee passende regels op RVG: niet gokken', () => {
    const P2 = new Map(P);
    P2.set('E', prod({ gtin: 'E', naam: 'Testamol parallel', zi: '90000012', rvg: '99001', verpakking: 50 }));
    const r2 = maakOverzicht([doos({ gtin: 'A' }), doos({ gtin: 'E' })], P2, V);
    expect(koppel(r2, [inv({ intnr: 'T0001', kontr: '99001', verpakking: 50 })], new Map()).size).toBe(0);
  });

  it('bekend ZI dat niet in de telling zit: niet alsnog op RVG koppelen', () => {
    const k = koppel(r, [inv({ intnr: 'T0001', kontr: '99001', verpakking: 50 })], new Map([['T0001', '12345678']]));
    expect(k.size).toBe(0);
  });
});

describe('vergelijken', () => {
  const dozen = [
    doos({ gtin: 'A' }),
    doos({ gtin: 'A' }),
    doos({ gtin: 'A', status: 'aangebroken', telStatus: 'geteld', aantal: 12 }),
    doos({ gtin: 'B' }),
    doos({ gtin: 'C' }),
  ];
  const r = regels(dozen);
  const assortiment = new Map([
    ['T0001', '90000011'],
    ['T0002', '90000028'],
    ['T0003', '90000042'],
  ]);
  const inventaris = [
    inv({ intnr: 'T0001', naam: 'TESTAMOL', verpakking: 50, vol: 2, los: 12 }),
    inv({ intnr: 'T0002', naam: 'FICTIVASTATINE', verpakking: 30, vol: 3, opRecept: 30 }),
    inv({ intnr: 'T0002', lokatie: 'MG', naam: 'FICTIVASTATINE', verpakking: 30, vol: 10 }),
    inv({ intnr: 'T0003', lokatie: 'HV', naam: 'PROEFSIROOP', verpakking: 100, vol: 1 }),
    inv({ intnr: 'T0007', naam: 'NERGENSOL', verpakking: 20, vol: 4 }),
    inv({ intnr: 'T0008', naam: 'LEGEDOOS', verpakking: 10 }),
    inv({ intnr: 'T0009', lokatie: 'KK', naam: 'KOELIMAB', vol: 6 }),
  ];
  const v = vergelijk(r, inventaris, assortiment, ['LK']);

  it('gelijk: geen verschil', () => {
    const s = v.stand.get(zi(r, '90000011'))!;
    expect(s).toMatchObject({ vol: 2, los: 12, verschilVerp: 0, verschilLos: 0, verschilEenheden: 0 });
    expect(heeftVerschil(s)).toBe(false);
    expect(verschilTekst(s)).toBe('gelijk');
    expect(s.artikelen).toEqual([{ intnr: 'T0001', naam: 'TESTAMOL', koppeling: 'intnr' }]);
  });

  it('verschil alleen over de gekozen lokaties; elders en op recept apart', () => {
    const s = v.stand.get(zi(r, '90000028'))!;
    expect(s).toMatchObject({ vol: 3, opRecept: 30, verschilVerp: -2, verschilLos: 0, verschilEenheden: -60 });
    expect(s.elders).toEqual([{ lokatie: 'MG', vol: 10, los: 0 }]);
    expect(verschilTekst(s)).toBe('−2 verp.');
  });

  it('geteld, maar in Pharmacom alleen op een andere lokatie: Pharmacom 0 op de gekozen lokaties', () => {
    const s = v.stand.get(zi(r, '90000042'))!;
    expect(s).toMatchObject({ vol: 0, los: 0, verschilVerp: 1, elders: [{ lokatie: 'HV', vol: 1, los: 0 }] });
  });

  it('in Pharmacom met voorraad op de gekozen lokaties, niet geteld (lege regels en andere lokaties niet)', () => {
    expect(v.nietGeteld).toEqual([
      { intnr: 'T0007', naam: 'NERGENSOL', verpakkingTekst: undefined, lokaties: ['LK'], vol: 4, los: 0, opRecept: 0 },
    ]);
  });

  it('verschil in eenheden wordt weer volle verpakkingen + los, met hetzelfde teken', () => {
    // telling: 1 vol (50 st); Pharmacom: 0 vol + 49 los → +1 eenheid
    const r2 = regels([doos({ gtin: 'A' })]);
    const s = vergelijk(r2, [inv({ intnr: 'T0001', vol: 0, los: 49 })], assortiment, ['LK']).stand.get(r2[0].sleutel)!;
    expect(s).toMatchObject({ verschilVerp: 0, verschilLos: 1, verschilEenheden: 1 });
    // telling: 1 vol; Pharmacom: 2 vol + 10 los → −60 = −1 verp. −10 los
    const s2 = vergelijk(r2, [inv({ intnr: 'T0001', vol: 2, los: 10 })], assortiment, ['LK']).stand.get(r2[0].sleutel)!;
    expect(s2).toMatchObject({ verschilVerp: -1, verschilLos: -10 });
    expect(verschilTekst(s2)).toBe('−1 verp. · −10 los');
  });

  it('zonder verpakkingsgrootte: verschil per kolom', () => {
    const P2 = new Map([['Z', prod({ gtin: 'Z', naam: 'Zonder grootte', zi: '90000055' })]]);
    const r2 = maakOverzicht([doos({ gtin: 'Z' }), doos({ gtin: 'Z' })], P2, V);
    const s = vergelijk(r2, [inv({ intnr: 'Z0001', vol: 3, los: 4 })], new Map([['Z0001', '90000055']]), ['LK']).stand.get(r2[0].sleutel)!;
    expect(s).toMatchObject({ verschilVerp: -1, verschilLos: -4 });
    expect(s.verschilEenheden).toBeUndefined();
  });

  it('niet te koppelen productregels', () => {
    const r2 = regels([doos({ gtin: 'D' })]);
    const nergensol = [inv({ intnr: 'T0007', kontr: '99007', naam: 'NERGENSOL', verpakking: 20, vol: 4 })];
    expect(vergelijk(r2, nergensol, new Map(), ['LK']).nietGevonden).toEqual([]);
    expect(vergelijk(r2, [], new Map(), ['LK']).nietGevonden).toEqual([r2[0].sleutel]);
  });

  it('stand bij de regels en in de export', () => {
    const m = metStand(r, v);
    expect(m.find((x) => x.zi === '90000028')!.pharmacom?.vol).toBe(3);
    expect(metStand(r, undefined)).toBe(r);
    const csv = overzichtCsv(m, ['zi', 'pharmacom', 'pharmacom_los', 'op_recept', 'verschil'], ';');
    expect(csv.split('\r\n')[0]).toBe(
      'ZI-nummer;Pharmacom volle verpakkingen;Pharmacom losse eenheden;Pharmacom op recept;Verschil met Pharmacom',
    );
    expect(csv).toContain('90000028;3;0;30;−2 verp.');
  });
});

describe('voorgestelde lokaties', () => {
  it('lokaties met minstens 10 % van de gekoppelde artikelen, altijd de grootste', () => {
    const l = (lokatie: string, k: number) => Array.from({ length: k }, () => inv({ lokatie }));
    expect(voorgesteldeLokaties([...l('LK', 18), ...l('KK', 1), ...l('HV', 3)])).toEqual(['HV', 'LK']);
    expect(voorgesteldeLokaties([])).toEqual([]);
    expect(voorgesteldeLokaties(l('KK', 1))).toEqual(['KK']);
  });
});
