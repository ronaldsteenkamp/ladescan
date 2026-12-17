/**
 * Pharmacom-rapporten "Apotheek assortiment" en "Overzicht taxebestand" (afdruk als tekst, vaste kolommen).
 *
 * Deze rapporten hebben geen GTIN. Ze dienen om een onbekend doosje (GTIN niet in de productlijst) op naam
 * te zoeken en te koppelen aan een ZI-nummer. De koppeling GTIN → ZI wordt daarna als productaanvulling
 * onthouden. De inhoud valt onder de licentie van Z-Index: alleen op het toestel, nooit in back-ups of de repo.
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

export type RapportSoort = 'assortiment' | 'taxe';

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

/** Leest een bestand als tekst: UTF-8 als dat klopt, anders Windows-1252 (zoals Pharmacom het schrijft). */
export async function leesTekst(f: Blob): Promise<string> {
  const buf = await f.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

/** Leest een Pharmacom-rapport uit een bestand en bewaart het assortiment. */
export async function importeerRapportBestand(f: File): Promise<RapportUitslag> {
  const uitslag = leesPharmacomRapport(await leesTekst(f));
  if (!uitslag.artikelen.length) throw new Error('Geen artikelen met ZI-nummer gevonden in dit rapport.');
  await bewaarAssortiment(uitslag, f.name);
  return uitslag;
}

// ---- opslag ----------------------------------------------------------------------------

let cache: AssortimentArtikel[] | undefined;

/** Vervangt het hele assortiment in één transactie. */
export async function bewaarAssortiment(uitslag: RapportUitslag, bestand: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('assortiment', 'readwrite');
  await tx.store.clear();
  for (const a of uitslag.artikelen) void tx.store.put(a);
  await tx.done;
  cache = undefined;
  await zetMeta('laatsteAssortiment', {
    bestand,
    datum: Date.now(),
    rapportDatum: uitslag.rapportDatum,
    soort: uitslag.soort,
    aantal: uitslag.artikelen.length,
  });
  dataChanged();
}

export async function wisAssortiment(): Promise<void> {
  const db = await getDb();
  await db.clear('assortiment');
  await db.delete('meta', 'laatsteAssortiment');
  cache = undefined;
  dataChanged();
}

export async function laatsteAssortiment() {
  return getMeta('laatsteAssortiment');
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
