/** Zet een doosje in een telling, zoals het na het filmen in de database staat. */
import { nieuweDoos } from '../lib/counting';
import { getDb } from '../lib/db';
import type { Gs1Data } from '../lib/gs1';
import type { Doos } from '../lib/types';

export async function zetDoos(d: Gs1Data, tellingId: string, vakId: string, extra: Partial<Doos> = {}): Promise<Doos> {
  const doos = { ...nieuweDoos(d, tellingId, vakId), ...extra };
  await (await getDb()).put('dozen', doos);
  return doos;
}

const BASIS: Doos = { id: 'd', tellingId: 't', vakId: 'v', soort: 'gs1', status: 'vol', telStatus: 'niet_nodig', gescand: 1 };
/** Los doosje voor rekenregels, zonder database. */
export const losDoosje = (id: string, extra: Partial<Doos> = {}): Doos => ({ ...BASIS, id, ...extra });
