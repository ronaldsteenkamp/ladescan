import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, describe, expect, it } from 'vitest';
import { DB_VERSIE, MIGRATIES, migreer } from './migraties';
import { openLadescanDb } from './db';

let naamNr = 0;
const namen: string[] = [];
function nieuweNaam() {
  const n = `migratietest-${++naamNr}`;
  namen.push(n);
  return n;
}

/** Opent een database op een oudere versie, precies zoals een toestel die nog heeft. */
async function openOp(naam: string, versie: number) {
  return openDB(naam, versie, {
    async upgrade(db, oud, nieuw, tx) {
      await migreer(db, oud, nieuw ?? versie, tx as never);
    },
  });
}

afterEach(async () => {
  for (const n of namen.splice(0)) indexedDB.deleteDatabase(n);
});

describe('databasemigraties', () => {
  it('versie = aantal stappen, elke stap heeft een omschrijving', () => {
    expect(DB_VERSIE).toBe(MIGRATIES.length);
    for (const m of MIGRATIES) expect(m.omschrijving).toMatch(/^v\d+:/);
    MIGRATIES.forEach((m, i) => expect(m.omschrijving.startsWith(`v${i + 1}:`)).toBe(true));
  });

  it('nieuwe database krijgt alle stores van de huidige versie', async () => {
    const db = await openLadescanDb(nieuweNaam());
    expect([...db.objectStoreNames].sort()).toEqual([
      'aiWachtrij',
      'assortiment',
      'dozen',
      'fotos',
      'inventarisatie',
      'kasten',
      'ladeFotos',
      'laden',
      'meta',
      'productEdits',
      'producten',
      'tellingen',
      'training',
      'vakken',
      'voorraad',
      'wensen',
    ]);
    expect([...db.transaction('fotos').store.indexNames].sort()).toEqual(['telling', 'vak']);
    expect([...db.transaction('dozen').store.indexNames].sort()).toEqual(['sleutel', 'telling', 'vak']);
    db.close();
  });

  it('v1 → v2: gegevens blijven, meta-store en foto-index komen erbij', async () => {
    const naam = nieuweNaam();
    const v1 = await openOp(naam, 1);
    expect(v1.objectStoreNames.contains('meta')).toBe(false);
    await v1.put('tellingen', { id: 't1', naam: 'Oude telling', gemaakt: 1 });
    await v1.put('vakken', { id: 'v1', tellingId: 't1', naam: 'Lade A – vak 1', volgorde: 0, gemaakt: 1 });
    await v1.put('dozen', {
      id: 'd1',
      tellingId: 't1',
      vakId: 'v1',
      soort: 'gs1',
      gtin: '08712755205976',
      sleutel: 'x|1',
      status: 'vol',
      telStatus: 'niet_nodig',
      gescand: 1,
    });
    await v1.put('fotos', { id: 'f1', tellingId: 't1', vakId: 'v1', gemaakt: 1, soort: 'vak', blob: new Blob(['x']) });
    await v1.put('productEdits', { gtin: '08712755205976', naam: 'Zelf', bijgewerkt: 1 });
    v1.close();

    const nu = await openLadescanDb(naam);
    expect(nu.version).toBe(DB_VERSIE);
    expect(await nu.get('tellingen', 't1')).toMatchObject({ naam: 'Oude telling' });
    expect(await nu.getAllFromIndex('dozen', 'sleutel', ['t1', 'x|1'])).toHaveLength(1);
    expect(await nu.getAllFromIndex('fotos', 'telling', 't1')).toHaveLength(1);
    expect(await nu.get('productEdits', '08712755205976')).toMatchObject({ naam: 'Zelf' });
    await nu.put('meta', { sleutel: 'laatsteBackup', waarde: 5 });
    expect(await nu.get('meta', 'laatsteBackup')).toEqual({ sleutel: 'laatsteBackup', waarde: 5 });
    nu.close();
  });

  it('v2 → v3: gegevens blijven, assortiment-store komt erbij', async () => {
    const naam = nieuweNaam();
    const v2 = await openOp(naam, 2);
    expect(v2.objectStoreNames.contains('assortiment')).toBe(false);
    await v2.put('tellingen', { id: 't1', naam: 'Telling', gemaakt: 1 });
    await v2.put('meta', { sleutel: 'laatsteBackup', waarde: 7 });
    v2.close();

    const nu = await openLadescanDb(naam);
    expect(nu.version).toBe(DB_VERSIE);
    expect(await nu.get('tellingen', 't1')).toMatchObject({ naam: 'Telling' });
    expect(await nu.get('meta', 'laatsteBackup')).toMatchObject({ waarde: 7 });
    await nu.put('assortiment', { zi: '90000011', hpk: '91000011', naam: 'TESTAMOL' });
    expect(await nu.getAllFromIndex('assortiment', 'hpk', '91000011')).toHaveLength(1);
    nu.close();
  });

  it('v3 → v4: gegevens blijven, inventarisatie-store komt erbij', async () => {
    const naam = nieuweNaam();
    const v3 = await openOp(naam, 3);
    expect(v3.objectStoreNames.contains('inventarisatie')).toBe(false);
    await v3.put('tellingen', { id: 't1', naam: 'Telling', gemaakt: 1 });
    await v3.put('assortiment', { zi: '90000011', naam: 'TESTAMOL', intnr: 'T0001' });
    v3.close();

    const nu = await openLadescanDb(naam);
    expect(nu.version).toBe(DB_VERSIE);
    expect(await nu.get('tellingen', 't1')).toMatchObject({ naam: 'Telling' });
    expect(await nu.get('assortiment', '90000011')).toMatchObject({ intnr: 'T0001' });
    const regel = { lokatie: 'LK', intnr: 'T0001', naam: 'TESTAMOL', vol: 1, los: 0, opRecept: 0, minVoorraad: 0 };
    await nu.put('inventarisatie', regel);
    expect(await nu.get('inventarisatie', ['LK', 'T0001'])).toEqual(regel);
    expect(await nu.getAllFromIndex('inventarisatie', 'intnr', 'T0001')).toHaveLength(1);
    nu.close();
  });

  it('v4 → v5: gegevens blijven, ladeFotos-store komt erbij', async () => {
    const naam = nieuweNaam();
    const v4 = await openOp(naam, 4);
    expect(v4.objectStoreNames.contains('ladeFotos')).toBe(false);
    await v4.put('tellingen', { id: 't1', naam: 'Telling', gemaakt: 1 });
    v4.close();

    const nu = await openLadescanDb(naam);
    expect(nu.version).toBe(DB_VERSIE);
    expect(await nu.get('tellingen', 't1')).toMatchObject({ naam: 'Telling' });
    const foto = { vakId: 'v1', tellingId: 't1', naam: 'Lade A – vak 1', gemaakt: 1, data: new ArrayBuffer(4), type: 'image/jpeg' };
    await nu.put('ladeFotos', foto);
    expect(await nu.getAllFromIndex('ladeFotos', 'telling', 't1')).toHaveLength(1);
    nu.close();
  });

  it('v6 → v7: gegevens blijven, ook een overzicht zonder bestelwijze; wensen-store komt erbij', async () => {
    const naam = nieuweNaam();
    const v6 = await openOp(naam, 6);
    expect(v6.objectStoreNames.contains('wensen')).toBe(false);
    await v6.put('tellingen', { id: 't1', naam: 'Telling', gemaakt: 1 });
    const regel = { lokatie: 'LK', intnr: 'T0001', naam: 'TESTAMOL', vol: 1, los: 0, opRecept: 0, minVoorraad: 2 };
    await v6.put('inventarisatie', regel);
    v6.close();

    const nu = await openLadescanDb(naam);
    expect(nu.version).toBe(DB_VERSIE);
    expect(await nu.get('tellingen', 't1')).toMatchObject({ naam: 'Telling' });
    expect(await nu.get('inventarisatie', ['LK', 'T0001'])).toEqual(regel);
    await nu.put('wensen', { id: 'w1', zi: '90000011', minimum: 2, wijze: 'A', gemaakt: 1, gewijzigd: 1 });
    expect(await nu.count('wensen')).toBe(1);
    nu.close();
  });

  it('opnieuw openen op dezelfde versie verandert niets', async () => {
    const naam = nieuweNaam();
    const a = await openLadescanDb(naam);
    await a.put('tellingen', { id: 't', naam: 'x', gemaakt: 1 });
    a.close();
    const b = await openLadescanDb(naam);
    expect(await b.count('tellingen')).toBe(1);
    b.close();
  });
});
