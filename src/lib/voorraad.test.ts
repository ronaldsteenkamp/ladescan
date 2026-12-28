import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { TESTPRODUCTEN } from '../test/fixtures';
import { zetDoos } from '../test/doos';
import { dozenInTelling, nieuweTelling, nieuwVak, rondTellingAf, TellingAfgerondFout } from './counting';
import { resetDbForTests } from './db';
import type { Gs1Data } from './gs1';
import { bewaarLade, getLade, ladenVan, ladeStand, maakKast, nieuwLadeVak, zetKolomLeeg } from './kast';
import type { Lade, LadeVak } from './types';
import { zetVoorraad } from './voorraad';

const [T] = TESTPRODUCTEN;
const termijn = { waarde: 3, eenheid: 'maanden' as const };
let lade: Lade, vak: LadeVak, tid: string;

beforeEach(async () => {
  await resetDbForTests();
  const kast = await maakKast({ rijen: 1, kolommen: 1, nummering: 'rij' });
  lade = (await ladenVan(kast.id))[0];
  vak = { ...nieuwLadeVak(0, { middel: 'Testamol', sterkte: '500 mg' }), gtins: [T.gtin] };
  lade = { ...lade, kolommen: [{ vakken: [vak] }, { vakken: [] }] };
  await bewaarLade(lade);
  tid = (await nieuweTelling('t')).id;
});
const scan = async (serial: string, expiry: string) => {
  const sv = await nieuwVak(tid, `Lade ${lade.nummer} – vak 1`);
  const d = { type: 'gs1', gtin: T.gtin, serial, expiry, ais: {}, warnings: [], raw: serial } as unknown as Gs1Data;
  return (await zetDoos(d, tid, sv.id, { status: 'vol' })).id;
};
const zet = async (vol: number, open: { doosId?: string; aantal?: number }[] = []) =>
  zetVoorraad(lade, vak, tid, await dozenInTelling(tid), { vol, open });
const stand = async () =>
  ladeStand((await getLade(lade.id))!, await dozenInTelling(tid), () => undefined, termijn, new Date('2026-12-23'), tid).kolommen[0][0];

describe('voorraad met de hand', () => {
  it('erbij: ook in een lade die nog niet geteld is', async () => {
    await zet(2, [{ aantal: 12 }]);
    expect(await stand()).toMatchObject({ vol: 2, aangebroken: [{ geschatAantal: 12 }] });
  });
  it('met de hand: de kolom telt pas mee als elk vak een stand heeft', async () => {
    const tweede = { ...nieuwLadeVak(1, { middel: 'Verzinnol', sterkte: '10 mg' }), gtins: ['x'] };
    lade = { ...lade, kolommen: [{ vakken: [vak, tweede] }, { vakken: [] }] };
    await bewaarLade(lade);
    const helften = async () => {
      const s = ladeStand((await getLade(lade.id))!, await dozenInTelling(tid), () => undefined, termijn, new Date('2026-12-23'), tid);
      return [s.status, ...s.helften];
    };
    await zet(2);
    expect(await helften()).toEqual(['half', false, false]);
    await zetVoorraad(lade, tweede, tid, [], { vol: 0, open: [] });
    expect(await helften()).toEqual(['half', true, false]);
    await zetKolomLeeg(lade.id, 1, tid, true);
    expect(await helften()).toEqual(['geteld', true, true]);
    await zetKolomLeeg(lade.id, 1, tid, false);
    expect(await helften()).toEqual(['half', true, false]);
    await rondTellingAf(tid);
    await expect(zetKolomLeeg(lade.id, 1, tid, true)).rejects.toThrow(TellingAfgerondFout);
  });
  it('één minder vol en één aangebroken erbij is hetzelfde doosje; terug kan ook', async () => {
    const id = await scan('1', '2030-01-31');
    await zet(0, [{ aantal: 8 }]);
    expect(await dozenInTelling(tid)).toEqual([
      expect.objectContaining({ id, serial: '1', status: 'aangebroken', aantal: 8, telStatus: 'geteld' }),
    ]);
    await zet(1);
    const [d] = await dozenInTelling(tid);
    expect(d).toMatchObject({ id, status: 'vol', telStatus: 'niet_nodig' });
    expect(d.aantal).toBeUndefined();
  });
  it('minder vol: een vervallen doosje verdwijnt niet als eerste', async () => {
    await scan('oud', '2025-01-31');
    await scan('nieuw', '2031-01-31');
    await zet(3);
    await zet(2);
    expect((await dozenInTelling(tid)).map((d) => d.serial).sort()).toEqual(['nieuw', 'oud']);
    await zet(1);
    expect((await stand()).thtNiveau).toBe('verlopen');
  });
  it('weggegooid: voorraad 0, het vak blijft voor dat middel', async () => {
    await scan('1', '2025-01-31');
    await scan('2', '2031-01-31');
    await zet(0);
    const s = await stand();
    expect(s).toMatchObject({ vol: 0, aangebroken: [], leeg: true });
    expect(s.thtNiveau).toBeUndefined();
    expect(s.vak).toMatchObject({ id: vak.id, middel: 'Testamol', gtins: [T.gtin] });
  });
  it('weigert een afgeronde telling', async () => {
    await scan('1', '2030-01-31');
    await rondTellingAf(tid);
    await expect(zet(0)).rejects.toThrow(TellingAfgerondFout);
    expect(await dozenInTelling(tid)).toHaveLength(1);
  });
});
