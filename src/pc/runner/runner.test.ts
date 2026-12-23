import { describe, expect, it } from 'vitest';
import type { Boeking, Opdracht, OpdrachtRegel } from '../controle';
import { bezetteArtikelen, bezwaren, geslaagdeProef, regelStand, type LogRegel, type Modus } from './logboek';
import { NepPharmacom, type NepArtikel } from './nep';
import { NEP_PROFIEL } from './nepprofiel';
import { leesProfiel, STANDAARD_PROFIEL } from './profiel';
import { Stop, voerUit, type Ronde } from './runner';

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
    verpakkingTekst: `${a.verpakking}ST`,
    verpakking: a.verpakking,
    lokatie: 'LK',
    geteldOp: NU,
    verwacht: { verp: a.verp, los: a.los },
    opRecept: a.recept ?? 0,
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
  const a = [art('T0001', 4), art('T0002', 3, 5), art('T0003', 6, 0, { recept: 30 })];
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
      profiel: { ...NEP_PROFIEL, uiterlijk: 1000 },
      schrijf: async (x) => void log.push({ ...x, id: log.length + 1 }),
      ...r,
    });
  const staat = () => o.regels.map((r) => regelStand(log, r.regelnummer).staat);
  const stand = (nr: string) => [nep.artikelen.get(nr)!.verp, nep.artikelen.get(nr)!.los];
  return { a, o, nep, log, ronde, staat, stand };
}

describe('gewone ronde', () => {
  it('de proefronde kijkt alleen en opent nooit het boekingsscherm', async () => {
    const t = opzet();
    expect(await t.ronde('proef')).toEqual({ einde: 'klaar' });
    expect(new Set(t.nep.toetsen)).toEqual(new Set(['T0001', 'T0002', 'T0003', '+{F1}', '{ENTER}', '{ESC}']));
    expect(t.nep.geboekt).toEqual([]);
    expect(geslaagdeProef(t.log, 'P')?.size).toBe(3);
    expect(t.staat()).toEqual(['open', 'open', 'open']);
  });
  it('de echte ronde boekt elke regel precies één keer en leest terug', async () => {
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
  it('zonder proefronde, of met onbekende boekingsschermen, start hij niet', async () => {
    const t = opzet();
    await expect(t.ronde('echt')).rejects.toThrow('proefronde');
    await t.ronde('proef');
    await expect(t.ronde('echt', { profiel: STANDAARD_PROFIEL })).rejects.toThrow('kan nog niet');
    expect(t.nep.geboekt).toEqual([]);
  });
});

describe('afwijkingen: niets boeken, de rest gaat door', () => {
  it.each<[string, (n: NepPharmacom) => void, string, string]>([
    ['voorraad veranderd', (n) => void n.artikelen.get('T0001')!.verp--, 'veranderd', 'opnieuw tellen'],
    ['aangebroken veranderd', (n) => void (n.artikelen.get('T0001')!.los = 1), 'veranderd', 'opnieuw tellen'],
    ['op recept veranderd', (n) => void (n.artikelen.get('T0001')!.recept = 30), 'veranderd', 'opnieuw tellen'],
    ['andere lokatie', (n) => void (n.artikelen.get('T0001')!.lokatie = 'LK MG'), 'handmatig', 'LK MG'],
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
  it.each(['T0001', '+{F1}', '{ENTER}', 'M', 'HI', '2', '7'])(
    'onverwacht venster na %s: niets meer indrukken en niets geboekt',
    async (toets) => {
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
    },
  );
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
  it('teruglezen klopt niet: de hele ronde stopt en de regel is onzeker', async () => {
    const t = opzet();
    await t.ronde('proef');
    bij(t.nep, 'J', 'naToets', (n) => void n.open!.los++);
    expect(await t.ronde('echt')).toMatchObject({ einde: 'gestopt', tekst: expect.stringContaining('klopt de voorraad') });
    expect(t.staat()).toEqual(['onzeker', 'open', 'open']);
    expect(t.nep.geboekt).toHaveLength(1);
  });
  it('aanraken tussen de regels is een pauze; daarna gaat hij verder zonder iets dubbel te doen', async () => {
    const t = opzet();
    await t.ronde('proef');
    bij(t.nep, 'T0002', 'voorToets', () => {
      throw new Stop('Muis of toetsenbord gebruikt.', true);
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
    boekenBekend: true,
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
    expect(bezwaren({ ...b, log: t.log, boekenBekend: false }).join()).toContain('Echt boeken kan nog niet');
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
    t.nep.naToets = (x, n) => void (x === 'J' && n.open!.los++);
    await t.ronde('echt');
    expect([...bezetteArtikelen([{ ...t.o, ingetrokken: NA }], t.log, 't', NU).keys()]).toEqual(['T0001|LK']);
  });
});

describe('instellingenbestand', () => {
  it('meegeleverd: echt boeken staat uit', () => expect(STANDAARD_PROFIEL.boeken.bekend).toBe(false));
  it('weigert andere toetsen en halve stappen', () => {
    const j = (p: object) => JSON.stringify({ ...STANDAARD_PROFIEL, ...p });
    expect(leesProfiel(j({}))).toEqual(STANDAARD_PROFIEL);
    expect(() => leesProfiel(j({ toetsen: { ...STANDAARD_PROFIEL.toetsen, terug: '!{F4}' } }))).toThrow('pharmacom.json');
    expect(() => leesProfiel(j({ boeken: { ...STANDAARD_PROFIEL.boeken, bekend: true } }))).toThrow('pharmacom.json');
    expect(() => leesProfiel('{')).toThrow('pharmacom.json');
  });
});
