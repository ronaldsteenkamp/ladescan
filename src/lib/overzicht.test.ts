import { describe, expect, it } from 'vitest';
import { analyseer, maakProducten } from './csv';
import { doosjesCsv, maakOverzicht, pharmacomInvoer, productenCsv, overzichtCsv, verwerktStand } from './overzicht';
import type { ProductInfo } from './products';
import type { Doos, Vak } from './types';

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
const P = new Map<string, ProductInfo>([
  ['A1', prod({ gtin: 'A1', naam: 'Omeprazol 20mg 30 caps', zi: '11111111', rvg: '123', verpakking: 30 })],
  ['A2', prod({ gtin: 'A2', naam: 'Omeprazol 20mg 30 caps', zi: '11111111', rvg: '123', verpakking: 30 })],
  ['B', prod({ gtin: 'B', naam: 'Paracetamol; 500 mg', zi: '22222222' })],
  ['X', prod({ gtin: 'X', naam: 'Onbekend (GTIN X)', onbekend: true })],
]);
const V: Vak[] = [
  { id: 'v1', tellingId: 't', naam: 'Lade A – vak 1', volgorde: 1, gemaakt: 0 },
  { id: 'v2', tellingId: 't', naam: 'Lade A – vak 2', volgorde: 2, gemaakt: 0 },
];

describe('overzicht per ZI', () => {
  const dozen = [
    doos({ gtin: 'A1', expiry: '2027-05-31' }),
    doos({ gtin: 'A2', vakId: 'v2', expiry: '2026-12-31' }),
    doos({ gtin: 'A1', status: 'aangebroken', telStatus: 'geteld', aantal: 12 }),
    doos({ gtin: 'A1', status: 'aangebroken', telStatus: 'wachtrij' }),
    doos({ gtin: 'B', status: 'onbekend' }),
    doos({ gtin: 'X' }),
    doos({ soort: 'zonder_code', gelezen: { naam: 'Ibuprofen', rvg: '999' } }),
  ];
  const r = maakOverzicht(dozen, P, V);
  const ome = r.find((x) => x.zi === '11111111')!;

  it('voegt GTINs met hetzelfde ZI samen', () => {
    expect(ome.gtins.sort()).toEqual(['A1', 'A2']);
    expect(ome.vakken).toEqual(['Lade A – vak 1', 'Lade A – vak 2']);
  });
  it('rekent vol, aangebroken en totaal in stuks', () => {
    expect(ome).toMatchObject({ vol: 2, aangebroken: 2, stuksAangebroken: 12, totaal: 72, vroegsteVervaldatum: '2026-12-31' });
    expect(ome.open.teTellen).toBe(1);
  });
  it('markeert open punten', () => {
    const b = r.find((x) => x.zi === '22222222')!;
    expect(b.open).toMatchObject({ onbekend: 1 });
    expect(b.aantalOpen).toBe(1);
    expect(b.totaal).toBeUndefined();
    expect(r.find((x) => x.sleutel === 'gtin:X')!.open.geenZi).toBe(true);
    const ibu = r.find((x) => x.naam === 'Ibuprofen')!;
    expect(ibu).toMatchObject({ rvg: '999' });
    expect(ibu.open.zonderCode).toBe(1);
  });
  it('verwerkt-vinkje ziet latere wijzigingen', () => {
    const stand = verwerktStand(ome);
    expect(maakOverzicht(dozen, P, V, { [ome.sleutel]: stand }).find((x) => x.zi === '11111111')!.gewijzigd).toBe(false);
    const meer = [...dozen, doos({ gtin: 'A1' })];
    expect(maakOverzicht(meer, P, V, { [ome.sleutel]: stand }).find((x) => x.zi === '11111111')!.gewijzigd).toBe(true);
  });
  it('losse stuks van een volle verpakking of meer worden omgerekend', () => {
    expect(pharmacomInvoer(2, 40, 30)).toEqual({ verp: 3, los: 10 });
    expect(pharmacomInvoer(0, 60, 30)).toEqual({ verp: 2, los: 0 });
    expect(pharmacomInvoer(1, 29, 30)).toEqual({ verp: 1, los: 29 });
    expect(pharmacomInvoer(1, 40)).toEqual({ verp: 1, los: 40 });
    const twee = maakOverzicht(
      [
        doos({ gtin: 'A1', status: 'aangebroken', telStatus: 'geteld', aantal: 20 }),
        doos({ gtin: 'A1', status: 'aangebroken', telStatus: 'geteld', aantal: 20 }),
      ],
      P,
      V,
    )[0];
    expect(twee).toMatchObject({ vol: 0, stuksAangebroken: 40, invoerVerp: 1, invoerLos: 10, totaal: 40 });
  });
  it('CSV met scheidingsteken en aanhalingstekens', () => {
    const csv = overzichtCsv(r, ['zi', 'naam', 'vol', 'stuks_aangebroken'], ';');
    expect(csv.split('\r\n')[0]).toBe('ZI-nummer;Naam;Geteld volle verpakkingen;Geteld losse stuks');
    expect(csv).toContain('22222222;"Paracetamol; 500 mg";1;0');
    expect(csv).toContain('11111111;Omeprazol 20mg 30 caps;2;12');
    const detail = doosjesCsv(dozen, P, V, ',');
    expect(detail.split('\r\n')).toHaveLength(dozen.length + 2);
  });
});

describe('producttabel exporteren', () => {
  it('komt bij het importeren precies zo weer terug', () => {
    const a = {
      gtin: '08712345678906',
      naam: 'Testamol "forte"; 500 mg',
      zi: '12345678',
      rvg: '123',
      hpk: '11',
      prk: '22',
      verpakking: 30,
      eenheid: 'stuks' as const,
      uitHandel: '2027-01-31',
    };
    const b = { gtin: '04012345678901', naam: 'Drankje', verpakking: 200, eenheid: 'ml' as const };
    const csv = productenCsv([prod(a), prod(b), prod({ gtin: '1', naam: 'Onbekend', onbekend: true })], ';');
    const an = analyseer(csv);
    const r = maakProducten(an, an.koppeling);
    expect(r.overgeslagen).toEqual([]);
    expect(r.producten).toEqual([b, a]);
  });
});
