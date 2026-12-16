import { describe, expect, it } from 'vitest';
import {
  analyseer,
  hoeveelheid,
  isUitHandel,
  maakProducten,
  normDatum,
  parseCsv,
  raadKoppeling,
  raadScheidingsteken,
  verpakkingUitNaam,
} from './csv';
import { gtin14 } from '../test/fixtures';

describe('G-Standaard-waarden', () => {
  it.each([
    ['100 ST', { n: 100, eenheid: 'stuks' }],
    ['150 ML', { n: 150, eenheid: 'ml' }],
    ['30', { n: 30, eenheid: undefined }],
    ['1.000 ST', { n: 1000, eenheid: 'stuks' }],
    ['', {}],
    ['onbekend', {}],
  ])('hoeveelheid %s', (inv, uit) => {
    expect(hoeveelheid(inv)).toEqual(uit);
  });
  it.each([
    ['31-12-2026', '2026-12-31'],
    ['1/2/2027', '2027-02-01'],
    ['2026-12-31', '2026-12-31'],
    ['20261231', '2026-12-31'],
    ['00000000', undefined],
    ['31-02-2026', undefined],
    ['', undefined],
  ])('datum %s', (inv, uit) => {
    expect(normDatum(inv)).toBe(uit);
  });
  it('uit de handel op of vóór vandaag', () => {
    expect(isUitHandel({ uitHandel: '2026-12-15' }, '2026-12-15')).toBe(true);
    expect(isUitHandel({ uitHandel: '2026-12-31' }, '2026-12-15')).toBe(false);
    expect(isUitHandel({}, '2026-12-15')).toBe(false);
  });
  it('koppelt "Aantal deelverpakkingen" niet als verpakkingsgrootte', () => {
    expect(raadKoppeling(['GTIN', 'Naam', 'Aantal deelverpakkingen', 'Hoeveelheid per deelverpakking'])).toEqual({ gtin: 0, naam: 1 });
  });
});

describe('CSV lezen', () => {
  it('scheidingsteken herkennen', () => {
    expect(raadScheidingsteken('a;b;c\n1;2;3')).toBe(';');
    expect(raadScheidingsteken('a,b,c\n1,2,3')).toBe(',');
    expect(raadScheidingsteken('a\tb\tc\n1\t2\t3')).toBe('\t');
    // komma in naam mag puntkomma niet verslaan
    expect(raadScheidingsteken('gtin;naam\n08712755205976;"Paracetamol 500mg, 50 tabl"')).toBe(';');
  });
  it('aanhalingstekens en dubbele quotes', () => {
    expect(parseCsv('"a;b";"c""d"\r\n1;2', ';')).toEqual([
      ['a;b', 'c"d'],
      ['1', '2'],
    ]);
  });
  it('kolommen raden', () => {
    expect(raadKoppeling(['GTIN', 'Productnaam', 'ZI-nummer', 'RVG-nummer', 'HPK', 'Verpakkingsgrootte'])).toEqual({
      gtin: 0,
      naam: 1,
      zi: 2,
      rvg: 3,
      hpk: 4,
      verpakking: 5,
    });
    expect(raadKoppeling(['ATKODE', 'EAN', 'Omschrijving', 'Registratienummer'])).toEqual({ zi: 0, gtin: 1, naam: 2, rvg: 3 });
  });
});

describe('verpakkingsgrootte uit de naam', () => {
  it.each([
    ['Ferrofumaraat Auro tablet 200mg 90 tabletten', 90],
    ['Omeprazol 20 mg 60 capsules', 60],
    ['Miconazol ovule 1200mg 10 ovules', 10],
    ['Paracetamol 500MG 50ST', 50],
    ['Pantoprazol tablet msr 40mg 2x14 tabl', 28],
    ['Metformine tablet 500mg', undefined],
  ])('%s → %s', (naam, verwacht) => {
    expect(verpakkingUitNaam(naam)).toBe(verwacht);
  });
});

describe('producten maken', () => {
  const csv = [
    'GTIN;Productnaam;ZI-nummer;RVG;Aantal',
    '08712755205976;Ferrofumaraat Auro 200mg 90 tabletten;12345678;RVG 50165;',
    '8712755205976;Zelfde product als EAN-13;1234567;50165;30',
    '08712755205977;Fout controlecijfer;1;2;3',
    '8.71276E+12;Excel-notatie;1;2;3',
    '04150123456782;;1;2;3',
  ].join('\n');

  it('leest geldige regels en slaat foute over', () => {
    const a = analyseer(csv);
    expect(a.heeftKop).toBe(true);
    const r = maakProducten(a, a.koppeling);
    // regel 2 en 3 zijn dezelfde GTIN (14 en 13 cijfers): de laatste telt, de eerste wordt als dubbel gemeld
    expect(r.producten).toHaveLength(1);
    expect(r.producten[0]).toEqual({
      gtin: '08712755205976',
      naam: 'Zelfde product als EAN-13',
      zi: '01234567',
      rvg: '50165',
      verpakking: 30,
    });
    expect(r.overgeslagen.map((o) => [o.regel, o.soort])).toEqual([
      [2, 'dubbel'],
      [4, 'gtin_ongeldig'],
      [5, 'excel'],
      [6, 'geen_naam'],
    ]);
  });

  it('G-Standaard-kolommen: PRK, "100 ST" en datum uit de handel (verzonnen gegevens)', () => {
    const g1 = gtin14('0871000000011');
    const g2 = gtin14('0871000000012');
    const csv = [
      'ZI-nummer;Artikelnaam;GTIN;HPK-code;PRK-code;Aantal deelverpakkingen;Hoeveelheid per deelverpakking;Inkoophoeveelheid;Datum uit de handel',
      `90000110;Testamol tablet 500mg;${g1};9100011;800011;2 POT;50 ST;100 ST;`,
      `90000127;Proefsiroop drank;${g2};9100012;800012;1 FLACON;150 ML;150 ML;31-12-2026`,
    ].join('\n');
    const a = analyseer(csv);
    expect(a.koppeling).toEqual({ zi: 0, naam: 1, gtin: 2, hpk: 3, prk: 4, verpakking: 7, uitHandel: 8 });
    const r = maakProducten(a, a.koppeling);
    expect(r.producten).toEqual([
      { gtin: g1, naam: 'Testamol tablet 500mg', zi: '90000110', hpk: '9100011', prk: '800011', verpakking: 100, eenheid: 'stuks' },
      {
        gtin: g2,
        naam: 'Proefsiroop drank',
        zi: '90000127',
        hpk: '9100012',
        prk: '800012',
        verpakking: 150,
        eenheid: 'ml',
        uitHandel: '2026-12-31',
      },
    ]);
  });

  it('bestand zonder kopregel', () => {
    const a = analyseer('08712755205976;Iets 30 tabl');
    expect(a.heeftKop).toBe(false);
    const r = maakProducten(a, { gtin: 0, naam: 1 });
    expect(r.producten[0].verpakking).toBe(30);
  });
});
