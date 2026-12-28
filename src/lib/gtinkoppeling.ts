/**
 * Onbekende GTIN's koppelen aan een middel uit het assortiment, aan de hand van wat de AI van de opdruk las.
 *
 * - Eenduidig (RVG-nummer + verpakkingsgrootte wijzen naar één ZI-nummer, en de AI is zeker genoeg): de app
 *   koppelt vanzelf. Zo'n koppeling is een productaanvulling met `bron: 'ai'`: zichtbaar en terug te draaien.
 * - Anders: een voorstel met de beste kandidaten, dat de gebruiker met één tik bevestigt.
 *
 * Een GTIN die al een ZI-nummer heeft, of die de gebruiker zelf heeft aangevuld, wordt nooit aangeraakt.
 */
import type { VakAntwoord } from './aiSchema';
import { alleArtikelen } from './assortiment';
import { dataChanged, getDb } from './db';
import { bewaarProductEdit, getProduct, type ProductInfo } from './products';
import type { AssortimentArtikel, GelezenOpdruk, GtinVoorstel, Product, ProductEdit } from './types';
import { sterkteBotst, sterkteUit } from './middelnaam';

const MAX_KANDIDATEN = 5;

function normaal(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function getallen(s?: string): number[] {
  return [...(s ?? '').replace(/(\d),(\d)/g, '$1.$2').matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
}

function normRvgCijfers(s?: string): string {
  return (s ?? '')
    .toUpperCase()
    .replace(/^RVG\s*/, '')
    .replace(/[^A-Z0-9]/g, '');
}

/** Komt het gelezen RVG/EU-nummer voor in het RVG-veld van een artikel (dat soms meerdere nummers bevat)? */
export function rvgPast(artikelRvg: string | undefined, gelezen: string | undefined): boolean {
  const g = normRvgCijfers(gelezen);
  if (!g || !artikelRvg) return false;
  if (artikelRvg.split(/\/\/|=|,|;|\s+(?=RVG|EU)/i).some((deel) => normRvgCijfers(deel) === g)) return true;
  if (/^\d+$/.test(g)) {
    const zonderNullen = g.replace(/^0+/, '');
    return zonderNullen.length >= 3 && artikelRvg.split(/\D+/).some((d) => d.replace(/^0+/, '') === zonderNullen);
  }
  return false;
}

function woorden(s?: string): string[] {
  return normaal(s ?? '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !/^\d+$/.test(w));
}

/** Score op naam: woorden uit de opdruk (op hun eerste letters, het assortiment kort namen af), sterkte en verpakking. */
function naamScore(g: GelezenOpdruk, a: AssortimentArtikel): number {
  const tokens = woorden(`${a.naam} ${a.etiketnaam ?? ''}`);
  const w = woorden(g.naam);
  if (!w.length) return 0;
  const raak = w.filter((x) => tokens.some((t) => t.startsWith(x.slice(0, 5)))).length;
  if (!raak) return 0;
  // het eerste woord is meestal de werkzame stof: zonder die treffer geen kandidaat
  if (!tokens.some((t) => t.startsWith(w[0].slice(0, 5)))) return 0;
  const sterkte = getallen(g.sterkte)[0];
  const aantal = getallen(g.verpakking)[0];
  const inNaam = getallen(`${a.naam} ${a.etiketnaam ?? ''}`);
  return raak * 2 + (sterkte !== undefined && inNaam.includes(sterkte) ? 3 : 0) + (aantal !== undefined && a.verpakking === aantal ? 1 : 0);
}

export interface Zoekuitslag {
  /** één eenduidig artikel (RVG + verpakking): mag automatisch worden gekoppeld */
  zeker?: AssortimentArtikel;
  /** beste kandidaten, beste eerst */
  kandidaten: AssortimentArtikel[];
}

/** Zoekt bij wat de AI van een doosje las het artikel in het assortiment. */
export function zoekArtikel(g: GelezenOpdruk, artikelen: AssortimentArtikel[]): Zoekuitslag {
  const aantal = getallen(g.verpakking)[0];
  // een andere sterkte dan op de doos: het RVG-nummer is verkeerd gelezen
  const sterkte = g.sterkte?.trim() || sterkteUit(g.naam ?? '');
  let rvg = artikelen.filter((a) => rvgPast(a.rvg, g.rvg) && !sterkteBotst(sterkte, sterkteUit(a.naam)));
  const actueel = rvg.filter((a) => !a.vervallen);
  if (actueel.length) rvg = actueel;
  const metAantal = aantal !== undefined ? rvg.filter((a) => a.verpakking === aantal) : [];

  let zeker: AssortimentArtikel | undefined;
  if (metAantal.length && new Set(metAantal.map((a) => a.zi)).size === 1) zeker = metAantal[0];
  // artikel zonder verpakkingsgrootte in het assortiment: alleen als het RVG-nummer maar één artikel oplevert
  else if (rvg.length === 1 && rvg[0].verpakking === undefined) zeker = rvg[0];

  const opNaam = artikelen
    .map((a) => ({ a, s: naamScore(g, a) - (a.vervallen ? 1 : 0) }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || x.a.naam.localeCompare(y.a.naam, 'nl'))
    .map((x) => x.a);
  const kandidaten: AssortimentArtikel[] = [];
  for (const a of [...metAantal, ...rvg, ...opNaam]) {
    if (!kandidaten.some((k) => k.zi === a.zi)) kandidaten.push(a);
    if (kandidaten.length >= MAX_KANDIDATEN) break;
  }
  return { zeker, kandidaten };
}

/** Velden voor de productaanvulling: bij een onbekend product alles, bij een geïmporteerd product alleen wat ontbreekt. */
export function veldenUitArtikel(a: AssortimentArtikel, p: ProductInfo): Partial<Product> {
  const rvg = a.rvg?.split(/\/\/|=|\s/)[0] || undefined;
  if (p.onbekend) return { naam: a.naam, zi: a.zi, rvg, verpakking: a.verpakking, eenheid: a.eenheid };
  return { zi: a.zi, ...(p.rvg ? {} : { rvg }), ...(p.verpakking ? {} : { verpakking: a.verpakking, eenheid: a.eenheid }) };
}

function heeftOpdruk(g: GelezenOpdruk): boolean {
  return !!(g.naam?.trim() || normRvgCijfers(g.rvg));
}

export type Koppeluitkomst = 'gekoppeld' | 'voorstel' | 'bekend' | 'niets';

/**
 * Verwerkt wat de AI van de opdruk van één doosje las. `drempel` = minimale product_zekerheid voor automatisch koppelen.
 */
export async function koppelGelezen(gtin: string, gelezen: GelezenOpdruk, zekerheid: number, drempel: number): Promise<Koppeluitkomst> {
  if (!heeftOpdruk(gelezen)) return 'niets';
  const p = await getProduct(gtin);
  if (p.zi) return 'bekend';
  const { zeker, kandidaten } = zoekArtikel(gelezen, await alleArtikelen());

  const db = await getDb();
  const tx = db.transaction(['productEdits', 'meta'], 'readwrite');
  const edits = tx.objectStore('productEdits');
  const meta = tx.objectStore('meta');
  const edit = await edits.get(gtin);
  if (edit?.zi) {
    await tx.done;
    return 'bekend';
  }
  const voorstellen = ((await meta.get('gtinVoorstellen'))?.waarde ?? {}) as Record<string, GtinVoorstel>;
  let uitkomst: Koppeluitkomst;
  // automatisch alleen als de gebruiker dit product nog niet zelf heeft aangevuld
  if (zeker && zekerheid >= drempel && !edit) {
    const nieuw: ProductEdit = { gtin, bijgewerkt: Date.now(), ...veldenUitArtikel(zeker, p), bron: 'ai', aiGelezen: gelezen };
    await edits.put(nieuw);
    delete voorstellen[gtin];
    uitkomst = 'gekoppeld';
  } else {
    const oud = voorstellen[gtin];
    const beter = !oud || zekerheid >= oud.zekerheid || (!oud.kandidaten.length && kandidaten.length > 0);
    voorstellen[gtin] = {
      gtin,
      gelezen: beter ? gelezen : oud.gelezen,
      zekerheid: beter ? zekerheid : oud.zekerheid,
      kandidaten: beter ? kandidaten.map((a) => a.zi) : oud.kandidaten,
      keer: (oud?.keer ?? 0) + 1,
      laatst: Date.now(),
    };
    uitkomst = 'voorstel';
  }
  await meta.put({ sleutel: 'gtinVoorstellen', waarde: voorstellen });
  await tx.done;
  dataChanged();
  return uitkomst;
}

export interface Koppeltelling {
  gekoppeld: number;
  voorstellen: number;
}

/** Alle doosjes met een genummerde code waarvan de AI de opdruk las (per GTIN de zekerste lezing). */
export async function koppelUitAntwoord(a: VakAntwoord, nrNaarGtin: Record<number, string>, drempel: number): Promise<Koppeltelling> {
  const perGtin = new Map<string, { gelezen: GelezenOpdruk; zekerheid: number }>();
  for (const d of a.doosjes_met_nummer) {
    const gtin = nrNaarGtin[d.nr];
    if (!gtin || d.product_zekerheid === undefined) continue;
    const gelezen: GelezenOpdruk = { naam: d.naam, sterkte: d.sterkte, verpakking: d.verpakking, rvg: d.rvg };
    if (!heeftOpdruk(gelezen)) continue;
    const oud = perGtin.get(gtin);
    if (!oud || d.product_zekerheid > oud.zekerheid) perGtin.set(gtin, { gelezen, zekerheid: d.product_zekerheid });
  }
  const telling: Koppeltelling = { gekoppeld: 0, voorstellen: 0 };
  for (const [gtin, { gelezen, zekerheid }] of perGtin) {
    const u = await koppelGelezen(gtin, gelezen, zekerheid, drempel);
    if (u === 'gekoppeld') telling.gekoppeld++;
    if (u === 'voorstel') telling.voorstellen++;
  }
  return telling;
}

async function zetVoorstellen(wijzig: (v: Record<string, GtinVoorstel>) => void): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('meta', 'readwrite');
  const v = ((await tx.store.get('gtinVoorstellen'))?.waarde ?? {}) as Record<string, GtinVoorstel>;
  wijzig(v);
  await tx.store.put({ sleutel: 'gtinVoorstellen', waarde: v });
  await tx.done;
  dataChanged();
}

/** Open voorstellen, nieuwste eerst. */
export async function gtinVoorstellen(): Promise<GtinVoorstel[]> {
  const db = await getDb();
  const v = ((await db.get('meta', 'gtinVoorstellen'))?.waarde ?? {}) as Record<string, GtinVoorstel>;
  return Object.values(v).sort((a, b) => b.laatst - a.laatst);
}

/** Automatisch gemaakte koppelingen, nieuwste eerst. */
export async function aiKoppelingen(): Promise<ProductEdit[]> {
  const db = await getDb();
  return (await db.getAll('productEdits')).filter((e) => e.bron === 'ai').sort((a, b) => b.bijgewerkt - a.bijgewerkt);
}

/** Artikelen bij ZI-nummers (voor de weergave van kandidaten). */
export async function artikelenBij(zis: string[]): Promise<Map<string, AssortimentArtikel>> {
  const db = await getDb();
  const m = new Map<string, AssortimentArtikel>();
  for (const zi of new Set(zis)) {
    const a = await db.get('assortiment', zi);
    if (a) m.set(zi, a);
  }
  return m;
}

/** Voorstel bevestigen met het gekozen artikel. */
export async function bevestigVoorstel(gtin: string, zi: string): Promise<void> {
  const db = await getDb();
  const a = await db.get('assortiment', zi);
  if (!a) throw new Error(`ZI ${zi} staat niet (meer) in het assortiment`);
  await bewaarProductEdit(gtin, veldenUitArtikel(a, await getProduct(gtin)));
  await negeerVoorstel(gtin);
}

/** Voorstel weggooien (bijv. omdat het product zelf is aangevuld of geen geneesmiddel is). */
export async function negeerVoorstel(gtin: string): Promise<void> {
  await zetVoorstellen((v) => {
    delete v[gtin];
  });
}

/** Automatische koppeling terugdraaien: de aanvulling verdwijnt en het wordt weer een voorstel. */
export async function maakAiKoppelingOngedaan(gtin: string): Promise<void> {
  const db = await getDb();
  const e = await db.get('productEdits', gtin);
  if (e?.bron !== 'ai') return;
  await db.delete('productEdits', gtin);
  const gelezen = e.aiGelezen ?? {};
  const { kandidaten } = zoekArtikel(gelezen, await alleArtikelen());
  await zetVoorstellen((v) => {
    v[gtin] = {
      gtin,
      gelezen,
      zekerheid: 0,
      // het verkeerde artikel achteraan, zodat het niet weer bovenaan staat
      kandidaten: [...kandidaten.map((a) => a.zi).filter((zi) => zi !== e.zi), ...(e.zi ? [e.zi] : [])].slice(0, MAX_KANDIDATEN),
      keer: 1,
      laatst: Date.now(),
    };
  });
}
