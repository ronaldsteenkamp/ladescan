import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { INVENTARISARTIKELEN, inventarisatieRapport, pharmacomRapport } from '../test/fixtures';
import { resetDbForTests } from './db';
import {
  alleInventarisRegels,
  bewaarInventarisatie,
  isInventarisatie,
  laatsteInventarisatie,
  leesArtikelregel,
  leesInventarisatie,
  wisInventarisatie,
} from './inventarisatie';

afterEach(async () => {
  await resetDbForTests();
});

describe('Pharmacom-inventarisatie-overzicht lezen', () => {
  it('herkent het rapport en niet een assortimentsrapport', () => {
    expect(isInventarisatie(inventarisatieRapport())).toBe(true);
    expect(isInventarisatie(pharmacomRapport())).toBe(false);
    expect(() => leesInventarisatie(pharmacomRapport())).toThrow(/Inventarisatie-overzicht/);
  });

  it('leest datum, lokaties met naam en alle artikelen (kopregels en chargeregels overgeslagen)', () => {
    const u = leesInventarisatie(inventarisatieRapport());
    expect(u.rapportDatum).toBe('16-12-2026 17:11');
    expect(u.regels).toHaveLength(INVENTARISARTIKELEN.length);
    expect(u.lokaties).toEqual([
      { code: 'LK', naam: 'LADEKAST', artikelen: 5 },
      { code: 'KK', naam: 'KOELKAST', artikelen: 1 },
      { code: 'HV', naam: 'HANDVERKOOP', artikelen: 1 },
    ]);
  });

  it('leest de kolommen: intern nummer, kontrolenummer, naam, verpakking, vol, aangebroken, op recept, minimum', () => {
    const u = leesInventarisatie(inventarisatieRapport());
    expect(u.regels[0]).toEqual({
      lokatie: 'LK',
      intnr: 'T0001',
      kontr: '99001',
      naam: 'TESTAMOL TABLET 500MG',
      verpakking: 50,
      eenheid: 'stuks',
      verpakkingTekst: '50ST',
      vol: 3,
      los: 12,
      opRecept: 0,
      minVoorraad: 0,
    });
    expect(u.regels[2]).toMatchObject({ verpakking: 100, eenheid: 'ml', vol: 1, los: 0, opRecept: 100 });
    expect(u.regels[3]).toMatchObject({ intnr: 'T0007', vol: 4, minVoorraad: 2, bestelwijze: 'H' });
    expect(u.regels[4]).toMatchObject({ intnr: 'T0008', vol: 0, los: 0 });
  });

  it('decimalen bij op recept en minimum, en een getal in de naam', () => {
    // opbouw als in het echte rapport: "3,500" loopt door na kolom 107, "0,50" na kolom 116
    const regel =
      'LK          9999A  99011    PROEFVLOEISTOF 5MG/ML 300928'.padEnd(81) +
      '3.5ML' + // eindigt op kolom 86
      '   1' + // AANW. VOOR t/m 90
      '      2' + // AANGEBROKEN t/m 97
      '         3,500' + // OP RECEPT: "3" op kolom 107
      '  0,50' + // MIN. VOOR: "0" op kolom 116
      ' H   1'; // de letter staat altijd op kolom 119
    const r = leesArtikelregel(regel);
    expect(r).toMatchObject({ naam: 'PROEFVLOEISTOF 5MG/ML 300928', verpakking: 3.5, eenheid: 'ml', vol: 1, los: 2 });
    expect(r?.opRecept).toBe(3.5);
    expect(r?.minVoorraad).toBe(0.5);
    expect(r?.bestelwijze).toBe('H');
    expect(r?.bestelhoeveelheid).toBe(1);
  });

  it('bestelwijze: A, H, een onbekende letter zoals hij er staat, en leeg', () => {
    const lees = (wijze?: string, min?: number, hoeveelheid?: number) =>
      leesInventarisatie(
        inventarisatieRapport([{ lokatie: 'LK', intnr: 'T0001', naam: 'TESTAMOL', verpakking: '50ST', wijze, min, hoeveelheid }]),
      ).regels[0];
    expect(lees('A', 2, 15)).toMatchObject({ bestelwijze: 'A', minVoorraad: 2, bestelhoeveelheid: 15 });
    expect(lees('H', 12)).toMatchObject({ bestelwijze: 'H', minVoorraad: 12 });
    expect(lees('x')).toMatchObject({ bestelwijze: 'x', minVoorraad: 0 });
    expect(lees()).not.toHaveProperty('bestelwijze');
    expect(lees()).not.toHaveProperty('bestelhoeveelheid');
  });

  it('negatieve voorraad: minteken ervoor of erachter', () => {
    const regel = (vol: string, los: string) =>
      'LK          T0001  99001    TESTAMOL TABLET 500MG'.padEnd(82) + '50ST' + vol.padStart(4) + los.padStart(7);
    expect(leesArtikelregel(regel('-2', '-12'))).toMatchObject({ vol: -2, los: -12 });
    expect(leesArtikelregel(regel('2-', '12-'))).toMatchObject({ vol: -2, los: -12 });
  });

  it('geen artikelregel: lokatiekop, chargeregel, kolomkop', () => {
    expect(leesArtikelregel('LK                          LADEKAST')).toBeUndefined();
    expect(leesArtikelregel('                    Charge X1234      Vervaldatum 31-12-2029 Ontvangst dd. 01-12-2026    1')).toBeUndefined();
    expect(leesArtikelregel('LOKATIES    INTERN KONTR.   NAAM')).toBeUndefined();
  });
});

describe('inventarisatie bewaren', () => {
  it('vervangt de vorige stand en onthoudt bestand, datum en lokaties', async () => {
    const u = leesInventarisatie(inventarisatieRapport());
    await bewaarInventarisatie(u, 'oud.txt');
    await bewaarInventarisatie({ ...u, regels: u.regels.slice(0, 2) }, 'nieuw.txt');
    expect(await alleInventarisRegels()).toHaveLength(2);
    expect(await laatsteInventarisatie()).toMatchObject({ bestand: 'nieuw.txt', rapportDatum: '16-12-2026 17:11', aantal: 2 });
    expect((await laatsteInventarisatie())?.lokaties.map((l) => l.code)).toEqual(['LK', 'KK', 'HV']);
    await wisInventarisatie();
    expect(await alleInventarisRegels()).toEqual([]);
    expect(await laatsteInventarisatie()).toBeUndefined();
  });
});
