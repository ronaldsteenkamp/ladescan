import { beforeEach, describe, expect, it } from 'vitest';
import type { IDBPDatabase } from 'idb';
import type { LadescanDB } from './db';
import { bewaarFoto, resetMelding } from './fotobewaren';
import { leesLog, wisLog } from './fouten';
import type { Foto } from './types';

const foto = { id: 'f1', tellingId: 't', vakId: 'v', gemaakt: 0, soort: 'vak', blob: new Blob(['x']) } as unknown as Foto;
const db = (put: () => Promise<unknown>) => ({ put }) as unknown as IDBPDatabase<LadescanDB>;

describe('bewaarFoto', () => {
  beforeEach(() => {
    resetMelding();
    wisLog();
  });

  it('bewaart de foto als dat kan', async () => {
    expect(
      await bewaarFoto(
        db(async () => 'f1'),
        foto,
      ),
    ).toBe(true);
  });

  it('geeft false en logt één keer als de browser geen foto wil bewaren (Safari privé)', async () => {
    const weigert = db(async () => {
      throw new DOMException('Error preparing Blob/File data to be stored in object store', 'UnknownError');
    });
    expect(await bewaarFoto(weigert, foto)).toBe(false);
    expect(await bewaarFoto(weigert, foto)).toBe(false);
    const regels = leesLog().filter((r) => r.tekst.includes('niet bewaard'));
    expect(regels).toHaveLength(1);
    expect(regels[0].niveau).toBe('waarschuwing');
  });
});
