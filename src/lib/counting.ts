import { dataChanged, getDb, uid } from './db';
import { boxKey, type Gs1Data } from './gs1';
import type { Doos, DoosStatus, Telling, Vak } from './types';

export async function nieuweTelling(naam: string): Promise<Telling> {
  const t: Telling = { id: uid(), naam, gemaakt: Date.now() };
  await (await getDb()).put('tellingen', t);
  dataChanged();
  return t;
}

export async function tellingen(): Promise<Telling[]> {
  const all = await (await getDb()).getAll('tellingen');
  return all.sort((a, b) => b.gemaakt - a.gemaakt);
}

export async function hernoemTelling(id: string, naam: string): Promise<void> {
  const db = await getDb();
  const t = await db.get('tellingen', id);
  if (t) await db.put('tellingen', { ...t, naam });
  dataChanged();
}

export async function verwijderTelling(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['tellingen', 'vakken', 'dozen', 'fotos'], 'readwrite');
  for (const v of await tx.objectStore('vakken').index('telling').getAll(id)) {
    for (const key of await tx.objectStore('fotos').index('vak').getAllKeys(v.id)) await tx.objectStore('fotos').delete(key);
    await tx.objectStore('vakken').delete(v.id);
  }
  for (const key of await tx.objectStore('dozen').index('telling').getAllKeys(id)) await tx.objectStore('dozen').delete(key);
  await tx.objectStore('tellingen').delete(id);
  await tx.done;
  dataChanged();
}

export async function nieuwVak(tellingId: string, naam: string): Promise<Vak> {
  const db = await getDb();
  const bestaand = await db.getAllFromIndex('vakken', 'telling', tellingId);
  const v: Vak = { id: uid(), tellingId, naam, volgorde: bestaand.length, gemaakt: Date.now() };
  await db.put('vakken', v);
  dataChanged();
  return v;
}

export async function vakken(tellingId: string): Promise<Vak[]> {
  const all = await (await getDb()).getAllFromIndex('vakken', 'telling', tellingId);
  return all.sort((a, b) => a.volgorde - b.volgorde);
}

export async function hernoemVak(id: string, naam: string): Promise<void> {
  const db = await getDb();
  const v = await db.get('vakken', id);
  if (v) await db.put('vakken', { ...v, naam });
  dataChanged();
}

export async function verwijderVak(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['vakken', 'dozen', 'fotos'], 'readwrite');
  for (const key of await tx.objectStore('dozen').index('vak').getAllKeys(id)) await tx.objectStore('dozen').delete(key);
  for (const key of await tx.objectStore('fotos').index('vak').getAllKeys(id)) await tx.objectStore('fotos').delete(key);
  await tx.objectStore('vakken').delete(id);
  await tx.done;
  dataChanged();
}

export type ScanUitkomst =
  | { soort: 'nieuw'; doos: Doos }
  | { soort: 'al_gescand'; doos: Doos }
  | { soort: 'ander_vak'; doos: Doos; vak?: Vak }
  | { soort: 'bevestig_ean'; data: Gs1Data };

function nieuweDoos(data: Gs1Data, tellingId: string, vakId: string, status: DoosStatus = 'nieuw'): Doos {
  const d: Doos = {
    id: uid(),
    tellingId,
    vakId,
    soort: data.serial ? 'gs1' : 'ean',
    gtin: data.gtin,
    status,
    telStatus: 'niet_nodig',
    gescand: Date.now(),
    raw: data.raw,
  };
  if (data.serial) { d.serial = data.serial; d.sleutel = boxKey(data); }
  if (data.lot) d.lot = data.lot;
  if (data.expiry) d.expiry = data.expiry;
  return d;
}

/**
 * Verwerkt een gelezen code. Een doosje (GTIN+SN) telt binnen een telling maar één keer.
 * Codes zonder serienummer vragen eerst om bevestiging ("+1?").
 */
export async function registreerScan(data: Gs1Data, tellingId: string, vakId: string, startStatus: DoosStatus = 'nieuw'): Promise<ScanUitkomst> {
  const sleutel = boxKey(data);
  if (!sleutel) return { soort: 'bevestig_ean', data };
  const db = await getDb();
  const bestaand = await db.getFromIndex('dozen', 'sleutel', [tellingId, sleutel]);
  if (bestaand) {
    if (bestaand.vakId === vakId) return { soort: 'al_gescand', doos: bestaand };
    return { soort: 'ander_vak', doos: bestaand, vak: await db.get('vakken', bestaand.vakId) };
  }
  const doos = nieuweDoos(data, tellingId, vakId, startStatus);
  await db.put('dozen', doos);
  dataChanged();
  return { soort: 'nieuw', doos };
}

/** Voegt een doosje zonder serienummer toe na bevestiging. */
export async function voegEanToe(data: Gs1Data, tellingId: string, vakId: string, startStatus: DoosStatus = 'nieuw'): Promise<Doos> {
  const doos = nieuweDoos(data, tellingId, vakId, startStatus);
  await (await getDb()).put('dozen', doos);
  dataChanged();
  return doos;
}

export async function verplaatsDoos(doosId: string, vakId: string): Promise<void> {
  const db = await getDb();
  const d = await db.get('dozen', doosId);
  if (d) await db.put('dozen', { ...d, vakId, gescand: Date.now() });
  dataChanged();
}

export async function verwijderDoos(doosId: string): Promise<void> {
  await (await getDb()).delete('dozen', doosId);
  dataChanged();
}

export async function updateDoos(doosId: string, patch: Partial<Doos>): Promise<void> {
  const db = await getDb();
  const d = await db.get('dozen', doosId);
  if (d) await db.put('dozen', { ...d, ...patch });
  dataChanged();
}

export async function dozenInVak(vakId: string): Promise<Doos[]> {
  const all = await (await getDb()).getAllFromIndex('dozen', 'vak', vakId);
  return all.sort((a, b) => b.gescand - a.gescand);
}

export async function dozenInTelling(tellingId: string): Promise<Doos[]> {
  const all = await (await getDb()).getAllFromIndex('dozen', 'telling', tellingId);
  return all.sort((a, b) => b.gescand - a.gescand);
}

/** Productregel afvinken als verwerkt in Pharmacom (of het vinkje weghalen). */
export async function zetVerwerkt(tellingId: string, sleutel: string, stand: import('./types').VerwerktStand | undefined): Promise<void> {
  const db = await getDb();
  const t = await db.get('tellingen', tellingId);
  if (!t) return;
  const verwerkt = { ...(t.verwerkt ?? {}) };
  if (stand) verwerkt[sleutel] = stand;
  else delete verwerkt[sleutel];
  await db.put('tellingen', { ...t, verwerkt });
  dataChanged();
}
