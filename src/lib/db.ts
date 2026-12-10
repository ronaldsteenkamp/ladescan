import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Doos, Foto, Product, ProductEdit, Telling, TrainingVoorbeeld, Vak, VoorraadRegel } from './types';

interface LadescanDB extends DBSchema {
  producten: { key: string; value: Product; indexes: { zi: string; rvg: string } };
  productEdits: { key: string; value: ProductEdit };
  tellingen: { key: string; value: Telling };
  vakken: { key: string; value: Vak; indexes: { telling: string } };
  dozen: {
    key: string;
    value: Doos;
    indexes: { telling: string; vak: string; sleutel: [string, string] };
  };
  fotos: { key: string; value: Foto; indexes: { vak: string } };
  /** Fase 2 */
  voorraad: { key: [string, string]; value: VoorraadRegel; indexes: { import: string } };
  /** Fase 2 */
  training: { key: string; value: TrainingVoorbeeld; indexes: { taak: string } };
  /** Wachtrij voor AI-analyses die offline zijn gemaakt (stap 3) */
  aiWachtrij: { key: string; value: { id: string; gemaakt: number; soort: string; payload: unknown } };
}

let dbPromise: Promise<IDBPDatabase<LadescanDB>> | undefined;

export function getDb(): Promise<IDBPDatabase<LadescanDB>> {
  dbPromise ??= openDB<LadescanDB>('ladescan', 1, {
    upgrade(db) {
      const p = db.createObjectStore('producten', { keyPath: 'gtin' });
      p.createIndex('zi', 'zi');
      p.createIndex('rvg', 'rvg');
      db.createObjectStore('productEdits', { keyPath: 'gtin' });
      db.createObjectStore('tellingen', { keyPath: 'id' });
      db.createObjectStore('vakken', { keyPath: 'id' }).createIndex('telling', 'tellingId');
      const d = db.createObjectStore('dozen', { keyPath: 'id' });
      d.createIndex('telling', 'tellingId');
      d.createIndex('vak', 'vakId');
      d.createIndex('sleutel', ['tellingId', 'sleutel']);
      db.createObjectStore('fotos', { keyPath: 'id' }).createIndex('vak', 'vakId');
      db.createObjectStore('voorraad', { keyPath: ['importId', 'zi'] }).createIndex('import', 'importId');
      db.createObjectStore('training', { keyPath: 'id' }).createIndex('taak', 'taak');
      db.createObjectStore('aiWachtrij', { keyPath: 'id' });
    },
  });
  return dbPromise;
}

/** Alleen voor tests: begin met een lege database. */
export async function resetDbForTests(): Promise<void> {
  if (dbPromise) (await dbPromise).close();
  dbPromise = undefined;
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('ladescan');
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

export function uid(): string {
  return crypto.randomUUID();
}

/** Eenvoudig signaal zodat schermen weten dat de data is veranderd. */
type Listener = () => void;
const listeners = new Set<Listener>();
export function onDataChanged(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function dataChanged(): void {
  for (const fn of listeners) fn();
}
