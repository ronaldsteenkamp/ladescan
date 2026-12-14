import { describe, expect, it } from 'vitest';
import { analyseer, maakProducten, normEenheid } from './csv';
import { importVerouderd, kiesHandmatig, kiesImport, maakRapport, vergelijkImport, vindConflict } from './productimport';
import { ImportVerwerker } from '../import/verwerking';
import { gtin14, testCsv, TESTPRODUCTEN } from '../test/fixtures';
import type { Product } from './types';

const [a, b, c] = TESTPRODUCTEN;

describe('CSV: ongeldige en dubbele GTIN’s, eenheid', () => {
  it('telt ongeldige controlecijfers en dubbele GTIN’s apart; de laatste regel telt', () => {
    const fout = a.gtin.slice(0, 13) + ((Number(a.gtin[13]) + 1) % 10);
    const csv = `GTIN;Naam;Eenheid\n${a.gtin};Eerste;ml\n${fout};Fout\n${a.gtin};Tweede\n${b.gtin};Bee;gram`;
    const r = maakProducten(analyseer(csv), analyseer(csv).koppeling);
    expect(r.producten.map((p) => p.naam)).toEqual(['Tweede', 'Bee']);
    expect(r.producten[0].eenheid).toBeUndefined();
    expect(r.producten[1].eenheid).toBe('g');
    expect(r.overgeslagen.map((o) => o.soort)).toEqual(['gtin_ongeldig', 'dubbel']);
    expect(r.overgeslagen[1]).toMatchObject({ regel: 2 });
    expect(r.overgeslagen[1].reden).toContain('regel 4');
  });
  it.each([
    ['ST', 'stuks'],
    ['ml', 'ml'],
    ['GR', 'g'],
    ['', undefined],
    ['doos', undefined],
  ])('eenheid %s', (inv, uit) => {
    expect(normEenheid(inv)).toBe(uit);
  });
});

describe('vergelijken met de vorige import', () => {
  it('nieuw, gewijzigd, ongewijzigd en vervallen', () => {
    const oud: Product[] = [a, { ...b, naam: 'Oude naam' }, c];
    const nieuw: Product[] = [a, b, { gtin: gtin14('0871000000099'), naam: 'Nieuw' }];
    const v = vergelijkImport(oud, nieuw);
    expect(v).toMatchObject({ nieuw: 1, gewijzigd: 1, ongewijzigd: 1, vervallen: [c.gtin] });
    expect(v.schrijven.map((p) => p.gtin)).toEqual([b.gtin, gtin14('0871000000099')]);
  });
  it('rapport telt alles op', () => {
    const csv = `GTIN;Naam\n${a.gtin};A\nabc;X\n${a.gtin};A2\n${b.gtin};`;
    const an = analyseer(csv);
    const resultaat = maakProducten(an, an.koppeling);
    const r = maakRapport({
      profiel: 'csv',
      bestand: 't.csv',
      regels: an.regels.length,
      resultaat,
      vergelijking: vergelijkImport([c], resultaat.producten),
      vervangen: true,
      datum: 1,
    });
    expect(r).toMatchObject({
      regels: 4,
      ingelezen: 1,
      nieuw: 1,
      vervallen: 1,
      ongeldigeGtin: 1,
      dubbeleGtin: 1,
      overgeslagen: 1,
      volledig: false,
    });
  });
  it('taxe ouder dan 45 dagen is verouderd', () => {
    const dag = 86_400_000;
    expect(importVerouderd({ datum: 0 }, 45 * dag)).toBe(false);
    expect(importVerouderd({ datum: 0 }, 46 * dag)).toBe(true);
    expect(importVerouderd(undefined)).toBe(false);
  });
});

describe('conflicten met handmatige aanvullingen', () => {
  const edit = { gtin: a.gtin, naam: 'Mijn naam', verpakking: 50, bijgewerkt: 1 };
  it('alleen velden met verschillende waarden botsen', () => {
    const conf = vindConflict(edit, a)!;
    expect(conf.velden).toEqual([{ veld: 'naam', handmatig: 'Mijn naam', import: a.naam }]);
    expect(vindConflict({ gtin: a.gtin, zi: a.zi, bijgewerkt: 1 }, a)).toBeUndefined();
    expect(vindConflict(edit, undefined)).toBeUndefined();
  });
  it('import gebruiken haalt de botsende velden weg', () => {
    const conf = vindConflict(edit, a)!;
    expect(kiesImport(edit, conf)).toMatchObject({ gtin: a.gtin, verpakking: 50 });
    expect(
      kiesImport({ gtin: a.gtin, naam: 'x', bijgewerkt: 1 }, vindConflict({ gtin: a.gtin, naam: 'x', bijgewerkt: 1 }, a)!),
    ).toBeUndefined();
  });
  it('eigen gegevens houden: conflict weg tot de import weer verandert', () => {
    const gehouden = kiesHandmatig(edit, a);
    expect(vindConflict(gehouden, a)).toBeUndefined();
    expect(vindConflict(gehouden, { ...a, naam: 'Nog weer anders' })?.velden[0].veld).toBe('naam');
  });
});

describe('importverwerking (zoals in de Web Worker)', () => {
  it('50.000 regels binnen enkele seconden', () => {
    const tekst = testCsv(50_000);
    const bytes = new TextEncoder().encode(tekst).buffer as ArrayBuffer;
    const w = new ImportVerwerker();
    const t0 = performance.now();
    const v = w.verwerk({ soort: 'analyseer', id: 1, bytes, bestand: 'groot.csv' });
    expect(v.soort).toBe('voorbeeld');
    if (v.soort !== 'voorbeeld') return;
    expect(v.voorbeeld.regels).toBe(50_000);
    expect(v.voorbeeld.koppeling).toMatchObject({ gtin: 0, naam: 1, zi: 2, rvg: 3, hpk: 4, verpakking: 5, eenheid: 6 });
    const k = w.verwerk({ soort: 'maak', id: 2, koppeling: v.voorbeeld.koppeling, oud: [], vervangen: true, profiel: 'csv' });
    const duur = performance.now() - t0;
    expect(k.soort).toBe('klaar');
    if (k.soort !== 'klaar') return;
    expect(k.rapport.ingelezen).toBe(50_000);
    expect(k.rapport.nieuw).toBe(50_000);
    expect(duur).toBeLessThan(5000);
  });
  it('zonder bestand eerst: nette fout', () => {
    expect(new ImportVerwerker().verwerk({ soort: 'maak', id: 1, koppeling: {}, oud: [], vervangen: true, profiel: 'csv' }).soort).toBe(
      'fout',
    );
  });
});
