/**
 * Pharmacom-rapporten "Apotheek assortiment" en "Overzicht taxebestand" (afdruk als tekst, vaste kolommen),
 * en de Excel-export "Lokaal assortiment" van Brocacef (zie verderop).
 *
 * Deze rapporten hebben geen GTIN. Ze dienen om een onbekend doosje (GTIN niet in de productlijst) op naam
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
import type { AssortimentArtikel, Eenheid } from './types';
import { excelDatum, isZip, leesXlsx } from './xlsx';

export type RapportSoort = 'assortiment' | 'taxe' | 'brocacef';

export interface RapportUitslag {
  soort: RapportSoort;
  /** datum en tijd uit de kop van het rapport, bijv. "14-12-2026 14:24" */
  rapportDatum?: string;
  artikelen: AssortimentArtikel[];
  /** artikelen zonder ZI-nummer (dienstverlening, hulpmiddelen zonder taxe-code): niet bruikbaar voor koppelen */
  zonderZi: number;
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

/** Leest een Pharmacom-rapport of het Brocacef-assortiment (.xlsx) uit een bestand en bewaart het assortiment. */
export async function importeerRapportBestand(f: File): Promise<RapportUitslag & Bewaard> {
  const uitslag = (await isExcelBestand(f)) ? leesBrocacefAssortiment(await leesXlsx(f)) : leesPharmacomRapport(await leesTekst(f));
  if (!uitslag.artikelen.length) throw new Error('Geen artikelen met ZI-nummer gevonden in dit rapport.');
  return { ...uitslag, ...(await bewaarAssortiment(uitslag, f.name)) };
}

// ---- opslag ----------------------------------------------------------------------------

let cache: AssortimentArtikel[] | undefined;

export interface Bewaard {
  /** aantal artikelen dat uit dit bestand is opgeslagen */
  opgeslagen: number;
  /** Brocacef: artikelen die al in het Pharmacom-assortiment stonden (Pharmacom heeft RVG, HPK en intern nummer) */
  alBekend: number;
}

/**
 * Bewaart een ingelezen assortiment in één transactie. Pharmacom en Brocacef staan naast elkaar:
 * - een Pharmacom-rapport vervangt alle Pharmacom-artikelen (en gaat voor bij hetzelfde ZI-nummer);
 * - een Brocacef-assortiment vervangt alleen de vorige Brocacef-import en vult aan met ZI-nummers
 *   die niet in het Pharmacom-assortiment staan.
 */
export async function bewaarAssortiment(uitslag: RapportUitslag, bestand: string): Promise<Bewaard> {
  const brocacef = uitslag.soort === 'brocacef';
  const db = await getDb();
  const tx = db.transaction('assortiment', 'readwrite');
  const pharmacomZi = new Set<string>();
  let cursor = await tx.store.openCursor();
  while (cursor) {
    const vanBrocacef = cursor.value.bron === 'brocacef';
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
    void tx.store.put(brocacef ? { ...a, bron: 'brocacef' } : a);
    opgeslagen++;
  }
  await tx.done;
  cache = undefined;
  const meta = { bestand, datum: Date.now(), rapportDatum: uitslag.rapportDatum, soort: uitslag.soort };
  if (brocacef) await zetMeta('laatsteBrocacef', { ...meta, aantal: opgeslagen, alBekend });
  else {
    await zetMeta('laatsteAssortiment', { ...meta, aantal: opgeslagen });
    // een nieuw Pharmacom-rapport kan Brocacef-artikelen met hetzelfde ZI-nummer hebben overschreven
    const b = await getMeta('laatsteBrocacef');
    if (b) {
      const over = (await db.getAll('assortiment')).filter((a) => a.bron === 'brocacef').length;
      await zetMeta('laatsteBrocacef', { ...b, alBekend: b.alBekend + (b.aantal - over), aantal: over });
    }
  }
  dataChanged();
  return { opgeslagen, alBekend };
}

export async function wisAssortiment(): Promise<void> {
  const db = await getDb();
  await db.clear('assortiment');
  await db.delete('meta', 'laatsteAssortiment');
  await db.delete('meta', 'laatsteBrocacef');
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
