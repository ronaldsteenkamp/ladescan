/**
 * Vakfoto's van een lade die nog wachten op "Lade klaar". Ze staan in IndexedDB, zodat ze er nog zijn
 * als de app halverwege een lade wordt gesloten of door de telefoon wordt opgeruimd.
 */
import { getDb } from './db';
import type { LadeFoto } from './types';

export interface WachtendeLadeFoto {
  vakId: string;
  tellingId: string;
  naam: string;
  gemaakt: number;
  blob: Blob;
}

/** Bewaart de foto van een vak; een nieuwe foto van hetzelfde vak vervangt de vorige. */
export async function bewaarLadeFoto(f: { vakId: string; tellingId: string; naam: string; blob: Blob }): Promise<void> {
  const r: LadeFoto = {
    vakId: f.vakId,
    tellingId: f.tellingId,
    naam: f.naam,
    gemaakt: Date.now(),
    data: await f.blob.arrayBuffer(),
    type: f.blob.type || 'image/jpeg',
  };
  await (await getDb()).put('ladeFotos', r);
}

/** Wachtende foto's van een telling, in de volgorde waarin ze zijn gemaakt. */
export async function ladeFotosVan(tellingId: string): Promise<WachtendeLadeFoto[]> {
  const lijst = await (await getDb()).getAllFromIndex('ladeFotos', 'telling', tellingId);
  return lijst
    .sort((a, b) => a.gemaakt - b.gemaakt)
    .map((f) => ({ vakId: f.vakId, tellingId: f.tellingId, naam: f.naam, gemaakt: f.gemaakt, blob: new Blob([f.data], { type: f.type }) }));
}

/** Na een geslaagde analyse: de foto hoeft niet meer te wachten. */
export async function verwijderLadeFoto(vakId: string): Promise<void> {
  await (await getDb()).delete('ladeFotos', vakId);
}
