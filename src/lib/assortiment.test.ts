import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  alleArtikelen,
  artikelBijGtin,
  assortimentAantal,
  bewaarAssortiment,
  brocacefNaam,
  importeerRapportBestand,
  isBrocacefAssortiment,
  isGeldigZi,
  isGtinlijst,
  isPharmacomRapport,
  laatsteAssortiment,
  laatsteBrocacef,
  laatsteGtinlijst,
  leesBrocacefAssortiment,
  leesGtinlijst,
  leesInkoophoeveelheid,
  leesTekst,
  leesPharmacomRapport,
  resetAssortimentCache,
  wisAssortiment,
  zoekAssortiment,
} from './assortiment';
import { resetDbForTests } from './db';
import { lijstenOmTeDelen } from './teamassortiment';
import { leesXlsx } from './xlsx';
import { BROCACEF_RIJEN, GTINLIJST_RIJEN, maakXlsx, pharmacomRapport, RAPPORTARTIKELEN, testCsv } from '../test/fixtures';

describe('Pharmacom-rapport lezen', () => {
  it('herkent het rapport aan de kopregel', () => {
    expect(isPharmacomRapport(pharmacomRapport())).toBe(true);
    expect(isPharmacomRapport(pharmacomRapport(undefined, 'taxe'))).toBe(true);
    expect(isPharmacomRapport(testCsv())).toBe(false);
    expect(() => leesPharmacomRapport(testCsv())).toThrow(/geen Pharmacom-rapport/);
  });

  it('leest naam, ZI, HPK, RVG en verpakking uit de vaste kolommen, over bladen heen', () => {
    const u = leesPharmacomRapport(pharmacomRapport(undefined, 'assortiment', 2));
    expect(u.soort).toBe('assortiment');
    expect(u.rapportDatum).toBe('14-12-2026 14:24');
    expect(u.artikelen).toHaveLength(5);
    expect(u.zonderZi).toBe(1); // MEDICATIEBEOORDELING heeft geen ZI
    const testamol = u.artikelen.find((a) => a.zi === '90000011')!;
    expect(testamol).toEqual({
      zi: '90000011',
      hpk: '91000011',
      rvg: '99001',
      intnr: 'T0001',
      naam: 'TESTAMOL TABLET 500MG',
      etiketnaam: 'TESTAMOL TABL 500MG',
      verpakking: 50,
      eenheid: 'stuks',
    });
    // MKS-nummer staat vlak voor de RVG-kolom en hoort er niet bij
    expect(u.artikelen.find((a) => a.zi === '90000028')).toMatchObject({ hpk: '91000028', rvg: '99002//12345' });
    expect(u.artikelen.find((a) => a.zi === '90000042')).toMatchObject({ verpakking: 100, eenheid: 'ml' });
    expect(u.artikelen.find((a) => a.zi === '90000059')).toMatchObject({ verpakking: 30, eenheid: 'g' });
    expect(u.artikelen.find((a) => a.zi === '90000059')?.rvg).toBeUndefined();
  });

  it('herkent vervallen artikelen zonder de datum in de naam te zetten', () => {
    const u = leesPharmacomRapport(pharmacomRapport(undefined, 'taxe'));
    expect(u.soort).toBe('taxe');
    const oud = u.artikelen.find((a) => a.zi === '90000066')!;
    expect(oud.vervallen).toBe('31-10-2010');
    expect(oud.naam).toBe('OUDOXINE TABLET 10MG');
  });

  it('hetzelfde ZI twee keer: de niet-vervallen versie wint', () => {
    const dubbel = [
      { ...RAPPORTARTIKELEN[0], intnr: 'T0009', naam: 'TESTAMOL OUD', uit: '01-01-2020' },
      RAPPORTARTIKELEN[0],
      { ...RAPPORTARTIKELEN[0], intnr: 'T0010', naam: 'TESTAMOL NOG OUDER', uit: '01-01-2019' },
    ];
    const u = leesPharmacomRapport(pharmacomRapport(dubbel));
    expect(u.artikelen).toHaveLength(1);
    expect(u.artikelen[0]).toMatchObject({ naam: 'TESTAMOL TABLET 500MG' });
    expect(u.artikelen[0].vervallen).toBeUndefined();
  });

  it('werkt ook met alleen LF of alleen CR als regeleinde', () => {
    const crlf = pharmacomRapport();
    expect(leesPharmacomRapport(crlf.replace(/\r\n/g, '\n')).artikelen).toHaveLength(5);
    expect(leesPharmacomRapport(crlf.replace(/\r\n/g, '\r')).artikelen).toHaveLength(5);
  });

  it('inkoophoeveelheid', () => {
    expect(leesInkoophoeveelheid('  30ST')).toEqual({ verpakking: 30, eenheid: 'stuks' });
    expect(leesInkoophoeveelheid('500ML')).toEqual({ verpakking: 500, eenheid: 'ml' });
    expect(leesInkoophoeveelheid('2,5G')).toEqual({ verpakking: 2.5, eenheid: 'g' });
    expect(leesInkoophoeveelheid('')).toEqual({});
    expect(leesInkoophoeveelheid('5DS')).toEqual({ verpakking: 5, eenheid: undefined });
  });
});

describe('assortiment bewaren en zoeken', () => {
  beforeEach(async () => {
    await resetDbForTests();
    resetAssortimentCache();
    await bewaarAssortiment(leesPharmacomRapport(pharmacomRapport(undefined, 'taxe')), 'taxe.txt');
  });

  it('bewaart alle artikelen en onthoudt het rapport', async () => {
    expect(await assortimentAantal()).toBe(5);
    expect(await laatsteAssortiment()).toMatchObject({ bestand: 'taxe.txt', soort: 'taxe', aantal: 5, rapportDatum: '14-12-2026 14:24' });
  });

  it('zoekt op woorden in naam of etiketnaam, zonder hoofdletters of accenten', async () => {
    expect((await zoekAssortiment('testamol')).map((a) => a.zi)).toEqual(['90000011']);
    expect((await zoekAssortiment('fictiva 20')).map((a) => a.zi)).toEqual(['90000028']);
    expect((await zoekAssortiment('Créme verzin')).map((a) => a.zi)).toEqual(['90000059']);
    expect(await zoekAssortiment('x')).toEqual([]);
  });

  it('zoekt op ZI, HPK of RVG', async () => {
    expect((await zoekAssortiment('90000042')).map((a) => a.naam)).toEqual(['PROEFSIROOP DRANK 5MG/ML FLACON 100ML']);
    expect((await zoekAssortiment('91000028')).map((a) => a.zi)).toEqual(['90000028']);
    expect((await zoekAssortiment('RVG 99002')).map((a) => a.zi)).toEqual(['90000028']);
    expect((await zoekAssortiment('12345')).map((a) => a.zi)).toEqual(['90000028']);
  });

  it('zet vervallen artikelen achteraan', async () => {
    await bewaarAssortiment(
      leesPharmacomRapport(
        pharmacomRapport([
          { ...RAPPORTARTIKELEN[4], naam: 'AAA TABLET OUD' },
          { ...RAPPORTARTIKELEN[0], naam: 'ZZZ TABLET NIEUW' },
        ]),
      ),
      'a.txt',
    );
    expect((await zoekAssortiment('tablet')).map((a) => a.naam)).toEqual(['ZZZ TABLET NIEUW', 'AAA TABLET OUD']);
  });

  it('importeert een bestand in Windows-1252 en weigert een rapport zonder artikelen', async () => {
    const tekst = pharmacomRapport([{ ...RAPPORTARTIKELEN[0], naam: 'TESTAMOL CRÈME' }]);
    const bytes = Uint8Array.from([...tekst].map((c) => (c === 'È' ? 0xc8 : c.charCodeAt(0))));
    const u = await importeerRapportBestand(new File([bytes], 'assortiment.txt'));
    expect(u.artikelen[0].naam).toBe('TESTAMOL CRÈME');
    expect(await assortimentAantal()).toBe(1);
    expect(await leesTekst(new Blob(['héllo']))).toBe('héllo');
    await expect(importeerRapportBestand(new File([pharmacomRapport([RAPPORTARTIKELEN[5]])], 'leeg.txt'))).rejects.toThrow(
      /Geen artikelen/,
    );
  });

  it('een nieuw rapport vervangt het oude; wissen haalt alles weg', async () => {
    await bewaarAssortiment(leesPharmacomRapport(pharmacomRapport(RAPPORTARTIKELEN.slice(0, 2))), 'klein.txt');
    expect(await assortimentAantal()).toBe(2);
    expect(await zoekAssortiment('proefsiroop')).toEqual([]);
    await wisAssortiment();
    expect(await assortimentAantal()).toBe(0);
    expect(await laatsteAssortiment()).toBeUndefined();
    expect(await zoekAssortiment('testamol')).toEqual([]);
  });
});

describe('Brocacef "Lokaal assortiment" (Excel)', () => {
  it('controleert ZI-nummers met de elfproef', () => {
    expect(['90000013', '90000021', '90000099'].every(isGeldigZi)).toBe(true);
    expect(isGeldigZi('90000011')).toBe(false); // fout controlecijfer
    expect(isGeldigZi('70000017')).toBe(false); // eigen Brocacef-nummer
    expect(isGeldigZi('8712345678906')).toBe(false); // EAN
    expect(isGeldigZi('9000001')).toBe(false);
  });

  it('haalt de leverancierscode rechts uit de naam, maar alleen als die duidelijk los staat', () => {
    expect(brocacefNaam('A-CQ tab 100mg                30036')).toBe('A-CQ tab 100mg');
    expect(brocacefNaam('Aimovig inj vl 140mg/ml       EU/PA')).toBe('Aimovig inj vl 140mg/ml');
    // precies 35 tekens: de kolom is vol, het laatste woord is de code
    expect(brocacefNaam('Abena abrisoft ond bas 60x90cm 4118')).toBe('Abena abrisoft ond bas 60x90cm');
    // code tegen de naam aan of korte naam: heel laten
    expect(brocacefNaam('Absorin comf underpad 60x90cm536092')).toBe('Absorin comf underpad 60x90cm536092');
    expect(brocacefNaam('Archiefdeksel')).toBe('Archiefdeksel');
  });

  it('herkent de export en leest ZI, naam, verpakking en aanmaakdatum', async () => {
    const rijen = await leesXlsx(new Blob([await maakXlsx(BROCACEF_RIJEN)]));
    expect(isBrocacefAssortiment(rijen)).toBe(true);
    const u = leesBrocacefAssortiment(rijen);
    expect(u.soort).toBe('brocacef');
    expect(u.rapportDatum).toBe('17-12-2026 14:12');
    // 7 regels met een geldig ZI, waarvan één dubbel; 70000017 en de EAN-regel hebben geen ZI
    expect(u.artikelen.map((a) => a.zi)).toEqual(['90000013', '90000021', '90000048', '90000056', '90000064', '90000072']);
    expect(u.zonderZi).toBe(2);
    expect(u.artikelen[0]).toEqual({
      zi: '90000013',
      naam: 'Testamol tab 500mg',
      etiketnaam: 'Testamol tab 500mg T0001',
      verpakking: 50,
      eenheid: 'stuks',
    });
    expect(u.artikelen[1]).toMatchObject({ naam: 'Probeerpril tab 10mg', verpakking: 30, eenheid: 'stuks' });
    expect(u.artikelen[2]).toMatchObject({ naam: 'Verzinzalf creme 10mg/g', verpakking: 30, eenheid: 'g' });
    // "5x3ml" is geen eenduidige verpakkingsgrootte: leeg laten
    expect(u.artikelen[3]).toEqual({ zi: '90000056', naam: 'Oefenpen inj 100e/ml pen', etiketnaam: 'Oefenpen inj 100e/ml pen EU/PA' });
    expect(u.artikelen[4].naam).toBe('Absortest onderleggers 60x90cm');
    expect(u.artikelen[5]).toEqual({ zi: '90000072', naam: 'Plaktest zalf 20g', verpakking: 20, eenheid: 'g' });
  });

  it('weigert een ander Excel-bestand', async () => {
    const rijen = await leesXlsx(
      new Blob([
        await maakXlsx([
          ['GTIN', 'Naam'],
          ['08712345678906', 'Testamol'],
        ]),
      ]),
    );
    expect(isBrocacefAssortiment(rijen)).toBe(false);
    expect(() => leesBrocacefAssortiment(rijen)).toThrow(/geen "Lokaal assortiment"/);
  });

  describe('naast het Pharmacom-assortiment', () => {
    // Pharmacom-artikelen met geldige ZI-nummers, zodat ze kunnen samenvallen met Brocacef
    const PHARMACOM = [
      { ...RAPPORTARTIKELEN[0], zi: '90000013', naam: 'TESTAMOL TABLET 500MG' },
      { ...RAPPORTARTIKELEN[1], zi: '90000099', naam: 'ALLEEN IN PHARMACOM 10MG' },
    ];
    const brocacefBestand = async () => new File([await maakXlsx(BROCACEF_RIJEN)], 'Lokaal_assortiment.xlsx');

    beforeEach(async () => {
      await resetDbForTests();
      resetAssortimentCache();
      await bewaarAssortiment(leesPharmacomRapport(pharmacomRapport(PHARMACOM)), 'pharmacom.txt');
    });

    it('vult aan met wat Pharmacom niet heeft; Pharmacom gaat voor bij hetzelfde ZI', async () => {
      const u = await importeerRapportBestand(await brocacefBestand());
      expect(u).toMatchObject({ soort: 'brocacef', opgeslagen: 5, alBekend: 1, zonderZi: 2 });
      expect(await assortimentAantal()).toBe(7);
      // 90000013 blijft het Pharmacom-artikel, met intern nummer (nodig voor de voorraadvergelijking)
      const [testamol] = await zoekAssortiment('90000013');
      expect(testamol).toMatchObject({ naam: 'TESTAMOL TABLET 500MG', intnr: 'T0001' });
      expect(testamol.bron).toBeUndefined();
      expect((await zoekAssortiment('probeerpril'))[0]).toMatchObject({ zi: '90000021', bron: 'brocacef' });
      // de leverancierscode blijft vindbaar via de etiketnaam
      expect((await zoekAssortiment('eu/pa')).map((a) => a.zi)).toEqual(['90000056']);
      expect(await laatsteAssortiment()).toMatchObject({ bestand: 'pharmacom.txt', aantal: 2 });
      expect(await laatsteBrocacef()).toMatchObject({ bestand: 'Lokaal_assortiment.xlsx', soort: 'brocacef', aantal: 5, alBekend: 1 });
    });

    it('een nieuwe Brocacef-import vervangt alleen de vorige Brocacef-import', async () => {
      await importeerRapportBestand(await brocacefBestand());
      const klein = BROCACEF_RIJEN.slice(0, 11); // kop + alleen 90000013 (al in Pharmacom)
      const extra: (string | number | null)[] = ['90000080', 'Nieuwtest tab 5mg', '20st', 'Ja', 'Standaard', 'Geen voorkeur'];
      await importeerRapportBestand(new File([await maakXlsx([...klein, extra])], 'nieuw.xlsx'));
      expect((await alleArtikelen()).map((a) => a.zi).sort()).toEqual(['90000013', '90000080', '90000099']);
      expect(await laatsteBrocacef()).toMatchObject({ bestand: 'nieuw.xlsx', aantal: 1, alBekend: 1 });
    });

    it('een nieuw Pharmacom-rapport laat Brocacef staan en neemt overlappende ZI-nummers over', async () => {
      await importeerRapportBestand(await brocacefBestand());
      const nieuw = [...PHARMACOM, { ...RAPPORTARTIKELEN[2], zi: '90000021', naam: 'PROBEERPRIL TABLET 10MG' }];
      await bewaarAssortiment(leesPharmacomRapport(pharmacomRapport(nieuw)), 'pharmacom2.txt');
      expect(await assortimentAantal()).toBe(7);
      const [probeer] = await zoekAssortiment('90000021');
      expect(probeer.naam).toBe('PROBEERPRIL TABLET 10MG');
      expect(probeer.bron).toBeUndefined();
      expect(await laatsteBrocacef()).toMatchObject({ aantal: 4, alBekend: 2 });
      await wisAssortiment();
      expect(await assortimentAantal()).toBe(0);
      expect(await laatsteBrocacef()).toBeUndefined();
    });
  });
});

describe('Pharmacom-lijst met GTIN (Excel)', () => {
  const PHARMACOM = [
    { ...RAPPORTARTIKELEN[0], zi: '90000013', naam: 'TESTAMOL TABLET 500MG' },
    { ...RAPPORTARTIKELEN[1], zi: '90000099', naam: 'ALLEEN IN PHARMACOM 10MG' },
  ];
  const lijstBestand = async (rijen = GTINLIJST_RIJEN, naam = 'lijst_met_GTIN.xlsx') => new File([await maakXlsx(rijen)], naam);

  beforeEach(async () => {
    await resetDbForTests();
    resetAssortimentCache();
  });

  it('herkent de lijst en leest ZI, GTIN, naam, intern nummer en verpakking', async () => {
    const rijen = await leesXlsx(new Blob([await maakXlsx(GTINLIJST_RIJEN)]));
    expect(isGtinlijst(rijen)).toBe(true);
    expect(isBrocacefAssortiment(rijen)).toBe(false);
    const u = leesGtinlijst(rijen);
    expect(u.soort).toBe('gtinlijst');
    expect(u.artikelen.map((a) => a.zi)).toEqual(['90000013', '90000021', '90000048', '90000056']);
    expect(u.artikelen[0]).toEqual({
      zi: '90000013',
      naam: 'TESTAMOL TABLET 500MG',
      gtin: '08712345000011',
      intnr: 'T0001',
      verpakking: 50,
      eenheid: 'stuks',
    });
    // GTIN-8 aangevuld tot GTIN-14; dubbele spaties uit de naam
    expect(u.artikelen[1]).toMatchObject({ naam: 'KOELTEST INJVLST 100E/ML PEN 3ML', gtin: '00000012345670', verpakking: 5 });
    // fout controlecijfer en een GTIN die al bij een ander ZI-nummer hoort: artikel wel, GTIN niet
    expect(u.artikelen[2]).toMatchObject({ zi: '90000048', verpakking: 30, eenheid: 'g' });
    expect(u.artikelen[2].gtin).toBeUndefined();
    expect(u.artikelen[3].gtin).toBeUndefined();
    expect(u.zonderZi).toBe(1);
    expect(u.zonderGtin).toBe(2);
    expect(isGtinlijst(await leesXlsx(new Blob([await maakXlsx(BROCACEF_RIJEN)])))).toBe(false);
  });

  it('vult het Pharmacom-assortiment aan en houdt RVG en HPK', async () => {
    await bewaarAssortiment(leesPharmacomRapport(pharmacomRapport(PHARMACOM)), 'pharmacom.txt');
    const u = await importeerRapportBestand(await lijstBestand());
    expect(u).toMatchObject({ soort: 'gtinlijst', opgeslagen: 4, alBekend: 1, nieuw: 3, zonderZi: 1, zonderGtin: 2 });
    expect(await assortimentAantal()).toBe(5);
    const [testamol] = await zoekAssortiment('90000013');
    expect(testamol).toMatchObject({
      naam: 'TESTAMOL TABLET 500MG',
      intnr: 'T0001',
      hpk: '91000011',
      rvg: '99001',
      gtin: '08712345000011',
    });
    expect(await artikelBijGtin('00000012345670')).toMatchObject({ zi: '90000021' });
    expect(await laatsteAssortiment()).toMatchObject({ bestand: 'pharmacom.txt', aantal: 5 });
    expect(await laatsteGtinlijst()).toMatchObject({ bestand: 'lijst_met_GTIN.xlsx', aantal: 2 });

    // een nieuw Pharmacom-rapport houdt de GTIN bij hetzelfde ZI-nummer
    await bewaarAssortiment(leesPharmacomRapport(pharmacomRapport(PHARMACOM)), 'pharmacom2.txt');
    expect(await artikelBijGtin('08712345000011')).toMatchObject({ zi: '90000013', hpk: '91000011' });
  });

  it("een nieuwe lijst vervangt de GTIN's van de vorige", async () => {
    await importeerRapportBestand(await lijstBestand());
    const alleenKoeltest = [GTINLIJST_RIJEN[0], GTINLIJST_RIJEN[2]];
    await importeerRapportBestand(await lijstBestand(alleenKoeltest, 'nieuw.xlsx'));
    expect(await artikelBijGtin('08712345000011')).toBeUndefined();
    expect(await artikelBijGtin('00000012345670')).toMatchObject({ zi: '90000021' });
    // het artikel zelf blijft staan
    expect((await zoekAssortiment('90000013'))[0].gtin).toBeUndefined();
    expect(await laatsteGtinlijst()).toMatchObject({ bestand: 'nieuw.xlsx', aantal: 1 });
  });

  it('zonder Pharmacom-rapport is de lijst het Pharmacom-assortiment en gaat hij mee met delen', async () => {
    await importeerRapportBestand(new File([await maakXlsx(BROCACEF_RIJEN)], 'Lokaal_assortiment.xlsx'));
    expect(await laatsteBrocacef()).toMatchObject({ aantal: 6 });
    await importeerRapportBestand(await lijstBestand());
    expect(await laatsteAssortiment()).toMatchObject({ bestand: 'lijst_met_GTIN.xlsx', soort: 'assortiment', aantal: 4 });
    // 90000013, 90000021, 90000048 en 90000056 stonden in Brocacef: nu Pharmacom-artikelen
    expect((await zoekAssortiment('90000021'))[0].bron).toBeUndefined();
    expect(await laatsteBrocacef()).toMatchObject({ aantal: 2, alBekend: 4 });
    const lijsten = await lijstenOmTeDelen();
    expect(lijsten.map((l) => [l.uitslag.soort, l.bestand])).toEqual([
      ['assortiment', 'lijst_met_GTIN.xlsx'],
      ['brocacef', 'Lokaal_assortiment.xlsx'],
    ]);
    expect(lijsten[0].uitslag.artikelen.find((a) => a.zi === '90000013')?.gtin).toBe('08712345000011');
    await wisAssortiment();
    expect(await laatsteGtinlijst()).toBeUndefined();
    expect(await artikelBijGtin('08712345000011')).toBeUndefined();
  });
});
