/**
 * Pharmacom-rapport "Inventarisatie-overzicht" (afdruk als tekst, vaste kolommen): de voorraadstand per lokatie.
 *
 * Indeling (kolommen 1-geteld, getallen rechts uitgelijnd):
 *   LOKATIES    INTERN KONTR.   NAAM                                            VERPAK. AANW ---- HOEVEELHEID ----  MIN.  BEST
 *               NUMMER NUMMER                                                           VOOR AANGEBROKEN OP RECEPT  VOOR WIJZE
 *   LK                          LADEKAST                                        ← kop van een lokatie
 *   LK          3085F  125875   APIXABAN SANDOZ TABLET FILMOMHULD 5MG                168ST   1     82
 *                       Charge RL0512     Vervaldatum 31-08-2029 ...                 ← chargeregels: genegeerd
 *
 *   1–12 lokatie · 13–17 intern nummer · 20–27 kontrolenummer (meestal het RVG-nummer) · 29–… naam
 *   verpakking eindigt op kolom 86 (bijv. "168ST", "300ML", "3.5ML")
 *   AANW. VOOR (volle verpakkingen) t/m 90 · AANGEBROKEN (losse eenheden) t/m 97
 *   OP RECEPT 98–111 (gehele getallen eindigen op 107, decimalen als "3,500" lopen door tot 111)
 *   MIN. VOOR 112–117 (idem: "1" eindigt op 116, "0,50" op 117) · bestelwijze (letter) op 119
 *   bestelhoeveelheid (rubriek 14 in Pharmacom) t/m 123, alleen achter een letter
 *
 * Er staat geen ZI-nummer in. Koppelen aan de telling gaat via het interne nummer (→ ZI uit een ingelezen
 * Pharmacom-assortiment), anders via RVG + verpakkingsgrootte, anders via de exacte naam (zie voorraadvergelijking.ts).
 * Namen komen uit de G-Standaard (licentie Z-Index): alleen op het toestel, nooit in back-ups of de repo.
 */
import { leesTekst } from './assortiment';
import { normEenheid } from './csv';
import { dataChanged, getDb, getMeta, type MetaWaarden } from './db';
import type { Eenheid, InventarisRegel } from './types';

export interface Lokatie {
  code: string;
  naam: string;
  /** aantal artikelregels op deze lokatie */
  artikelen: number;
}

export interface InventarisatieUitslag {
  /** datum en tijd uit de kop, bijv. "16-12-2026 17:11" */
  rapportDatum?: string;
  regels: InventarisRegel[];
  lokaties: Lokatie[];
}

const KOP = /INVENTARISATIE\s+-\s+OVERZICHT.*?DD\.\s*(\d{2}-\d{2}-\d{4})\s+(\d{2}:\d{2})/;

/** Herkent een inventarisatie-overzicht aan de kopregel. */
export function isInventarisatie(tekst: string): boolean {
  return /INVENTARISATIE\s+-\s+OVERZICHT/.test(tekst.slice(0, 4000));
}

/** Rechts uitgelijnd getal in een kolom; leeg = 0. Een minteken (negatieve voorraad) blijft behouden. */
function getal(r: string, van: number, tot: number): number {
  const s = r.slice(van, tot).trim();
  if (!s) return 0;
  const n = Number(s.replace(',', '.').replace(/^(.*)-$/, '-$1'));
  return Number.isFinite(n) ? n : 0;
}

/** Heel getal, of undefined als er iets anders staat. */
function heel(s: string): number | undefined {
  return /^\d+$/.test(s.trim()) ? Number(s) : undefined;
}

/** "168ST" → 168 stuks, "3.5ML" → 3,5 ml. */
function leesVerpakking(s: string): { verpakking?: number; eenheid?: Eenheid } {
  const m = /^(\d+(?:[.,]\d+)?)([A-Za-z]+)$/.exec(s);
  if (!m) return {};
  const n = Number(m[1].replace(',', '.'));
  return { verpakking: n > 0 && Number.isFinite(n) ? n : undefined, eenheid: normEenheid(m[2]) };
}

const ARTIKEL = /^(\S{1,11})\s+([A-Za-z0-9]{5})\s{2}/;

/** Leest één artikelregel; undefined als het geen artikelregel is. */
export function leesArtikelregel(r: string): InventarisRegel | undefined {
  const a = ARTIKEL.exec(r);
  if (!a || r.length < 60 || a[0].length > 19) return undefined;
  const lokatie = r.slice(0, 12).trim();
  const intnr = r.slice(12, 17).trim();
  const kontr = r.slice(19, 27).trim();
  // verpakking: laatste woord dat op kolom 86 eindigt; de naam loopt tot daar
  const links = r.slice(0, 86);
  const v = /\s(\d+(?:[.,]\d+)?[A-Za-z]+)\s*$/.exec(links);
  const naamTot = v ? v.index : 86;
  const naam = r
    .slice(28, naamTot)
    .trim()
    .replace(/\s{2,}/g, ' ');
  if (!naam) return undefined;
  const { verpakking, eenheid } = v ? leesVerpakking(v[1]) : {};
  const regel: InventarisRegel = {
    lokatie,
    intnr,
    kontr: kontr || undefined,
    naam,
    verpakking,
    eenheid,
    verpakkingTekst: v?.[1],
    vol: getal(r, 86, 90),
    los: getal(r, 90, 97),
    opRecept: getal(r, 97, 111),
    minVoorraad: getal(r, 111, 117),
    // ook een letter die we niet kennen, zoals hij er staat
    bestelwijze: r.slice(118, 119).trim() || undefined,
    bestelhoeveelheid: r.slice(118, 119).trim() ? heel(r.slice(119, 123)) : undefined,
  };
  for (const k of Object.keys(regel) as (keyof InventarisRegel)[]) if (regel[k] === undefined) delete regel[k];
  return regel;
}

/** Leest een volledig inventarisatie-overzicht. Gooit een fout als het dat niet is. */
export function leesInventarisatie(tekst: string): InventarisatieUitslag {
  if (!isInventarisatie(tekst)) throw new Error('Dit is geen Pharmacom-rapport "Inventarisatie-overzicht".');
  const regels = tekst.split(/\r\n|\r|\n/);
  const k = regels
    .slice(0, 20)
    .map((r) => KOP.exec(r))
    .find(Boolean);
  const lokNamen = new Map<string, string>();
  const uit: InventarisRegel[] = [];
  for (const r of regels) {
    if (!r.trim() || /^\s/.test(r)) continue; // lege regels, chargeregels, kolomkoppen en de selectie
    if (r.startsWith('LOKATIES') || r.includes('INVENTARISATIE')) continue;
    const art = leesArtikelregel(r);
    if (art) {
      uit.push(art);
      continue;
    }
    // kop van een lokatie: code, dan alleen een naam vanaf kolom 29
    const code = r.slice(0, 12).trim();
    if (code && !r.slice(12, 28).trim() && r.slice(28).trim()) lokNamen.set(code, r.slice(28).trim());
  }
  const telling = new Map<string, number>();
  for (const r of uit) telling.set(r.lokatie, (telling.get(r.lokatie) ?? 0) + 1);
  const lokaties = [...telling].map(([code, artikelen]) => ({ code, naam: lokNamen.get(code) ?? code, artikelen }));
  return { rapportDatum: k ? `${k[1]} ${k[2]}` : undefined, regels: uit, lokaties };
}

// ---- opslag ----------------------------------------------------------------------------

/** Vervangt de bewaarde voorraadstand in één transactie. */
export async function bewaarInventarisatie(uitslag: InventarisatieUitslag, bestand: string): Promise<void> {
  const db = await getDb();
  const waarde: MetaWaarden['laatsteInventarisatie'] = {
    bestand,
    datum: Date.now(),
    rapportDatum: uitslag.rapportDatum,
    aantal: uitslag.regels.length,
    lokaties: uitslag.lokaties,
  };
  // samen: nooit nieuwe regels met de tijd van het vorige overzicht
  const tx = db.transaction(['inventarisatie', 'meta'], 'readwrite');
  void tx.objectStore('inventarisatie').clear();
  for (const r of uitslag.regels) void tx.objectStore('inventarisatie').put(r);
  void tx.objectStore('meta').put({ sleutel: 'laatsteInventarisatie', waarde });
  await tx.done;
  dataChanged();
}

/** Leest een inventarisatie-overzicht uit een bestand en bewaart het. */
export async function importeerInventarisatieBestand(f: File): Promise<InventarisatieUitslag> {
  const uitslag = leesInventarisatie(await leesTekst(f));
  if (!uitslag.regels.length) throw new Error('Geen artikelen gevonden in dit inventarisatie-overzicht.');
  await bewaarInventarisatie(uitslag, f.name);
  return uitslag;
}

export async function wisInventarisatie(): Promise<void> {
  const db = await getDb();
  await db.clear('inventarisatie');
  await db.delete('meta', 'laatsteInventarisatie');
  dataChanged();
}

export async function laatsteInventarisatie() {
  return getMeta('laatsteInventarisatie');
}

export async function alleInventarisRegels(): Promise<InventarisRegel[]> {
  return (await getDb()).getAll('inventarisatie');
}
