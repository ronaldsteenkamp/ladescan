import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { NepPharmacom, type NepArtikel } from './nep';
import { nepStam, type NepStam } from './nepstam';
import { leesProfiel, STANDAARD_PROFIEL, type Profiel } from './profiel';
import {
  uitlopendBezwaren,
  voerUitlopendUit,
  type UitlopendLog,
  type UitlopendModus,
  type UitlopendRegel,
  type UitlopendRonde,
} from './uitlopend';

const P = STANDAARD_PROFIEL.parameters!;
const met = (bekend: boolean): Profiel => ({
  ...STANDAARD_PROFIEL,
  uiterlijk: 1000,
  parameters: { ...P, bekend: true, uitlopend: { ...P.uitlopend!, bekend } },
});
const art = (nr: string, stam: Partial<NepStam> = {}): NepArtikel => ({
  nr,
  naam: `TESTMIDDEL ${nr}`,
  verpakking: 30,
  verp: 4,
  los: 0,
  stam: nepStam(stam),
});
const regel = (a: NepArtikel, r: Partial<UitlopendRegel> = {}): UitlopendRegel => ({
  regelnummer: `U-${a.nr}`,
  id: a.nr,
  internNummer: a.nr,
  naam: a.naam,
  verpakkingTekst: '30ST',
  verpakking: 30,
  ...r,
});
function opzet(l: NepArtikel[], modus: UitlopendModus = 'uitlopend_zetten', regels = l.map((a) => regel(a))) {
  const nep = new NepPharmacom(l);
  const log: UitlopendLog[] = [];
  const ronde = (r: Partial<UitlopendRonde> = {}) =>
    voerUitlopendUit({
      opdracht: { soort: 'uitlopend', nummer: 'U', gemaakt: 0, modus, regels },
      profiel: met(true),
      machine: nep,
      verzoek: () => undefined,
      geldig: async () => true,
      schrijf: async (x) => void log.push(x),
      ...r,
    });
  return { nep, log, ronde, uitslagen: () => log.filter((x) => x.soort === 'regel').map((x) => x.uitslag) };
}

describe('op uitlopend zetten', () => {
  it('verandert alleen rubriek 10, slaat één keer op en leest terug', async () => {
    const a = art('T0001', { samenvoeg: 'T0009', gefixeerd: 'J' });
    const t = opzet([a]);
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(a.stam).toEqual(nepStam({ samenvoeg: 'T0009', gefixeerd: 'J', indikatie: 'U' }));
    expect(t.nep.toetsen.join(' ')).toBe('T0001 {F10} {W} 10 U {ENTER} {F8} {ESC} T0001 {F10} {ENTER} {ENTER} {ESC}');
    expect(t.nep.opgeslagen).toEqual(['T0001 1 H 2 U']);
    expect(t.log.map((l) => l.uitslag ?? l.soort)).toEqual(['start', 'opslaan', 'gezet', 'einde']);
    expect(JSON.stringify(t.log)).not.toContain('GEHEIM');
  });
  it('staat er al U, of iets anders dan J, dan slaat hij niets op en gaat hij door', async () => {
    const t = opzet([art('T0001', { indikatie: 'U' }), art('T0002', { indikatie: 'N' }), art('T0003')]);
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.uitslagen()).toEqual(['stond_al', 'handmatig', 'gezet']);
    expect(t.nep.opgeslagen).toEqual(['T0003 1 H 2 U']);
  });
  it('ander artikel dan verwacht: handmatig', async () => {
    const [a, b, c, d] = ['T0001', 'T0002', 'T0003', 'T0004'].map((n) => art(n));
    const zonder = { verpakkingTekst: undefined };
    const t = opzet([a, b, c, d], 'uitlopend_zetten', [
      regel(a, { naam: 'IETS ANDERS' }),
      regel(b, { ...zonder, eenheid: 'ml' }),
      regel(c, { ...zonder, eenheid: 'stuks', verpakking: 28 }),
      regel(d, { ...zonder, eenheid: 'stuks' }),
    ]);
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.uitslagen()).toEqual(['handmatig', 'handmatig', 'handmatig', 'gezet']);
  });
  it('de lijst is intussen veranderd: niets opslaan, ook niet als het al is ingevuld', async () => {
    const t = opzet([art('T0001')]);
    let n = 0;
    expect((await t.ronde({ geldig: async () => ++n === 1 })).einde).toBe('klaar');
    expect(t.uitslagen()).toEqual(['overgeslagen']);
    expect(t.nep.opgeslagen).toEqual([]);
  });
});

it('alleen controleren leest en verandert niets, ook als het zetten nog op slot zit', async () => {
  const t = opzet([art('T0001'), art('T0002', { indikatie: 'U' })], 'uitlopend_kijken');
  expect(await t.ronde({ profiel: met(false) })).toEqual({ einde: 'klaar' });
  expect(t.log.filter((l) => l.soort === 'regel').map((l) => l.oud)).toEqual(['J', 'U']);
  expect(t.nep.toetsen).not.toContain('{W}');
  expect(t.nep.opgeslagen).toEqual([]);
});

it.each<UitlopendModus>(['uitlopend_kijken', 'uitlopend_zetten'])('%s: artikel zonder assortimentsgegevens overslaan', async (modus) => {
  const t = opzet([{ ...art('T0001'), stam: null }, art('T0002')], modus);
  expect(await t.ronde()).toEqual({ einde: 'klaar' });
  expect(t.uitslagen()).toEqual(['handmatig', modus === 'uitlopend_kijken' ? 'gelezen' : 'gezet']);
  expect(t.log[1].tekst).toContain('geen assortimentsgegevens');
  expect(t.nep.toetsen.slice(0, 4)).toEqual(['T0001', '{F10}', '{ESC}', '{ESC}']);
});

it('is het lege formulier al eens weggehaald, dan meldt lezen "Niet in assortiment"', async () => {
  const t = opzet([{ ...art('T0001'), stam: null }, art('T0002')], 'uitlopend_kijken');
  t.nep.weggehaald = true;
  expect(await t.ronde()).toEqual({ einde: 'klaar' });
  expect(t.uitslagen()).toEqual(['handmatig', 'gelezen']);
  expect(t.nep.toetsen.slice(0, 5)).toEqual(['T0001', '{F10}', '{ENTER}', '{ENTER}', '{ESC}']);
});

describe('storingen', () => {
  it.each<[string, Partial<NepStam>]>([
    ['Samenvoeg', { samenvoeg: 'T0009' }],
    ['het minimum', { minimum: 9 }],
    ['de lokatie', { lokaties: 'OW' }],
  ])('verandert ook %s, dan slaat hij niet op', async (_, anders) => {
    const t = opzet([art('T0001'), art('T0002')]);
    t.nep.naToets = (x, n) => void (x === 'U' && Object.assign(n.stam!.w, anders));
    expect((await t.ronde()).einde).toBe('gestopt');
    expect(t.nep.opgeslagen).toEqual([]);
    expect(t.log.some((l) => l.soort === 'opslaan')).toBe(false);
    expect(t.nep.toetsen).not.toContain('T0002');
  });
  it('een vraag of melding na de U', async () => {
    const t = opzet([art('T0001')]);
    t.nep.naToets = (x, n) => void (x === 'U' && (n.melding = 'ZEKER WETEN'));
    expect((await t.ronde()).einde).toBe('gestopt');
    expect(t.nep.toetsen.at(-1)).toBe('U');
  });
  it('na het opslaan zijn de gegevens weg: gestopt en onzeker', async () => {
    const t = opzet([art('T0001'), art('T0002')]);
    t.nep.naToets = (x, n) => void (x === '{F8}' && (n.open!.stam = null));
    expect((await t.ronde()).einde).toBe('gestopt');
    expect(t.log.map((l) => l.soort)).toEqual(['start', 'opslaan', 'einde']);
  });
  it('het opslaan lukte niet: gestopt en onzeker', async () => {
    const t = opzet([art('T0001'), art('T0002')]);
    t.nep.naToets = (x, n) => void (x === '{F8}' && (n.open!.stam = nepStam()));
    const uit = await t.ronde();
    expect(uit).toMatchObject({ einde: 'gestopt', tekst: expect.stringContaining('niet op U') });
    expect(t.uitslagen()).toEqual([]);
    expect(t.log.map((l) => l.soort)).toEqual(['start', 'opslaan', 'einde']);
  });
});

it('sloten', async () => {
  const basis = {
    modus: 'uitlopend_zetten' as UitlopendModus,
    regels: [{ internNummer: 'T0001' }],
    opiaten: { bekend: true, intnrs: new Set<string>() },
    parameters: met(true).parameters,
  };
  expect(uitlopendBezwaren(basis)).toEqual([]);
  await expect(opzet([art('T0001')]).ronde({ profiel: met(false) })).rejects.toThrow('kan nog niet');
  expect(uitlopendBezwaren({ ...basis, parameters: met(false).parameters }).join()).toContain('rubriek 10');
  expect(uitlopendBezwaren({ ...basis, modus: 'uitlopend_kijken', parameters: met(false).parameters })).toEqual([]);
  expect(uitlopendBezwaren({ ...basis, opiaten: { bekend: true, intnrs: new Set(['T0001']) } }).join()).toContain('opiaat');
  expect(uitlopendBezwaren({ ...basis, opiaten: { bekend: false, intnrs: new Set() } })).toHaveLength(1);
  expect(uitlopendBezwaren({ ...basis, regels: [...basis.regels, ...basis.regels] })).toHaveLength(1);
  const fout = { ...STANDAARD_PROFIEL, parameters: { ...P, uitlopend: { bekend: true, rubriek: '11', van: 'J', naar: 'U' } } };
  expect(() => leesProfiel(JSON.stringify(fout))).toThrow('pharmacom.json');
});
