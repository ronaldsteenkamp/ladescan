import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  assortimentAantal,
  bewaarAssortiment,
  importeerRapportBestand,
  isPharmacomRapport,
  laatsteAssortiment,
  leesInkoophoeveelheid,
  leesTekst,
  leesPharmacomRapport,
  resetAssortimentCache,
  wisAssortiment,
  zoekAssortiment,
} from './assortiment';
import { resetDbForTests } from './db';
import { pharmacomRapport, RAPPORTARTIKELEN, testCsv } from '../test/fixtures';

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
