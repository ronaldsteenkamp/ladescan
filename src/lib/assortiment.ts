/**
 * Pharmacom-rapporten "Apotheek assortiment" en "Overzicht taxebestand" (afdruk als tekst, vaste kolommen),
 * de Excel-export "Lokaal assortiment" van Brocacef en een Pharmacom-lijst met GTIN (Excel; zie verderop).
 *
 * De rapporten hebben geen GTIN; de lijst met GTIN vult het Pharmacom-assortiment daarmee aan. Ze dienen om een onbekend doosje (GTIN niet in de productlijst) op naam
 * te zoeken en te koppelen aan een ZI-nummer. De koppeling GTIN → ZI wordt daarna als productaanvulling
 * onthouden. De inhoud valt onder de licentie van Z-Index: alleen op het toestel en (gedeeld, achter het
 * toegangstoken) in de Worker; nooit in back-ups of de repo. Zie teamassortiment.ts.
 *
 * Indeling per artikel (posities volgens de kopregels van het rapport):
 *   Intnr Groep Memo/st  Inkoophv WOG  Etiketnaam                  Naam                     Datum uit
 *             Cod:       HP-nr  PP-nr  BP-nr    ZI-nr      HPK-nr MKS-nr  RVG-nummers    Fabr. ...
 *             Ver: / Inf: / Tax: / ...   (genegeerd)
 *   -----------------------------------------------------------------------------------------------
 */
import { normEenheid } from './csv';
import { dataChanged, getDb, getMeta, zetMeta } from './db';
import { isValidGtin, toGtin14 } from './gs1';
import type { AssortimentArtikel, Eenheid } from './types';
import { excelDatum, isZip, leesXlsx } from './xlsx';

export type RapportSoort = 'assortiment' | 'taxe' | 'brocacef' | 'gtinlijst';

export interface RapportUitslag {
  soort: RapportSoort;
  /** datum en tijd uit de kop van het rapport, bijv. "14-12-2026 14:24" */
  rapportDatum?: string;
  artikelen: AssortimentArtikel[];
  /** artikelen zonder ZI-nummer (dienstverlening, hulpmiddelen zonder taxe-code): niet bruikbaar voor koppelen */
  zonderZi: number;
  /** lijst met GTIN: artikelen met een ZI-nummer maar zonder geldige GTIN */
  zonderGtin?: number;
}

const SCHEIDING = /^-{40,}\s*$/;
const KOP = /^Pharmacom\s.*\s(Apotheek assortiment|Overzicht taxebestand)\s.*?(\d{2}-\d{2}-\d{4} \d{2}:\d{2})/;

/** Herkent een Pharmacom-assortiments- of taxerapport aan de eerste kopregel. */
export function isPharmacomRapport(tekst: string): boolean {
  return tekst
    .slice(0, 4000)
    .split(/\r\n|\r|\n/)
    .some((r) => KOP.test(r));
}

/** "30ST" → 30 stuks, "10ML" → 10 ml, "500G" → 500 g. */
export function leesInkoophoeveelheid(s: string): { verpakking?: number; eenheid?: Eenheid } {
  const m = /^(\d+(?:[.,]\d+)?)\s*([A-Za-z]+)$/.exec(s.trim());
  if (!m) return {};
  const n = Number(m[1].replace(',', '.'));
  const eenheid = normEenheid(m[2]);
  return { verpakking: n > 0 && Number.isFinite(n) ? n : undefined, eenheid };
}

/** Leest de hoofdregel van een artikel (vaste kolommen). */
function leesHoofdregel(r: string): Pick<AssortimentArtikel, 'intnr' | 'naam' | 'etiketnaam' | 'verpakking' | 'eenheid' | 'vervallen'> {
  const intnr = r.slice(0, 5).trim();
  const { verpakking, eenheid } = leesInkoophoeveelheid(r.slice(21, 30));
  const etiketnaam = r.slice(35, 63).trim();
  const naam = r.slice(63, 114).trim() || etiketnaam;
  const uit = /\d{2}-\d{2}-\d{4}/.exec(r.slice(110));
  return { intnr, naam, etiketnaam: etiketnaam || undefined, verpakking, eenheid, vervallen: uit?.[0] };
}

/** Leest ZI, HPK en RVG uit de regel "Cod:". */
function leesCodregel(r: string): Pick<AssortimentArtikel, 'hpk' | 'rvg'> & { zi?: string } {
  // ZI en HPK zijn de eerste twee getallen van 8 cijfers (na HP-, PP- en BP-nummer van 6 cijfers)
  const m = /(?:^|\s)(\d{8})\s+(\d{8})(?=\s|$)/.exec(r.slice(14, 70));
  const rvg = r.slice(77, 93).trim().replace(/\s+/g, ' ');
  return { zi: m?.[1], hpk: m?.[2], rvg: rvg || undefined };
}

/** Leest een volledig rapport. Gooit een fout als het geen Pharmacom-rapport is. */
export function leesPharmacomRapport(tekst: string): RapportUitslag {
  const regels = tekst.split(/\r\n|\r|\n/);
  let soort: RapportSoort | undefined;
  let rapportDatum: string | undefined;
  for (const r of regels.slice(0, 50)) {
    const k = KOP.exec(r);
    if (k) {
      soort = k[1] === 'Apotheek assortiment' ? 'assortiment' : 'taxe';
      rapportDatum = k[2];
      break;
    }
  }
  if (!soort) throw new Error('Dit is geen Pharmacom-rapport "Apotheek assortiment" of "Overzicht taxebestand".');

  const perZi = new Map<string, AssortimentArtikel>();
  let zonderZi = 0;
  let hoofd: ReturnType<typeof leesHoofdregel> | undefined;
  let codGezien = false;

  const sluit = () => {
    if (hoofd && !codGezien && hoofd.intnr) zonderZi++;
    hoofd = undefined;
    codGezien = false;
  };

  for (const r of regels) {
    if (!r.trim()) continue;
    if (SCHEIDING.test(r)) {
      sluit();
      continue;
    }
    if (KOP.test(r) || r.startsWith('Intnr ')) continue;
    const ingesprongen = /^\s/.test(r);
    if (!ingesprongen) {
      // nieuwe hoofdregel: intern nummer (5 tekens), spatie, groep
      if (/^[A-Z0-9]{5} /.test(r) && r.length > 63) {
        sluit();
        hoofd = leesHoofdregel(r);
      }
      continue;
    }
    if (hoofd && !codGezien && /^\s+Cod:/.test(r)) {
      codGezien = true;
      const c = leesCodregel(r);
      if (!c.zi || c.zi === '00000000' || c.zi === '90909090') {
        zonderZi++;
        continue;
      }
      const artikel: AssortimentArtikel = { zi: c.zi, ...hoofd, hpk: c.hpk, rvg: c.rvg };
      for (const k of Object.keys(artikel) as (keyof AssortimentArtikel)[]) if (artikel[k] === undefined) delete artikel[k];
      // hetzelfde ZI twee keer (bijv. vervallen en actueel): de niet-vervallen versie wint
      const oud = perZi.get(c.zi);
      if (!oud || (oud.vervallen && !artikel.vervallen)) perZi.set(c.zi, artikel);
    }
  }
  sluit();
  return { soort, rapportDatum, artikelen: [...perZi.values()], zonderZi };
}

// ---- Brocacef "Lokaal assortiment" (Excel-export uit Brokis) -----------------------------
//
// Kopregels ("Lokaal assortiment", "Aanmaakdatum:", selectie), dan de kolomkop
//   Artikelnummer | Artikelnaam | Inkoop-verpakking | Voorkeur-controle | Voorkeur | Voorkeurreden | ...
// Het artikelnummer is het ZI-nummer. Artikelen zonder ZI hebben een eigen Brocacef-nummer (70xxxxxx)
// of hun EAN als nummer; die zijn niet bruikbaar om te koppelen. De artikelnaam is een kolom van
// 35 tekens met rechts een leverancierscode ("A-CQ tab 100mg                30036").

/** ZI-nummer: 8 cijfers, het laatste is een controlecijfer (elfproef, gewichten 8 t/m 2). */
export function isGeldigZi(zi: string): boolean {
  if (!/^\d{8}$/.test(zi)) return false;
  let som = 0;
  for (let i = 0; i < 7; i++) som += Number(zi[i]) * (8 - i);
  const controle = (11 - (som % 11)) % 11;
  return controle < 10 && controle === Number(zi[7]);
}

const BROCACEF_NAAMBREEDTE = 35;

/** Haalt de leverancierscode rechts uit de Brocacef-naam. Bij twijfel blijft de naam heel. */
export function brocacefNaam(ruw: string): string {
  const t = ruw.trimEnd();
  const metRuimte = /^(.*\S)\s{2,}\S+$/.exec(t);
  if (metRuimte) return metRuimte[1];
  // kolom precies vol en één spatie: alleen een code zonder kleine letters ("4118", "EU/PA") weghalen,
  // niet iets als "60x90cm536092" waar de maat aan de code vastzit
  if (t.length === BROCACEF_NAAMBREEDTE) {
    const enkel = /^(.*\S)\s([0-9A-Z/.-]+)$/.exec(t);
    if (enkel) return enkel[1];
  }
  return t.trim();
}

const kopCel = (s: string | undefined) => (s ?? '').replace(/[\s-]+/g, '').toLowerCase();

function brocacefKop(rijen: string[][]): { rij: number; nummer: number; naam: number; verpakking: number } | undefined {
  for (let i = 0; i < Math.min(rijen.length, 40); i++) {
    const k = rijen[i].map(kopCel);
    const nummer = k.indexOf('artikelnummer');
    const naam = k.indexOf('artikelnaam');
    if (nummer >= 0 && naam >= 0) return { rij: i, nummer, naam, verpakking: k.findIndex((c) => c.startsWith('inkoopverpakking')) };
  }
  return undefined;
}

/** Herkent de Excel-export "Lokaal assortiment" van Brocacef (Brokis). */
export function isBrocacefAssortiment(rijen: string[][]): boolean {
  const titel = rijen.slice(0, 10).some((r) => r.some((c) => c.trim().toLowerCase() === 'lokaal assortiment'));
  return titel && !!brocacefKop(rijen);
}

/** Leest het lokaal assortiment van Brocacef. Gooit een fout als de kolommen ontbreken. */
export function leesBrocacefAssortiment(rijen: string[][]): RapportUitslag {
  const kop = brocacefKop(rijen);
  if (!kop || !isBrocacefAssortiment(rijen)) throw new Error('Dit Excel-bestand is geen "Lokaal assortiment" van Brocacef.');
  const aanmaak = rijen.slice(0, kop.rij).find((r) => kopCel(r[0]).startsWith('aanmaakdatum'));
  const rapportDatum = aanmaak ? excelDatum(aanmaak.find((c, i) => i > 0 && c.trim()) ?? '') : undefined;

  const perZi = new Map<string, AssortimentArtikel>();
  let zonderZi = 0;
  for (const r of rijen.slice(kop.rij + 1)) {
    const nummer = (r[kop.nummer] ?? '').trim();
    const ruweNaam = r[kop.naam] ?? '';
    if (!nummer && !ruweNaam.trim()) continue;
    if (!isGeldigZi(nummer)) {
      zonderZi++;
      continue;
    }
    if (perZi.has(nummer)) continue; // zelfde artikel met een andere voorkeur (bijv. parallel en niet-parallel)
    const naam = brocacefNaam(ruweNaam);
    const artikel: AssortimentArtikel = { zi: nummer, naam };
    // de volledige naam met leverancierscode blijft vindbaar als etiketnaam
    if (ruweNaam.trim() !== naam) artikel.etiketnaam = ruweNaam.trim().replace(/\s+/g, ' ');
    const inkoop = kop.verpakking >= 0 ? (r[kop.verpakking] ?? '').trim().split(/\s+/)[0] : '';
    const { verpakking, eenheid } = leesInkoophoeveelheid(inkoop);
    if (verpakking !== undefined) artikel.verpakking = verpakking;
    if (eenheid) artikel.eenheid = eenheid;
    perZi.set(nummer, artikel);
  }
  return { soort: 'brocacef', rapportDatum, artikelen: [...perZi.values()], zonderZi };
}

// ---- Pharmacom-lijst met GTIN (Excel) -----------------------------------------------------
//
// Een export van Pharmacom (lokatie, intern nummer, naam, verpakking, voorraad) met daarachter de kolommen
// "GTIN" en "ZI-nummer". Daarmee herkent de app een gescand doosje direct, zonder het eerst te koppelen.

function gtinlijstKop(
  rijen: string[][],
): { rij: number; intnr: number; naam: number; verpakking: number; gtin: number; zi: number } | undefined {
  for (let i = 0; i < Math.min(rijen.length, 40); i++) {
    const k = rijen[i].map(kopCel);
    const gtin = k.indexOf('gtin');
    const zi = k.findIndex((c) => c === 'zinummer' || c === 'zinr' || c === 'zi');
    const naam = k.indexOf('naam');
    if (gtin >= 0 && zi >= 0 && naam >= 0) {
      return { rij: i, intnr: k.indexOf('internnummer'), naam, verpakking: k.findIndex((c) => c.startsWith('verpak')), gtin, zi };
    }
  }
  return undefined;
}

/** Herkent een Excel-lijst met de kolommen GTIN, ZI-nummer en naam (zoals een Pharmacom-export met GTIN). */
export function isGtinlijst(rijen: string[][]): boolean {
  return !!gtinlijstKop(rijen);
}

/** Leest een lijst met GTIN. Elk ZI-nummer één keer; een ongeldige GTIN wordt weggelaten, het artikel niet. */
export function leesGtinlijst(rijen: string[][]): RapportUitslag {
  const kop = gtinlijstKop(rijen);
  if (!kop) throw new Error('In dit Excel-bestand staan geen kolommen GTIN, ZI-nummer en naam.');
  const perZi = new Map<string, AssortimentArtikel>();
  const gtins = new Set<string>();
  let zonderZi = 0;
  let zonderGtin = 0;
  for (const r of rijen.slice(kop.rij + 1)) {
    const naam = (r[kop.naam] ?? '').trim().replace(/\s+/g, ' ');
    const zi = (r[kop.zi] ?? '').trim();
    if (!naam && !zi) continue;
    if (!isGeldigZi(zi)) {
      zonderZi++;
      continue;
    }
    if (perZi.has(zi)) continue;
    const artikel: AssortimentArtikel = { zi, naam };
    const ruweGtin = (r[kop.gtin] ?? '').replace(/\D/g, '');
    const gtin = isValidGtin(ruweGtin) ? toGtin14(ruweGtin) : undefined;
    // dezelfde GTIN bij een tweede ZI-nummer: niet eenduidig, alleen de eerste houden
    if (gtin && !gtins.has(gtin)) {
      artikel.gtin = gtin;
      gtins.add(gtin);
    } else zonderGtin++;
    const intnr = kop.intnr >= 0 ? (r[kop.intnr] ?? '').trim() : '';
    if (intnr) artikel.intnr = intnr;
    const { verpakking, eenheid } = leesInkoophoeveelheid(kop.verpakking >= 0 ? (r[kop.verpakking] ?? '') : '');
    if (verpakking !== undefined) artikel.verpakking = verpakking;
    if (eenheid) artikel.eenheid = eenheid;
    perZi.set(zi, artikel);
  }
  return { soort: 'gtinlijst', artikelen: [...perZi.values()], zonderZi, zonderGtin };
}

/** Leest een Excel-bestand: een lijst met GTIN of het "Lokaal assortiment" van Brocacef. */
export function leesExcelAssortiment(rijen: string[][]): RapportUitslag {
  return isGtinlijst(rijen) ? leesGtinlijst(rijen) : leesBrocacefAssortiment(rijen);
}

/** Leest een bestand als tekst: UTF-8 als dat klopt, anders Windows-1252 (zoals Pharmacom het schrijft). */
export async function leesTekst(f: Blob): Promise<string> {
  const buf = await f.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

/** Is het bestand een Excel-bestand (.xlsx)? Kijkt naar de inhoud, niet naar de naam. */
export async function isExcelBestand(f: Blob): Promise<boolean> {
  return isZip(new Uint8Array(await f.slice(0, 4).arrayBuffer()));
}

/** Leest een Pharmacom-rapport, het Brocacef-assortiment of een lijst met GTIN (.xlsx) en bewaart het assortiment. */
export async function importeerRapportBestand(f: File): Promise<RapportUitslag & Bewaard> {
  const uitslag = (await isExcelBestand(f)) ? leesExcelAssortiment(await leesXlsx(f)) : leesPharmacomRapport(await leesTekst(f));
  if (!uitslag.artikelen.length) throw new Error('Geen artikelen met ZI-nummer gevonden in dit rapport.');
  return { ...uitslag, ...(await bewaarAssortiment(uitslag, f.name)) };
}

// ---- opslag ----------------------------------------------------------------------------

let cache: AssortimentArtikel[] | undefined;
let gtinIndex: { van: AssortimentArtikel[]; map: Map<string, AssortimentArtikel> } | undefined;

export interface Bewaard {
  /** aantal artikelen dat uit dit bestand is opgeslagen */
  opgeslagen: number;
  /** Brocacef: artikelen die al in het Pharmacom-assortiment stonden (Pharmacom heeft RVG, HPK en intern nummer) */
  alBekend: number;
  /** lijst met GTIN: artikelen die nog niet in het assortiment stonden */
  nieuw?: number;
}

/**
 * Bewaart een ingelezen assortiment in één transactie. Pharmacom en Brocacef staan naast elkaar:
 * - een Pharmacom-rapport vervangt alle Pharmacom-artikelen (en gaat voor bij hetzelfde ZI-nummer);
 * - een Brocacef-assortiment vervangt alleen de vorige Brocacef-import en vult aan met ZI-nummers
 *   die niet in het Pharmacom-assortiment staan;
 * - een lijst met GTIN vult het Pharmacom-assortiment aan (zie bewaarGtinlijst).
 * Een nieuw Pharmacom-rapport houdt de GTIN's die al bij een ZI-nummer stonden.
 */
export async function bewaarAssortiment(uitslag: RapportUitslag, bestand: string): Promise<Bewaard> {
  if (uitslag.soort === 'gtinlijst') return bewaarGtinlijst(uitslag, bestand);
  const brocacef = uitslag.soort === 'brocacef';
  const db = await getDb();
  const tx = db.transaction('assortiment', 'readwrite');
  const pharmacomZi = new Set<string>();
  const oudeGtin = new Map<string, string>();
  let cursor = await tx.store.openCursor();
  while (cursor) {
    const vanBrocacef = cursor.value.bron === 'brocacef';
    if (!vanBrocacef && cursor.value.gtin) oudeGtin.set(cursor.value.zi, cursor.value.gtin);
    if (vanBrocacef === brocacef) await cursor.delete();
    else if (!vanBrocacef) pharmacomZi.add(cursor.value.zi);
    cursor = await cursor.continue();
  }
  let opgeslagen = 0;
  let alBekend = 0;
  for (const a of uitslag.artikelen) {
    if (brocacef && pharmacomZi.has(a.zi)) {
      alBekend++;
      continue;
    }
    const gtin = !brocacef && !a.gtin ? oudeGtin.get(a.zi) : undefined;
    void tx.store.put(brocacef ? { ...a, bron: 'brocacef' } : gtin ? { ...a, gtin } : a);
    opgeslagen++;
  }
  await tx.done;
  cache = undefined;
  const meta = { bestand, datum: Date.now(), rapportDatum: uitslag.rapportDatum, soort: uitslag.soort };
  if (brocacef) await zetMeta('laatsteBrocacef', { ...meta, aantal: opgeslagen, alBekend });
  else {
    await zetMeta('laatsteAssortiment', { ...meta, aantal: opgeslagen });
    await werkBrocacefBij();
  }
  dataChanged();
  return { opgeslagen, alBekend };
}

/** Pharmacom-artikelen kunnen Brocacef-artikelen met hetzelfde ZI-nummer hebben overschreven: de telling bijwerken. */
async function werkBrocacefBij(): Promise<void> {
  const b = await getMeta('laatsteBrocacef');
  if (!b) return;
  const over = (await (await getDb()).getAll('assortiment')).filter((a) => a.bron === 'brocacef').length;
  await zetMeta('laatsteBrocacef', { ...b, alBekend: b.alBekend + (b.aantal - over), aantal: over });
}

/**
 * Een lijst met GTIN vult het Pharmacom-assortiment aan:
 * - staat het ZI-nummer al in Pharmacom, dan krijgt dat artikel de GTIN (en intern nummer en verpakking als die ontbraken);
 * - anders komt het artikel erbij als Pharmacom-artikel (ook als Brocacef het had: de lijst komt uit Pharmacom);
 * - de GTIN's van een vorige lijst worden vervangen.
 * Zo gaat de lijst mee met "Delen met het team", als deel van het Pharmacom-assortiment.
 */
async function bewaarGtinlijst(uitslag: RapportUitslag, bestand: string): Promise<Bewaard> {
  const db = await getDb();
  const tx = db.transaction('assortiment', 'readwrite');
  const bestaand = new Map((await tx.store.getAll()).map((a) => [a.zi, a]));
  const inLijst = new Set(uitslag.artikelen.map((a) => a.zi));
  // GTIN's van een vorige lijst weghalen bij artikelen die niet in deze lijst staan
  for (const a of bestaand.values()) {
    if (a.gtin && !inLijst.has(a.zi)) {
      const { gtin: _gtin, ...rest } = a;
      void tx.store.put(rest);
    }
  }
  let nieuw = 0;
  for (const a of uitslag.artikelen) {
    const oud = bestaand.get(a.zi);
    if (oud && oud.bron !== 'brocacef') {
      const { gtin: _gtin, ...rest } = oud;
      const samen: AssortimentArtikel = {
        ...rest,
        intnr: oud.intnr ?? a.intnr,
        verpakking: oud.verpakking ?? a.verpakking,
        eenheid: oud.eenheid ?? a.eenheid,
      };
      if (a.gtin) samen.gtin = a.gtin;
      for (const k of ['intnr', 'verpakking', 'eenheid'] as const) if (samen[k] === undefined) delete samen[k];
      void tx.store.put(samen);
    } else {
      void tx.store.put(a);
      if (!oud) nieuw++;
    }
  }
  await tx.done;
  cache = undefined;
  const pharmacom = (await db.getAll('assortiment')).filter((a) => a.bron !== 'brocacef').length;
  const metGtin = uitslag.artikelen.filter((a) => a.gtin).length;
  await zetMeta('laatsteGtinlijst', { bestand, datum: Date.now(), aantal: metGtin });
  // zonder Pharmacom-rapport is de lijst zelf het Pharmacom-assortiment (nodig om te kunnen delen)
  const p = await getMeta('laatsteAssortiment');
  await zetMeta(
    'laatsteAssortiment',
    p ? { ...p, aantal: pharmacom } : { bestand, datum: Date.now(), soort: 'assortiment', aantal: pharmacom },
  );
  await werkBrocacefBij();
  dataChanged();
  return { opgeslagen: uitslag.artikelen.length, alBekend: uitslag.artikelen.length - nieuw, nieuw };
}

export async function wisAssortiment(): Promise<void> {
  const db = await getDb();
  await db.clear('assortiment');
  await db.delete('meta', 'laatsteAssortiment');
  await db.delete('meta', 'laatsteBrocacef');
  await db.delete('meta', 'laatsteGtinlijst');
  // het gedeelde assortiment (als dat er is) wordt bij de volgende start weer opgehaald
  await db.delete('meta', 'teamAssortiment');
  cache = undefined;
  dataChanged();
}

/** Laatste Pharmacom-rapport. */
export async function laatsteAssortiment() {
  return getMeta('laatsteAssortiment');
}

/** Laatste "Lokaal assortiment" van Brocacef. */
export async function laatsteBrocacef() {
  return getMeta('laatsteBrocacef');
}

/** Alle artikelen uit het assortiment (in het geheugen bewaard tot een nieuwe import). */
export async function alleArtikelen(): Promise<AssortimentArtikel[]> {
  cache ??= await (await getDb()).getAll('assortiment');
  return cache;
}

/** Laatst ingelezen lijst met GTIN (alleen op het toestel waar die is ingelezen). */
export async function laatsteGtinlijst() {
  return getMeta('laatsteGtinlijst');
}

/** Het artikel met deze GTIN (GTIN-14), uit een lijst met GTIN; ook als die via het team is opgehaald. */
export async function artikelBijGtin(gtin: string): Promise<AssortimentArtikel | undefined> {
  return (await gtinKaart()).get(gtin);
}

/** Alle artikelen met een GTIN, op GTIN. */
export async function gtinKaart(): Promise<Map<string, AssortimentArtikel>> {
  const lijst = await alleArtikelen();
  if (gtinIndex?.van !== lijst) {
    const map = new Map<string, AssortimentArtikel>();
    for (const a of lijst) if (a.gtin && !map.has(a.gtin)) map.set(a.gtin, a);
    gtinIndex = { van: lijst, map };
  }
  return gtinIndex.map;
}

/** Alleen voor tests: de geheugencache leegmaken (na het wissen van de database). */
export function resetAssortimentCache(): void {
  cache = undefined;
}

function normaal(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Zoekt in het assortiment. Een getal van 8 cijfers zoekt op ZI of HPK, een RVG-nummer op RVG;
 * anders moeten alle woorden in de naam of etiketnaam voorkomen ("furos 40" vindt "FUROSEMIDE ... 40MG").
 * Vervallen artikelen komen achteraan.
 */
export async function zoekAssortiment(vraag: string, max = 20): Promise<AssortimentArtikel[]> {
  const q = normaal(vraag.trim());
  if (q.length < 2) return [];
  const lijst = await alleArtikelen();
  const cijfers = q.replace(/\D/g, '');
  let treffers: AssortimentArtikel[];
  if (/^\d{8}$/.test(q)) {
    treffers = lijst.filter((a) => a.zi === q || a.hpk === q);
  } else if (/^(rvg|eu)?[\s\d/.-]+$/.test(q) && cijfers.length >= 3) {
    treffers = lijst.filter((a) => (a.rvg ?? '').split(/\D+/).includes(cijfers.replace(/^0+/, '')) || (a.rvg ?? '').includes(cijfers));
  } else {
    const woorden = q.split(/\s+/).filter(Boolean);
    treffers = lijst.filter((a) => {
      const tekst = normaal(`${a.naam} ${a.etiketnaam ?? ''}`);
      return woorden.every((w) => tekst.includes(w));
    });
  }
  return treffers.sort((a, b) => Number(!!a.vervallen) - Number(!!b.vervallen) || a.naam.localeCompare(b.naam, 'nl')).slice(0, max);
}

/** Intern Pharmacom-nummer → ZI-nummer, uit het ingelezen assortiment (voor de voorraadvergelijking). */
export async function intnrNaarZi(): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  for (const a of await alleArtikelen()) if (a.intnr && !m.has(a.intnr)) m.set(a.intnr, a.zi);
  return m;
}

export async function assortimentAantal(): Promise<number> {
  return (await getDb()).count('assortiment');
}
