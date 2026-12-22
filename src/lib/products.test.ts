import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb, resetDbForTests } from './db';
import { bewaarAssortiment, resetAssortimentCache } from './assortiment';
import { alleProducten, bewaarProductEdit, getProduct, laatsteImport, losConflictOp, productConflicten, schrijfImport } from './products';
import { maakRapport, vergelijkImport } from './productimport';
import { TESTPRODUCTEN } from '../test/fixtures';
import type { Product } from './types';

beforeEach(resetDbForTests);

async function importeer(lijst: Product[], vervangen = true) {
  const db = await getDb();
  const v = vergelijkImport(await db.getAll('producten'), lijst);
  const rapport = maakRapport({
    profiel: 'csv',
    bestand: 't.csv',
    regels: lijst.length,
    resultaat: { producten: lijst, overgeslagen: [] },
    vergelijking: v,
    vervangen,
  });
  return schrijfImport(v, rapport, { vervangen });
}

describe('import wegschrijven', () => {
  it('in batches, met rapport als laatste import', async () => {
    const veel: Product[] = Array.from({ length: 4500 }, (_, i) => ({ gtin: String(10_000_000_000_000 + i), naam: `P${i}` }));
    const stappen: number[] = [];
    const db = await getDb();
    const v = vergelijkImport([], veel);
    const r = await schrijfImport(
      v,
      maakRapport({
        profiel: 'csv',
        bestand: 'v.csv',
        regels: 4500,
        resultaat: { producten: veel, overgeslagen: [] },
        vergelijking: v,
        vervangen: true,
      }),
      {
        vervangen: true,
        onVoortgang: (k) => stappen.push(k),
      },
    );
    expect(await db.count('producten')).toBe(4500);
    expect(stappen).toEqual([2000, 4000, 4500]);
    expect(r.volledig).toBe(true);
    expect((await laatsteImport())?.bestand).toBe('v.csv');
  });

  it('vervallen producten weg bij vervangen; handmatige aanvullingen blijven', async () => {
    await importeer(TESTPRODUCTEN);
    await bewaarProductEdit(TESTPRODUCTEN[3].gtin, { verpakking: 250 });
    const r = await importeer(TESTPRODUCTEN.slice(0, 2));
    expect(r).toMatchObject({ vervallen: 2, ongewijzigd: 2 });
    expect(await (await getDb()).count('producten')).toBe(2);
    const p = await getProduct(TESTPRODUCTEN[3].gtin);
    expect(p.verpakking).toBe(250);
    expect(p.handmatig).toBe(true);
  });

  it('niet vervangen: vervallen producten blijven staan', async () => {
    await importeer(TESTPRODUCTEN);
    await importeer(TESTPRODUCTEN.slice(0, 1), false);
    expect(await (await getDb()).count('producten')).toBe(4);
  });
});

describe('conflicten', () => {
  it('handmatig aangevuld, daarna staat het in de taxe: oplosbaar conflict', async () => {
    const [a] = TESTPRODUCTEN;
    await bewaarProductEdit(a.gtin, { naam: 'Zelf ingevuld', verpakking: 50 });
    expect(await productConflicten()).toEqual([]);
    await importeer([a]);
    const c = await productConflicten();
    expect(c).toHaveLength(1);
    expect(c[0].velden.map((v) => v.veld)).toEqual(['naam']);
    // eigen gegevens houden
    await losConflictOp(a.gtin, 'handmatig');
    expect(await productConflicten()).toEqual([]);
    expect((await getProduct(a.gtin)).naam).toBe('Zelf ingevuld');
    expect(await getProduct(a.gtin)).not.toHaveProperty('importStand');
    // nieuwe taxe met weer een andere naam: conflict terug; nu de import kiezen
    await importeer([{ ...a, naam: 'Nieuwe taxenaam' }]);
    expect(await productConflicten()).toHaveLength(1);
    await losConflictOp(a.gtin, 'import');
    expect((await getProduct(a.gtin)).naam).toBe('Nieuwe taxenaam');
    expect(await productConflicten()).toEqual([]);
  });
});

describe('producten uit het assortiment met GTIN', () => {
  const GTIN = '08712345000011';
  beforeEach(async () => {
    resetAssortimentCache();
    await bewaarAssortiment(
      {
        soort: 'gtinlijst',
        artikelen: [{ zi: '90000013', naam: 'TESTAMOL TABLET 500MG', gtin: GTIN, verpakking: 50, eenheid: 'stuks', intnr: 'T0001' }],
        zonderZi: 0,
      },
      'lijst.xlsx',
    );
  });

  it('een GTIN uit de lijst is een bekend product, zonder koppelen', async () => {
    const p = await getProduct(GTIN);
    expect(p).toMatchObject({
      gtin: GTIN,
      naam: 'TESTAMOL TABLET 500MG',
      zi: '90000013',
      verpakking: 50,
      eenheid: 'stuks',
      onbekend: false,
      handmatig: false,
    });
    expect((await alleProducten()).get(GTIN)).toMatchObject({ zi: '90000013', onbekend: false });
    expect((await getProduct('08712345000028')).onbekend).toBe(true);
  });

  it('de productimport en handmatige aanvullingen gaan voor', async () => {
    await bewaarProductEdit(GTIN, { verpakking: 100 });
    expect(await getProduct(GTIN)).toMatchObject({ naam: 'TESTAMOL TABLET 500MG', verpakking: 100, handmatig: true });
    await importeer([{ gtin: GTIN, naam: 'Testamol 500 mg 50 tabletten', zi: '90000013' }]);
    expect((await getProduct(GTIN)).naam).toBe('Testamol 500 mg 50 tabletten');
    expect((await alleProducten()).get(GTIN)?.naam).toBe('Testamol 500 mg 50 tabletten');
  });
});
