import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb, resetDbForTests } from '../lib/db';
import { bewaarInventarisatie } from '../lib/inventarisatie';
import type { InventarisRegel } from '../lib/types';
import type { Wens } from '../lib/wensen';
import {
  alleWensRecords,
  bewaakWensen,
  bewaarParameterLog,
  bewaarParameterOpdracht,
  alleOpdrachten,
  heelLogboek,
  laatsteParameterRonde,
  maakWensenVrij,
  probeerWensOpnieuw,
  wensNogGoed,
  bewaarWensPc,
  keurWensenGoed,
  meldZelfIngesteld,
  neemWensenOver,
  trekWensInPc,
  wijsWensAf,
  zetWensTerug,
} from './opslag';
import type { ParameterLog, ParameterOpdracht } from './runner/parameters';
import {
  andereMerken,
  bewaak,
  instellingTekst,
  isWensGoedTeKeuren,
  pasLogToe,
  vergelijkInstelling,
  wensRegels,
  wensVinger,
  zelfIngesteld,
  zoekInOverzicht,
  type WensGegevens,
  type WensRecord,
} from './wens';

const art = (intnr: string, naam: string, meer: Partial<InventarisRegel> = {}): InventarisRegel => ({
  lokatie: 'LK',
  intnr,
  naam,
  vol: 1,
  los: 0,
  opRecept: 0,
  minVoorraad: 1,
  bestelwijze: 'H',
  bestelhoeveelheid: 2,
  ...meer,
});
const NU = new Date(2026, 11, 28, 12).getTime();
const UUR = 3_600_000;
const g: WensGegevens = {
  inventaris: [art('T0001', 'TESTAMOL TABLET 500MG'), art('T0002', 'VEELOL TABLET 20MG')],
  assortiment: [
    { zi: '90000011', intnr: 'T0001', naam: 'Testamol' },
    { zi: '90000021', intnr: 'T0002', naam: 'Veelol' },
  ],
  producten: [],
  opiaten: new Set(),
  nu: NU,
};
const wens = (meer: Partial<Wens> = {}): Wens => ({
  id: 'w1',
  zi: '90000011',
  minimum: 2,
  wijze: 'A',
  hoeveelheid: 5,
  gemaakt: NU - UUR,
  gewijzigd: NU - UUR,
  ...meer,
});
const rec = (meer: Partial<WensRecord> = {}, w: Partial<Wens> = {}): WensRecord => ({ id: w.id ?? 'w1', wens: wens(w), ...meer });
const een = (r: WensRecord, meer: Partial<WensGegevens> = {}) => wensRegels([r], { ...g, ...meer })[0];
const goedgekeurd = (r: WensRecord): WensRecord => ({ ...r, goedkeuring: { op: NU, vinger: wensVinger(r.wens, 'T0001') } });

describe('status', () => {
  it('nieuw: artikel via het ZI-nummer, met de huidige waarden', () => {
    const r = een(rec());
    expect(r).toMatchObject({
      status: 'nieuw',
      intnr: 'T0001',
      naam: 'TESTAMOL TABLET 500MG',
      huidig: { minimum: 1, wijze: 'H', hoeveelheid: 2 },
    });
    expect(isWensGoedTeKeuren(r)).toBe(true);
  });
  it('goedkeuren kan pas als alle waarden bekend zijn', () => {
    const r = een(rec({}, { hoeveelheid: undefined }));
    expect([r.status, isWensGoedTeKeuren(r)]).toEqual(['nieuw', false]);
    expect(een(goedgekeurd(rec({}, { hoeveelheid: undefined }))).status).toBe('nieuw');
  });
  it('elke wijziging laat de goedkeuring vervallen, ook als de waarden weer hetzelfde worden', () => {
    const r = goedgekeurd(rec());
    expect(een(r)).toMatchObject({ status: 'goedgekeurd', goedkeuringVervallen: false });
    expect(een({ ...r, wens: { ...r.wens, minimum: 3 } }).status).toBe('nieuw');
    expect(een({ ...r, wens: { ...r.wens, gewijzigd: NU } })).toMatchObject({ status: 'nieuw', goedkeuringVervallen: true });
    // het nummer hoort nu bij een ander artikel
    expect(een(r, { assortiment: [{ zi: '90000011', intnr: 'T0009', naam: 'Testamol' }] }).status).toBe('nieuw');
  });
  it('niet zeker welk artikel: handmatig, ook als hij was goedgekeurd', () => {
    expect(een(rec(), { assortiment: [] })).toMatchObject({ status: 'handmatig', redenen: ['er is nog geen assortiment ingelezen'] });
    expect(een(rec({}, { zi: '99999999' })).redenen).toEqual(['geen intern nummer gevonden in het assortiment']);
    const tegenstrijdig = een(rec({}, { intnr: 'T0002' }));
    expect(tegenstrijdig.status).toBe('handmatig');
    expect(tegenstrijdig.intnr).toBeUndefined();
  });
  it('twee wensen voor één artikel: allebei handmatig, tot er een is afgewezen', () => {
    const producten = [{ gtin: '08712345000011', naam: 'Testamol', zi: '90000011', onbekend: false }];
    const a = goedgekeurd(rec());
    const b = rec({}, { id: 'w2', zi: undefined, gtin: '08712345000011' });
    expect(wensRegels([a, b], { ...g, producten }).map((r) => r.status)).toEqual(['handmatig', 'handmatig']);
    b.afgewezen = { op: NU, gewijzigd: b.wens.gewijzigd };
    expect(wensRegels([a, b], { ...g, producten }).map((r) => r.status)).toEqual(['goedgekeurd', 'afgewezen']);
  });
  it('misschien opgeslagen: handmatig, nooit weer goedgekeurd', () => {
    expect(een(goedgekeurd(rec({ onzeker: { op: NU } })))).toMatchObject({ status: 'handmatig' });
  });
  it('in opdracht, opiaat en ingetrokken', () => {
    expect(een(goedgekeurd(rec({ opdracht: 'x' }))).status).toBe('in_opdracht');
    expect(een(rec(), { opiaten: new Set(['T0001']) }).opiaat).toBe(true);
    expect(wensRegels([rec({}, { ingetrokken: NU })], g)).toEqual([]);
  });
  it('spreken lokaties elkaar tegen, dan is de huidige stand niet bekend', () => {
    const inventaris = [...g.inventaris, art('T0001', 'TESTAMOL', { lokatie: 'KK', minVoorraad: 9 })];
    expect(een(rec(), { inventaris }).huidig).toBeUndefined();
  });
  it('na een half jaar: nog steeds gewenst? Tot iemand dat bevestigt', () => {
    const w = { gewijzigd: new Date(2026, 5, 28, 12).getTime() };
    expect(een(rec({}, { ...w, gewijzigd: w.gewijzigd + 1 })).oud).toBe(false);
    expect(een(rec({}, w)).oud).toBe(true);
    expect(een(rec({ nogGewenst: NU - UUR }, w)).oud).toBe(false);
  });
});

describe('vergelijken met Pharmacom', () => {
  const doel = { minimum: 2, wijze: 'A', hoeveelheid: 5 } as const;
  it('alleen "gelijk" als alles bekend is en klopt', () => {
    expect(vergelijkInstelling({ minimum: 2, wijze: 'A', hoeveelheid: 5 }, doel)).toBe('gelijk');
    expect(vergelijkInstelling({ minimum: 2, wijze: 'H', hoeveelheid: 5 }, doel)).toBe('anders');
    expect(vergelijkInstelling({ minimum: 2, wijze: 'A' }, doel)).toBe('onbekend');
    expect(vergelijkInstelling({ minimum: 1 }, doel)).toBe('anders');
    expect(vergelijkInstelling(undefined, doel)).toBe('onbekend');
  });
  it('tekst', () => {
    expect(instellingTekst({ minimum: 1, wijze: 'H', hoeveelheid: 2 })).toBe('minimum 1, vaste hoeveelheid 2');
    expect(instellingTekst({ minimum: 0, wijze: 'X' })).toBe('minimum 0, bestelwijze X');
  });

  const goed = [art('T0001', 'x', { minVoorraad: 2, bestelwijze: 'A', bestelhoeveelheid: 5 })];
  const mis = [art('T0001', 'x', { minVoorraad: 1, bestelwijze: 'A', bestelhoeveelheid: 5 })];
  const gezet = zelfIngesteld(goedgekeurd(rec()), 'T0001', { minimum: 1, wijze: 'H', hoeveelheid: 2 }, NU);

  it('ingesteld, met de oude en nieuwe waarden bij de wens', () => {
    expect(een(gezet).status).toBe('ingesteld');
    expect(gezet.ingesteld).toEqual({ op: NU, intnr: 'T0001', oud: { minimum: 1, wijze: 'H', hoeveelheid: 2 }, nieuw: doel, door: 'zelf' });
  });
  it('een overzicht van voor het instellen telt niet', () => {
    expect(bewaak(gezet, mis, NU)).toBe(gezet);
    expect(bewaak(gezet, mis, NU - UUR)).toBe(gezet);
  });
  it('overschreven, hersteld en weer overschreven: de teller loopt door', () => {
    const een1 = bewaak(gezet, mis, NU + UUR);
    expect(een1.overschreven).toEqual({ aantal: 1, op: NU + UUR, waarde: { minimum: 1, wijze: 'A', hoeveelheid: 5 }, actief: true });
    expect(een(een1).status).toBe('overschreven');
    // hetzelfde overzicht nog een keer, of een ouder: niets
    expect(bewaak(een1, mis, NU + UUR)).toBe(een1);
    expect(bewaak(een1, goed, NU + UUR / 2)).toBe(een1);
    // nog steeds anders: niet opnieuw geteld
    const twee = bewaak(een1, mis, NU + 2 * UUR);
    expect(twee.overschreven).toMatchObject({ aantal: 1, op: NU + UUR });
    const weer = zelfIngesteld(twee, 'T0001', undefined, NU + 3 * UUR);
    expect(een(weer).status).toBe('ingesteld');
    expect(bewaak(weer, mis, NU + 4 * UUR).overschreven).toMatchObject({ aantal: 2, op: NU + 4 * UUR, actief: true });
    expect(bewaak(twee, goed, NU + 3 * UUR).overschreven).toMatchObject({ aantal: 1, actief: false });
  });
  it('niet in het overzicht of niet te lezen: geen conclusie', () => {
    expect(bewaak(gezet, [], NU + UUR)).toBe(gezet);
    expect(bewaak(gezet, [{ ...goed[0], bestelhoeveelheid: undefined }], NU + UUR)).toBe(gezet);
  });
  it('wens daarna gewijzigd: opnieuw goedkeuren, en geen valse melding', () => {
    const anders = { ...gezet, wens: { ...gezet.wens, minimum: 3, gewijzigd: NU + 1 } };
    expect(een(anders).status).toBe('nieuw');
    expect(bewaak(anders, goed, NU + UUR)).toBe(anders);
  });
  it('zelf ingesteld maakt een onzekere wens weer helder', () => {
    expect(een(zelfIngesteld(rec({ onzeker: { op: NU } }), 'T0001', undefined, NU)).status).toBe('ingesteld');
  });
});

it('zoeken: alle woorden of het interne nummer, elk artikel één keer', () => {
  const l = [...g.inventaris, art('T0001', 'TESTAMOL TABLET 500MG', { lokatie: 'KK' })];
  expect(zoekInOverzicht(l, 'testamol 500').map((r) => r.intnr)).toEqual(['T0001']);
  expect(zoekInOverzicht(l, 't0002').map((r) => r.intnr)).toEqual(['T0002']);
  expect(zoekInOverzicht(l, 't')).toEqual([]);
});

it('andere merken alleen met een bekende PRK, nooit op naam', () => {
  const assortiment = [...g.assortiment, { zi: '90000012', intnr: 'T0005', naam: 'Testamol ander merk' }];
  const p = (zi: string, prk?: string) => ({ gtin: `g${zi}`, naam: 'x', zi, prk, onbekend: false });
  const r = een(rec());
  expect(andereMerken(r, { ...g, assortiment })).toEqual([]);
  expect(andereMerken(r, { ...g, assortiment, producten: [p('90000011', '777'), p('90000012')] })).toEqual([]);
  expect(andereMerken(r, { ...g, assortiment, producten: [p('90000011', '777'), p('90000012', '777')] })).toMatchObject([
    { intnr: 'T0005' },
  ]);
});

describe('opslag', () => {
  beforeEach(resetDbForTests);
  it('van binnenkomen tot overschreven', async () => {
    await neemWensenOver([wens()]);
    await keurWensenGoed(new Map([['w1', wensVinger(wens(), 'T0001')]]), NU);
    // hetzelfde bericht van de telefoon nog een keer: de goedkeuring blijft
    await neemWensenOver([wens()]);
    expect(een((await alleWensRecords())[0]).status).toBe('goedgekeurd');
    await meldZelfIngesteld('w1', 'T0001', undefined, NU);
    const lees = async (rapportDatum: string) => {
      await bewaarInventarisatie({ rapportDatum, regels: g.inventaris, lokaties: [] }, 'x');
      await bewaakWensen(NU + 24 * UUR);
      return een((await alleWensRecords())[0]).status;
    };
    expect(await lees('28-12-2026 11:59')).toBe('ingesteld');
    expect(await lees('30-12-2026 12:00')).toBe('ingesteld'); // in de toekomst
    expect(await lees('28-12-2026 13:00')).toBe('overschreven');
    // op de pc wijzigen: een oud bericht van de telefoon draait dat niet terug
    await bewaarWensPc({ zi: '90000011', intnr: 'T0001' }, { minimum: 4, wijze: 'A', hoeveelheid: 6 }, NU);
    await neemWensenOver([wens()]);
    const [r] = await alleWensRecords();
    expect(r).toMatchObject({ id: 'w1', wens: { minimum: 4, intnr: 'T0001' }, overschreven: { aantal: 1 } });
    await wijsWensAf('w1', r.wens.gewijzigd);
    expect(een((await alleWensRecords())[0]).status).toBe('afgewezen');
    await zetWensTerug('w1');
    expect(een((await alleWensRecords())[0]).status).toBe('nieuw');
    await trekWensInPc('w1');
    await neemWensenOver([wens()]);
    expect(wensRegels(await alleWensRecords(), g)).toEqual([]);
    expect(await (await getDb()).count('inventarisatie')).toBe(2);
  });
  it('een foute wens verandert niets', async () => {
    await expect(bewaarWensPc({ intnr: 'T0002' }, { minimum: 5, wijze: 'A', hoeveelheid: 1 })).rejects.toThrow('Aanvullen tot');
    expect((await alleWensRecords()).filter((r) => r.wens.intnr === 'T0002' && !r.wens.ingetrokken)).toEqual([]);
  });
});

describe('wat de autorunner deed', () => {
  const nr = { internNummer: 'T0001' };
  const A = (minimum: number, hoeveelheid: number) => ({ minimum, wijze: 'A' as const, hoeveelheid });
  const H12 = { minimum: 1, wijze: 'H' as const, hoeveelheid: 2 };
  const log = (l: Partial<ParameterLog>): ParameterLog => ({ op: NU, opdracht: 'W', ronde: 'r', modus: 'instellen', soort: 'regel', ...l });
  const bezig = goedgekeurd(rec({ opdracht: 'W' }));
  const opgeslagen = pasLogToe(bezig, log({ soort: 'opslaan', oud: H12, nieuw: A(2, 5) }), nr);

  it('in opdracht, ingesteld met oude en nieuwe waarden', () => {
    expect(een(bezig).status).toBe('in_opdracht');
    expect(een(opgeslagen).status).toBe('in_opdracht');
    const r = pasLogToe(opgeslagen, log({ uitslag: 'ingesteld', oud: H12, nieuw: A(2, 5), op: NU + 1 }), nr);
    expect(r.ingesteld).toEqual({ op: NU + 1, intnr: 'T0001', oud: H12, nieuw: A(2, 5), door: 'autorunner' });
    expect(een(r)).toMatchObject({ status: 'ingesteld', huidig: A(2, 5), huidigGelezen: NU + 1 });
    // een nieuwer overzicht gaat voor
    expect(een(r, { overzichtTijd: NU + 2 })).toMatchObject({ huidig: H12, huidigGelezen: undefined });
  });
  it('afgebroken na opslaan: onzeker, tot alleen controleren het verheldert', () => {
    const { opdracht: _, ...onzeker } = opgeslagen;
    expect(een(onzeker)).toMatchObject({ status: 'handmatig', redenen: [expect.stringContaining('niet zeker')] });
    const lees = (oud: ReturnType<typeof A> | typeof H12) =>
      pasLogToe(onzeker, log({ modus: 'controleren', uitslag: 'gelezen', oud, op: NU + 5 }), nr);
    expect(een(lees(A(2, 5)))).toMatchObject({ status: 'ingesteld' });
    expect(lees(A(2, 5)).ingesteld).toMatchObject({ oud: H12, door: 'autorunner' });
    expect(een(lees(H12)).status).toBe('goedgekeurd');
  });
  it('controleren verandert een gewone wens niet, en ziet dat hij is overschreven', () => {
    const gelezen = log({ modus: 'controleren', uitslag: 'gelezen', oud: H12 });
    expect(een(pasLogToe(rec(), gelezen, nr)).status).toBe('nieuw');
    expect(een(pasLogToe(goedgekeurd(rec()), gelezen, nr)).status).toBe('goedgekeurd');
    const klaar = zelfIngesteld(goedgekeurd(rec()), 'T0001', undefined, NU - 1);
    const over = pasLogToe(klaar, gelezen, nr);
    expect(een(over)).toMatchObject({ status: 'overschreven', goedgekeurd: true });
    // opnieuw instellen houdt de teller vast
    const weer = pasLogToe(over, log({ uitslag: 'ingesteld', oud: H12, nieuw: A(2, 5), op: NU + 1 }), nr);
    expect(een(weer).status).toBe('ingesteld');
    expect(weer.overschreven).toMatchObject({ aantal: 1, actief: false });
  });
  it('stond al goed, kon niet, of overgeslagen', () => {
    expect(een(pasLogToe(bezig, log({ uitslag: 'al_goed', oud: A(2, 5) }), nr))).toMatchObject({ status: 'ingesteld' });
    expect(een(pasLogToe(bezig, log({ uitslag: 'overgeslagen' }), nr)).status).toBe('goedgekeurd');
    const mis = pasLogToe(bezig, log({ uitslag: 'handmatig', tekst: 'Naam is anders.' }), nr);
    expect(een(mis)).toMatchObject({ status: 'handmatig', redenen: ['Naam is anders'] });
    expect(een({ ...mis, wens: { ...mis.wens, gewijzigd: NU } }).status).toBe('nieuw');
  });

  it('opslag: eigen soort opdracht, los van de voorraad, en vrij na afloop', async () => {
    // de database van de pc is hierboven al gebruikt
    const w = wens({ id: 'w7', zi: '90000077' });
    const lees = async () => (await alleWensRecords()).find((r) => r.id === 'w7')!;
    await neemWensenOver([w]);
    const regel = { regelnummer: 'W-1', wens: 'w7', internNummer: 'T0001', naam: 'x', doel: A(2, 5) };
    const o: ParameterOpdracht = { soort: 'parameters', nummer: 'W', gemaakt: NU, modus: 'instellen', regels: [regel] };
    await expect(bewaarParameterOpdracht(o)).rejects.toThrow('net veranderd'); // nog niet goedgekeurd
    await keurWensenGoed(new Map([['w7', wensVinger(w, 'T0001')]]));
    await bewaarParameterOpdracht(o);
    expect(await wensNogGoed(regel)).toBe(true);
    expect((await lees()).opdracht).toBe('W');
    await bewaarParameterLog(log({ soort: 'opslaan', regelnummer: 'W-1', oud: H12, nieuw: A(2, 5) }), regel);
    await maakWensenVrij();
    const r = await lees();
    expect([r.opdracht, r.onzeker]).toEqual([undefined, { op: NU, oud: H12 }]);
    // onzeker: nooit vanzelf nog een keer
    await expect(bewaarParameterOpdracht({ ...o, nummer: 'W2' })).rejects.toThrow('net veranderd');
    expect([await alleOpdrachten(), await heelLogboek()]).toEqual([[], []]);
    expect(await laatsteParameterRonde()).toMatchObject({ opdracht: { nummer: 'W' }, log: [{ soort: 'opslaan' }] });
    await bewaarParameterLog(log({ uitslag: 'handmatig', tekst: 'Naam is anders.' }), regel);
    await probeerWensOpnieuw('w7');
    expect((await lees()).mislukt).toBeUndefined();
    await trekWensInPc('w7');
    expect(await wensNogGoed(regel)).toBe(false);
  });
});
