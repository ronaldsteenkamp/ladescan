import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Stand } from '../koppel/bericht';
import { zetMeta } from '../lib/db';
import { bewaarInventarisatie, laatsteInventarisatie } from '../lib/inventarisatie';
import type { InventarisRegel } from '../lib/types';
import {
  beginTelling,
  boekingen,
  controleer,
  isGoedTeKeuren,
  maakOpdracht,
  opiaten,
  opVoorraad,
  rapportTijd,
  rapportWaarschuwingen,
  verlopenGoedkeuringen,
  type Goedkeuring,
  type Opdracht,
} from './controle';
import { leesPcInstellingen, zetPcInstellingen } from './instellingen';
import { installeerSlot, isEigen } from './internet';
import {
  alleOpdrachten,
  alleTellingen,
  bewaarLog,
  bewaarOpdracht,
  bewaarStand,
  alleWensRecords,
  heelLogboek,
  keurGoed,
  neemWensenOver,
  PC_DB,
  leesNummers,
  markeerVervallen,
  ruimOp,
  verwijderOpdracht,
  voegOpiatenToe,
  alleOpiaten,
  wijsAf,
  wisDatabases,
  zetTerug,
} from './opslag';

const T0 = new Date(2026, 11, 23, 10, 0).getTime();
type D = Partial<Stand['dozen'][number]>;
const doos = (id: string, gtin: string, extra: D = {}): Stand['dozen'][number] => ({
  id,
  vakId: 'v1',
  soort: 'gs1',
  gtin,
  status: 'vol',
  telStatus: 'niet_nodig',
  gescand: T0 + 1000,
  ...extra,
});
const product = (gtin: string, naam: string, zi: string) => ({
  gtin,
  naam,
  zi,
  verpakking: 30,
  eenheid: 'stuks' as const,
  onbekend: false,
});
const PRODUCTEN = [
  product('A', 'Testamol', '90000001'),
  product('B', 'Fictivast', '90000002'),
  product('C', 'Slaapverzin', '90000003'),
  product('D', 'Veelol', '90000004'),
];
const stand = (dozen: Stand['dozen'], volgnr = 1): Stand => ({
  v: 1,
  soort: 'stand',
  volgnr,
  telling: { id: 't', naam: 'Kast', gemaakt: T0 },
  vakken: [
    { id: 'v1', naam: 'Lade A-1 – vak 1', volgorde: 1, gemaakt: T0 },
    { id: 'v2', naam: 'Lade B-2 – vak 1', volgorde: 2, gemaakt: T0 },
  ],
  dozen,
  producten: PRODUCTEN,
});
const art = (intnr: string, naam: string, vol: number, extra: Partial<InventarisRegel> = {}): InventarisRegel => ({
  lokatie: 'LK',
  intnr,
  naam,
  verpakking: 30,
  eenheid: 'stuks',
  verpakkingTekst: '30ST',
  vol,
  los: 0,
  opRecept: 0,
  minVoorraad: 0,
  ...extra,
});
const INV = [
  art('T0001', 'TESTAMOL', 1),
  art('T0002', 'FICTIVAST', 1),
  art('T0003', 'SLAAPVERZIN', 0),
  art('T0003', 'SLAAPVERZIN', 0, { lokatie: 'OW' }),
  art('T0004', 'VEELOL', 9),
  art('T0005', 'NIETGESCAND', 4),
];
const ZI = new Map([
  ['T0001', '90000001'],
  ['T0002', '90000002'],
  ['T0003', '90000003'],
  ['T0004', '90000004'],
  ['T0005', '90000005'],
]);
const DOZEN = [doos('1', 'A'), doos('2', 'A', { vakId: 'v2', gescand: T0 + 9000 }), doos('3', 'B'), doos('4', 'C'), doos('5', 'D')];
const OP = opiaten(INV, ['OW'], []);
const doe = (s = stand(DOZEN), goedkeuringen: Record<string, Goedkeuring> = {}, extra: Partial<Parameters<typeof controleer>[0]> = {}) =>
  controleer({
    stand: s,
    inventaris: INV,
    assortiment: ZI,
    lokaties: ['LK'],
    goedkeuringen,
    opiaten: OP,
    opdrachten: [],
    grootVanaf: 3,
    ...extra,
  });
const van = (c: ReturnType<typeof doe>, naam: string) => c.regels.find((r) => r.regel.naam === naam)!;
const goed = (c: ReturnType<typeof doe>, ...namen: string[]) =>
  Object.fromEntries(namen.map((n) => [van(c, n).regel.sleutel, { op: 1, vinger: van(c, n).vinger }]));

describe('indelen in tabbladen', () => {
  it('verschil, gelijk, opiaat, groot verschil en niet geteld', () => {
    const c = doe();
    expect(van(c, 'Testamol')).toMatchObject({ tab: 'verschillen', groot: false, opiaat: false });
    expect(van(c, 'Fictivast').tab).toBe('gelijk');
    expect(van(c, 'Slaapverzin')).toMatchObject({ tab: 'verschillen', opiaat: true });
    expect(van(c, 'Veelol')).toMatchObject({ tab: 'verschillen', groot: true });
    expect(c.regels.filter(isGoedTeKeuren).map((r) => r.regel.naam)).toEqual(['Testamol', 'Veelol']);
    // niet gescand is niet nul: geen regel, geen doelstand
    expect(c.vergelijking.nietGeteld.map((n) => n.intnr)).toEqual(['T0005']);
    expect(JSON.stringify(c.regels)).not.toContain('T0005');
  });
  it('precies drie verpakkingen verschil is nog niet groot', () => {
    expect(van(doe(stand([doos('5', 'D')]), {}, { inventaris: [art('T0004', 'VEELOL', 4)] }), 'Veelol').groot).toBe(false);
  });
  it('overschot dat op recept staat komt bij Verrekend, twijfel bij Handmatig', () => {
    const inv = [art('T0001', 'TESTAMOL', 1, { opRecept: 30 }), art('T0002', 'FICTIVAST', 0)];
    const c = doe(stand([doos('1', 'A'), doos('2', 'A'), doos('3', 'B', { status: 'twijfel' }), doos('4', 'C')]), {}, { inventaris: inv });
    expect(van(c, 'Testamol').tab).toBe('verrekend');
    expect(van(c, 'Fictivast').tab).toBe('handmatig');
    expect(van(c, 'Slaapverzin').tab).toBe('handmatig'); // niet in het overzicht
    expect(c.regels.filter(isGoedTeKeuren)).toEqual([]);
  });
});

describe('vervallen doosjes apart boeken', () => {
  const oud = { expiry: '2020-01-31' };
  const met = (vol: number, dozen: Stand['dozen'], los = 0) =>
    doe(stand(dozen), {}, { inventaris: [art('T0001', 'TESTAMOL', vol, { los })] }).regels[0];
  const boek = (r: ReturnType<typeof met>) => boekingen(r.regel.pharmacom!.berekening!);
  it('alleen vervallen: alleen VV', () => {
    const r = met(2, [doos('1', 'A'), doos('2', 'A', oud)]);
    expect(r.tab).toBe('verschillen');
    expect(boek(r)).toEqual([{ soort: 'VV', aantal: { verp: 1, los: 0 } }]);
  });
  it('ook te weinig geteld: eerst HI, dan VV', () => {
    const r = met(4, [
      doos('1', 'A'),
      doos('2', 'A', oud),
      doos('3', 'A', { ...oud, status: 'aangebroken', telStatus: 'geteld', aantal: 7 }),
    ]);
    expect(r.tab).toBe('verschillen');
    expect(boek(r)).toEqual([
      { soort: 'HI', stand: { verp: 2, los: 7 } },
      { soort: 'VV', aantal: { verp: 1, los: 7 } },
    ]);
  });
  it.each([
    ['evenveel over als vervallen', 1, [doos('1', 'A'), doos('2', 'A', oud)], 'misschien al afgeboekt'],
    ['meer over dan vervallen', 0, [doos('1', 'A'), doos('2', 'A', oud)], 'misschien al afgeboekt'],
    ['niet beoordeeld', 2, [doos('1', 'A'), doos('2', 'A', { ...oud, status: 'nieuw' })], 'niet zeker'],
    [
      'aangebroken en niet geteld',
      2,
      [doos('1', 'A'), doos('2', 'A', { ...oud, status: 'aangebroken', telStatus: 'niet_te_tellen' })],
      'niet zeker',
    ],
  ] as [string, number, Stand['dozen'], string][])('bij twijfel handmatig: %s', (_n, vol, dozen, reden) => {
    const r = met(vol, dozen);
    expect(r.tab).toBe('handmatig');
    expect(r.regel.pharmacom!.redenen.join()).toContain(reden);
    expect(isGoedTeKeuren(r)).toBe(false);
  });
  it('samen komen de boekingen altijd uit op de doelstand', () => {
    for (let vol = 0; vol < 6; vol++)
      for (let goed = 0; goed < 4; goed++)
        for (let slecht = 0; slecht < 4; slecht++) {
          if (!goed && !slecht) continue;
          const r = met(vol, [
            ...Array.from({ length: goed }, (_, i) => doos(`g${i}`, 'A')),
            ...Array.from({ length: slecht }, (_, i) => doos(`s${i}`, 'A', oud)),
          ]);
          const b = r.regel.pharmacom!.berekening;
          if (r.tab === 'handmatig' || !b) continue;
          let stand = vol;
          for (const x of boekingen(b)) stand = x.soort === 'HI' ? x.stand.verp : stand - x.aantal.verp;
          expect(stand).toBe(goed);
          expect(boekingen(b).length > 0).toBe(r.tab === 'verschillen');
        }
  });
});

describe('afwijzen', () => {
  const r = van(doe(), 'Testamol');
  const af = { [r.regel.sleutel]: { op: T0, vinger: r.vinger } };
  it('komt niet in een opdracht en is niet te selecteren, ook als er nog een goedkeuring ligt', () => {
    const c = doe(stand(DOZEN), goed(doe(), 'Testamol'), { afwijzingen: af });
    expect(van(c, 'Testamol')).toMatchObject({ tab: 'verschillen', afgewezen: true, goedgekeurd: false, afwijzingVervallen: false });
    expect(isGoedTeKeuren(van(c, 'Testamol'))).toBe(false);
    expect(() => maakOpdracht({ stand: stand(DOZEN), regels: c.regels, inventaris: INV, opiaten: OP, rapportTijd: T0, nu: T0 })).toThrow(
      'geen goedgekeurde regels',
    );
  });
  it('verandert er iets, dan opnieuw beoordelen; nooit vanzelf goedgekeurd', () => {
    const t = van(doe(stand([...DOZEN, doos('9', 'A')]), {}, { afwijzingen: af }), 'Testamol');
    if (t.tab === 'verschillen') expect(t.afwijzingVervallen).toBe(true);
    expect(t).toMatchObject({ afgewezen: false, goedgekeurd: false });
    const inv = [art('T0001', 'TESTAMOL', 0), ...INV.slice(1)];
    expect(van(doe(stand(DOZEN), {}, { afwijzingen: af, inventaris: inv }), 'Testamol')).toMatchObject({
      afgewezen: false,
      afwijzingVervallen: true,
      goedgekeurd: false,
    });
  });
});

describe('goedkeuring vervalt', () => {
  const g = goed(doe(), 'Testamol');
  it('blijft staan als er niets verandert, ook als de volgorde anders is', () => {
    expect(van(doe(stand(DOZEN, 2), g), 'Testamol').goedgekeurd).toBe(true);
    expect(van(doe(stand([...DOZEN].reverse(), 3), g), 'Testamol').goedgekeurd).toBe(true);
  });
  it.each([
    ['een doosje erbij', stand([...DOZEN, doos('9', 'A')]), {}],
    ['ander doosje, zelfde aantal', stand([doos('8', 'A'), ...DOZEN.slice(1)]), {}],
    ['product weg uit de telling', stand(DOZEN.slice(2)), {}],
    ['nieuwe stand in Pharmacom', stand(DOZEN), { inventaris: [art('T0001', 'TESTAMOL', 0), ...INV.slice(1)] }],
    ['het blijkt een opiaat', stand(DOZEN), { opiaten: opiaten(INV, ['OW'], ['T0001']) }],
  ])('%s', (_n, s, extra) => {
    const c = doe(s, g, extra);
    expect(c.regels.some((r) => r.goedgekeurd)).toBe(false);
    expect(verlopenGoedkeuringen(c.regels, g)).toHaveLength(1);
  });
  it('en komt niet vanzelf terug', () => {
    const [k] = Object.keys(g);
    expect(van(doe(stand(DOZEN), { [k]: { ...g[k], vervallen: true } }), 'Testamol')).toMatchObject({
      goedgekeurd: false,
      goedkeuringVervallen: true,
    });
  });
});

describe('overzicht en telling', () => {
  it('leest de rapporttijd en waarschuwt', () => {
    const r = rapportTijd('23-12-2026 10:00')!;
    expect(r).toBe(T0);
    for (const s of [undefined, '', '23-12-2026', '31-02-2026 10:00']) expect(rapportTijd(s)).toBeUndefined();
    expect(rapportWaarschuwingen(r, T0 + 59_000, T0 + 7_200_000, 2)).toEqual([]);
    expect(rapportWaarschuwingen(r, T0 + 60_000, T0 + 7_200_000, 2)).toHaveLength(1);
    expect(rapportWaarschuwingen(r, T0, T0 + 7_200_001, 2)).toEqual(['Dit overzicht is ouder dan 2 uur.']);
    expect(rapportWaarschuwingen(undefined, T0, T0, 2)).toHaveLength(1);
    expect(beginTelling(stand(DOZEN))).toBe(T0 + 1000);
    expect(beginTelling(stand([]))).toBe(T0);
  });
});

describe('lokaties', () => {
  it('een product dat alleen op een niet-getelde plek staat, blijft handmatig tot de gebruiker die plek erbij kiest', () => {
    const inventaris = [...INV.filter((a) => a.intnr !== 'T0001'), art('T0001', 'TESTAMOL', 1, { lokatie: 'KK' })];
    const c = doe(undefined, {}, { inventaris });
    expect(van(c, 'Testamol').tab).toBe('handmatig');
    expect([...c.alleenOp]).toEqual([['KK', 1]]);
    const met = doe(undefined, {}, { inventaris, lokaties: ['KK', 'LK'] });
    expect(van(met, 'Testamol').tab).toBe('verschillen');
    expect(met.alleenOp.size).toBe(0);
  });
});

describe('opiaten', () => {
  it('OW staat vanzelf aan, ook na een oudere versie, en blijft uit als de gebruiker dat kiest', () => {
    const bak = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => bak.get(k) ?? null, setItem: (k: string, x: string) => void bak.set(k, x) });
    expect(leesPcInstellingen().opiaatLokaties).toEqual(['OW']);
    bak.set('ladescan.pc.instellingen', JSON.stringify({ grootVanaf: 5, opiaatLokaties: [] }));
    expect(leesPcInstellingen()).toMatchObject({ grootVanaf: 5, opiaatLokaties: ['OW'] });
    zetPcInstellingen({ opiaatLokaties: [] });
    zetPcInstellingen({ grootVanaf: 4 });
    expect(leesPcInstellingen().opiaatLokaties).toEqual([]);
    vi.unstubAllGlobals();
  });
  it('alleen bekend met een aangewezen lokatie die in het overzicht staat, of een eigen lijst; nooit op naam', () => {
    expect(opiaten([art('T0009', 'MORFINE OPIUMWET', 1)], [], [])).toEqual({ bekend: false, intnrs: new Set() });
    expect(OP).toEqual({ bekend: true, intnrs: new Set(['T0003']) });
    expect(opiaten(INV.slice(0, 2), ['OW'], []).bekend).toBe(false);
    expect(opiaten(INV.slice(0, 2), ['OW'], ['T0001']).bekend).toBe(false);
    expect(opiaten(INV, [], ['T0001'])).toEqual({ bekend: true, intnrs: new Set(['T0001']) });
  });
  it('leest een geplakte lijst', () => {
    expect(leesNummers('3085f, T0001;T0001\n12\n')).toEqual({ goed: ['3085F', 'T0001'], fout: ['12'] });
  });
});

describe('opdracht', () => {
  const c = doe();
  const g = goed(c, 'Testamol', 'Slaapverzin');
  const maak = (extra: Partial<Parameters<typeof maakOpdracht>[0]> = {}) =>
    maakOpdracht({
      stand: stand(DOZEN),
      regels: doe(stand(DOZEN), g).regels,
      inventaris: INV,
      opiaten: OP,
      rapportTijd: T0,
      nu: T0 + 60_000,
      ...extra,
    });
  it('legt alles vast, zonder opiaten', () => {
    const o = maak();
    expect(o.nummer).toMatch(/^20261223-1001-[0-9A-F]{6}$/);
    expect(o).toMatchObject({ gemaakt: T0 + 60_000, rapportTijd: T0, tellingId: 't' });
    expect(o.regels).toEqual([
      {
        regelnummer: `${o.nummer}-001`,
        internNummer: 'T0001',
        naam: 'TESTAMOL',
        verpakkingTekst: '30ST',
        verpakking: 30,
        lokatie: 'LK',
        geteldOp: T0 + 9000,
        verwacht: { verp: 1, los: 0 },
        opRecept: 0,
        geteld: 60,
        vervallen: 0,
        verschil: 30,
        doelstand: { verp: 2, los: 0 },
        boekingen: [{ soort: 'HI', stand: { verp: 2, los: 0 } }],
        plekken: [
          { lade: 'A-1', vak: 'Lade A-1 – vak 1', doosjes: 1, geteldOp: T0 + 1000 },
          { lade: 'B-2', vak: 'Lade B-2 – vak 1', doosjes: 1, geteldOp: T0 + 9000 },
        ],
      },
    ]);
  });
  it('kan niet zonder opiatengegeven, rapporttijd of goedgekeurde regels', () => {
    expect(() => maak({ opiaten: opiaten(INV, [], []) })).toThrow('opiaten');
    expect(() => maak({ rapportTijd: undefined })).toThrow('niet bekend');
    expect(() => maak({ regels: c.regels })).toThrow('geen goedgekeurde');
  });
  it('een artikel kan niet in twee opdrachten staan, tot de eerste is ingetrokken', () => {
    const o = maak();
    expect(van(doe(stand(DOZEN), g, { opdrachten: [o] }), 'Testamol')).toMatchObject({ inOpdracht: o.nummer, goedgekeurd: false });
    expect(van(doe(stand(DOZEN), g, { opdrachten: [{ ...o, ingetrokken: 1 }] }), 'Testamol').goedgekeurd).toBe(true);
  });
  it('een verwerkt verschil gaat weg uit Verschillen, maar alleen zolang het precies dat verschil is', () => {
    const o = maak();
    const [{ regelnummer }] = o.regels;
    const l = { op: T0 + 90_000, opdracht: o.nummer, ronde: 'r', modus: 'echt', regelnummer } as const;
    const log = [{ ...l, soort: 'regel', uitslag: 'verwerkt' } as const];
    const tab = (extra: Parameters<typeof doe>[2] = {}, s = stand(DOZEN)) =>
      van(doe(s, g, { opdrachten: [o], log, rapportTijd: T0, ...extra }), 'Testamol').tab;
    expect(tab()).toBe('verwerkt');
    expect(tab({ opdrachten: [{ ...o, ingetrokken: 1, verwijderd: 1 }] })).toBe('verwerkt');
    // nog niet geboekt, alleen een proefronde, of niet zeker
    expect(tab({ log: [] })).toBe('verschillen');
    expect(tab({ log: [{ ...l, modus: 'proef', soort: 'regel', uitslag: 'klopt' }] })).toBe('verschillen');
    expect(tab({ log: [{ ...l, soort: 'opslaan' }] })).toBe('verschillen');
    // daarna een doosje erbij, of een nieuw overzicht waarin nog steeds een verschil staat
    expect(tab({}, stand([...DOZEN, doos('9', 'A')]))).toBe('verschillen');
    expect(tab({ rapportTijd: T0 + 120_000 })).toBe('verschillen');
  });
});

describe('opslag op de pc', () => {
  afterEach(() => wisDatabases());
  const opdracht = (nummer: string): Opdracht => ({
    ...maakOpdracht({
      stand: stand(DOZEN),
      regels: doe(stand(DOZEN), goed(doe(), 'Testamol')).regels,
      inventaris: INV,
      opiaten: OP,
      rapportTijd: T0,
      nu: T0,
    }),
    nummer,
  });
  it('neemt alleen een nieuwere stand over en houdt goedkeuringen vast', async () => {
    expect(await bewaarStand(stand(DOZEN, 5), T0)).toBe(true);
    const r = van(doe(), 'Testamol');
    await keurGoed('t', [r], ['LK'], 7);
    expect(await bewaarStand(stand([], 5), T0)).toBe(false);
    expect(await bewaarStand(stand([], 4), T0)).toBe(false);
    expect(await bewaarStand(stand(DOZEN, 6), T0)).toBe(true);
    let [t] = await alleTellingen();
    expect(t).toMatchObject({ lokaties: ['LK'], goedkeuringen: { [r.regel.sleutel]: { op: 7 } } });
    // intussen opnieuw goedgekeurd: die nieuwe goedkeuring blijft
    await markeerVervallen('t', new Map([[r.regel.sleutel, 'oude vinger']]));
    [t] = await alleTellingen();
    expect(t.goedkeuringen[r.regel.sleutel].vervallen).toBeUndefined();
    await markeerVervallen('t', new Map([[r.regel.sleutel, r.vinger]]));
    [t] = await alleTellingen();
    expect(t.goedkeuringen[r.regel.sleutel].vervallen).toBe(true);
  });
  it('afwijzen haalt de goedkeuring weg, goedkeuren de afwijzing; een nieuwe stand houdt de afwijzing vast', async () => {
    await bewaarStand(stand(DOZEN, 1), T0);
    const r = van(doe(), 'Testamol');
    const k = r.regel.sleutel;
    const nu = async () => (await alleTellingen())[0];
    await keurGoed('t', [r], ['LK']);
    await wijsAf('t', r, ['LK'], 8);
    await bewaarStand(stand(DOZEN, 2), T0);
    expect(await nu()).toMatchObject({ goedkeuringen: {}, afwijzingen: { [k]: { op: 8, vinger: r.vinger } } });
    expect((await nu()).goedkeuringen[k]).toBeUndefined();
    await keurGoed('t', [r], ['LK']);
    expect((await nu()).afwijzingen).toEqual({});
    await wijsAf('t', r, ['LK']);
    await zetTerug('t', k);
    expect(await nu()).toMatchObject({ goedkeuringen: {}, afwijzingen: {} });
    expect((await nu()).goedkeuringen[k]).toBeUndefined();
  });
  it('weigert een opdracht als de telling net is veranderd of het artikel al vastligt', async () => {
    await bewaarStand(stand(DOZEN, 5), T0);
    await expect(bewaarOpdracht(opdracht('X1'), 4)).rejects.toThrow('net veranderd');
    await bewaarOpdracht(opdracht('X1'), 5);
    await expect(bewaarOpdracht(opdracht('X2'), 5)).rejects.toThrow('al in een opdracht');
    // alleen een proefronde gedaan: helemaal weg, met zijn logboek, en het artikel komt vrij
    const regel = { op: 1, ronde: 'r', soort: 'regel', regelnummer: opdracht('X1').regels[0].regelnummer } as const;
    await bewaarLog({ ...regel, opdracht: 'X1', modus: 'proef', uitslag: 'klopt' });
    await verwijderOpdracht('X1');
    expect([await alleOpdrachten(), await heelLogboek()]).toEqual([[], []]);
    await bewaarOpdracht(opdracht('X2'), 5);
  });
  it.each(['opslaan', 'regel'] as const)(
    'verwijderen na (misschien) boeken: uit de lijst, maar niet nog een keer te boeken (%s)',
    async (soort) => {
      await bewaarStand(stand(DOZEN, 5), T0);
      const o = opdracht('X1');
      await bewaarOpdracht(o, 5);
      const uitslag = soort === 'regel' ? 'verwerkt' : undefined;
      await bewaarLog({ op: 1, ronde: 'r', opdracht: 'X1', modus: 'echt', soort, uitslag, regelnummer: o.regels[0].regelnummer });
      await verwijderOpdracht('X1', 99);
      expect(await alleOpdrachten()).toMatchObject([{ nummer: 'X1', ingetrokken: 99, verwijderd: 99 }]);
      expect(await heelLogboek()).toHaveLength(1);
      await expect(bewaarOpdracht(opdracht('X2'), 5)).rejects.toThrow('al in een opdracht');
    },
  );
  it('ruimt op na de bewaartermijn, maar houdt de opiatenlijst', async () => {
    await bewaarStand(stand(DOZEN, 5), T0);
    await bewaarOpdracht(opdracht('X1'), 5);
    await voegOpiatenToe(['T0003']);
    await bewaarInventarisatie({ regels: INV, lokaties: [] }, 'LOG');
    await zetMeta('laatsteInventarisatie', { bestand: 'LOG', datum: T0, aantal: 1, lokaties: [] });
    await ruimOp(30, T0 + 30 * 86_400_000);
    expect([(await alleTellingen()).length, (await alleOpdrachten()).length, !!(await laatsteInventarisatie())]).toEqual([1, 1, true]);
    await ruimOp(30, T0 + 30 * 86_400_000 + 1);
    expect([(await alleTellingen()).length, (await alleOpdrachten()).length, !!(await laatsteInventarisatie())]).toEqual([0, 0, false]);
    expect(await alleOpiaten()).toHaveLength(1);
  });
});

describe('wensen op de pc', () => {
  afterEach(() => wisDatabases());
  const wens = { id: 'w1', zi: '90000011', minimum: 2, wijze: 'A', hoeveelheid: 5, gemaakt: 1, gewijzigd: 10 } as const;
  it('een ouder bericht overschrijft niets en een ingetrokken wens komt niet terug', async () => {
    await neemWensenOver([wens]);
    await neemWensenOver([{ ...wens, minimum: 9, gewijzigd: 5 }]);
    expect(await alleWensRecords()).toMatchObject([{ id: 'w1', wens: { minimum: 2 } }]);
    await neemWensenOver([{ ...wens, gewijzigd: 20, ingetrokken: 20 }]);
    await neemWensenOver([wens]);
    expect(await alleWensRecords()).toMatchObject([{ wens: { ingetrokken: 20 } }]);
  });
  it('vallen niet onder de bewaartermijn, wel onder alles wissen', async () => {
    await neemWensenOver([wens]);
    await ruimOp(1, T0 + 1000 * 86_400_000);
    expect(await alleWensRecords()).toHaveLength(1);
    await wisDatabases();
    expect(await alleWensRecords()).toEqual([]);
  });
  it('een database van versie 2 houdt zijn gegevens', async () => {
    await wisDatabases();
    const oud = await openDB(PC_DB, 2, {
      upgrade(d) {
        d.createObjectStore('tellingen', { keyPath: 'id' });
        d.createObjectStore('opdrachten', { keyPath: 'nummer' });
        d.createObjectStore('opiaten', { keyPath: 'intnr' });
        d.createObjectStore('logboek', { keyPath: 'id', autoIncrement: true });
      },
    });
    await oud.put('opiaten', { intnr: 'T0003', toegevoegd: 1 });
    await oud.put('logboek', { op: 1, opdracht: 'X1', ronde: 'r', modus: 'echt', soort: 'start' });
    oud.close();
    await neemWensenOver([wens]);
    expect([(await alleOpiaten()).length, (await heelLogboek()).length, (await alleWensRecords()).length]).toEqual([1, 1, 1]);
  });
});

describe('geen internet', () => {
  const EIGEN = 'https://pc.ladescan.example/index.html?geeninternet=1';
  it('laat alleen eigen bestanden door', () => {
    for (const u of ['/a.wasm', 'blob:https://pc.ladescan.example/1', 'data:text/plain,x']) expect(isEigen(u, EIGEN)).toBe(true);
    for (const u of ['https://w.example', '//w.example/x', 'http://pc.ladescan.example/']) expect(isEigen(u, EIGEN)).toBe(false);
  });
  it('houdt elk ander verzoek tegen, zolang de stand aan staat', async () => {
    const echt = vi.fn(async () => new Response('ok'));
    const doel = { fetch: echt as unknown as typeof fetch };
    let dicht = true;
    installeerSlot(
      doel,
      () => dicht,
      () => EIGEN,
    );
    await expect(doel.fetch('https://w.example/koppel')).rejects.toThrow('Geen internet');
    await expect(doel.fetch(new URL('https://w.example'))).rejects.toThrow('Geen internet');
    await expect(doel.fetch(new Request('https://w.example'))).rejects.toThrow('Geen internet');
    expect(echt).not.toHaveBeenCalled();
    await doel.fetch('/eigen.wasm');
    dicht = false;
    await doel.fetch('https://w.example');
    expect(echt).toHaveBeenCalledTimes(2);
  });
});

describe('sorteren op voorraad in Pharmacom', () => {
  const rijen = [
    { naam: 'A', stand: { vol: 2, los: 5 } },
    { naam: 'B' },
    { naam: 'C', stand: { vol: 10, los: 0 } },
    { naam: 'D', stand: { vol: 2, los: 9 } },
    { naam: 'E', stand: { vol: 0, los: 0 } },
    { naam: 'F', stand: { vol: 10, los: 0 } },
  ];
  const namen = (v?: 'hoog' | 'laag') =>
    opVoorraad(rijen, v, (r) => r.stand)
      .map((r) => r.naam)
      .join('');
  it('hoog of laag bovenaan, bij gelijk op naam, en niet gevonden altijd onderaan', () => {
    expect(namen()).toBe('ABCDEF');
    expect(namen('hoog')).toBe('CFDAEB');
    expect(namen('laag')).toBe('EADCFB');
    expect(namen()).toBe('ABCDEF');
  });
});
