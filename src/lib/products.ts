import { artikelBijGtin, gtinKaart } from './assortiment';
import { verpakkingUitNaam } from './csv';
import { dataChanged, getDb, getMeta, zetMeta } from './db';
import { kiesHandmatig, kiesImport, vindConflict, type ImportVergelijking, type ProductConflict } from './productimport';
import type { AssortimentArtikel, ImportRapport, Product, ProductEdit } from './types';

export interface ProductInfo extends Product {
  /** true als het product niet in de import staat en niet handmatig is aangevuld */
  onbekend: boolean;
  /** true als er handmatige gegevens zijn */
  handmatig: boolean;
}

/** Product uit een assortimentsartikel met GTIN (lijst met GTIN). */
export function productUitArtikel(gtin: string, a: AssortimentArtikel): Product {
  const p: Product = { gtin, naam: a.naam, zi: a.zi };
  if (a.rvg) p.rvg = a.rvg;
  if (a.hpk) p.hpk = a.hpk;
  if (a.verpakking) p.verpakking = a.verpakking;
  if (a.eenheid) p.eenheid = a.eenheid;
  return p;
}

/**
 * Product bij een GTIN, met handmatige aanvullingen erover en verpakkingsgrootte uit de naam als die ontbreekt.
 * Staat de GTIN niet in de productimport, dan telt het assortiment (lijst met GTIN) als import.
 */
export async function getProduct(gtin: string): Promise<ProductInfo> {
  const db = await getDb();
  const [imp, edit] = await Promise.all([db.get('producten', gtin), db.get('productEdits', gtin)]);
  if (imp) return samenvoegen(gtin, imp, edit);
  const a = await artikelBijGtin(gtin);
  return samenvoegen(gtin, a && productUitArtikel(gtin, a), edit);
}

export function samenvoegen(gtin: string, imp?: Product, edit?: ProductEdit): ProductInfo {
  const p: ProductInfo = {
    gtin,
    naam: `Onbekend (GTIN ${gtin})`,
    onbekend: !imp && !edit?.naam,
    handmatig: !!edit,
  };
  if (imp) Object.assign(p, imp);
  if (edit) {
    for (const [k, v] of Object.entries(edit)) {
      if (k !== 'bijgewerkt' && k !== 'importStand' && v !== undefined && v !== '') (p as unknown as Record<string, unknown>)[k] = v;
    }
  }
  if (!p.verpakking && !p.onbekend) {
    const vp = verpakkingUitNaam(p.naam);
    if (vp) p.verpakking = vp;
  }
  return p;
}

/** Alle producten (import, assortiment met GTIN en handmatig) als map op GTIN. */
export async function alleProducten(): Promise<Map<string, ProductInfo>> {
  const db = await getDb();
  const [imp, edits, uitAssortiment] = await Promise.all([db.getAll('producten'), db.getAll('productEdits'), gtinKaart()]);
  const em = new Map(edits.map((e) => [e.gtin, e]));
  const out = new Map<string, ProductInfo>();
  for (const p of imp) out.set(p.gtin, samenvoegen(p.gtin, p, em.get(p.gtin)));
  for (const [gtin, a] of uitAssortiment) if (!out.has(gtin)) out.set(gtin, samenvoegen(gtin, productUitArtikel(gtin, a), em.get(gtin)));
  for (const e of edits) if (!out.has(e.gtin)) out.set(e.gtin, samenvoegen(e.gtin, undefined, e));
  return out;
}

/** Handmatige aanvulling bewaren. Was het een automatische koppeling (AI), dan is het daarna een gewone, handmatige. */
export async function bewaarProductEdit(gtin: string, velden: Partial<Product>): Promise<void> {
  const db = await getDb();
  const oud = await db.get('productEdits', gtin);
  const { bron: _bron, aiGelezen: _gelezen, ...rest } = oud ?? ({} as Partial<ProductEdit>);
  await db.put('productEdits', { ...rest, ...velden, gtin, bijgewerkt: Date.now() });
  dataChanged();
}

/** Zoveel producten per transactie: kort genoeg om de UI niet te laten haperen */
export const BATCH = 2000;
const pauze = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Schrijft een vergeleken import in batches weg. Handmatige aanvullingen (store productEdits) blijven altijd staan.
 * Het rapport wordt eerst als onvolledig bewaard en pas aan het eind als volledig: een afgebroken import is zo te herkennen.
 */
export async function schrijfImport(
  v: ImportVergelijking,
  rapport: ImportRapport,
  opties: { vervangen: boolean; onVoortgang?: (klaar: number, totaal: number) => void },
): Promise<ImportRapport> {
  const db = await getDb();
  const weg = opties.vervangen ? v.vervallen : [];
  const totaal = v.schrijven.length + weg.length;
  let klaar = 0;
  await zetMeta('laatsteImport', { ...rapport, volledig: false });
  for (let i = 0; i < v.schrijven.length; i += BATCH) {
    const tx = db.transaction('producten', 'readwrite');
    for (const p of v.schrijven.slice(i, i + BATCH)) void tx.store.put(p);
    await tx.done;
    klaar = Math.min(totaal, klaar + BATCH);
    opties.onVoortgang?.(klaar, totaal);
    await pauze();
  }
  for (let i = 0; i < weg.length; i += BATCH) {
    const tx = db.transaction('producten', 'readwrite');
    for (const g of weg.slice(i, i + BATCH)) void tx.store.delete(g);
    await tx.done;
    klaar = Math.min(totaal, klaar + BATCH);
    opties.onVoortgang?.(klaar, totaal);
    await pauze();
  }
  const af = { ...rapport, volledig: true };
  await zetMeta('laatsteImport', af);
  dataChanged();
  return af;
}

/** Eenvoudige import zonder rapport (tests, testdata). */
export async function importeerProducten(lijst: Product[], vervangen: boolean): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('producten', 'readwrite');
  if (vervangen) await tx.store.clear();
  for (const p of lijst) void tx.store.put(p);
  await tx.done;
  dataChanged();
}

export function laatsteImport(): Promise<ImportRapport | undefined> {
  return getMeta('laatsteImport');
}

/** Handmatige aanvullingen waarvoor de import nu andere gegevens heeft. */
export async function productConflicten(): Promise<ProductConflict[]> {
  const db = await getDb();
  const out: ProductConflict[] = [];
  for (const e of await db.getAll('productEdits')) {
    const c = vindConflict(e, await db.get('producten', e.gtin));
    if (c) out.push(c);
  }
  return out;
}

/** Conflict oplossen: de importgegevens gebruiken of de eigen gegevens houden. */
export async function losConflictOp(gtin: string, keuze: 'import' | 'handmatig'): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['productEdits', 'producten'], 'readwrite');
  const edit = await tx.objectStore('productEdits').get(gtin);
  const imp = await tx.objectStore('producten').get(gtin);
  const c = edit ? vindConflict(edit, imp) : undefined;
  if (edit && imp && c) {
    if (keuze === 'handmatig') await tx.objectStore('productEdits').put(kiesHandmatig(edit, imp));
    else {
      const rest = kiesImport(edit, c);
      if (rest) await tx.objectStore('productEdits').put(rest);
      else await tx.objectStore('productEdits').delete(gtin);
    }
  }
  await tx.done;
  dataChanged();
}

export async function aantalProducten(): Promise<{ import: number; handmatig: number }> {
  const db = await getDb();
  return { import: await db.count('producten'), handmatig: await db.count('productEdits') };
}

export async function wisProducten(): Promise<void> {
  const db = await getDb();
  await db.clear('producten');
  dataChanged();
}
