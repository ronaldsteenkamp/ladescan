import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DB_VERSIE, migreer } from './migraties';
import type {
  AiTaak,
  AssortimentArtikel,
  Doos,
  Foto,
  ImportRapport,
  InventarisRegel,
  Kast,
  Lade,
  LadeFoto,
  Product,
  ProductEdit,
  Telling,
  TrainingVoorbeeld,
  Vak,
  VoorraadRegel,
  GtinVoorstel,
} from './types';
import type { Wens } from './wensen';

/** Losse waarden die bij de database horen (niet bij de instellingen in localStorage). */
export interface MetaWaarden {
  laatsteImport: ImportRapport;
  /** tijdstip van de laatste back-up-export */
  laatsteBackup: number;
  /** v3: laatste Pharmacom-rapport */
  laatsteAssortiment: { bestand: string; datum: number; rapportDatum?: string; soort: string; aantal: number };
  /** laatste "Lokaal assortiment" van Brocacef (Excel); naast het Pharmacom-rapport, niet in plaats ervan */
  laatsteBrocacef: { bestand: string; datum: number; rapportDatum?: string; soort: string; aantal: number; alBekend: number };
  /** laatste lijst met GTIN (Excel); vult het Pharmacom-assortiment aan */
  laatsteGtinlijst: { bestand: string; datum: number; aantal: number };
  /** versie van het gedeelde assortiment (via de Worker) dat dit toestel heeft */
  teamAssortiment: { versie: string; opgehaald: number; aantal: number };
  /** v4: laatste Pharmacom-inventarisatie-overzicht */
  laatsteInventarisatie: {
    bestand: string;
    datum: number;
    rapportDatum?: string;
    aantal: number;
    lokaties: { code: string; naam: string; artikelen: number }[];
  };
  /** voorstellen om onbekende GTIN's te koppelen, per GTIN */
  gtinVoorstellen: Record<string, GtinVoorstel>;
}
export interface MetaRecord {
  /** `film:…`: een gefilmde kolom die nog niet is opgeslagen (filmconcept.ts) */
  sleutel: keyof MetaWaarden | `film:${string}`;
  waarde: unknown;
}

export interface LadescanDB extends DBSchema {
  producten: { key: string; value: Product; indexes: { zi: string; rvg: string } };
  productEdits: { key: string; value: ProductEdit };
  tellingen: { key: string; value: Telling };
  vakken: { key: string; value: Vak; indexes: { telling: string } };
  dozen: {
    key: string;
    value: Doos;
    indexes: { telling: string; vak: string; sleutel: [string, string] };
  };
  fotos: { key: string; value: Foto; indexes: { vak: string; telling: string } };
  /** Fase 2 */
  voorraad: { key: [string, string]; value: VoorraadRegel; indexes: { import: string } };
  /** Fase 2 */
  training: { key: string; value: TrainingVoorbeeld; indexes: { taak: string } };
  /** Wachtrij voor AI-analyses die offline zijn gemaakt (stap 3) */
  aiWachtrij: { key: string; value: AiTaak };
  /** v2: losse waarden (laatste import, laatste back-up) */
  meta: { key: string; value: MetaRecord };
  /** v3: assortiment uit een Pharmacom-rapport */
  assortiment: { key: string; value: AssortimentArtikel; indexes: { hpk: string } };
  /** v4: voorraadstand uit een Pharmacom-inventarisatie-overzicht, per lokatie en intern nummer */
  inventarisatie: { key: [string, string]; value: InventarisRegel; indexes: { intnr: string } };
  /** v5: vakfoto's van een lade die nog op "Lade klaar" wachten */
  ladeFotos: { key: string; value: LadeFoto; indexes: { telling: string } };
  /** v6: ladekasten */
  kasten: { key: string; value: Kast };
  /** v6: laden met vaste vakindeling */
  laden: { key: string; value: Lade; indexes: { kast: string } };
  /** v7: gewenste voorraad, ook ingetrokken wensen */
  wensen: { key: string; value: Wens };
}

export const DB_NAAM = 'ladescan';
let dbPromise: Promise<IDBPDatabase<LadescanDB>> | undefined;

/** Wordt aangeroepen als een andere tab een nieuwere databaseversie opent: deze tab moet herladen. */
let bijVerouderd: () => void = () => {};
export function onDatabaseVerouderd(fn: () => void): void {
  bijVerouderd = fn;
}

export function openLadescanDb(naam = DB_NAAM, versie = DB_VERSIE): Promise<IDBPDatabase<LadescanDB>> {
  return openDB<LadescanDB>(naam, versie, {
    async upgrade(db, oud, nieuw, tx) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await migreer(db as IDBPDatabase<any>, oud, nieuw ?? versie, tx as never);
    },
    blocking() {
      // een nieuwere versie van de app wil de database bijwerken: loslaten en herladen
      void dbPromise?.then((db) => db.close());
      dbPromise = undefined;
      bijVerouderd();
    },
    terminated() {
      dbPromise = undefined;
    },
  });
}

export function getDb(): Promise<IDBPDatabase<LadescanDB>> {
  dbPromise ??= openLadescanDb();
  return dbPromise;
}

export async function getMeta<K extends keyof MetaWaarden>(sleutel: K): Promise<MetaWaarden[K] | undefined> {
  const r = await (await getDb()).get('meta', sleutel);
  return r?.waarde as MetaWaarden[K] | undefined;
}

export async function zetMeta<K extends keyof MetaWaarden>(sleutel: K, waarde: MetaWaarden[K]): Promise<void> {
  await (await getDb()).put('meta', { sleutel, waarde });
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
