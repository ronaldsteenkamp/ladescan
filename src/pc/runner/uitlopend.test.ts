import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { NepPharmacom, type NepArtikel } from './nep';
import { nepStam, type NepStam } from './nepstam';
import { ONLEESBAAR } from './schermlezer';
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
  it('een andere letter alleen als die is goedgekeurd en er nog staat', async () => {
    const l = [art('T0001', { indikatie: 'T' }), art('T0002', { indikatie: 'N' }), art('T0003'), art('T0004', { indikatie: 'T' })];
    const t = opzet(l, 'uitlopend_zetten', [regel(l[0], { van: 'T' }), regel(l[1], { van: 'T' }), regel(l[2], { van: 'T' }), regel(l[3])]);
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.uitslagen()).toEqual(['gezet', 'handmatig', 'handmatig', 'handmatig']);
    expect(t.nep.opgeslagen).toEqual(['T0001 1 H 2 U']);
  });
  it('een oud artikel met lege velden: lezen en zetten gaan gewoon', async () => {
    const oud = { gefixeerd: '' as const, lokaties: '' };
    const kijk = opzet([art('T0001', { ...oud, indikatie: 'T' }), art('T0002', oud)], 'uitlopend_kijken');
    expect(await kijk.ronde()).toEqual({ einde: 'klaar' });
    expect(kijk.log.filter((l) => l.soort === 'regel').map((l) => l.oud)).toEqual(['T', 'J']);
    const t = opzet([art('T0001', { ...oud, indikatie: 'T' }), art('T0002', oud)]);
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.uitslagen()).toEqual(['handmatig', 'gezet']);
    expect(t.nep.artikelen.get('T0002')!.stam).toEqual(nepStam({ ...oud, indikatie: 'U' }));
  });
  it('een onleesbaar teken ergens anders: wel controleren, niet zetten', async () => {
    const vaag = { tekst: `X${ONLEESBAAR}X` };
    const kijk = opzet([art('T0001', vaag)], 'uitlopend_kijken');
    expect(await kijk.ronde()).toEqual({ einde: 'klaar' });
    expect(kijk.uitslagen()).toEqual(['gelezen']);
    const t = opzet([art('T0001', vaag), art('T0002')]);
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.uitslagen()).toEqual(['handmatig', 'gezet']);
    expect(t.nep.opgeslagen).toEqual(['T0002 1 H 2 U']);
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

describe('artikel zonder assortimentsgegevens', () => {
  const leeg = (nr: string): NepArtikel => ({ ...art(nr), stam: null });
  const nieuw = (nr: string) => regel(art(nr), { nieuw: true });
  it('controleren leest "geen gegevens" en maakt niets aan', async () => {
    const t = opzet([leeg('T0001'), art('T0002')], 'uitlopend_kijken');
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.log.filter((l) => l.soort === 'regel').map((l) => l.oud)).toEqual(['', 'J']);
    expect(t.nep.toetsen.slice(0, 4)).toEqual(['T0001', '{F10}', '{ESC}', '{ESC}']);
    expect(t.nep.opgeslagen).toEqual([]);
  });
  it('is het lege formulier al eens weggehaald, dan meldt lezen "Niet in assortiment"', async () => {
    const t = opzet([leeg('T0001'), art('T0002')], 'uitlopend_kijken');
    t.nep.weggehaald = true;
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.log.filter((l) => l.soort === 'regel').map((l) => l.oud)).toEqual(['', 'J']);
    expect(t.nep.toetsen.slice(0, 5)).toEqual(['T0001', '{F10}', '{ENTER}', '{ENTER}', '{ESC}']);
  });
  it('ook als er bij het controleren nog wel gegevens waren', async () => {
    const t = opzet([leeg('T0001'), art('T0002')]);
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.uitslagen()).toEqual(['gezet', 'gezet']);
    expect(t.nep.opgeslagen).toEqual(['T0001 nieuw U', 'T0002 1 H 2 U']);
  });
  describe('voorraad 0: Pharmacom gooit de gegevens na de U weg', () => {
    const nul = () => ({ ...art('T0001'), verp: 0 });
    it('dan met Enter door het lege formulier, en teruglezen', async () => {
      const t = opzet([nul(), art('T0002')]);
      let n = 0;
      // na het eerste opslaan staat het artikel in de lijst als onzeker
      const geldig = async (r: UitlopendRegel) => r.internNummer !== 'T0001' || ++n <= 2;
      expect(await t.ronde({ geldig })).toEqual({ einde: 'klaar' });
      expect(t.nep.toetsen.join(' ')).toContain(
        `{F8} {ESC} T0001 {F10} U ${'{ENTER} '.repeat(32)}J {ESC} T0001 {F10} {ENTER} {ENTER} {ESC} T0002`,
      );
      expect(t.nep.opgeslagen).toEqual(['T0001 1 H 2 U', 'T0001 nieuw U', 'T0002 1 H 2 U']);
      expect(t.log.map((l) => l.uitslag ?? l.soort)).toEqual(['start', 'opslaan', 'opslaan', 'gezet', 'opslaan', 'gezet', 'einde']);
      expect(t.nep.artikelen.get('T0001')!.stam).toMatchObject({ indikatie: 'U', lokaties: '000' });
    });
    it('blijven ze daarna nog steeds weg, dan één keer proberen en stoppen', async () => {
      const t = opzet([nul(), art('T0002')]);
      t.nep.naToets = (x, n) => void (x === 'J' && (n.open!.stam = null));
      expect(await t.ronde()).toMatchObject({ einde: 'gestopt', tekst: expect.stringContaining('bewaart') });
      expect(t.nep.toetsen.filter((x) => x === 'J')).toHaveLength(1);
      expect(t.uitslagen()).toEqual([]);
    });
  });
  it('wel verwacht: U, met Enter door het formulier, J, en teruglezen', async () => {
    const t = opzet([leeg('T0001'), art('T0002')], 'uitlopend_zetten', [nieuw('T0001'), regel(art('T0002'))]);
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.nep.toetsen.join(' ')).toContain(`T0001 {F10} U ${'{ENTER} '.repeat(32)}J {ESC} T0001 {F10} {ENTER} {ENTER} {ESC} T0002`);
    expect(t.nep.opgeslagen).toEqual(['T0001 nieuw U', 'T0002 1 H 2 U']);
    expect(t.log.map((l) => l.uitslag ?? l.soort)).toEqual(['start', 'opslaan', 'gezet', 'opslaan', 'gezet', 'einde']);
  });
  it('zijn er intussen toch gegevens, dan de gewone weg', async () => {
    const t = opzet([art('T0001')], 'uitlopend_zetten', [nieuw('T0001')]);
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.nep.opgeslagen).toEqual(['T0001 1 H 2 U']);
  });
  /** verandert na de zoveelste Enter wat er op het scherm staat */
  const metScherm = (t: ReturnType<typeof opzet>, f: (r: string[], enters: number) => void) => {
    const echt = t.nep.scherm.bind(t.nep);
    t.nep.scherm = async () => {
      const r = await echt();
      if (t.nep.soort === 'stam' && t.nep.stam?.modus === 'N') f(r, t.nep.stam.enters ?? -1);
      return r;
    };
  };
  it('stelt Pharmacom iets anders voor, dan niet opslaan maar wel door', async () => {
    const t = opzet([leeg('T0001'), art('T0002')], 'uitlopend_zetten', [nieuw('T0001'), regel(art('T0002'))]);
    metScherm(t, (r, n) => void (n >= 9 && (r[13] = r[13].replace(': 000', ': XYZ'))));
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.uitslagen()).toEqual(['handmatig', 'gezet']);
    expect(t.nep.opgeslagen).toEqual(['T0002 1 H 2 U']);
  });
  it.each<[string, (r: string[], n: number) => void]>([
    ['het volgende veld komt niet', (r, n) => void (n >= 5 && (r[10] = r[10].slice(0, 38) + '_' + r[10].slice(39)))],
    ['de vraag om akkoord komt te vroeg', (r, n) => void (n === 20 && (r[22] = r[22].padEnd(51) + 'Akkoord (J/N) _'))],
    ['er komt een melding', (r, n) => void (n === 12 && (r[23] = 'LET OP'))],
    ['de letter klopt niet meer', (r, n) => void (n === 32 && (r[7] = r[7].slice(0, 24) + 'J' + r[7].slice(25)))],
  ])('%s: stoppen zonder J', async (_, f) => {
    const t = opzet([leeg('T0001'), art('T0002')], 'uitlopend_zetten', [nieuw('T0001'), regel(art('T0002'))]);
    metScherm(t, f);
    expect((await t.ronde()).einde).toBe('gestopt');
    expect(t.nep.toetsen).not.toContain('J');
    expect(t.nep.toetsen).not.toContain('T0002');
    expect(t.log.some((l) => l.soort === 'opslaan')).toBe(false);
  });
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
