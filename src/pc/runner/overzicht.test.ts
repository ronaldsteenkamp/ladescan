import { describe, expect, it } from 'vitest';
import { compleet, gemaaktOp, haalOverzicht, leesLijst, type Bestand, type Ophalen } from './overzicht';
import { NepNieuw, NepPharmacom, type NepLijstRegel } from './nep';
import { STANDAARD_PROFIEL, TOETS, TOETS_NIEUW } from './profiel';

const PROFIEL = { ...STANDAARD_PROFIEL, uiterlijk: 1000 };
const NU = new Date(2026, 11, 28, 9, 28, 50).getTime();
/** naam zoals Pharmacom die maakt: dag 362 van 2026, en 100000000 min de tijd */
const naam = (u: number, m: number, s: number) => `LOG02026362${1e8 - (u * 1e6 + m * 1e4 + s * 100)}001`;
const bestand = (n: string, slot = '\r\n \r\n\f'): Bestand => ({ naam: n, inhoud: new TextEncoder().encode(`VERZONNEN RAPPORT${slot}`) });
const lijst = (l: string, n: string, printer = 'SP08', datum = '28122026', b?: Bestand): NepLijstRegel => ({
  lijst: l,
  naam: n,
  printer,
  datum,
  bestand: b,
});
const overzicht = (b: Bestand, datum?: string) => lijst('LOG020', 'Inventarisatie-overzicht', 'FILE', datum, b);

/** Ervoor staan `ervoor` andere lijsten van vandaag, erna een overzicht van gisteren. */
function opzet({ ervoor = 14, oud = [] as NepLijstRegel[], nieuwe = bestand(naam(9, 28, 49)) } = {}) {
  const nep = new NepPharmacom([]);
  const nieuw = new NepNieuw();
  const voor = Array.from({ length: ervoor }, (_, n) => lijst('LOG001', `Proeflijst ${n}`));
  const na = [lijst('LOG045', 'Andere lijst'), overzicht(bestand('LOG0202636190000000001'), '27122026')];
  nieuw.regels = [...voor, ...oud, ...na];
  nep.maakOverzicht = () => (nieuw.regels = [...voor, overzicht(nieuwe), ...oud, ...na]);
  nep.sessie = 'hoofd';
  const haal = (r: Partial<Ophalen> = {}) =>
    haalOverzicht({ profiel: PROFIEL, machine: nep, nieuw, verzoek: () => undefined, nu: () => NU, ...r });
  return { nep, nieuw, haal, nieuwe };
}

describe('bestandsnaam en inhoud', () => {
  it('leest uit de naam wanneer het overzicht is gemaakt', () => {
    expect(gemaaktOp('LOG0202636290715034001')).toBe(new Date(2026, 11, 28, 9, 28, 49).getTime());
    for (const n of ['BES0132635585905352001', 'LOG123', 'LOG0202636200000000001', 'LOG0202636212345678001'])
      expect(gemaaktOp(n)).toBeUndefined();
  });
  it('een rapport zonder paginascheiding aan het eind is niet compleet', () => {
    expect(compleet(bestand('x').inhoud)).toBe(true);
    expect(compleet(bestand('x', '\f').inhoud)).toBe(true);
    expect(compleet(bestand('x', '\f\r\nLK   T0001').inhoud)).toBe(false);
    expect(compleet(new Uint8Array())).toBe(false);
  });
  it('de lijst met toegestane toetsen is klein, en verwijderen kan niet', () => {
    for (const t of ['V', 'W', '{ESC}', 'DJ', 'd']) expect(TOETS_NIEUW.test(t)).toBe(false);
    expect(TOETS.test('{DOWN}')).toBe(false);
  });
});

describe('overzicht ophalen', () => {
  it('maakt het, zoekt de goede regel op en downloadt die; Pharmacom Classic staat daarna op het hoofdmenu', async () => {
    const t = opzet();
    expect(await t.haal()).toEqual({ ...t.nieuwe, tekst: undefined });
    expect(t.nep.toetsen.join(' ')).toBe(`8 B 3 ${'{ENTER} '.repeat(12)}J {F8} {F8}`);
    expect(t.nieuw.toetsen).toEqual(['{ENTER}', ...Array(14).fill('{DOWN}'), 'D', 'J', '{F8}']);
    expect([t.nep.sessie, t.nieuw.stand]).toEqual(['hoofd', 'dicht']);
  });
  it('bladert verder als het op de volgende bladzijde staat', async () => {
    const t = opzet({ ervoor: 18 });
    expect((await t.haal()).naam).toBe(t.nieuwe.naam);
    expect(t.nieuw.toetsen).toEqual(['{ENTER}', '{F1}', ...Array(5).fill('{DOWN}'), 'D', 'J', '{F8}']);
  });
  it('neemt het nieuwste als er vandaag al een was', async () => {
    const t = opzet({ oud: [overzicht(bestand(naam(8, 0, 0)))] });
    expect((await t.haal()).naam).toBe(t.nieuwe.naam);
  });
  it('stond het zoekscherm open, dan staat dat daarna weer klaar voor de autorunner', async () => {
    const t = opzet();
    t.nep.sessie = undefined;
    await t.haal();
    expect([t.nep.sessie, t.nep.soort]).toEqual([undefined, 'zoeken']);
  });
  it('dicht: inloggen, ophalen en weer afsluiten', async () => {
    const t = opzet();
    Object.assign(t.nep, { dicht: true, sessie: undefined });
    await t.haal();
    expect([t.nep.ingelogd, t.nep.dicht]).toEqual([1, true]);
  });
  it('staat het er nog niet, dan kijkt hij later nog eens', async () => {
    const t = opzet();
    const nog = t.nieuw.regels;
    t.nep.maakOverzicht = () => {};
    t.nieuw.bijOpen = (n) => void (n.geopend === 3 && (n.regels = [overzicht(t.nieuwe), ...nog]));
    expect((await t.haal()).naam).toBe(t.nieuwe.naam);
    expect(t.nieuw.geopend).toBe(3);
  });
});

describe('nooit een verkeerd overzicht', () => {
  it('het is van eerder vandaag', async () => {
    const t = opzet({ nieuwe: bestand(naam(8, 0, 0)) });
    await expect(t.haal()).rejects.toThrow('kwam niet in de lijst');
    expect(t.nieuw.geopend).toBe(6);
  });
  it('het is nog niet compleet', async () => {
    await expect(opzet({ nieuwe: bestand(naam(9, 28, 49), '\r\nLK  T0001') }).haal()).rejects.toThrow('kwam niet in de lijst');
  });
  it('alleen een van gisteren: niet downloaden', async () => {
    const t = opzet();
    t.nep.maakOverzicht = () => {};
    await expect(t.haal()).rejects.toThrow('kwam niet in de lijst');
    expect(t.nieuw.toetsen).not.toContain('D');
  });
  it('het bestand komt niet aan', async () => {
    const t = opzet();
    t.nieuw.bestand = async () => undefined;
    await expect(t.haal()).rejects.toThrow('staat niet in C:\\PPCOMM');
  });
});

describe('stoppen bij twijfel', () => {
  it('andere instelling dan verwacht: geen J', async () => {
    const t = opzet();
    const lees = t.nep.scherm.bind(t.nep);
    t.nep.scherm = async () => (await lees()).map((x) => (x.startsWith('Alleen voorraad afdrukken') ? x.replace(' N ', ' J ') : x));
    await expect(t.haal()).rejects.toThrow('Onverwacht scherm');
    expect(t.nep.toetsen).not.toContain('J');
  });
  it('onbekend scherm in Pharmacom Classic: helemaal niets intoetsen', async () => {
    const t = opzet();
    t.nep.melding = 'Iets anders';
    t.nep.scherm = async () => Array(24).fill('Iets anders');
    await expect(t.haal()).rejects.toThrow('zet Pharmacom Classic op het hoofdmenu');
    expect(t.nep.toetsen).toEqual([]);
  });
  it('Pharmacom Nieuw vergrendeld: de melding komt door', async () => {
    const t = opzet();
    t.nieuw.fout = new Error('Pharmacom Nieuw is vergrendeld');
    await expect(t.haal()).rejects.toThrow('vergrendeld');
    expect(t.nieuw.toetsen).toEqual([]);
  });
  it('een andere vraag dan downloaden: geen J', async () => {
    const t = opzet();
    const lees = t.nieuw.scherm.bind(t.nieuw);
    t.nieuw.scherm = async () => (await lees()).map((x) => x.replace('Downloaden van bestand', 'Verwijderen van bestand'));
    await expect(t.haal()).rejects.toThrow('de vraag Downloaden');
    expect(t.nieuw.toetsen).not.toContain('J');
  });
  it('de knop Stop', async () => {
    const t = opzet();
    let n = 0;
    await expect(t.haal({ verzoek: () => (++n > 30 ? 'stop' : undefined) })).rejects.toThrow('knop Stop');
  });
  it('een andere datum in de lijst telt niet als vandaag', () => {
    const r = [`${'Pharmacom CE'.padEnd(62)}28-12-2026`, ' 1> 27122026 LOG020 Inventarisatie-overzicht     FILE'];
    expect(leesLijst(r).regels).toMatchObject([{ vandaag: false, overzicht: true, gekozen: true }]);
  });
});

describe('na een fout netjes achterlaten', () => {
  it('Nieuw doet niets: het venster gaat dicht, en Classic sluit als Ladescan het startte', async () => {
    const t = opzet();
    Object.assign(t.nep, { dicht: true, sessie: undefined });
    const lees = t.nieuw.scherm.bind(t.nieuw);
    t.nieuw.scherm = async () => (await lees()).map((x) => x.replace('LOG020', 'LOG0??'));
    await expect(t.haal()).rejects.toThrow('kwam niet in de lijst');
    expect([t.nep.dicht, t.nieuw.stand]).toEqual([true, 'dicht']);
  });
  it('de knop Stop tijdens het downloaden sluit ook alles', async () => {
    const t = opzet();
    Object.assign(t.nep, { dicht: true, sessie: undefined });
    let stop = false;
    t.nieuw.bijOpen = () => void (stop = true);
    await expect(t.haal({ verzoek: () => (stop ? 'stop' : undefined) })).rejects.toThrow('knop Stop');
    expect([t.nep.dicht, t.nieuw.stand]).toEqual([true, 'dicht']);
  });
  it('onleesbaar venster: geen toets, wel zeggen dat het nog openstaat', async () => {
    const t = opzet();
    Object.assign(t.nep, { dicht: true, sessie: undefined });
    t.nieuw.scherm = async () => [];
    await expect(t.haal()).rejects.toThrow('niet te lezen. Sluit de Print- en filemanager in Pharmacom Nieuw met F8.');
    expect([t.nep.dicht, t.nieuw.toetsen]).toEqual([true, []]);
  });
});
