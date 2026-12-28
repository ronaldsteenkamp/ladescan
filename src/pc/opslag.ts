/**
 * Wat Ladescan voor pc bewaart: tellingen met goedkeuringen, opdrachten en de eigen opiatenlijst. Het overzicht en het
 * assortiment staan in de gewone database (lib/db.ts). Alles staat in de map van het programma op deze pc.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Stand } from '../koppel/bericht';
import { dataChanged, DB_NAAM } from '../lib/db';
import { laatsteInventarisatie, wisInventarisatie } from '../lib/inventarisatie';
import { voegWensenSamen, type Wens } from '../lib/wensen';
import type { ControleRegel, Goedkeuring, Opdracht } from './controle';
import { bezetteArtikelen, regelStand, type LogRegel } from './runner/logboek';

export interface TellingRecord {
  id: string;
  stand: Stand;
  ontvangen: number;
  lokaties?: string[];
  goedkeuringen: Record<string, Goedkeuring>;
}
export interface OpiaatRecord {
  intnr: string;
  toegevoegd: number;
}
export interface WensRecord {
  /** het id van de wens */
  id: string;
  wens: Wens;
}
interface PcDB extends DBSchema {
  tellingen: { key: string; value: TellingRecord };
  opdrachten: { key: string; value: Opdracht };
  opiaten: { key: string; value: OpiaatRecord };
  logboek: { key: number; value: LogRegel };
  wensen: { key: string; value: WensRecord };
}
export const PC_DB = 'ladescan-pc';
const DAG = 86_400_000;

let open: Promise<IDBPDatabase<PcDB>> | undefined;
function db(): Promise<IDBPDatabase<PcDB>> {
  open ??= openDB<PcDB>(PC_DB, 3, {
    upgrade(d, oud) {
      if (oud < 3) d.createObjectStore('wensen', { keyPath: 'id' });
      if (oud < 2) d.createObjectStore('logboek', { keyPath: 'id', autoIncrement: true });
      if (oud >= 1) return;
      d.createObjectStore('tellingen', { keyPath: 'id' });
      d.createObjectStore('opdrachten', { keyPath: 'nummer' });
      d.createObjectStore('opiaten', { keyPath: 'intnr' });
    },
    blocking() {
      void open?.then((d) => d.close());
      open = undefined;
    },
    terminated() {
      open = undefined;
    },
  });
  return open;
}

export const alleTellingen = async (): Promise<TellingRecord[]> =>
  (await (await db()).getAll('tellingen')).sort((a, b) => b.ontvangen - a.ontvangen);
export const alleOpdrachten = async (): Promise<Opdracht[]> =>
  (await (await db()).getAll('opdrachten')).sort((a, b) => b.gemaakt - a.gemaakt);
export const alleOpiaten = async (): Promise<OpiaatRecord[]> => (await db()).getAll('opiaten');

/** Op volgorde van schrijven. */
export const heelLogboek = async (): Promise<LogRegel[]> => (await db()).getAll('logboek');
export const logVan = async (opdracht: string) => (await heelLogboek()).filter((r) => r.opdracht === opdracht);
/** Klaar als het op de schijf staat, niet eerder: hierna mag er in Pharmacom worden opgeslagen. */
export async function bewaarLog(r: LogRegel): Promise<void> {
  const tx = (await db()).transaction('logboek', 'readwrite', { durability: 'strict' });
  await tx.store.add(r);
  await tx.done;
  dataChanged();
}

/** Vervangt de vorige stand van deze telling. False als er al een even nieuwe of nieuwere stand is. */
export async function bewaarStand(stand: Stand, nu = Date.now()): Promise<boolean> {
  const tx = (await db()).transaction('tellingen', 'readwrite');
  const oud = await tx.store.get(stand.telling.id);
  if (oud && oud.stand.volgnr >= stand.volgnr) return false;
  await tx.store.put({ goedkeuringen: {}, ...oud, id: stand.telling.id, stand, ontvangen: nu });
  await tx.done;
  dataChanged();
  return true;
}

async function wijzig(id: string, f: (t: TellingRecord) => void): Promise<void> {
  const tx = (await db()).transaction('tellingen', 'readwrite');
  const t = await tx.store.get(id);
  if (t) {
    f(t);
    await tx.store.put(t);
  }
  await tx.done;
  dataChanged();
}
export const zetLokaties = (id: string, lokaties: string[]) => wijzig(id, (t) => void (t.lokaties = lokaties));

/** De lokaties worden meteen vastgelegd, zodat ze onder een goedkeuring niet meer vanzelf verschuiven. */
export const keurGoed = (id: string, regels: ControleRegel[], lokaties: string[], nu = Date.now()) =>
  wijzig(id, (t) => {
    t.lokaties ??= lokaties;
    for (const r of regels) t.goedkeuringen[r.regel.sleutel] = { op: nu, vinger: r.vinger };
  });
export const trekGoedkeuringIn = (id: string, sleutel: string) => wijzig(id, (t) => void delete t.goedkeuringen[sleutel]);
export const markeerVervallen = (id: string, vingers: Map<string, string>) =>
  wijzig(id, (t) => {
    for (const [k, v] of vingers) if (t.goedkeuringen[k]?.vinger === v) t.goedkeuringen[k].vervallen = true;
  });

export async function verwijderTelling(id: string): Promise<void> {
  await (await db()).delete('tellingen', id);
  dataChanged();
}

/** Bewaart een opdracht, tenzij de telling intussen is veranderd of een artikel al in een andere opdracht staat. */
export async function bewaarOpdracht(o: Opdracht, volgnr: number): Promise<void> {
  const tx = (await db()).transaction(['tellingen', 'opdrachten', 'logboek'], 'readwrite');
  const t = await tx.objectStore('tellingen').get(o.tellingId);
  const bezet = bezetteArtikelen(
    await tx.objectStore('opdrachten').getAll(),
    await tx.objectStore('logboek').getAll(),
    o.tellingId,
    o.rapportTijd,
  );
  if (t?.stand.volgnr !== volgnr) throw new Error('De telling is net veranderd. Kijk de regels nog een keer na.');
  if (o.regels.some((r) => bezet.has(`${r.internNummer}|${r.lokatie}`)))
    throw new Error('Een van deze artikelen staat al in een opdracht.');
  await tx.objectStore('opdrachten').add(o);
  await tx.done;
  dataChanged();
}

/**
 * Haalt een opdracht uit de lijst. Is er in een echte ronde al iets mee gebeurd, dan blijft hij op de achtergrond bewaard,
 * met zijn logboek: anders komt een geboekt artikel weer vrij en kan het nog een keer worden geboekt.
 */
export async function verwijderOpdracht(nummer: string, nu = Date.now()): Promise<void> {
  const tx = (await db()).transaction(['opdrachten', 'logboek'], 'readwrite');
  const o = await tx.objectStore('opdrachten').get(nummer);
  if (o) {
    const log = (await tx.objectStore('logboek').getAll()).filter((l) => l.opdracht === nummer);
    if (o.regels.every((r) => regelStand(log, r.regelnummer).staat === 'open')) {
      void tx.objectStore('opdrachten').delete(nummer);
      for (const l of log) void tx.objectStore('logboek').delete(l.id!);
    } else void tx.objectStore('opdrachten').put({ ...o, ingetrokken: o.ingetrokken ?? nu, verwijderd: nu });
  }
  await tx.done;
  dataChanged();
}

/** Interne nummers uit een geplakte lijst: 5 tekens, elk nummer één keer. */
export function leesNummers(tekst: string): { goed: string[]; fout: string[] } {
  const alles = [
    ...new Set(
      tekst
        .toUpperCase()
        .split(/[\s,;]+/)
        .filter(Boolean),
    ),
  ];
  return { goed: alles.filter((n) => /^[A-Z0-9]{5}$/.test(n)), fout: alles.filter((n) => !/^[A-Z0-9]{5}$/.test(n)) };
}
export async function voegOpiatenToe(nummers: string[], nu = Date.now()): Promise<void> {
  const tx = (await db()).transaction('opiaten', 'readwrite');
  for (const intnr of nummers) void tx.store.put({ intnr, toegevoegd: nu });
  await tx.done;
  dataChanged();
}
export async function verwijderOpiaat(intnr: string): Promise<void> {
  await (await db()).delete('opiaten', intnr);
  dataChanged();
}

/** Ook ingetrokken wensen. */
export const alleWensRecords = async (): Promise<WensRecord[]> => (await db()).getAll('wensen');
/** Neemt wensen over, van de telefoon of van deze pc. Per artikel wint de nieuwste; wat er verder bij een wens staat, blijft. True als er iets is veranderd. */
export async function neemWensenOver(binnen: Wens[]): Promise<boolean> {
  const tx = (await db()).transaction('wensen', 'readwrite');
  const oud = new Map((await tx.store.getAll()).map((r) => [r.id, r]));
  const nieuw = voegWensenSamen(
    [...oud.values()].map((r) => r.wens),
    binnen,
  ).filter((w) => oud.get(w.id)?.wens !== w);
  for (const wens of nieuw) void tx.store.put({ ...oud.get(wens.id), id: wens.id, wens });
  await tx.done;
  if (nieuw.length) dataChanged();
  return nieuw.length > 0;
}

/** Bewaartermijn: tellingen, opdrachten en het overzicht. Het assortiment, de opiatenlijst en de wensen blijven. */
export async function ruimOp(dagen: number, nu = Date.now()): Promise<void> {
  const grens = nu - dagen * DAG;
  const tx = (await db()).transaction(['tellingen', 'opdrachten', 'logboek'], 'readwrite');
  let weg = 0;
  for (const t of await tx.objectStore('tellingen').getAll())
    if (t.ontvangen < grens) {
      weg++;
      void tx.objectStore('tellingen').delete(t.id);
    }
  for (const o of await tx.objectStore('opdrachten').getAll())
    if (o.gemaakt < grens) {
      weg++;
      void tx.objectStore('opdrachten').delete(o.nummer);
      for (const l of await tx.objectStore('logboek').getAll()) if (l.opdracht === o.nummer) void tx.objectStore('logboek').delete(l.id!);
    }
  await tx.done;
  if (weg) dataChanged();
  const meta = await laatsteInventarisatie();
  if (meta && meta.datum < grens) await wisInventarisatie();
}

function wisDatabase(naam: string): Promise<void> {
  return new Promise((ok, fout) => {
    const v = indexedDB.deleteDatabase(naam);
    v.onsuccess = () => ok();
    v.onerror = () => fout(v.error ?? new Error('wissen mislukt'));
  });
}
export async function wisDatabases(): Promise<void> {
  await Promise.all([wisDatabase(PC_DB), wisDatabase(DB_NAAM)]);
}
