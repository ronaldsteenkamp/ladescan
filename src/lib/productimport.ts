/**
 * Productimport: vergelijken met de vorige import, rapport maken en conflicten met handmatige aanvullingen.
 * Zuivere functies (geen IndexedDB): draaien in de import-worker en in tests.
 */
import type { ImportResultaat } from './csv';
import type { ImportRapport, Product, ProductEdit } from './types';

/** Velden die in een import en in een handmatige aanvulling kunnen staan */
export const PRODUCTVELDEN = ['naam', 'zi', 'rvg', 'hpk', 'prk', 'verpakking', 'eenheid', 'uitHandel'] as const;
export type ProductVeld = (typeof PRODUCTVELDEN)[number];

export function zelfdeProduct(a: Product, b: Product): boolean {
  return PRODUCTVELDEN.every((k) => (a[k] ?? '') === (b[k] ?? ''));
}

export interface ImportVergelijking {
  /** te schrijven: nieuw of gewijzigd */
  schrijven: Product[];
  nieuw: number;
  gewijzigd: number;
  ongewijzigd: number;
  /** GTIN's die in de huidige lijst staan maar niet in de nieuwe import */
  vervallen: string[];
}

/** Vergelijkt de nieuwe import met de producten die er al staan. */
export function vergelijkImport(oud: Iterable<Product>, nieuw: Product[]): ImportVergelijking {
  const oudPerGtin = new Map<string, Product>();
  for (const p of oud) oudPerGtin.set(p.gtin, p);
  const schrijven: Product[] = [];
  let n = 0,
    g = 0,
    o = 0;
  const inNieuw = new Set<string>();
  for (const p of nieuw) {
    inNieuw.add(p.gtin);
    const vorig = oudPerGtin.get(p.gtin);
    if (!vorig) {
      n++;
      schrijven.push(p);
    } else if (!zelfdeProduct(vorig, p)) {
      g++;
      schrijven.push(p);
    } else o++;
  }
  const vervallen = [...oudPerGtin.keys()].filter((k) => !inNieuw.has(k));
  return { schrijven, nieuw: n, gewijzigd: g, ongewijzigd: o, vervallen };
}

export function maakRapport(opties: {
  profiel: string;
  bestand: string;
  regels: number;
  resultaat: ImportResultaat;
  vergelijking: ImportVergelijking;
  vervangen: boolean;
  datum?: number;
}): ImportRapport {
  const { resultaat: r, vergelijking: v } = opties;
  const tel = (s: string) => r.overgeslagen.filter((o) => o.soort === s).length;
  const ongeldigeGtin = tel('gtin_ongeldig');
  const dubbeleGtin = tel('dubbel');
  return {
    profiel: opties.profiel,
    bestand: opties.bestand,
    datum: opties.datum ?? Date.now(),
    regels: opties.regels,
    ingelezen: r.producten.length,
    nieuw: v.nieuw,
    gewijzigd: v.gewijzigd,
    ongewijzigd: v.ongewijzigd,
    vervallen: v.vervallen.length,
    ongeldigeGtin,
    dubbeleGtin,
    overgeslagen: r.overgeslagen.length - ongeldigeGtin - dubbeleGtin,
    vervangen: opties.vervangen,
    voorbeelden: r.overgeslagen.slice(0, 100).map(({ regel, reden }) => ({ regel, reden })),
    volledig: false,
  };
}

/** Na hoeveel dagen de productgegevens als verouderd gelden (taxe verschijnt maandelijks) */
export const TAXE_MAX_DAGEN = 45;

export function importLeeftijdDagen(rapport: Pick<ImportRapport, 'datum'>, nu = Date.now()): number {
  return Math.floor((nu - rapport.datum) / 86_400_000);
}

export function importVerouderd(rapport: Pick<ImportRapport, 'datum'> | undefined, nu = Date.now()): boolean {
  return !!rapport && importLeeftijdDagen(rapport, nu) > TAXE_MAX_DAGEN;
}

// ---- Conflicten tussen handmatige aanvullingen en de import ---------------------------------

export interface ProductConflict {
  gtin: string;
  /** per veld: wat de gebruiker invulde en wat de import nu zegt */
  velden: { veld: ProductVeld; handmatig: string | number; import: string | number }[];
}

function importWaarden(p: Product): Partial<Product> {
  const out: Partial<Product> = {};
  for (const k of PRODUCTVELDEN) if (p[k] !== undefined && p[k] !== '') (out as Record<string, unknown>)[k] = p[k];
  return out;
}

/**
 * Een handmatige aanvulling botst met de import als beide een (verschillende) waarde voor hetzelfde veld hebben.
 * Heeft de gebruiker eerder "eigen gegevens houden" gekozen en is de import sindsdien niet veranderd, dan is het geen conflict meer.
 */
export function vindConflict(edit: ProductEdit, imp: Product | undefined): ProductConflict | undefined {
  if (!imp) return undefined;
  const velden: ProductConflict['velden'] = [];
  for (const k of PRODUCTVELDEN) {
    const h = edit[k];
    const i = imp[k];
    if (h === undefined || h === '' || i === undefined || i === '' || h === i) continue;
    if (edit.importStand && edit.importStand[k] === i) continue; // al bekeken, import ongewijzigd
    velden.push({ veld: k, handmatig: h, import: i });
  }
  return velden.length ? { gtin: edit.gtin, velden } : undefined;
}

/** Oplossing "taxe gebruiken": de botsende velden uit de handmatige aanvulling halen. Undefined = aanvulling kan weg. */
export function kiesImport(edit: ProductEdit, c: ProductConflict): ProductEdit | undefined {
  const rest: ProductEdit = { ...edit, bijgewerkt: Date.now() };
  for (const v of c.velden) delete rest[v.veld];
  delete rest.importStand;
  const overig = PRODUCTVELDEN.some((k) => rest[k] !== undefined && rest[k] !== '');
  return overig ? rest : undefined;
}

/** Oplossing "eigen gegevens houden": onthouden welke importwaarden zijn bekeken. */
export function kiesHandmatig(edit: ProductEdit, imp: Product): ProductEdit {
  return { ...edit, importStand: importWaarden(imp), bijgewerkt: Date.now() };
}
