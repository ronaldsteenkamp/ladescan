/**
 * Vakfoto's van een lade die nog wachten op "Lade klaar". Ze staan in IndexedDB, zodat ze er nog zijn
 * als de app halverwege een lade wordt gesloten of door de telefoon wordt opgeruimd.
 */
import { getDb } from './db';
import type { LadeFoto } from './types';

/** Bewaart de foto van een vak; een nieuwe foto van hetzelfde vak vervangt de vorige. */
export async function bewaarLadeFoto(f: Omit<LadeFoto, 'gemaakt'>): Promise<void> {
  await (await getDb()).put('ladeFotos', { ...f, gemaakt: Date.now() });
}

/** Wachtende foto's van een telling, in de volgorde waarin ze zijn gemaakt. */
export async function ladeFotosVan(tellingId: string): Promise<LadeFoto[]> {
  const lijst = await (await getDb()).getAllFromIndex('ladeFotos', 'telling', tellingId);
  return lijst.sort((a, b) => a.gemaakt - b.gemaakt);
}

/** Na een geslaagde analyse: de foto hoeft niet meer te wachten. */
export async function verwijderLadeFoto(vakId: string): Promise<void> {
  await (await getDb()).delete('ladeFotos', vakId);
}
