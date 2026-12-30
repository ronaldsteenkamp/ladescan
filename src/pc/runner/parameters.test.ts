import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { Instelling } from '../wens';
import { NepPharmacom, type NepArtikel } from './nep';
import { CB, CH, nepLetters, nepVenster } from './nepbeeld';
import { nepStam, type NepStam } from './nepstam';
import {
  parameterBezwaren,
  voerParametersUit,
  type ParameterLog,
  type ParameterModus,
  type ParameterOpdracht,
  type ParameterRegel,
  type ParameterRonde,
} from './parameters';
import { leesProfiel, STANDAARD_PROFIEL, TOETS, type Profiel } from './profiel';
import { herken } from './schermen';
import { leesLetters, leesScherm, ONLEESBAAR, vindRaster } from './schermlezer';
import { leesStam } from './stamscherm';

const PROFIEL: Profiel = {
  ...STANDAARD_PROFIEL,
  uiterlijk: 1000,
  parameters: { ...STANDAARD_PROFIEL.parameters!, bekend: true },
};
const NU = new Date(2026, 11, 28, 12).getTime();
const A = (minimum: number, hoeveelheid: number): Instelling => ({ minimum, wijze: 'A', hoeveelheid });
const H = (minimum: number, hoeveelheid: number): Instelling => ({ minimum, wijze: 'H', hoeveelheid });
const art = (nr: string, stam: Partial<NepStam> = {}): NepArtikel => ({
  nr,
  naam: `TESTMIDDEL ${nr}`,
  verpakking: 30,
  verp: 4,
  los: 0,
  stam: nepStam(stam),
});
const regel = (a: NepArtikel, doel?: Instelling, r: Partial<ParameterRegel> = {}): ParameterRegel => ({
  regelnummer: `W-${a.nr}`,
  wens: `w-${a.nr}`,
  internNummer: a.nr,
  naam: a.naam,
  verpakkingTekst: '30ST',
  verpakking: 30,
  doel,
  ...r,
});

function opzet(regels: ParameterRegel[], artikelen: NepArtikel[], modus: ParameterModus = 'instellen') {
  const nep = new NepPharmacom(artikelen);
  const log: ParameterLog[] = [];
  const opdracht: ParameterOpdracht = { soort: 'parameters', nummer: 'W', gemaakt: NU, modus, regels };
  let klok = NU;
  const ronde = (r: Partial<ParameterRonde> = {}) =>
    voerParametersUit({
      opdracht,
      profiel: PROFIEL,
      machine: nep,
      verzoek: () => undefined,
      geldig: async () => true,
      nu: () => ++klok,
      schrijf: async (l) => void log.push(l),
      ...r,
    });
  const uitslagen = () => log.filter((l) => l.soort === 'regel').map((l) => l.uitslag);
  return { nep, log, ronde, uitslagen };
}
/** één artikel: nu minimum 1, vaste hoeveelheid 2 */
const een = (doel: Instelling | undefined = A(2, 5), stam: Partial<NepStam> = {}, modus: ParameterModus = 'instellen') => {
  const a = art('T0001', stam);
  return { a, ...opzet([regel(a, doel)], [a], modus) };
};
const { gefixeerd, tekst, lokaties, indikatie, samenvoeg } = nepStam();
const REST = { gefixeerd, tekst, lokaties, indikatie, samenvoeg };

describe('Stamgegevens herkennen', () => {
  const scherm = async (stam: Partial<NepStam> = {}, toetsen = ['{F10}', '{ENTER}']) => {
    const nep = new NepPharmacom([art('T0001', stam)]);
    for (const t of ['T0001', ...toetsen]) await nep.toets(t);
    return nep.scherm();
  };
  const met = (r: string[], y: number, x: number, t: string) => r.map((s, i) => (i === y ? s.slice(0, x) + t + s.slice(x + t.length) : s));

  it('leest de drie rubrieken en houdt de rest bij', async () => {
    const s = leesStam(await scherm(), 30)!;
    expect(s).toMatchObject({ internNummer: 'T0001', rubriek: '', ...H(1, 2) });
    expect(s.rest).toContain('Gefixeerd: N');
    expect(leesStam(await scherm({ ...A(0, 1234) }), 30)).toMatchObject(A(0, 1234));
  });
  it('alle voorraadrondes zien dit als onbekend, ook de vraag na F10', async () => {
    expect(herken(await scherm()).soort).toBe('onbekend');
    expect(herken(await scherm({}, ['{F10}'])).soort).toBe('onbekend');
    expect(herken(await scherm({}, ['{F10}', '{W}'])).soort).toBe('onbekend');
  });
  it('past er iets niet, dan is het onbekend', async () => {
    const r = await scherm();
    expect(leesStam(r, 28)).toBeUndefined(); // eenheden horen niet bij deze verpakking
    for (const [y, x, t] of [
      [9, 0, '16'], // nummer
      [9, 3, 'Maximum'], // naam
      [9, 27, '7'], // aantal zonder passende eenheden
      [9, 27, ONLEESBAAR],
      [10, 24, 'X'],
      [10, 38, '?'],
      [11, 3, 'Aanvullen tot     '], // hoort bij A, niet bij H
      [17, 30, ONLEESBAAR],
      [4, 10, 'MELDING'],
      [6, 33, 'ANDER'],
    ] as const)
      expect(leesStam(met(r, y, x, t), 30), `${y},${x} ${t}`).toBeUndefined();
  });
  it('de schermlezer: rode titelbalk, blauwe onderregel, gekleurde cursor, en grijze en witte letters door elkaar', async () => {
    const r = await scherm({}, ['{F10}', '{W}', '12']);
    const b = nepVenster(met(r, 9, 25, '___'));
    const vak = (y: number, x: number, f: (v: number) => number) => {
      for (let j = 0; j < CH; j++)
        for (let i = 0; i < CB; i++) {
          const p = (40 + y * CH + j) * b.breed + 20 + x * CB + i;
          b.px[p] = f(b.px[p]);
        }
    };
    const grond = (g: number, voor: number) => (v: number) => (v ? voor : g);
    for (let x = 33; x < 44; x++) vak(6, x, grond(43, 255)); // rood
    for (let x = 0; x < 80; x++) vak(22, x, grond(43, 255)); // blauw
    for (let y = 7; y < 21; y++) for (let x = 24; x < 42; x++) vak(y, x, grond(0, 255)); // waarden wit, labels grijs
    // het veld met de cursor: gekleurd, met een lijn onder het cijfer en streepjes in de lege plaatsen
    for (let x = 24; x < 28; x++) vak(9, x, grond(110, 255));
    for (let i = 0; i < CB; i++) b.px[(40 + 9 * CH + 17) * b.breed + 20 + 24 * CB + i] = 255;
    const gelezen = leesScherm(b, vindRaster(b)!, leesLetters(nepLetters()));
    expect(leesStam(gelezen, 30)).toEqual(leesStam(r, 30));
    expect(leesStam(gelezen, 30)).toMatchObject({ rubriek: '12', invoer: '1', minimum: undefined, hoeveelheid: 2 });
  });
});

describe('instellen', () => {
  it('opent meteen om te wijzigen, wijzigt alleen wat afwijkt, slaat één keer op en leest terug', async () => {
    const t = een();
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.a.stam).toEqual({ ...REST, ...A(2, 5) });
    expect(t.nep.opgeslagen).toEqual(['T0001 2 A 5']);
    expect(t.nep.toetsen.join(' ')).toBe(
      'T0001 {F10} {W} 12 0002 13 A {ENTER} 14 0005 {ENTER} {F8} {ESC} T0001 {F10} {ENTER} {ENTER} {ESC}',
    );
    expect(t.log.map((l) => l.soort)).toEqual(['start', 'opslaan', 'regel', 'einde']);
    expect(t.log[2]).toMatchObject({ uitslag: 'ingesteld', oud: H(1, 2), nieuw: A(2, 5) });
  });
  it.each([
    [H(3, 2), '12 0003'],
    [H(1, 7), '14 0007 {ENTER}'],
    [A(1, 2), '13 A {ENTER}'],
  ])('één rubriek: %o', async (doel, toetsen) => {
    const t = een(doel);
    await t.ronde();
    expect(t.a.stam).toEqual({ ...REST, ...doel });
    expect(t.nep.toetsen.join(' ')).toContain(`{W} ${toetsen} {F8}`);
  });
  it('van een groot naar een klein getal, en Gefixeerd J blijft J', async () => {
    const t = een(A(2, 5), { ...A(1234, 4321), gefixeerd: 'J' });
    expect((await t.ronde()).einde).toBe('klaar');
    expect(t.a.stam).toEqual({ ...REST, ...A(2, 5), gefixeerd: 'J' });
  });
  it('blijkt het al goed te staan, dan gaat hij weg zonder iets in te vullen of op te slaan', async () => {
    const t = een(H(1, 2));
    expect((await t.ronde()).einde).toBe('klaar');
    expect(t.uitslagen()).toEqual(['al_goed']);
    expect(t.nep.toetsen.join(' ')).toBe('T0001 {F10} {W} {ESC} {ESC}');
    expect(t.nep.opgeslagen).toEqual([]);
  });
  it('staat het volgens het overzicht al goed, maar in Pharmacom niet: eerst lezen, dan wijzigen', async () => {
    const a = art('T0001');
    const t = opzet([regel(a, A(2, 5), { overzicht: A(2, 5) })], [a]);
    expect((await t.ronde()).einde).toBe('klaar');
    expect(t.nep.toetsen.join(' ')).toContain('T0001 {F10} {ENTER} {ENTER} {F10} {W} 12 0002');
    expect(t.nep.opgeslagen).toEqual(['T0001 2 A 5']);
  });
  it('staat het volgens het overzicht al goed, dan komt W er niet aan te pas', async () => {
    const a = art('T0001');
    const t = opzet([regel(a, H(1, 2), { overzicht: H(1, 2) })], [a]);
    expect((await t.ronde()).einde).toBe('klaar');
    expect(t.uitslagen()).toEqual(['al_goed']);
    expect(t.nep.toetsen).not.toContain('{W}');
    expect(t.nep.opgeslagen).toEqual([]);
  });
  it('anders dan in het overzicht: gewoon doorgaan, wel vastleggen', async () => {
    const a = art('T0001');
    const t = opzet([regel(a, A(2, 5), { overzicht: { minimum: 9, wijze: 'H' } })], [a]);
    await t.ronde();
    expect(t.log[2]).toMatchObject({ uitslag: 'ingesteld', oud: H(1, 2), overzicht: { minimum: 9, wijze: 'H' } });
    const u = opzet([regel(art('T0001'), A(2, 5), { overzicht: { minimum: 1, wijze: 'H' } })], [art('T0001')]);
    await u.ronde();
    expect(u.log[2].overzicht).toBeUndefined();
  });
  it('veel artikelen achter elkaar: elk pas door als het vorige is teruggelezen', async () => {
    const l = Array.from({ length: 25 }, (_, n) => art(`T${String(n + 1).padStart(4, '0')}`));
    const t = opzet(
      l.map((a, n) => regel(a, A(n + 2, n + 5))),
      l,
    );
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect(t.uitslagen()).toEqual(l.map(() => 'ingesteld'));
    expect(l.map((a) => a.stam)).toEqual(l.map((_, n) => ({ ...REST, ...A(n + 2, n + 5) })));
    expect(t.log.slice(1, -1).map((x) => x.soort)).toEqual(l.flatMap(() => ['opslaan', 'regel']));
  });
  it.each([
    ['vóór het opslaan', '0003', ['T0001 2 A 5'], ['ingesteld']],
    ['bij het teruglezen', '{F8}', ['T0001 2 A 5', 'T0002 3 A 6'], ['ingesteld']],
  ])('gaat het tweede artikel mis %s, dan stopt alles en komt het derde niet aan de beurt', async (_, toets, opgeslagen, uitslagen) => {
    const l = [art('T0001'), art('T0002'), art('T0003')];
    const t = opzet(
      l.map((a, n) => regel(a, A(n + 2, n + 5))),
      l,
    );
    t.nep.naToets = (x, n) => void (x === toets && n.open?.nr === 'T0002' && (n.melding = 'STORING'));
    expect((await t.ronde()).einde).toBe('gestopt');
    expect(t.nep.opgeslagen).toEqual(opgeslagen);
    expect(t.uitslagen()).toEqual(uitslagen);
    expect(t.nep.toetsen).not.toContain('T0003');
    expect(l[2].stam).toEqual({ ...REST, ...H(1, 2) });
  });
  it('naam of verpakking anders: handmatig, en door met het volgende', async () => {
    const [a, b, c] = [art('T0001'), art('T0002'), art('T0003')];
    const t = opzet(
      [regel(a, A(2, 5), { naam: 'IETS ANDERS' }), regel(b, A(2, 5), { verpakkingTekst: '60ST' }), regel(c, A(2, 5))],
      [a, b, c],
    );
    expect((await t.ronde()).einde).toBe('klaar');
    expect(t.uitslagen()).toEqual(['handmatig', 'handmatig', 'ingesteld']);
    expect(t.nep.opgeslagen).toEqual(['T0003 2 A 5']);
  });
  it('intussen gewijzigde wens: overslaan, ook als hij al is ingevuld', async () => {
    const t = een();
    await t.ronde({ geldig: async () => false });
    expect(t.uitslagen()).toEqual(['overgeslagen']);
    expect(t.nep.toetsen).toEqual([]);
    let n = 0;
    expect((await t.ronde({ geldig: async () => ++n === 1 })).einde).toBe('klaar');
    expect(t.uitslagen()).toEqual(['overgeslagen', 'overgeslagen']);
    expect(t.nep.opgeslagen).toEqual([]);
    expect(t.a.stam).toEqual({ ...REST, ...H(1, 2) });
  });
  it('het logboek bevat geen tekst van het scherm', async () => {
    const t = een();
    await t.ronde();
    expect(JSON.stringify(t.log)).not.toMatch(/GEHEIME|XX/);
  });
});

describe('alleen controleren', () => {
  it('leest en verandert niets, ook zonder complete wens', async () => {
    const [a, b] = [art('T0001'), art('T0002', A(3, 9))];
    const t = opzet([regel(a, A(2, 5)), regel(b)], [a, b], 'controleren');
    expect((await t.ronde()).einde).toBe('klaar');
    expect(t.log.filter((l) => l.soort === 'regel').map((l) => [l.uitslag, l.oud])).toEqual([
      ['gelezen', H(1, 2)],
      ['gelezen', A(3, 9)],
    ]);
    expect(new Set(t.nep.toetsen)).toEqual(new Set(['T0001', 'T0002', '{F10}', '{ENTER}', '{ESC}']));
    expect(t.nep.opgeslagen).toEqual([]);
  });
});

describe('storingen', () => {
  const zonderOpslaan = async (t: ReturnType<typeof een>, tekstDeel: string) => {
    const uit = await t.ronde();
    expect(uit.einde).toBe('gestopt');
    expect(uit.tekst).toContain(tekstDeel);
    expect(t.nep.opgeslagen).toEqual([]);
    expect(t.log.some((l) => l.soort === 'opslaan')).toBe(false);
  };
  it.each([1, 2])('F10 nummer %i komt niet aan: W wordt nooit ingedrukt', async (hoeveelste) => {
    const a = art('T0001');
    // volgens het overzicht al goed: dan leest hij eerst, en is de tweede F10 die voor het wijzigen
    const t = { a, ...opzet([regel(a, A(2, 5), { overzicht: A(2, 5) })], [a]) };
    let n = 0;
    t.nep.naToets = (x, nep) => void (x === '{F10}' && ++n === hoeveelste && (nep.soort = 'artikel'));
    await zonderOpslaan(t, 'de vraag na F10');
    expect(t.nep.toetsen).not.toContain('{W}');
    expect(t.nep.toetsen.at(-1)).toBe('{F10}');
  });
  it('er staat een ander artikel open', async () => {
    const t = een();
    t.nep.artikelen.set('T0009', art('T0009'));
    t.nep.naToets = (x, n) => void (x === '{F10}' && (n.open = n.artikelen.get('T0009')));
    await zonderOpslaan(t, 'ander artikel open: T0009');
    expect(t.nep.toetsen).not.toContain('{W}');
  });
  it('een onverwachte melding', async () => {
    const t = een();
    t.nep.naToets = (x, n) => void (x === '0002' && (n.melding = 'IN GEBRUIK DOOR ANDER'));
    await zonderOpslaan(t, 'Onverwacht scherm');
  });
  it('een onleesbaar teken', async () => {
    const t = een();
    const lees = t.nep.scherm.bind(t.nep);
    t.nep.scherm = async () =>
      (await lees()).map((r, y) =>
        t.nep.soort === 'stam' && y === 9 ? r.replace('90', `${ONLEESBAAR}0`).replace('30', `${ONLEESBAAR}0`) : r,
      );
    await zonderOpslaan(t, 'Stamgegevens');
  });
  it.each([
    ['Gefixeerd', { gefixeerd: 'J' }],
    ['de lokatie', { lokaties: 'OW' }],
  ])('tijdens het invullen verandert ook %s', async (_, anders) => {
    const t = een();
    t.nep.naToets = (x, n) => void (x === 'A' && Object.assign(n.stam!.w, anders));
    await zonderOpslaan(t, 'Onverwacht scherm');
  });
  it('een cijfer komt niet aan', async () => {
    const t = een(H(1, 12));
    t.nep.naToets = (x, n) => void (x === '0012' && (n.stam!.getypt = '001'));
    await zonderOpslaan(t, 'de invoer van rubriek 14');
  });
  it('het opslaan lukte niet: Pharmacom staat nog op de oude waarden', async () => {
    const t = een();
    t.nep.naToets = (x, n) => void (x === '{F8}' && (n.open!.stam = nepStam()));
    const uit = await t.ronde();
    expect(uit).toMatchObject({ einde: 'gestopt', tekst: expect.stringContaining('staat er iets anders') });
    expect(t.uitslagen()).toEqual([]);
    expect(t.log.at(-2)!.soort).toBe('opslaan');
  });
  it('na het opslaan is ook een ander veld veranderd', async () => {
    const t = een();
    t.nep.naToets = (x, n) => void (x === '{F8}' && (n.open!.stam!.lokaties = 'OW'));
    expect((await t.ronde()).tekst).toContain('ander veld');
    expect(t.uitslagen()).toEqual([]);
  });
  it('stop halverwege: er is niets opgeslagen', async () => {
    const t = een();
    const uit = await t.ronde({ verzoek: () => (t.nep.toetsen.includes('0002') ? 'stop' : undefined) });
    expect(uit.einde).toBe('gestopt');
    expect(t.nep.opgeslagen).toEqual([]);
  });
  it('stop vlak na het opslaan: onzeker, geen gewone pauze, en niets opnieuw', async () => {
    const t = een();
    t.nep.naToets = (x) => {
      if (x === '{F8}') throw new Error('Het venster van Pharmacom is gesloten.');
    };
    expect((await t.ronde()).einde).toBe('gestopt');
    expect(t.log.map((l) => l.soort)).toEqual(['start', 'opslaan', 'einde']);
    expect(t.nep.opgeslagen).toHaveLength(1);
  });
  it('kan het logboek niet worden bewaard, dan wordt er niet opgeslagen', async () => {
    const t = een();
    const uit = await t.ronde({
      schrijf: async (l) => {
        if (l.soort === 'opslaan') throw new Error('schijf vol');
        t.log.push(l);
      },
    });
    expect(uit).toEqual({ einde: 'gestopt', tekst: 'schijf vol' });
    expect(t.nep.opgeslagen).toEqual([]);
  });
  it('pauze: het artikel waar hij mee bezig is, maakt hij af', async () => {
    const [a, b] = [art('T0001'), art('T0002')];
    const t = opzet([regel(a, A(2, 5)), regel(b, A(2, 5))], [a, b]);
    const uit = await t.ronde({ verzoek: () => (t.nep.toetsen.length ? 'pauze' : undefined) });
    expect(uit.einde).toBe('gepauzeerd');
    expect(t.nep.opgeslagen).toEqual(['T0001 2 A 5']);
  });
  it('staat Pharmacom dicht, dan inloggen en na afloop afsluiten', async () => {
    const t = een();
    t.nep.dicht = true;
    expect(await t.ronde()).toEqual({ einde: 'klaar' });
    expect([t.nep.ingelogd, t.nep.dicht]).toEqual([1, true]);
  });
});

describe('sloten', () => {
  const p = PROFIEL.parameters!;
  const regels = [{ internNummer: 'T0001' }, { internNummer: 'T0002' }];
  const opiaten = { bekend: true, intnrs: new Set<string>() };
  it('aan, zonder maximum (akkoord van 29-12-2026); zonder bevestigde stappen doet hij niets', async () => {
    expect(STANDAARD_PROFIEL.parameters!.bekend).toBe(true);
    expect(STANDAARD_PROFIEL.parameters!.maxRegels).toBeUndefined();
    const uit = { ...p, bekend: false };
    await expect(een().ronde({ profiel: { ...PROFIEL, parameters: uit } })).rejects.toThrow('kan nog niet');
    const basis = { modus: 'instellen' as ParameterModus, regels, opiaten, parameters: { ...p, maxRegels: 1 } };
    expect(parameterBezwaren({ ...basis, parameters: uit }).join()).toContain('nog niet bevestigd');
    expect(parameterBezwaren({ ...basis, parameters: undefined }).join()).toContain('nog niet bevestigd');
    expect(parameterBezwaren(basis)).toEqual(['Instellen kan nu met hooguit 1 artikel tegelijk. Vink er één aan.']);
    expect(parameterBezwaren({ ...basis, modus: 'controleren' })).toEqual([]);
    expect(parameterBezwaren({ ...basis, parameters: p })).toEqual([]);
    const dubbel = { ...basis, parameters: p, regels: [...regels, regels[0]] };
    expect(parameterBezwaren(dubbel)).toEqual(['Er zijn twee wensen voor hetzelfde artikel (T0001). Vink er één van aan.']);
    expect(parameterBezwaren({ ...dubbel, modus: 'controleren' })).toEqual([]);
    expect(parameterBezwaren({ ...basis, parameters: p, opiaten: { bekend: false, intnrs: new Set() } })).toHaveLength(1);
    expect(parameterBezwaren({ ...basis, parameters: p, opiaten: { bekend: true, intnrs: new Set(['T0002']) } }).join()).toContain(
      'opiaat',
    );
  });
  it('een eigen bestand van een oudere versie blijft geldig; F10 en W kunnen nergens anders in', () => {
    const { parameters: _, ...ouder } = STANDAARD_PROFIEL;
    expect(leesProfiel(JSON.stringify(ouder)).parameters).toBeUndefined();
    for (const t of ['{F10}', '{W}', 'W']) {
      const j = { ...STANDAARD_PROFIEL, toetsen: { ...STANDAARD_PROFIEL.toetsen, terug: t } };
      expect(() => leesProfiel(JSON.stringify(j)), t).toThrow('pharmacom.json');
      const k = { ...STANDAARD_PROFIEL, parameters: { ...p, toetsen: { ...p.toetsen, opslaan: t } } };
      expect(() => leesProfiel(JSON.stringify(k)), t).toThrow('pharmacom.json');
    }
    expect(TOETS.test('{F9}')).toBe(false);
  });
});
