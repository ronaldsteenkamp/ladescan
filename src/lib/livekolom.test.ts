import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { extraDoos, type LiveDoos, type LiveStatus } from '../herkenning/volger';
import { TESTPRODUCTEN } from '../test/fixtures';
import { zetDoos } from '../test/doos';
import { dozenInTelling, heropenTelling, nieuweTelling, nieuwVak, rondTellingAf, TellingAfgerondFout, updateDoos } from './counting';
import { boxKey, type Gs1Data } from './gs1';
import { bewaarLade, getLade, voorstelIndeling } from './kast';
import {
  bewaarKolom,
  groepeer,
  inAndereKolom,
  maandJaar,
  nogTellen,
  opPlek,
  scanBijTellen,
  telGroepen,
  teltInAndereKolom,
  vulProductAan,
} from './livekolom';
import type { Doos, Lade } from './types';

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

describe('volledige telling', () => {
  it('geeft de aangebroken doosjes van deze kolom per product, en onthoudt wat al geteld is', async () => {
    const film = () => [
      metCode('1', 'aangebroken', 300, F.gtin),
      metCode('2', 'vol', 0),
      metCode('3', 'aangebroken', 100),
      los('aangebroken', T.gtin, 200),
    ];
    await bewaarKolom(lade(), 0, tid, film());
    const eerst = telGroepen(await dozenInTelling(tid), 0, productVan);
    expect(eerst.map((g) => [g.delen.middel, g.dozen.length])).toEqual([
      ['Testamol', 2],
      ['Fictivastatine', 1],
    ]);
    expect(eerst.flatMap((g) => g.dozen).every(nogTellen)).toBe(true);
    expect(telGroepen(await dozenInTelling(tid), 1, productVan)).toEqual([]);
    await updateDoos(eerst[0].dozen[0].id, { aantal: 12, aantalHandmatig: true, telStatus: 'geteld' });
    await bewaarKolom(lade(), 0, tid, film());
    const later = telGroepen(await dozenInTelling(tid), 0, productVan).flatMap((g) => g.dozen);
    expect(later).toHaveLength(3);
    expect(later.filter(nogTellen)).toHaveLength(2);
  });
});

describe('code scannen bij het tellen', () => {
  const opslaan = async (...film: LiveDoos[]) => {
    await bewaarKolom(lade(), 0, tid, film);
    const open = telGroepen(await dozenInTelling(tid), 0, productVan).flatMap((g) => g.dozen);
    return { open, ids: open.map((d) => d.id) };
  };
  it('herkent het juiste, een ander en een vol doosje', async () => {
    const { open, ids } = await opslaan(metCode('1', 'aangebroken', 0), metCode('2', 'aangebroken', 100), metCode('3', 'vol', 200));
    const een = open.find((d) => d.serial === '1')!,
      twee = open.find((d) => d.serial === '2')!;
    expect(await scanBijTellen(data('1'), een.id, ids)).toEqual({ soort: 'zelfde' });
    expect(await scanBijTellen(data('2'), een.id, ids)).toEqual({ soort: 'ander', doosId: twee.id });
    expect(await scanBijTellen(data('3'), een.id, ids)).toEqual({ soort: 'elders' });
    expect(await scanBijTellen(data('9'), een.id, ids)).toEqual({ soort: 'vreemd' });
    expect((await tel()).alle).toBe(3);
  });
  it('geeft een doosje zonder code alsnog zijn code, en telt het bij opnieuw filmen niet dubbel', async () => {
    const { open, ids } = await opslaan(metCode('1', 'vol', 0), los('aangebroken', T.gtin, 100));
    expect(await scanBijTellen({ ...data('7'), lot: 'L7' }, open[0].id, ids)).toEqual({ soort: 'gekoppeld', doosId: open[0].id });
    const d = (await dozenInTelling(tid)).find((x) => x.id === open[0].id)!;
    expect(d).toMatchObject({ soort: 'gs1', serial: '7', lot: 'L7', expiry: '2031-06-30', status: 'aangebroken', telStatus: 'wachtrij' });
    // met leesbare code, en nog eens zonder
    await opslaan(metCode('1', 'vol', 0), metCode('7', 'aangebroken', 100));
    expect(await tel()).toEqual({ alle: 2, open: 1 });
    await opslaan(metCode('1', 'vol', 0), los('aangebroken', T.gtin, 100));
    expect(await tel()).toEqual({ alle: 2, open: 1 });
  });
  it('kiest bij voorkeur het doosje van hetzelfde product, en wijzigt niets in een afgeronde telling', async () => {
    const { open, ids } = await opslaan(los('aangebroken', T.gtin, 0), los('aangebroken', F.gtin, 100));
    const t = open.find((d) => d.gtin === T.gtin)!,
      f = open.find((d) => d.gtin === F.gtin)!;
    await rondTellingAf(tid);
    await expect(scanBijTellen(data('5', F.gtin), t.id, ids)).rejects.toThrow(TellingAfgerondFout);
    await heropenTelling(tid);
    expect(await scanBijTellen(data('5', F.gtin), t.id, ids)).toEqual({ soort: 'gekoppeld', doosId: f.id });
  });
});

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
  it('product in beide kolommen: een nieuw doosje telt mee zodra de andere kolom gescand is', () => {
    const code = (serial?: string): Gs1Data => ({ gtin: F.gtin, serial, raw: '' }) as Gs1Data;
    const daar = [{ sleutel: `${F.gtin}|1`, plek: { foto: 1, schotvak: 101, kolom: 1, x: 75, y: 10 } }] as Doos[];
    daar[0].sleutel = boxKey(code('1'));
    // een indeling die niet gemeten is, zegt niets over de echte kolom
    expect(teltInAndereKolom(lade(), 0, code('2'), productVan, [])).toBe(false);
    expect(teltInAndereKolom(lade(), 0, code('1'), productVan, daar)).toBe(true);
    const l = lade();
    l.kolommen[1].vakken[0].gemeten = true;
    // gemeten, en de andere kolom is nog niet gescand: dit doosje ligt waarschijnlijk daar
    expect(teltInAndereKolom(l, 0, code('2'), productVan, [])).toBe(true);
    expect(teltInAndereKolom(l, 0, code('1'), productVan, daar)).toBe(true);
    expect(teltInAndereKolom(l, 0, code('2'), productVan, daar)).toBe(false);
    expect(teltInAndereKolom(l, 0, code(), productVan, daar)).toBe(true);
    expect(teltInAndereKolom(l, 1, code('2'), productVan, [])).toBe(false);
  });
  it('doosje zonder code krijgt het product van het doosje ernaast, niet van ver weg', () => {
    const naast = extraDoos({ plek: { x: 0, y: 100 } }),
      ver = extraDoos({ plek: { x: 0, y: 900 } });
    const alle = [metCode('1'), naast, ver];
    vulProductAan(naast, alle);
    vulProductAan(ver, alle);
    expect([naast.gtin, ver.gtin]).toEqual([T.gtin, undefined]);
  });
  it('doosje zonder code krijgt geen product van over een schotje heen', () => {
    const over = extraDoos({ plek: { x: 0, y: 100 } }),
      binnen = extraDoos({ plek: { x: 0, y: 100 } });
    vulProductAan(over, [metCode('1', 'vol', 0), over], [50]);
    vulProductAan(binnen, [metCode('1', 'vol', 0), metCode('2', 'vol', 300, F.gtin), binnen], [50]);
    expect([over.gtin, binnen.gtin]).toEqual([undefined, F.gtin]);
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
  it('de tabletten die bij het filmen geteld zijn, staan bij het opgeslagen doosje', async () => {
    const metStrips = (d: LiveDoos, aantal: number) => Object.assign(d, { strips: { aantal } });
    const uit = await bewaarKolom(lade(), 0, tid, [
      metCode('1'),
      metStrips(metCode('2', 'aangebroken'), 12),
      metStrips(los('aangebroken'), 5),
    ]);
    expect(uit.doosVan.size).toBe(3);
    const open = (await dozenInTelling(tid)).filter((d) => d.status === 'aangebroken');
    expect(open.map((d) => [d.aantal, d.telStatus]).sort()).toEqual([
      [12, 'geteld'],
      [5, 'geteld'],
    ]);
  });
  it('de lade onthoudt welke kolom in deze telling is gefilmd', async () => {
    await bewaarLade(lade());
    await bewaarKolom(lade(), 1, tid, [metCode('1')]);
    expect((await getLade(lade().id))?.geteldIn).toEqual([null, tid]);
    await bewaarKolom(lade(), 0, tid, [metCode('2')]);
    expect((await getLade(lade().id))?.geteldIn).toEqual([tid, tid]);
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
    const s = await zetDoos(data('1'), tid, elders.id);
    await updateDoos(s.id, { status: 'aangebroken', handmatig: true });
    expect(await bewaarKolom(lade(), 0, tid, [metCode('1')])).toMatchObject({ nieuw: 0, bijgewerkt: 1, verplaatst: 1 });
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
  it('van opzij gefilmd: de volgorde volgt links naar rechts, of omgekeerd', async () => {
    const leeg = { ...lade(), kolommen: [{ vakken: [] }, { vakken: [] }] } as Lade;
    const op = (d: LiveDoos, x: number) => Object.assign(d, { plek: { x, y: d.plek.y } });
    // hoogte zegt hier niets: het linker doosje ligt juist het laagst
    const film = () => [op(metCode('1', 'vol', 500), 0), op(metCode('2', 'vol', 10, F.gtin), 900)];
    const hoogte = async () => Object.fromEntries((await dozenInTelling(tid)).map((d) => [d.serial, d.plek?.y]));
    await bewaarKolom(leeg, 0, tid, film(), 1, [], { as: 'x', om: false });
    expect(await hoogte()).toEqual({ 1: 0, 2: 100 });
    await bewaarKolom(leeg, 0, tid, film(), 2, [], { as: 'x', om: true });
    expect(await hoogte()).toEqual({ 1: 100, 2: 0 });
    const groepen = groepeer(film(), leeg, 0, productVan);
    expect(opPlek(groepen, { as: 'x', om: true }).map((g) => g.dozen[0].gtin)).toEqual([F.gtin, T.gtin]);
  });
  it('gefilmde schotjes bepalen het vak; zonder schotjes is elk product een vak', async () => {
    const zonder = { ...lade(), kolommen: [{ vakken: [] }, { vakken: [] }] } as Lade;
    // twee producten in één vak, een schotje, en dan nog een vak
    await bewaarKolom(zonder, 0, tid, [metCode('1', 'vol', 10), metCode('2', 'vol', 100, F.gtin), metCode('3', 'vol', 300)], 0, [200]);
    const vak = async (s: string) => (await dozenInTelling(tid)).find((d) => d.serial === s)?.plek?.schotvak;
    expect([await vak('1'), await vak('2'), await vak('3')]).toEqual([1, 1, 2]);
    await bewaarKolom(zonder, 0, tid, [metCode('1', 'vol', 10), metCode('2', 'vol', 100, F.gtin)]);
    expect([await vak('1'), await vak('2')]).toEqual([1, 2]);
  });
  it('weigert een afgeronde telling', async () => {
    await rondTellingAf(tid);
    await expect(bewaarKolom(lade(), 0, tid, [metCode('1')])).rejects.toThrow(TellingAfgerondFout);
    expect((await tel()).alle).toBe(0);
  });
});
