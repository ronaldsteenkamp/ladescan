import { dataChanged, getDb, uid } from './db';
import { boxKey, type Gs1Data } from './gs1';
import type { Doos, DoosStatus, Telling, Vak } from './types';

/** Een afgeronde telling is alleen-lezen. Heropenen kan expliciet (en wordt vastgelegd). */
export class TellingAfgerondFout extends Error {
  constructor() {
    super('Deze telling is afgerond. Heropen de telling om iets te wijzigen.');
    this.name = 'TellingAfgerondFout';
  }
}

async function magWijzigen(tellingId: string): Promise<void> {
  const t = await (await getDb()).get('tellingen', tellingId);
  if (t?.afgerond) throw new TellingAfgerondFout();
}

async function magDoosWijzigen(doosId: string): Promise<void> {
  const d = await (await getDb()).get('dozen', doosId);
  if (d) await magWijzigen(d.tellingId);
}

async function magVakWijzigen(vakId: string): Promise<void> {
  const v = await (await getDb()).get('vakken', vakId);
  if (v) await magWijzigen(v.tellingId);
}

export async function rondTellingAf(id: string): Promise<void> {
  await wijzigTelling(id, (t) =>
    t.afgerond ? t : { ...t, afgerond: Date.now(), historie: [...(t.historie ?? []), { op: Date.now(), actie: 'afgerond' }] },
  );
}

export async function heropenTelling(id: string): Promise<void> {
  await wijzigTelling(id, (t) => {
    if (!t.afgerond) return t;
    const { afgerond: _, ...rest } = t;
    return { ...rest, historie: [...(t.historie ?? []), { op: Date.now(), actie: 'heropend' }] };
  });
}

/** Lezen en schrijven in één transactie: geen verloren wijzigingen als er tegelijk iets anders gebeurt. */
async function wijzigTelling(id: string, f: (t: Telling) => Telling): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('tellingen', 'readwrite');
  const t = await tx.store.get(id);
  if (t) await tx.store.put(f(t));
  await tx.done;
  dataChanged();
}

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
  await wijzigTelling(id, (t) => ({ ...t, naam }));
}

export async function verwijderTelling(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['tellingen', 'vakken', 'dozen', 'fotos', 'ladeFotos', 'meta'], 'readwrite');
  await tx.objectStore('meta').delete(IDBKeyRange.bound(`film:${id}:`, `film:${id}:\uffff`));
  for (const key of await tx.objectStore('ladeFotos').index('telling').getAllKeys(id)) await tx.objectStore('ladeFotos').delete(key);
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
  await magWijzigen(tellingId);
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
  await magVakWijzigen(id);
  const db = await getDb();
  const v = await db.get('vakken', id);
  if (v) await db.put('vakken', { ...v, naam });
  dataChanged();
}

export async function verwijderVak(id: string): Promise<void> {
  await magVakWijzigen(id);
  const db = await getDb();
  const tx = db.transaction(['vakken', 'dozen', 'fotos', 'ladeFotos'], 'readwrite');
  await tx.objectStore('ladeFotos').delete(id);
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

export function nieuweDoos(data: Gs1Data, tellingId: string, vakId: string, status: DoosStatus = 'nieuw'): Doos {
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
  if (data.serial) {
    d.serial = data.serial;
    d.sleutel = boxKey(data);
  }
  if (data.lot) d.lot = data.lot;
  if (data.expiry) d.expiry = data.expiry;
  return d;
}

/**
 * Verwerkt een gelezen code. Een doosje (GTIN+SN) telt binnen een telling maar één keer.
 * Codes zonder serienummer vragen eerst om bevestiging ("+1?").
 *
 * Opzoeken en toevoegen gebeuren in één readwrite-transactie. IndexedDB voert overlappende
 * readwrite-transacties na elkaar uit, dus ook als de live-scanner en de vakfoto dezelfde code
 * tegelijk aanbieden, ontstaat er maar één doosje.
 */
export async function registreerScan(
  data: Gs1Data,
  tellingId: string,
  vakId: string,
  startStatus: DoosStatus = 'nieuw',
): Promise<ScanUitkomst> {
  const sleutel = boxKey(data);
  if (!sleutel) return { soort: 'bevestig_ean', data };
  const db = await getDb();
  const tx = db.transaction(['dozen', 'vakken', 'tellingen'], 'readwrite');
  if ((await tx.objectStore('tellingen').get(tellingId))?.afgerond) {
    tx.abort();
    await tx.done.catch(() => {});
    throw new TellingAfgerondFout();
  }
  const bestaand = await tx.objectStore('dozen').index('sleutel').get([tellingId, sleutel]);
  let uit: ScanUitkomst;
  if (bestaand) {
    uit =
      bestaand.vakId === vakId
        ? { soort: 'al_gescand', doos: bestaand }
        : { soort: 'ander_vak', doos: bestaand, vak: await tx.objectStore('vakken').get(bestaand.vakId) };
  } else {
    const doos = nieuweDoos(data, tellingId, vakId, startStatus);
    await tx.objectStore('dozen').put(doos);
    uit = { soort: 'nieuw', doos };
  }
  await tx.done;
  if (uit.soort === 'nieuw') dataChanged();
  return uit;
}

/** Voegt een doosje zonder serienummer toe na bevestiging. */
export async function voegEanToe(data: Gs1Data, tellingId: string, vakId: string, startStatus: DoosStatus = 'nieuw'): Promise<Doos> {
  await magWijzigen(tellingId);
  const doos = nieuweDoos(data, tellingId, vakId, startStatus);
  await (await getDb()).put('dozen', doos);
  dataChanged();
  return doos;
}

/**
 * Wijzigt een doosje met lezen en schrijven in één transactie, zodat een gelijktijdige wijziging
 * (verplaatsen, verwijderen, AI-antwoord) niet verloren gaat. Bestaat het doosje niet (meer), dan gebeurt er niets:
 * een verwijderd doosje komt nooit terug.
 * `controleerAfgerond`: weigeren bij een afgeronde telling (gebruikersacties; AI-antwoorden mogen wel).
 */
export async function wijzigDoos(
  doosId: string,
  f: (d: Doos) => Doos | undefined,
  opties: { controleerAfgerond?: boolean } = {},
): Promise<Doos | undefined> {
  const db = await getDb();
  const tx = db.transaction(['dozen', 'tellingen'], 'readwrite');
  const d = await tx.objectStore('dozen').get(doosId);
  let nieuw: Doos | undefined;
  if (d) {
    if (opties.controleerAfgerond && (await tx.objectStore('tellingen').get(d.tellingId))?.afgerond) {
      tx.abort();
      await tx.done.catch(() => {});
      throw new TellingAfgerondFout();
    }
    nieuw = f(d);
    if (nieuw) await tx.objectStore('dozen').put(nieuw);
  }
  await tx.done;
  if (nieuw) dataChanged();
  return nieuw;
}

export async function verplaatsDoos(doosId: string, vakId: string): Promise<void> {
  await wijzigDoos(doosId, (d) => ({ ...d, vakId, gescand: Date.now() }), { controleerAfgerond: true });
}

export async function verwijderDoos(doosId: string): Promise<void> {
  await magDoosWijzigen(doosId);
  await (await getDb()).delete('dozen', doosId);
  dataChanged();
}

export async function updateDoos(doosId: string, patch: Partial<Doos>): Promise<void> {
  await wijzigDoos(doosId, (d) => ({ ...d, ...patch }), { controleerAfgerond: true });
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
/** Mag ook bij een afgeronde telling: verwerken in Pharmacom gebeurt meestal na het tellen. */
/** Lokaties uit het Pharmacom-inventarisatie-overzicht die deze telling dekt (ook bij een afgeronde telling). */
export async function zetVergelijkLokaties(tellingId: string, lokaties: string[]): Promise<void> {
  await wijzigTelling(tellingId, (t) => ({ ...t, vergelijkLokaties: [...new Set(lokaties)].sort() }));
}

export async function zetVerwerkt(tellingId: string, sleutel: string, stand: import('./types').VerwerktStand | undefined): Promise<void> {
  await wijzigTelling(tellingId, (t) => {
    const verwerkt = { ...(t.verwerkt ?? {}) };
    if (stand) verwerkt[sleutel] = stand;
    else delete verwerkt[sleutel];
    return { ...t, verwerkt };
  });
}
