/**
 * Wat Ladescan voor pc bewaart: tellingen met goedkeuringen, opdrachten en de eigen opiatenlijst. Het overzicht en het
 * assortiment staan in de gewone database (lib/db.ts). Alles staat in de map van het programma op deze pc.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Stand } from '../koppel/bericht';
import { dataChanged, DB_NAAM, getDb, type MetaWaarden } from '../lib/db';
import { laatsteInventarisatie, wisInventarisatie } from '../lib/inventarisatie';
import type { HuidigeInstelling } from '../lib/wensartikel';
import { maakWens, trekIn, voegWensenSamen, type Wens, type WensArtikel, type WensWaarden } from '../lib/wensen';
import { rapportTijd, type ControleRegel, type Goedkeuring, type Opdracht } from './controle';
import { bezetteArtikelen, regelStand, type LogRegel } from './runner/logboek';
import { bewaak, zelfIngesteld, type WensRecord } from './wens';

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
export const neemWensenOver = (binnen: Wens[]): Promise<boolean> => mengWensen(() => binnen);

async function mengWensen(binnen: (bestaand: Wens[]) => Wens[]): Promise<boolean> {
  const tx = (await db()).transaction('wensen', 'readwrite');
  const oud = new Map((await tx.store.getAll()).map((r) => [r.id, r]));
  const wensen = [...oud.values()].map((r) => r.wens);
  // eerst rekenen, dan pas schrijven: gaat er iets mis, dan is er niets veranderd
  const nieuw = voegWensenSamen(wensen, binnen(wensen)).filter((w) => oud.get(w.id)?.wens !== w);
  for (const wens of nieuw) void tx.store.put({ ...oud.get(wens.id), id: wens.id, wens });
  await tx.done;
  if (nieuw.length) dataChanged();
  return nieuw.length > 0;
}

/** Nieuwe of gewijzigde wens op deze pc. De goedkeuring van een gewijzigde wens vervalt vanzelf (zie wensVinger). */
export async function bewaarWensPc(artikel: WensArtikel, waarden: WensWaarden, nu = Date.now()): Promise<void> {
  await mengWensen((l) => [maakWens(l, artikel, waarden, nu)]);
}
export async function trekWensInPc(id: string, nu = Date.now()): Promise<void> {
  await mengWensen((l) => l.filter((w) => w.id === id && w.ingetrokken === undefined).map((w) => trekIn(w, nu)));
}

async function wijzigWensen(f: (r: WensRecord) => WensRecord): Promise<void> {
  const tx = (await db()).transaction('wensen', 'readwrite');
  const anders = (await tx.store.getAll()).flatMap((r) => {
    const n = f(r);
    return n === r ? [] : [n];
  });
  for (const r of anders) void tx.store.put(r);
  await tx.done;
  if (anders.length) dataChanged();
}
const wijzigWens = (id: string, f: (r: WensRecord) => WensRecord) => wijzigWensen((r) => (r.id === id ? f(r) : r));

/** `vingers`: per wens waar de gebruiker naar keek. Is de wens intussen veranderd, dan past de goedkeuring niet meer. */
export const keurWensenGoed = (vingers: Map<string, string>, nu = Date.now()) =>
  wijzigWensen((r) => {
    const vinger = vingers.get(r.id);
    return vinger === undefined ? r : { ...r, goedkeuring: { op: nu, vinger } };
  });
export const trekWensGoedkeuringIn = (id: string) => wijzigWens(id, ({ goedkeuring: _, ...r }) => r);
export const wijsWensAf = (id: string, gewijzigd: number, nu = Date.now()) =>
  wijzigWens(id, ({ goedkeuring: _, ...r }) => ({ ...r, afgewezen: { op: nu, gewijzigd } }));
export const zetWensTerug = (id: string) => wijzigWens(id, ({ afgewezen: _, ...r }) => r);
export const bevestigWens = (id: string, nu = Date.now()) => wijzigWens(id, (r) => ({ ...r, nogGewenst: nu }));
export const meldZelfIngesteld = (id: string, intnr: string, oud: HuidigeInstelling | undefined, nu = Date.now()) =>
  wijzigWens(id, (r) => zelfIngesteld(r, intnr, oud, nu));

/** Kijkt na of wat is ingesteld, nog zo in het nieuwste overzicht staat. */
export async function bewaakWensen(nu = Date.now()): Promise<void> {
  // in één keer gelezen: de regels en de tijd horen bij hetzelfde overzicht
  const tx = (await getDb()).transaction(['inventarisatie', 'meta']);
  const [inventaris, meta] = await Promise.all([
    tx.objectStore('inventarisatie').getAll(),
    tx.objectStore('meta').get('laatsteInventarisatie'),
  ]);
  const tijd = rapportTijd((meta?.waarde as MetaWaarden['laatsteInventarisatie'] | undefined)?.rapportDatum);
  // een tijd in de toekomst is niet te vergelijken met het moment van instellen
  if (tijd === undefined || tijd > nu + 60_000) return;
  await wijzigWensen((r) => bewaak(r, inventaris, tijd));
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
