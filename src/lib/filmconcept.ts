/**
 * Een kolom die gefilmd is maar nog niet opgeslagen. Staat steeds in de database, zodat de terugknop, een oproep of een app die
 * wegvalt niets kost. Het concept telt niet mee in de telling: een half gefilmde kolom zou anders op een tekort lijken.
 */
import type { VolgerStand } from '../herkenning/volger';
import { dataChanged, getDb } from './db';

export type FilmFase = 'filmen' | 'optillen' | 'aangebroken' | 'nakijken';

/** aangebroken: het laatst aangewezen doosje */
export interface Aangewezen {
  id: string;
  naam: string;
  soort: 'al' | 'gemarkeerd' | 'nieuw';
}

export interface FilmConcept {
  /** leeg: er was nog geen telling toen het filmen begon */
  tellingId?: string;
  ladeId: string;
  kolom: 0 | 1;
  op: number;
  fase: FilmFase;
  /** vakken die leeg zijn of worden overgeslagen */
  klaar: string[];
  volger: VolgerStand;
  laatste?: Aangewezen;
  /** doosje waarvan de tabletten op dat moment geteld werden */
  tellen?: string;
}

const VOOR = 'film:';
export const conceptSleutel = (c: Pick<FilmConcept, 'tellingId' | 'ladeId' | 'kolom'>) =>
  `${VOOR}${c.tellingId ?? '-'}:${c.ladeId}:${c.kolom}` as const;
export const aantalInConcept = (c: Pick<FilmConcept, 'volger'>) => c.volger.dozen.filter((d) => d.telt).length;

/** Zonder `dataChanged`: dit gebeurt tijdens het filmen steeds opnieuw. */
export async function bewaarConcept(c: FilmConcept): Promise<void> {
  await (await getDb()).put('meta', { sleutel: conceptSleutel(c), waarde: c });
}

/** Het concept van deze kolom in deze telling, of van voordat er een telling was. */
export async function leesConcept(tellingId: string | undefined, ladeId: string, kolom: 0 | 1): Promise<FilmConcept | undefined> {
  const db = await getDb();
  for (const t of tellingId ? [tellingId, undefined] : [undefined]) {
    const c = (await db.get('meta', conceptSleutel({ tellingId: t, ladeId, kolom })))?.waarde as FilmConcept | undefined;
    if (c && aantalInConcept(c)) return c;
  }
  return undefined;
}

export async function wisConcept(c: Pick<FilmConcept, 'tellingId' | 'ladeId' | 'kolom'>): Promise<void> {
  await (await getDb()).delete('meta', conceptSleutel(c));
  dataChanged();
}

export interface OpenOpname {
  ladeId: string;
  kastId: string;
  nummer: string;
  kolom: 0 | 1;
  aantal: number;
  op: number;
}

/** Alle opnames die nog niet in deze telling staan, nieuwste eerst; van verwijderde laden niet. */
export async function openOpnames(tellingId: string | undefined): Promise<OpenOpname[]> {
  const db = await getDb();
  const uit: OpenOpname[] = [];
  for (const r of await db.getAll('meta', IDBKeyRange.bound(VOOR, `${VOOR}\uffff`))) {
    const c = r.waarde as FilmConcept;
    const aantal = aantalInConcept(c);
    if (!aantal || (c.tellingId && c.tellingId !== tellingId)) continue;
    const lade = await db.get('laden', c.ladeId);
    if (lade) uit.push({ ladeId: lade.id, kastId: lade.kastId, nummer: lade.nummer, kolom: c.kolom, aantal, op: c.op });
  }
  return uit.sort((a, b) => b.op - a.op);
}
