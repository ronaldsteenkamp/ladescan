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
import { rapportTijd, type Afwijzing, type ControleRegel, type Goedkeuring, type Opdracht } from './controle';
import { bezetteArtikelen, regelStand, type LogRegel } from './runner/logboek';
import type { ParameterLog, ParameterOpdracht, ParameterRegel } from './runner/parameters';
import type { UitlopendLog, UitlopendOpdracht, UitlopendRegel } from './runner/uitlopend';
import { isUitlopendGoedTeKeuren, magOpUitlopend, pasUitlopendToe, type UitlopendArtikel, type UitlopendRecord } from './uitlopend';
import { bewaak, pasLogToe, wensVinger, zelfIngesteld, type WensRecord } from './wens';

export interface TellingRecord {
  id: string;
  stand: Stand;
  ontvangen: number;
  lokaties?: string[];
  goedkeuringen: Record<string, Goedkeuring>;
  /** ontbreekt in tellingen van voor 0.8.0 */
  afwijzingen?: Record<string, Afwijzing>;
}
export interface OpiaatRecord {
  intnr: string;
  toegevoegd: number;
}
type ElkeOpdracht = Opdracht | ParameterOpdracht | UitlopendOpdracht;
type ElkLog = LogRegel | ParameterLog | UitlopendLog;
interface PcDB extends DBSchema {
  tellingen: { key: string; value: TellingRecord };
  /** zonder `soort`: een voorraadopdracht */
  opdrachten: { key: string; value: ElkeOpdracht };
  opiaten: { key: string; value: OpiaatRecord };
  logboek: { key: number; value: ElkLog };
  wensen: { key: string; value: WensRecord };
  uitlopend: { key: string; value: UitlopendRecord };
}
export const PC_DB = 'ladescan-pc';
const DAG = 86_400_000;

let open: Promise<IDBPDatabase<PcDB>> | undefined;
function db(): Promise<IDBPDatabase<PcDB>> {
  open ??= openDB<PcDB>(PC_DB, 4, {
    upgrade(d, oud) {
      if (oud < 4) d.createObjectStore('uitlopend', { keyPath: 'id' });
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
const isVoorraad = (o: ElkeOpdracht): o is Opdracht => !('soort' in o);
const isVoorraadLog = (l: ElkLog): l is LogRegel => l.modus === 'proef' || l.modus === 'echt';
/** De voorraadopdrachten; die van Gewenste voorraad en Uitlopend staan er niet bij. */
export const alleOpdrachten = async (): Promise<Opdracht[]> =>
  (await (await db()).getAll('opdrachten')).filter(isVoorraad).sort((a, b) => b.gemaakt - a.gemaakt);
export const alleOpiaten = async (): Promise<OpiaatRecord[]> => (await db()).getAll('opiaten');

/** Op volgorde van schrijven. */
export const heelLogboek = async (): Promise<LogRegel[]> => (await (await db()).getAll('logboek')).filter(isVoorraadLog);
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
    for (const r of regels) {
      t.goedkeuringen[r.regel.sleutel] = { op: nu, vinger: r.vinger };
      delete t.afwijzingen?.[r.regel.sleutel];
    }
  });
/** Dit middel komt niet in een opdracht. Een goedkeuring die er al was, vervalt. */
export const wijsAf = (id: string, r: ControleRegel, lokaties: string[], nu = Date.now()) =>
  wijzig(id, (t) => {
    t.lokaties ??= lokaties;
    t.afwijzingen = { ...t.afwijzingen, [r.regel.sleutel]: { op: nu, vinger: r.vinger } };
    delete t.goedkeuringen[r.regel.sleutel];
  });
export const zetTerug = (id: string, sleutel: string) => wijzig(id, (t) => void delete t.afwijzingen?.[sleutel]);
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
    (await tx.objectStore('opdrachten').getAll()).filter(isVoorraad),
    (await tx.objectStore('logboek').getAll()).filter(isVoorraadLog),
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
  if (o && isVoorraad(o)) {
    const log = (await tx.objectStore('logboek').getAll()).filter(isVoorraadLog).filter((l) => l.opdracht === nummer);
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

/** Na "Handmatig bekijken" omdat de autorunner het niet kon: de gebruiker wil het nog een keer proberen. */
export const probeerWensOpnieuw = (id: string) => wijzigWens(id, ({ mislukt: _, ...r }) => r);

const isGoed = (r: WensRecord | undefined, regel: ParameterRegel) =>
  !!r && r.wens.ingetrokken === undefined && r.goedkeuring?.vinger === wensVinger(r.wens, regel.internNummer);

/** Bewaart de opdracht en zet de wensen op In opdracht. Weigert als er intussen iets is veranderd. */
export async function bewaarParameterOpdracht(o: ParameterOpdracht): Promise<void> {
  const tx = (await db()).transaction(['opdrachten', 'wensen'], 'readwrite');
  if (o.modus === 'instellen') {
    const records = await Promise.all(o.regels.map((r) => tx.objectStore('wensen').get(r.wens)));
    if (records.some((r, n) => !isGoed(r, o.regels[n]) || r!.onzeker))
      throw new Error('Een van de wensen is net veranderd. Kijk ze nog een keer na.');
    for (const r of records) void tx.objectStore('wensen').put({ ...r!, opdracht: o.nummer });
  }
  await tx.objectStore('opdrachten').add(o);
  await tx.done;
  dataChanged();
}
export const wensNogGoed = async (r: ParameterRegel) => isGoed(await (await db()).get('wensen', r.wens), r);

/** Logboek en wens in één keer: klaar als het op de schijf staat, en pas daarna mag er in Pharmacom worden opgeslagen. */
export async function bewaarParameterLog(l: ParameterLog, regel?: ParameterRegel): Promise<void> {
  const tx = (await db()).transaction(['logboek', 'wensen'], 'readwrite', { durability: 'strict' });
  const r = regel && (await tx.objectStore('wensen').get(regel.wens));
  if (r) void tx.objectStore('wensen').put(pasLogToe(r, l, regel));
  await tx.objectStore('logboek').add(l);
  await tx.done;
  dataChanged();
}
/** De laatste opdracht voor Gewenste voorraad, met zijn logboek. */
export async function laatsteParameterRonde(): Promise<{ opdracht: ParameterOpdracht; log: ParameterLog[] } | undefined> {
  const tx = (await db()).transaction(['opdrachten', 'logboek']);
  const [opdrachten, log] = await Promise.all([tx.objectStore('opdrachten').getAll(), tx.objectStore('logboek').getAll()]);
  const [opdracht] = opdrachten
    .filter((o): o is ParameterOpdracht => 'soort' in o && o.soort === 'parameters')
    .sort((a, b) => b.gemaakt - a.gemaakt);
  if (!opdracht) return undefined;
  return { opdracht, log: log.filter((l): l is ParameterLog => l.opdracht === opdracht.nummer) };
}
// ---- uitlopende artikelen ----

export const alleUitlopend = async (): Promise<UitlopendRecord[]> => (await db()).getAll('uitlopend');
/** Voegt toe aan de lijst. Wat er al in stond, blijft zoals het is. Geeft het aantal nieuwe. */
export async function voegUitlopendToe(artikelen: UitlopendArtikel[], nu = Date.now()): Promise<number> {
  const tx = (await db()).transaction('uitlopend', 'readwrite');
  const er = new Set(await tx.store.getAllKeys());
  const nieuw = artikelen.filter((a) => !er.has(a.id));
  for (const a of nieuw) void tx.store.put({ ...a, toegevoegd: nu });
  await tx.done;
  if (nieuw.length) dataChanged();
  return nieuw.length;
}
export async function haalUitlopendWeg(ids: string[]): Promise<void> {
  const tx = (await db()).transaction('uitlopend', 'readwrite');
  for (const id of ids) void tx.store.delete(id);
  await tx.done;
  dataChanged();
}
/** De letter die er nu staat, mag U worden. Is er intussen iets veranderd, dan blijft het artikel zoals het is. */
export async function keurUitlopendGoed(artikelen: { id: string; intnr: string; waarde: string }[], nu = Date.now()): Promise<void> {
  const tx = (await db()).transaction('uitlopend', 'readwrite');
  for (const { id, intnr, waarde } of artikelen) {
    const r = await tx.store.get(id);
    if (r && isUitlopendGoedTeKeuren(r, intnr) && r.gelezen!.waarde === waarde)
      void tx.store.put({ ...r, akkoord: { op: nu, intnr, waarde } });
  }
  await tx.done;
  dataChanged();
}
export async function trekUitlopendIn(id: string): Promise<void> {
  const tx = (await db()).transaction('uitlopend', 'readwrite');
  const r = await tx.store.get(id);
  if (r) {
    const { akkoord: _, ...zonder } = r;
    void tx.store.put(zonder);
  }
  await tx.done;
  dataChanged();
}
export async function bewaarUitlopendOpdracht(o: UitlopendOpdracht): Promise<void> {
  const tx = (await db()).transaction(['opdrachten', 'uitlopend'], 'readwrite');
  if (o.modus === 'uitlopend_zetten') {
    const records = await Promise.all(o.regels.map((r) => tx.objectStore('uitlopend').get(r.id)));
    if (records.some((r, n) => !magOpUitlopend(r, o.regels[n]))) throw new Error('De lijst is net veranderd. Kijk hem nog een keer na.');
  }
  await tx.objectStore('opdrachten').add(o);
  await tx.done;
  dataChanged();
}
export async function uitlopendNogGoed(r: UitlopendRegel, modus: UitlopendOpdracht['modus']): Promise<boolean> {
  const er = await (await db()).get('uitlopend', r.id);
  return modus === 'uitlopend_kijken' ? !!er : magOpUitlopend(er, r);
}
/** Logboek en lijst in één keer: klaar als het op de schijf staat, en pas daarna mag er in Pharmacom worden opgeslagen. */
export async function bewaarUitlopendLog(l: UitlopendLog, regel?: UitlopendRegel): Promise<void> {
  const tx = (await db()).transaction(['logboek', 'uitlopend'], 'readwrite', { durability: 'strict' });
  const r = regel && (await tx.objectStore('uitlopend').get(regel.id));
  if (r) void tx.objectStore('uitlopend').put(pasUitlopendToe(r, l, regel));
  await tx.objectStore('logboek').add(l);
  await tx.done;
  dataChanged();
}

/** Er loopt geen ronde (meer): wat niet aan de beurt kwam, is weer gewoon goedgekeurd. */
export const maakWensenVrij = () =>
  wijzigWensen((r) => {
    if (!r.opdracht) return r;
    const { opdracht: _, ...vrij } = r;
    return vrij;
  });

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
