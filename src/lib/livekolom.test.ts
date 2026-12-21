import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { extraDoos, type LiveDoos, type LiveStatus } from '../herkenning/volger';
import { TESTPRODUCTEN } from '../test/fixtures';
import { dozenInTelling, nieuweTelling, nieuwVak, registreerScan, rondTellingAf, TellingAfgerondFout, updateDoos } from './counting';
import type { Gs1Data } from './gs1';
import { voorstelIndeling } from './kast';
import { bewaarKolom, groepeer, inAndereKolom, maandJaar, vulProductAan } from './livekolom';
import type { Lade } from './types';

const [T, F] = TESTPRODUCTEN;
const productVan = (d: { gtin?: string }) => TESTPRODUCTEN.find((p) => p.gtin === d.gtin);
const vak = (id: string, volgorde: number, middel: string, sterkte: string, gtin: string) => ({
  id,
  volgorde,
  middel,
  sterkte,
  merk: '',
  gtins: [gtin],
});
const lade = (): Lade => ({
  id: 'k:0:0',
  kastId: 'k',
  nummer: 'A-01',
  bereik: '',
  rij: 0,
  kolom: 0,
  kolommen: [{ vakken: [vak('t', 0, 'Testamol', '500 mg', T.gtin)] }, { vakken: [vak('f', 0, 'Fictivastatine', '20 mg', F.gtin)] }],
});
const data = (serial: string, gtin = T.gtin, expiry = '2031-06-30'): Gs1Data => ({
  type: 'gs1',
  gtin,
  serial,
  expiry,
  ais: {},
  warnings: [],
  raw: gtin + serial,
});
const metCode = (serial: string, status: LiveStatus = 'vol', y = 0, gtin = T.gtin, expiry?: string): LiveDoos =>
  extraDoos({ soort: 'code', data: data(serial, gtin, expiry), gtin, status, plek: { x: 0, y }, maat: 40 });
const los = (status: LiveStatus = 'vol', gtin: string | undefined = T.gtin, y = 50): LiveDoos =>
  extraDoos({ gtin, status, plek: { x: 0, y } });

let tid: string;
beforeEach(async () => {
  tid = (await nieuweTelling('t')).id;
});
const tel = async () => {
  const d = await dozenInTelling(tid);
  return { alle: d.length, open: d.filter((x) => x.status === 'aangebroken').length };
};

describe('groeperen per vak', () => {
  it('toont ook lege vakken en de vroegste gescande datum', () => {
    const g = groepeer([metCode('1', 'vol', 0, T.gtin, '2027-03-31'), metCode('2', 'aangebroken'), los()], lade(), 0, productVan);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ sleutel: 't', vol: 2, aangebroken: 1, bevestigd: true, vroegste: '2027-03-31' });
    expect(maandJaar(g[0].vroegste!)).toBe('03-2027');
    expect(groepeer([], lade(), 0, productVan)[0]).toMatchObject({ vol: 0, bevestigd: false });
  });
  it('kent de andere kolom', () => {
    expect(inAndereKolom(lade(), 0, F.gtin, productVan)).toBe(true);
    expect(inAndereKolom(lade(), 1, F.gtin, productVan)).toBe(false);
    expect(inAndereKolom(lade(), 0, '09999999999999', productVan)).toBe(false);
  });
  it('doosje zonder code krijgt het product van het doosje ernaast, niet van ver weg', () => {
    const naast = extraDoos({ plek: { x: 0, y: 100 } }),
      ver = extraDoos({ plek: { x: 0, y: 900 } });
    const alle = [metCode('1'), naast, ver];
    vulProductAan(naast, alle);
    vulProductAan(ver, alle);
    expect([naast.gtin, ver.gtin]).toEqual([T.gtin, undefined]);
  });
});

describe('kolom opslaan', () => {
  it('opnieuw filmen telt niet dubbel en volgt het nieuwe aantal', async () => {
    await bewaarKolom(lade(), 0, tid, [metCode('1'), metCode('2', 'aangebroken'), los(), los('aangebroken')]);
    expect(await tel()).toEqual({ alle: 4, open: 2 });
    await bewaarKolom(lade(), 0, tid, [metCode('1'), metCode('2', 'aangebroken'), los(), los('aangebroken')]);
    expect(await tel()).toEqual({ alle: 4, open: 2 });
    await bewaarKolom(lade(), 0, tid, [metCode('1'), metCode('2', 'aangebroken')]);
    expect(await tel()).toEqual({ alle: 2, open: 1 });
  });
  it('doosje dat eerder met code is geteld en nu zonder code gezien is, telt één keer', async () => {
    await bewaarKolom(lade(), 0, tid, [metCode('1'), metCode('2')]);
    await bewaarKolom(lade(), 0, tid, [metCode('1'), los()]);
    expect((await tel()).alle).toBe(2);
  });
  it('gooit een geteld aangebroken doosje niet weg', async () => {
    await bewaarKolom(lade(), 0, tid, [los('aangebroken')]);
    const [d] = await dozenInTelling(tid);
    expect(d.telStatus).toBe('wachtrij');
    await updateDoos(d.id, { aantal: 7, telStatus: 'geteld' });
    await bewaarKolom(lade(), 0, tid, [metCode('1')]);
    expect((await dozenInTelling(tid)).some((x) => x.aantal === 7)).toBe(true);
  });
  it('houdt een keuze met de hand vast en verplaatst een doosje uit een andere lade', async () => {
    const elders = await nieuwVak(tid, 'Lade A-09 – vak 1');
    const s = await registreerScan(data('1'), tid, elders.id);
    if (s.soort !== 'nieuw') throw new Error('verwacht nieuw');
    await updateDoos(s.doos.id, { status: 'aangebroken', handmatig: true });
    expect(await bewaarKolom(lade(), 0, tid, [metCode('1')])).toEqual({ nieuw: 0, bijgewerkt: 1, verplaatst: 1 });
    const [d] = await dozenInTelling(tid);
    expect(d.status).toBe('aangebroken');
    expect(d.vakId).not.toBe(elders.id);
  });
  it('indelingsvoorstel volgt de volgorde en de kolom', async () => {
    const leeg = { ...lade(), kolommen: [{ vakken: [] }, { vakken: [] }] } as Lade;
    await bewaarKolom(leeg, 0, tid, [metCode('1', 'vol', 10), metCode('2', 'vol', 300, F.gtin)]);
    await bewaarKolom(leeg, 1, tid, [metCode('3', 'vol', 10, TESTPRODUCTEN[2].gtin)]);
    const k = voorstelIndeling(await dozenInTelling(tid), productVan);
    expect(k.map((x) => x.vakken.map((v) => v.gtins[0]))).toEqual([[T.gtin, F.gtin], [TESTPRODUCTEN[2].gtin]]);
  });
  it('weigert een afgeronde telling', async () => {
    await rondTellingAf(tid);
    await expect(bewaarKolom(lade(), 0, tid, [metCode('1')])).rejects.toThrow(TellingAfgerondFout);
    expect((await tel()).alle).toBe(0);
  });
});
