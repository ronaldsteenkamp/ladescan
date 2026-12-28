/**
 * Schemawijzigingen van de IndexedDB-database, stap voor stap.
 *
 * Regels:
 * - Een bestaande stap verander je NOOIT meer: toestellen in het veld hebben die al uitgevoerd.
 * - Elke schemawijziging is een nieuwe stap achteraan; de databaseversie = het aantal stappen.
 * - Elke stap krijgt een test in `migraties.test.ts` (met fake-indexeddb), ook voor het
 *   bijwerken vanaf een database met gegevens uit de vorige versie.
 * - Stappen zijn additief (nieuwe stores/indexen, velden aanvullen). Gegevens verwijderen of een
 *   index uniek maken kan een upgrade laten mislukken op een toestel met afwijkende data: niet doen
 *   zonder overleg.
 */
import type { IDBPDatabase, IDBPTransaction, StoreNames } from 'idb';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tijdens een upgrade bestaan nog niet alle stores uit het huidige schema
type UpgradeDb = IDBPDatabase<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UpgradeTx = IDBPTransaction<any, StoreNames<any>[], 'versionchange'>;

export interface Migratie {
  /** korte omschrijving voor logboek en documentatie */
  omschrijving: string;
  stap: (db: UpgradeDb, tx: UpgradeTx) => void | Promise<void>;
}

export const MIGRATIES: Migratie[] = [
  {
    omschrijving: 'v1: producten, tellingen, vakken, dozen, foto’s, voorraad, training en AI-wachtrij',
    stap(db) {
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
  },
  {
    omschrijving: 'v2: meta-store (laatste productimport, back-upmomenten) en foto-index op telling',
    stap(db, tx) {
      db.createObjectStore('meta', { keyPath: 'sleutel' });
      tx.objectStore('fotos').createIndex('telling', 'tellingId');
    },
  },
  {
    omschrijving: 'v3: assortiment uit een Pharmacom-rapport (zoeken op naam, koppelen aan ZI)',
    stap(db) {
      db.createObjectStore('assortiment', { keyPath: 'zi' }).createIndex('hpk', 'hpk');
    },
  },
  {
    omschrijving: 'v4: voorraadstand uit een Pharmacom-inventarisatie-overzicht (vergelijken met de telling)',
    stap(db) {
      db.createObjectStore('inventarisatie', { keyPath: ['lokatie', 'intnr'] }).createIndex('intnr', 'intnr');
    },
  },
  {
    omschrijving: 'v5: vakfoto’s van een lade die nog op "Lade klaar" wachten (blijven bewaard als de app sluit)',
    stap(db) {
      db.createObjectStore('ladeFotos', { keyPath: 'vakId' }).createIndex('telling', 'tellingId');
    },
  },
  {
    omschrijving: 'v6: ladekasten en laden met de vaste vakindeling',
    stap(db) {
      db.createObjectStore('kasten', { keyPath: 'id' });
      db.createObjectStore('laden', { keyPath: 'id' }).createIndex('kast', 'kastId');
    },
  },
  {
    omschrijving: 'v7: gewenste voorraad per artikel, los van een telling',
    stap(db) {
      db.createObjectStore('wensen', { keyPath: 'id' });
    },
  },
];

export const DB_VERSIE = MIGRATIES.length;

/** Voert de stappen uit van `oud` (0 = nieuwe database) tot de huidige versie. */
export async function migreer(db: UpgradeDb, oud: number, nieuw: number, tx: UpgradeTx): Promise<void> {
  for (let v = oud; v < nieuw; v++) {
    const r = MIGRATIES[v].stap(db, tx);
    if (r) await r; // alleen awaiten als een stap echt asynchroon is (transactie blijft dan actief)
  }
}
