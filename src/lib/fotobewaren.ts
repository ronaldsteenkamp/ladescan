/**
 * Foto's bewaren is een extraatje: lukt het niet, dan gaat het tellen gewoon door.
 * Safari in privémodus (en headless WebKit) weigert bijvoorbeeld Blobs in IndexedDB
 * ("Error preparing Blob/File data to be stored in object store").
 */
import type { IDBPDatabase } from 'idb';
import type { LadescanDB } from './db';
import { foutTekst, logRegel } from './fouten';
import type { Foto } from './types';

let gemeld = false;

/** Bewaart de foto; geeft false (en logt één keer) als dat niet kan. */
export async function bewaarFoto(db: IDBPDatabase<LadescanDB>, foto: Foto): Promise<boolean> {
  try {
    await db.put('fotos', foto);
    return true;
  } catch (e) {
    if (!gemeld) {
      gemeld = true;
      logRegel('waarschuwing', `Foto's kunnen op dit toestel niet bewaard worden (privémodus?): ${foutTekst(e)}`);
    }
    return false;
  }
}

/** alleen voor tests */
export function resetMelding(): void {
  gemeld = false;
}
