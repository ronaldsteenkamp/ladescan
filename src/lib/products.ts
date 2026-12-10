import { verpakkingUitNaam } from './csv';
import { dataChanged, getDb } from './db';
import type { Product, ProductEdit } from './types';

export interface ProductInfo extends Product {
  /** true als het product niet in de import staat en niet handmatig is aangevuld */
  onbekend: boolean;
  /** true als er handmatige gegevens zijn */
  handmatig: boolean;
}

/** Product bij een GTIN, met handmatige aanvullingen erover en verpakkingsgrootte uit de naam als die ontbreekt. */
export async function getProduct(gtin: string): Promise<ProductInfo> {
  const db = await getDb();
  const [imp, edit] = await Promise.all([db.get('producten', gtin), db.get('productEdits', gtin)]);
  return samenvoegen(gtin, imp, edit);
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
      if (k !== 'bijgewerkt' && v !== undefined && v !== '') (p as unknown as Record<string, unknown>)[k] = v;
    }
  }
  if (!p.verpakking && !p.onbekend) {
    const vp = verpakkingUitNaam(p.naam);
    if (vp) p.verpakking = vp;
  }
  return p;
}

/** Alle producten (import + handmatig) als map op GTIN. */
export async function alleProducten(): Promise<Map<string, ProductInfo>> {
  const db = await getDb();
  const [imp, edits] = await Promise.all([db.getAll('producten'), db.getAll('productEdits')]);
  const em = new Map(edits.map((e) => [e.gtin, e]));
  const out = new Map<string, ProductInfo>();
  for (const p of imp) out.set(p.gtin, samenvoegen(p.gtin, p, em.get(p.gtin)));
  for (const e of edits) if (!out.has(e.gtin)) out.set(e.gtin, samenvoegen(e.gtin, undefined, e));
  return out;
}

export async function bewaarProductEdit(gtin: string, velden: Partial<Product>): Promise<void> {
  const db = await getDb();
  const oud = await db.get('productEdits', gtin);
  await db.put('productEdits', { ...oud, ...velden, gtin, bijgewerkt: Date.now() });
  dataChanged();
}

export async function importeerProducten(lijst: Product[], vervangen: boolean): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('producten', 'readwrite');
  if (vervangen) await tx.store.clear();
  for (const p of lijst) await tx.store.put(p);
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
