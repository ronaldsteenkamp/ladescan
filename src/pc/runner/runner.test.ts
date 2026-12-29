import { describe, expect, it } from 'vitest';
import type { Boeking, Opdracht, OpdrachtRegel } from '../controle';
import { bezetteArtikelen, bezwaren, geslaagdeProef, regelStand, type LogRegel, type Modus } from './logboek';
import { NepPharmacom, type NepArtikel } from './nep';
import { leesProfiel, STANDAARD_PROFIEL } from './profiel';
import { Stop, voerUit, type Ronde } from './runner';
import { herken } from './schermen';

/** de meegeleverde stappen */
const PROFIEL = { ...STANDAARD_PROFIEL, uiterlijk: 1000 };
const NU = new Date(2026, 11, 23, 12).getTime();
const HI = (verp: number, los = 0): Boeking => ({ soort: 'HI', stand: { verp, los } });
const VV = (verp: number, los = 0): Boeking => ({ soort: 'VV', aantal: { verp, los } });
const art = (nr: string, verp: number, los = 0, r: Partial<NepArtikel> = {}): NepArtikel => ({
  nr,
  naam: `TESTMIDDEL ${nr}`,
  verpakking: 30,
  verp,
  los,
  ...r,
});
function regel(a: NepArtikel, doel: [number, number], boekingen: Boeking[], r: Partial<OpdrachtRegel> = {}): OpdrachtRegel {
  return {
    regelnummer: `P-${a.nr}`,
    internNummer: a.nr,
    naam: a.naam,
    verpakkingTekst: `${a.verpakking}${a.eenheid ?? 'ST'}`,
    verpakking: a.verpakking,
    lokatie: 'LK',
    geteldOp: NU,
    verwacht: { verp: a.verp, los: a.los },
    opRecept: 0,
    geteld: 0,
    vervallen: 0,
    verschil: 0,
    doelstand: { verp: doel[0], los: doel[1] },
    boekingen,
    plekken: [],
    ...r,
  };
}
const opdracht = (regels: OpdrachtRegel[]): Opdracht => ({
  nummer: 'P',
  gemaakt: NU,
  rapportTijd: NU,
  tellingId: 't',
  tellingNaam: 't',
  regels,
});

/** Drie gewone regels: alleen HI, alleen VV, en allebei. */
function opzet(regels?: (a: NepArtikel[]) => OpdrachtRegel[]) {
  const a = [art('T0001', 4), art('T0002', 3, 5), art('T0003', 6)];
  const o = opdracht(regels?.(a) ?? [regel(a[0], [2, 7], [HI(2, 7)]), regel(a[1], [2, 5], [VV(1)]), regel(a[2], [3, 0], [HI(5), VV(2)])]);
  const nep = new NepPharmacom(a.map((x) => ({ ...x })));
  const log: LogRegel[] = [];
  let klok = NU;
  const ronde = (modus: Modus, r: Partial<Ronde> = {}) =>
    voerUit({
      opdracht: o,
      modus,
      log: [...log],
      machine: nep,
      verzoek: () => undefined,
      nu: () => ++klok,
      profiel: PROFIEL,
      schrijf: async (x) => void log.push({ ...x, id: log.length + 1 }),
      ...r,
    });
  const staat = () => o.regels.map((r) => regelStand(log, r.regelnummer).staat);
  const stand = (nr: string) => [nep.artikelen.get(nr)!.verp, nep.artikelen.get(nr)!.los];
  return { a, o, nep, log, ronde, staat, stand };
}

describe('gewone ronde', () => {
  it('de proefronde vult nooit iets in: M, kijken en met Esc terug', async () => {
    const t = opzet();
    expect(await t.ronde('proef')).toEqual({ einde: 'klaar' });
    expect(new Set(t.nep.toetsen)).toEqual(new Set(['T0001', 'T0002', 'T0003', 'M', '{ESC}']));
    expect(t.nep.geboekt).toEqual([]);
    expect(geslaagdeProef(t.log, 'P')?.size).toBe(3);
    expect(t.staat()).toEqual(['open', 'open', 'open']);
  });
  it('de echte ronde boekt elke regel precies één keer', async () => {
    const t = opzet();
    await t.ronde('proef');
    expect(await t.ronde('echt')).toEqual({ einde: 'klaar' });
    expect(t.nep.geboekt).toEqual(['T0001 HI 2+7', 'T0002 VV 1+0', 'T0003 HI 5+0', 'T0003 VV 2+0']);
    expect([t.stand('T0001'), t.stand('T0002'), t.stand('T0003')]).toEqual([
      [2, 7],
      [2, 5],
      [3, 0],
    ]);
    expect(t.staat()).toEqual(['verwerkt', 'verwerkt', 'verwerkt']);
    expect(regelStand(t.log, 'P-T0001')).toMatchObject({ voor: { verp: 4, los: 0 }, na: { verp: 2, los: 7 } });
    // nog een keer starten boekt niets
    await t.ronde('echt');
    expect(t.nep.geboekt).toHaveLength(4);
  });
  it('crème in G: na een eenheid van één letter staat er een spatie extra (gezien op 29-12-2026)', async () => {
    const t = opzet((a) => {
      for (const x of a) x.eenheid = 'G';
      return [regel(a[0], [2, 0], [HI(2)]), regel(a[1], [2, 5], [VV(1)]), regel(a[2], [9, 0], [HI(9)])];
    });
    await t.ronde('proef');
    expect(await t.ronde('echt')).toEqual({ einde: 'klaar' });
    expect(t.nep.geboekt).toEqual(['T0001 HI 2+0', 'T0002 VV 1+0', 'T0003 HI 9+0']);
    expect(t.staat()).toEqual(['verwerkt', 'verwerkt', 'verwerkt']);
  });
  it('zonder proefronde, met boeken uit, of met te veel regels start hij niet', async () => {
    const t = opzet();
    await expect(t.ronde('echt')).rejects.toThrow('proefronde');
    await t.ronde('proef');
    await expect(t.ronde('echt', { profiel: { ...PROFIEL, boeken: { ...PROFIEL.boeken, bekend: false } } })).rejects.toThrow(
      'kan nog niet',
    );
    await expect(t.ronde('echt', { profiel: { ...PROFIEL, boeken: { ...PROFIEL.boeken, maxRegels: 2 } } })).rejects.toThrow(
      'Te veel regels',
    );
    expect(t.nep.geboekt).toEqual([]);
  });
});

describe('Pharmacom zelf openen en afsluiten', () => {
  const OPEN = ['8', '3', '{ENTER}', '{ENTER}', '+{F2}'];
  const DICHT = ['{F8}', '{F8}', '{F8}', '{F8}'];
  const dicht = () => {
    const t = opzet();
    t.nep.dicht = true;
    return t;
  };
  it('dicht: starten, inloggen, naar het zoekscherm en na de ronde weer afsluiten', async () => {
    const t = dicht();
    expect(await t.ronde('proef')).toEqual({ einde: 'klaar' });
    expect(t.nep.toetsen.slice(0, 6)).toEqual([...OPEN, 'T0001']);
    expect(t.nep.toetsen.slice(-5)).toEqual(['{ESC}', ...DICHT]);
    expect([t.nep.ingelogd, t.nep.dicht]).toEqual([1, true]);
    expect(await t.ronde('echt')).toEqual({ einde: 'klaar' });
    expect(t.nep.geboekt).toHaveLength(4);
    expect(t.nep.dicht).toBe(true);
  });
  it('was het al open, dan blijft het open', async () => {
    const t = opzet();
    await t.ronde('proef');
    expect(t.nep.toetsen).not.toContain('{F8}');
    expect(t.nep.ingelogd).toBe(0);
  });
  it.each(OPEN.map((x, n) => [n + 1, x]))('onverwacht scherm bij het openen, na toets %i (%s): niets meer indrukken', async (n) => {
    const t = dicht();
    t.nep.naToets = (_x, nep) => void (nep.toetsen.length === n && (nep.sessie = 'vraag'));
    expect((await t.ronde('proef')).einde).toBe('gestopt');
    expect(t.nep.toetsen).toEqual(OPEN.slice(0, n));
  });
  it('code niet aangenomen: stoppen, niet nog een keer proberen', async () => {
    const t = dicht();
    t.nep.inlog = async () => void t.nep.ingelogd++;
    expect((await t.ronde('proef')).tekst).toContain('het hoofdmenu na het inloggen');
    expect([t.nep.ingelogd, t.nep.toetsen]).toEqual([1, []]);
  });
  it('gaat er in de ronde iets mis, dan laat hij Pharmacom open staan', async () => {
    const t = dicht();
    t.nep.voorToets = (x, nep) => void (x === 'T0002' && (nep.melding = 'STORING'));
    expect((await t.ronde('proef')).einde).toBe('gestopt');
    expect(t.nep.toetsen).not.toContain('{F8}');
    expect(t.nep.dicht).toBe(false);
  });
  it('lukt alleen het afsluiten niet, dan blijft het werk gewoon verwerkt', async () => {
    const t = dicht();
    await t.ronde('proef');
    t.nep.naToets = (x, nep) => void (x === '{F8}' && (nep.melding = 'STORING'));
    const uit = await t.ronde('echt');
    expect(uit.einde).toBe('klaar');
    expect(uit.tekst).toContain('niet vanzelf afgesloten');
    expect(t.staat()).toEqual(['verwerkt', 'verwerkt', 'verwerkt']);
  });
  it('de vraag om op te slaan staat er maar even: dan gaat er geen J uit', async () => {
    const t = opzet();
    await t.ronde('proef');
    const echt = t.nep.scherm.bind(t.nep);
    // nooit drie keer achter elkaar hetzelfde
    let n = 0;
    t.nep.scherm = async () => {
      const r = await echt();
      return r[22].startsWith('Akkoord (J/N)') && ++n % 3 === 0 ? r.map((x, i) => (i === 22 ? '' : x)) : r;
    };
    expect((await t.ronde('echt')).einde).toBe('gestopt');
    expect(t.nep.geboekt).toEqual([]);
  });
  it('een half getekend scherm: even wachten, en pas na lang wachten stoppen', async () => {
    const t = opzet();
    const echt = t.nep.scherm.bind(t.nep);
    let n = 0;
    t.nep.scherm = async () => (n++ % 5 === 0 ? [] : echt());
    expect((await t.ronde('proef')).einde).toBe('klaar');
    t.nep.scherm = async () => [];
    expect((await t.ronde('proef')).tekst).toContain('tekstvlak');
  });
});

describe('de boekingsschermen van Pharmacom', () => {
  const een = async (a: NepArtikel, doel: [number, number], b: Boeking[]) => {
    const t = opzet((l) => [regel(Object.assign(l[0], a), doel, b)]);
    await t.ronde('proef');
    t.nep.toetsen = [];
    return t;
  };
  it('HI: precies deze toetsen, met de meegeleverde instellingen en 1 regel', async () => {
    const t = await een(art('T0001', 5), [4, 0], [HI(4)]);
    expect(await t.ronde('echt', { profiel: STANDAARD_PROFIEL })).toEqual({ einde: 'klaar' });
    expect(t.nep.toetsen.join(' ')).toBe('T0001 M HI {ENTER} 4 {ENTER} 0 {ENTER} J {ESC}');
    expect(t.stand('T0001')).toEqual([4, 0]);
  });
  it('VV: N bij charge en geen groothandel, dan pas J', async () => {
    const t = await een(art('T0001', 4, 12), [3, 5], [VV(1, 7)]);
    expect(await t.ronde('echt')).toEqual({ einde: 'klaar' });
    expect(t.nep.toetsen.join(' ')).toContain('M VV {ENTER} 1 {ENTER} 7 {ENTER} A {ENTER} {ENTER} J {ESC}');
    expect(t.stand('T0001')).toEqual([3, 5]);
  });
  it('HI omhoog: charge-nummer, verval-datum en groothandel blijven leeg, dan pas J', async () => {
    const t = await een(art('T0001', 2), [5, 0], [HI(5)]);
    expect(await t.ronde('echt', { profiel: STANDAARD_PROFIEL })).toEqual({ einde: 'klaar' });
    expect(t.nep.toetsen.join(' ')).toBe('T0001 M HI {ENTER} 5 {ENTER} 0 {ENTER} {ENTER} {ENTER} {ENTER} J {ESC}');
    expect(t.stand('T0001')).toEqual([5, 0]);
  });
  it.each([8, 9, 10])('HI omhoog met iets in veld %i: niet opslaan', async (veld) => {
    for (const wanneer of [8, 9, 10, 7]) {
      const t = await een(art('T0001', 2), [5, 0], [HI(5)]);
      t.nep.naToets = (_x, n) => void (n.omhoog && n.veld === wanneer && (n.waarde[veld] = '12'));
      expect((await t.ronde('echt')).einde).toBe('gestopt');
      expect(t.nep.toetsen).not.toContain('J');
      expect(t.staat()).toEqual(['open']);
    }
  });
  it('de velden voor de herkomst op een andere plek dan na HI: niet opslaan', async () => {
    const velden = ['Charge-nummer                :', 'Verval-datum                 :', 'Groothandel                  :'];
    for (const [b, toets] of [
      [HI(4), 'M'],
      [HI(4), '4'],
      [VV(1), '{ENTER}'],
    ] as const) {
      const t = await een(art('T0001', 5), [4, 0], [b]);
      const scherm = t.nep.scherm.bind(t.nep);
      t.nep.scherm = async () => (await scherm()).map((r, n) => (t.nep.toetsen.at(-1) === toets && n > 6 && n < 10 ? velden[n - 7] : r));
      expect((await t.ronde('echt')).einde).toBe('gestopt');
      expect(t.nep.toetsen).not.toContain('J');
    }
  });
  it.each<[string, [number, number], Boeking, [number, number]]>([
    ['vanaf 0', [0, 0], HI(2, 7), [2, 7]],
    ['alleen losse stuks erbij', [2, 3], HI(2, 9), [2, 9]],
    ['alles naar 0', [5, 3], HI(0), [0, 0]],
    ['alleen losse stuks', [1, 0], HI(0, 12), [0, 12]],
    ['alleen losse stuks vervallen', [2, 9], VV(0, 9), [2, 0]],
    ['honderden', [120, 0], HI(118, 29), [118, 29]],
  ])('aantallen: %s', async (_n, van, b, naar) => {
    const t = await een(art('T0001', ...van), naar, [b]);
    expect(await t.ronde('echt')).toEqual({ einde: 'klaar' });
    expect(t.stand('T0001')).toEqual(naar);
  });
  it.each<[string, (n: NepPharmacom) => void]>([
    ['J bij afboeken per charge', (n) => void (n.charge = 'J')],
    ['charge niet ingevuld', (n) => void (n.charge = '')],
    ['een groothandel ingevuld', (n) => void (n.naToets = (t) => void (t === 'A' && (n.waarde[6] = '12')))],
    ['een rapportcode ingevuld', (n) => void (n.naToets = (t) => void (t === 'A' && (n.waarde[1] = '7')))],
    ['Bij in plaats van Af', (n) => void (n.naToets = (t) => void (t === 'A' && (n.waarde[4] = 'B')))],
    ['aantal verspringt vlak voor de vraag', (n) => void (n.naToets = () => void (n.veld === 7 && (n.waarde[2] = '2')))],
  ])('%s: niet opslaan', async (_n, storing) => {
    const t = await een(art('T0001', 4), [3, 0], [VV(1)]);
    storing(t.nep);
    expect((await t.ronde('echt')).einde).toBe('gestopt');
    expect(t.nep.toetsen).not.toContain('J');
    expect(t.nep.geboekt).toEqual([]);
    expect(t.staat()).toEqual(['open']);
  });
  it('een andere vraag dan Akkoord onderin: niet opslaan', async () => {
    const t = await een(art('T0001', 5), [4, 0], [HI(4)]);
    const scherm = t.nep.scherm.bind(t.nep);
    t.nep.scherm = async () => (await scherm()).map((r) => r.replace('Akkoord (J/N)', 'Alles wissen (J/N)'));
    expect((await t.ronde('echt')).einde).toBe('gestopt');
    expect(t.nep.toetsen).not.toContain('J');
  });
  it('de vraag om akkoord komt te vroeg: meteen stoppen', async () => {
    const t = await een(art('T0001', 5), [4, 0], [HI(4)]);
    t.nep.naToets = (x, n) => void (x === '4' && (n.veld = 7));
    expect((await t.ronde('echt')).einde).toBe('gestopt');
    expect(t.nep.toetsen.at(-1)).toBe('4');
  });
  it('meer dan 999 verpakkingen boek je zelf', async () => {
    const t = await een(art('T0001', 1200), [1000, 0], [HI(1000)]);
    expect(t.log.find((x) => x.soort === 'regel')?.uitslag).toBe('handmatig');
  });
  it('een naam van 50 tekens, de langste die Pharmacom kent, loopt niet over in de verpakking', async () => {
    const naam = 'TESTMIDDEL RESPIRATOR 2,5/2,5MCG/DO PATR 60DO+INHX';
    expect(naam).toHaveLength(50);
    const t = await een(art('T0001', 4, 0, { naam }), [3, 0], [HI(3)]);
    expect(t.log.find((x) => x.soort === 'regel' && x.modus === 'proef')?.uitslag).toBe('klopt');
    await t.ronde('echt');
    expect(t.staat()).toEqual(['verwerkt']);
  });
  it('herkent de vraag en de charge apart van een melding', async () => {
    const t = await een(art('T0001', 4), [3, 0], [VV(1)]);
    Object.assign(t.nep, { soort: 'muteren', open: t.nep.artikelen.get('T0001'), veld: 7, waarde: ['VV', '', '1', '0', 'A', 'N', ''] });
    const r = await t.nep.scherm();
    expect(herken(r)).toMatchObject({ soort: 'muteren', vraag: 'Akkoord (J/N)', charge: 'N', extra: '' });
    r[23] = 'Voorraad te laag';
    expect(herken(r)).toMatchObject({ extra: 'Voorraad te laag' });
    r[8] = 'Ontvangstdatum/tijd          : 01-01-2026';
    expect(herken(r)).not.toHaveProperty('charge');
  });
});

describe('de bestelvraag na een correctie', () => {
  const metVraag = () => {
    const t = opzet();
    for (const nr of ['T0001', 'T0003']) t.nep.artikelen.get(nr)!.bestelt = true;
    return t;
  };
  it('altijd weigeren met aantal 0, daarna één keer nakijken, en de ronde gaat door', async () => {
    const t = metVraag();
    await t.ronde('proef');
    const van = t.nep.toetsen.length;
    expect(await t.ronde('echt')).toEqual({ einde: 'klaar' });
    expect(t.nep.besteld).toEqual([]);
    expect(t.staat()).toEqual(['verwerkt', 'verwerkt', 'verwerkt']);
    expect(t.stand('T0001')).toEqual([2, 7]);
    const toetsen = t.nep.toetsen.slice(van);
    expect(toetsen.slice(toetsen.indexOf('J'), toetsen.indexOf('T0002'))).toEqual([
      'J',
      'N',
      '3',
      '{ENTER}',
      '0',
      '{ENTER}',
      '{ENTER}',
      'J',
      'M',
      '{ESC}',
      '{ESC}',
    ]);
    expect(regelStand(t.log, 'P-T0001').nietBesteld).toBe('1 verp. bij XXX');
    expect(regelStand(t.log, 'P-T0002').nietBesteld).toBeUndefined();
  });
  it('komt de vraag iets later dan het artikelscherm, dan gaat er tussendoor geen toets uit', async () => {
    const t = metVraag();
    await t.ronde('proef');
    const echt = t.nep.scherm.bind(t.nep);
    let n = 0;
    t.nep.naToets = (x) => void (x === 'J' && (n = 0));
    // de eerste drie keer staat het gewone artikelscherm er nog
    t.nep.scherm = async () => {
      const { nep } = t;
      if (nep.soort !== 'bestelling' || nep.toetsen.at(-1) !== 'J' || n++ >= 3) return echt();
      nep.soort = 'artikel';
      const r = await echt();
      nep.soort = 'bestelling';
      return r;
    };
    expect(await t.ronde('echt')).toEqual({ einde: 'klaar' });
    expect(t.nep.besteld).toEqual([]);
    expect(regelStand(t.log, 'P-T0001').nietBesteld).toBe('1 verp. bij XXX');
  });
  it('maakt het weigeren ook de correctie ongedaan, dan stopt hij en is de regel onzeker', async () => {
    const t = metVraag();
    await t.ronde('proef');
    t.nep.naToets = (x, n) => void (x === '3' && n.open!.nr === 'T0001' && (n.open!.verp = 4));
    expect(await t.ronde('echt')).toMatchObject({ einde: 'gestopt', tekst: expect.stringContaining('bestelvraag') });
    expect(t.staat()).toEqual(['onzeker', 'open', 'open']);
    expect(t.nep.toetsen.at(-1)).toBe('M');
  });
  it('zegt Pharmacom niet zelf "NIET bestellen!!" met aantal 0, dan nooit J', async () => {
    for (const [regel, van, naar] of [
      [20, 'NIET bestellen!!', ''],
      [17, '03.Aantal: 0', '03.Aantal: 10'],
    ] as const) {
      const t = metVraag();
      await t.ronde('proef');
      const van0 = t.nep.toetsen.length;
      const echt = t.nep.scherm.bind(t.nep);
      t.nep.scherm = async () => (await echt()).map((x, k) => (k === regel && t.nep.soort === 'bestelling' ? x.replace(van, naar) : x));
      expect((await t.ronde('echt')).einde).toBe('gestopt');
      expect(t.staat()).toEqual(['onzeker', 'open', 'open']);
      // de enige J is die van de correctie zelf
      expect(t.nep.toetsen.slice(van0).filter((x) => x === 'J')).toHaveLength(1);
      expect(regelStand(t.log, 'P-T0001').nietBesteld).toBeUndefined();
    }
  });
  it('past het scherm niet precies, dan drukt hij niets in', async () => {
    const t = metVraag();
    await t.ronde('proef');
    await t.ronde('echt', { verzoek: () => (t.nep.soort === 'bestelling' ? 'stop' : undefined) });
    const goed = await t.nep.scherm();
    expect(herken(goed)).toMatchObject({ soort: 'bestelling', internNummer: 'T0001', groothandel: 'XXX', aantal: 1, stap: 'vraag' });
    const anders = (n: number, van: string, naar: string) => herken(goed.map((x, k) => (k === n ? x.replace(van, naar) : x))).soort;
    expect(anders(15, 'T0001', 'T0002')).not.toBe('bestelling');
    expect(anders(16, 'BESTELLING', 'RETOUR')).not.toBe('bestelling');
    expect(anders(20, 'Bestelling akkoord', 'Bestelling wissen')).not.toBe('bestelling');
    expect(anders(17, '02.Datum', '02.D\uFFFDtum')).not.toBe('bestelling');
    expect(t.nep.toetsen.at(-1)).toBe('J');
  });
});

describe('afwijkingen: niets boeken, de rest gaat door', () => {
  it.each<[string, (n: NepPharmacom) => void, string, string]>([
    ['voorraad veranderd', (n) => void n.artikelen.get('T0001')!.verp--, 'veranderd', 'opnieuw tellen'],
    ['aangebroken veranderd', (n) => void (n.artikelen.get('T0001')!.los = 1), 'veranderd', 'opnieuw tellen'],
    ['andere naam', (n) => void (n.artikelen.get('T0001')!.naam = 'IETS ANDERS'), 'handmatig', 'Naam'],
  ])('%s', async (_n, storing, uitslag, tekst) => {
    const t = opzet();
    await t.ronde('proef');
    storing(t.nep);
    expect(await t.ronde('echt')).toEqual({ einde: 'klaar' });
    expect(t.staat()).toEqual([uitslag, 'verwerkt', 'verwerkt']);
    expect(regelStand(t.log, 'P-T0001').tekst).toContain(tekst);
    expect(t.nep.geboekt.some((x) => x.startsWith('T0001'))).toBe(false);
  });
  it('wat in de proefronde niet klopte, gaat niet mee in de echte ronde', async () => {
    const t = opzet();
    t.nep.artikelen.get('T0002')!.verp = 9;
    await t.ronde('proef');
    t.nep.artikelen.get('T0002')!.verp = 3;
    await t.ronde('echt');
    expect(t.staat()).toEqual(['verwerkt', 'open', 'verwerkt']);
  });
  it('halve stuks boek je zelf', async () => {
    const t = opzet((a) => [regel(a[0], [2, 7.5], [HI(2, 7.5)])]);
    await t.ronde('proef');
    expect(t.log.find((x) => x.soort === 'regel')?.uitslag).toBe('handmatig');
  });
});

describe('meteen stoppen', () => {
  /** Laat de storing toe bij de n-de keer dat deze toets komt, en kijkt dat er daarna niets meer wordt ingedrukt. */
  const bij = (nep: NepPharmacom, toets: string, wanneer: 'voorToets' | 'naToets', f: (n: NepPharmacom) => void, keer = 1) => {
    let n = 0;
    nep[wanneer] = (t) => {
      if (t === toets && ++n === keer) f(nep);
    };
  };
  it('verkeerd artikel', async () => {
    const t = opzet();
    bij(t.nep, 'T0002', 'naToets', (n) => void (n.open = n.artikelen.get('T0003')));
    expect(await t.ronde('proef')).toMatchObject({ einde: 'gestopt', tekst: expect.stringContaining('ander artikel') });
    expect(t.nep.toetsen.at(-1)).toBe('T0002');
    expect(geslaagdeProef(t.log, 'P')).toBeUndefined();
  });
  it('onbekend intern nummer', async () => {
    const t = opzet();
    t.nep.artikelen.delete('T0001');
    expect(await t.ronde('proef')).toMatchObject({ einde: 'gestopt', tekst: expect.stringContaining('Onverwacht scherm') });
    expect(t.nep.toetsen).toEqual(['T0001']);
  });
  it.each(['T0001', '{ENTER}', 'M', 'HI', '2', '7'])('onverwacht venster na %s: niets meer indrukken en niets geboekt', async (toets) => {
    const t = opzet();
    await t.ronde('proef');
    t.nep.toetsen = [];
    bij(t.nep, toets, 'naToets', (n) => void (n.melding = 'Printer niet gevonden'));
    expect((await t.ronde('echt')).einde).toBe('gestopt');
    expect(t.nep.toetsen.at(-1)).toBe(toets);
    expect(t.nep.geboekt).toEqual([]);
    expect(t.staat()[0]).toBe('open');
    // eerst weer een proefronde
    t.nep.melding = undefined;
    await expect(t.ronde('echt')).rejects.toThrow('proefronde');
  });
  it('voorraad verandert terwijl het boekingsscherm openstaat', async () => {
    const t = opzet();
    await t.ronde('proef');
    bij(t.nep, '7', 'naToets', (n) => void n.open!.verp--);
    expect(await t.ronde('echt')).toMatchObject({ einde: 'gestopt', tekst: expect.stringContaining('tijdens het boeken') });
    expect(t.nep.geboekt).toEqual([]);
  });
  it('verkeerd aantal in het veld: nooit opslaan', async () => {
    const t = opzet();
    await t.ronde('proef');
    bij(t.nep, '2', 'naToets', (n) => void (n.waarde[2] = '22'));
    expect((await t.ronde('echt')).einde).toBe('gestopt');
    expect(t.nep.toetsen).not.toContain('J');
  });
  it('eerst HI, dan VV: klopt de voorraad na HI niet, dan stopt de hele ronde en is de regel onzeker', async () => {
    const t = opzet();
    await t.ronde('proef');
    bij(t.nep, 'J', 'naToets', (n) => void n.open!.los++, 3);
    expect(await t.ronde('echt')).toMatchObject({ einde: 'gestopt', tekst: expect.stringContaining('klopt de voorraad') });
    expect(t.staat()).toEqual(['verwerkt', 'verwerkt', 'onzeker']);
    expect(t.nep.geboekt).toEqual(['T0001 HI 2+7', 'T0002 VV 1+0', 'T0003 HI 5+0']);
  });
  it('na J geen artikelscherm: stoppen, en de regel is onzeker', async () => {
    const t = opzet();
    await t.ronde('proef');
    bij(t.nep, 'J', 'naToets', (n) => void (n.melding = 'Bestand bezet'));
    expect((await t.ronde('echt')).einde).toBe('gestopt');
    expect(t.staat()).toEqual(['onzeker', 'open', 'open']);
    expect(t.nep.toetsen.at(-1)).toBe('J');
  });
  it('komt een regel niet uit op de doelstand, dan opent hij de boeking niet eens', async () => {
    const t = opzet((a) => [regel(a[0], [2, 0], [HI(3)])]);
    expect(await t.ronde('proef')).toMatchObject({ einde: 'gestopt', tekst: expect.stringContaining('doelstand') });
    expect(t.nep.toetsen).toEqual(['T0001']);
  });
  it('aanraken tussen de regels is een pauze; daarna gaat hij verder zonder iets dubbel te doen', async () => {
    const t = opzet();
    await t.ronde('proef');
    bij(t.nep, 'T0002', 'voorToets', () => {
      throw new Stop('Pharmacom Classic is naar voren gehaald.', true);
    });
    expect((await t.ronde('echt')).einde).toBe('gepauzeerd');
    t.nep.voorToets = () => {};
    expect((await t.ronde('echt')).einde).toBe('klaar');
    expect(t.nep.geboekt).toHaveLength(4);
    expect(t.staat()).toEqual(['verwerkt', 'verwerkt', 'verwerkt']);
  });
  it('knop Stop en knop Pauze', async () => {
    const t = opzet();
    let v: 'stop' | 'pauze' | undefined;
    bij(t.nep, 'T0001', 'naToets', () => void (v = 'pauze'));
    expect((await t.ronde('proef', { verzoek: () => v })).einde).toBe('gepauzeerd');
    expect(t.nep.soort).toBe('zoeken'); // de regel is netjes afgemaakt
    expect(t.nep.toetsen).not.toContain('T0002');
    expect((await t.ronde('proef', { verzoek: () => 'stop' })).einde).toBe('gestopt');
  });
});

describe('uitval rond het opslaan', () => {
  class Stroomstoring extends Error {}
  /** De pc valt uit bij de n-de keer dat er iets gebeurt; ook het logboek schrijft daarna niets meer. */
  async function metUitval(n: number) {
    const t = opzet();
    await t.ronde('proef');
    const voor = t.log.length;
    let teller = 0;
    let uit = false;
    const tik = () => {
      if (uit || ++teller === n) {
        uit = true;
        throw new Stroomstoring();
      }
    };
    t.nep.voorToets = tik;
    t.nep.naToets = tik;
    await t
      .ronde('echt', {
        schrijf: async (x) => {
          tik();
          t.log.push({ ...x, id: t.log.length + 1 });
          tik();
        },
      })
      .catch(() => {});
    t.nep.voorToets = t.nep.naToets = () => {};
    return { ...t, uit, begonnen: t.log.length > voor };
  }
  it('op elk moment: nooit een regel dubbel, en wat onzeker is wordt niet meer uitgevoerd', async () => {
    let momenten = 0;
    let onzeker = 0;
    for (let n = 1; ; n++) {
      const t = await metUitval(n);
      if (!t.uit) break;
      momenten++;
      const staatNa = t.staat();
      onzeker += staatNa.filter((s) => s === 'onzeker').length;
      // alles wat is geboekt, staat als verwerkt of onzeker in het logboek
      for (const [k, r] of t.o.regels.entries())
        if (t.nep.geboekt.some((x) => x.startsWith(r.internNummer))) expect(['verwerkt', 'onzeker'], `moment ${n}`).toContain(staatNa[k]);
      // opnieuw opstarten: terug naar het zoekscherm, proefronde, echte ronde
      t.nep.soort = 'zoeken';
      if (staatNa.includes('open')) {
        await t.ronde('proef');
        if (geslaagdeProef(t.log, 'P')) await t.ronde('echt');
      }
      expect(new Set(t.nep.geboekt).size, `moment ${n}`).toBe(t.nep.geboekt.length);
      expect(t.staat().filter((s) => s === 'open')).toEqual([]);
    }
    expect(momenten).toBeGreaterThan(80);
    expect(onzeker).toBeGreaterThan(3);
  });
  it('kan het logboek niet schrijven, dan wordt er niet opgeslagen', async () => {
    const t = opzet();
    await t.ronde('proef');
    await t
      .ronde('echt', {
        schrijf: async (x) => {
          if (x.soort === 'opslaan') throw new Error('schijf vol');
          t.log.push({ ...x, id: t.log.length + 1 });
        },
      })
      .catch(() => {});
    expect(t.nep.geboekt).toEqual([]);
    expect(t.nep.toetsen).not.toContain('J');
  });
});

describe('bezwaren vooraf', () => {
  const basis = (t: ReturnType<typeof opzet>) => ({
    opdracht: t.o,
    log: t.log,
    modus: 'proef' as Modus,
    nu: NU,
    uren: 2,
    opiaten: { bekend: true, intnrs: new Set<string>() },
    boeken: PROFIEL.boeken,
  });
  it('ouder dan twee uur, opiaten, ingetrokken of een oude opdracht', () => {
    const t = opzet();
    const b = basis(t);
    expect(bezwaren(b)).toEqual([]);
    expect(bezwaren({ ...b, nu: NU + 2 * 3_600_000 + 1 }).join()).toContain('ouder dan 2 uur');
    expect(bezwaren({ ...b, opiaten: { bekend: false, intnrs: new Set() } }).join()).toContain('opiaten');
    expect(bezwaren({ ...b, opiaten: { bekend: true, intnrs: new Set(['T0002']) } }).join()).toContain('opiaat');
    expect(bezwaren({ ...b, opdracht: { ...t.o, ingetrokken: 1 } }).join()).toContain('ingetrokken');
    expect(bezwaren({ ...b, opdracht: { ...t.o, regels: t.o.regels.map((r) => ({ ...r, boekingen: undefined })) } }).join()).toContain(
      'oudere versie',
    );
  });
  it('echt pas na een geslaagde proefronde en met bekende schermen', async () => {
    const t = opzet();
    const b = { ...basis(t), modus: 'echt' as Modus };
    expect(bezwaren(b).join()).toContain('proefronde');
    await t.ronde('proef');
    expect(bezwaren({ ...b, log: t.log })).toEqual([]);
    expect(bezwaren({ ...b, log: t.log, boeken: { bekend: false, maxRegels: 3 } }).join()).toContain('Echt boeken staat uit');
    expect(bezwaren({ ...b, log: t.log, boeken: { bekend: true, maxRegels: 2 } }).join()).toContain('hooguit 2 regels per opdracht');
    expect(bezwaren({ ...b, log: t.log, modus: 'proef', boeken: { bekend: true, maxRegels: 2 } })).toEqual([]);
    await t.ronde('echt');
    expect(bezwaren({ ...b, log: t.log }).join()).toContain('geen regels meer');
  });
});

describe('geboekt is geboekt', () => {
  const NA = NU + 3_600_000;
  it('een verwerkt artikel komt pas vrij met een nieuwe telling en een overzicht van na de boeking', async () => {
    const t = opzet();
    await t.ronde('proef');
    await t.ronde('echt');
    const bezet = (telling: string, rapport?: number, o = t.o) => [...bezetteArtikelen([o], t.log, telling, rapport).keys()];
    expect(bezet('t', NA)).toHaveLength(3); // zelfde telling
    expect(bezet('nieuw', NU)).toHaveLength(3); // oud overzicht
    expect(bezet('nieuw')).toHaveLength(3); // tijd onbekend
    expect(bezet('nieuw', NA)).toEqual([]);
    expect(bezet('t', NU, { ...t.o, ingetrokken: NA })).toHaveLength(3); // intrekken maakt niets ongedaan
  });
  it('onzeker blijft ook na intrekken bezet; wat niet is geboekt komt dan vrij', async () => {
    const t = opzet();
    await t.ronde('proef');
    t.nep.naToets = (x, n) => void (x === 'J' && (n.melding = 'STORING'));
    await t.ronde('echt');
    expect([...bezetteArtikelen([{ ...t.o, ingetrokken: NA }], t.log, 't', NU).keys()]).toEqual(['T0001|LK']);
  });
});

describe('instellingenbestand', () => {
  it('meegeleverd: geen grens aan het aantal regels (akkoord van 28-12-2026); elke regel precies één keer', async () => {
    expect(STANDAARD_PROFIEL.boeken.bekend).toBe(true);
    expect(STANDAARD_PROFIEL.boeken.maxRegels).toBeUndefined();
    const doe = async (aantal: number) => {
      const a = Array.from({ length: aantal }, (_, n) => art(`T${String(n).padStart(4, '0')}`, 4));
      const o = opdracht(a.map((x) => regel(x, [3, 0], [HI(3)])));
      const nep = new NepPharmacom(a.map((x) => ({ ...x })));
      const log: LogRegel[] = [];
      const ronde = (modus: Modus) =>
        voerUit({
          opdracht: o,
          modus,
          log: [...log],
          machine: nep,
          verzoek: () => undefined,
          profiel: STANDAARD_PROFIEL,
          schrijf: async (x) => void log.push(x),
        });
      await ronde('proef');
      await ronde('echt');
      expect(log.at(-1)).toMatchObject({ soort: 'einde', einde: 'klaar' });
      return nep.geboekt;
    };
    const geboekt = await doe(300);
    expect(geboekt).toHaveLength(300);
    expect(new Set(geboekt).size).toBe(300);
  });
  it('weigert andere toetsen en halve stappen', () => {
    const j = (p: object) => JSON.stringify({ ...STANDAARD_PROFIEL, ...p });
    expect(leesProfiel(j({}))).toEqual(STANDAARD_PROFIEL);
    expect(() => leesProfiel(j({ toetsen: { ...STANDAARD_PROFIEL.toetsen, terug: '!{F4}' } }))).toThrow('pharmacom.json');
    expect(() => leesProfiel(j({ boeken: { ...STANDAARD_PROFIEL.boeken, VV: { ...STANDAARD_PROFIEL.boeken.VV, klaar: [] } } }))).toThrow(
      'pharmacom.json',
    );
    expect(() => leesProfiel('{')).toThrow('pharmacom.json');
  });
});
