import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDbForTests } from './db';
import { nieuweTelling, nieuwVak, vakken } from './counting';
import {
  alleKasten,
  bereikUitIndeling,
  geteldeLades,
  getLade,
  hernoemKast,
  ladenVan,
  ladePlekken,
  ladeStand,
  maakKast,
  scanVakkenVan,
  voorstelIndeling,
  verwijderKast,
  vrijeLetter,
  wijzigRaster,
  type DoosProduct,
  type LadeStand,
  artikelNaam,
} from './kast';
import type { Doos, Lade } from './types';

beforeEach(resetDbForTests);

const termijn = { waarde: 3, eenheid: 'maanden' as const };
const nu = new Date('2026-12-18T12:00:00');
let n = 0;
const doos = (gtin: string, extra: Partial<Doos> = {}): Doos => ({
  id: `d${++n}`,
  tellingId: 't',
  vakId: 'v',
  soort: 'gs1',
  gtin,
  status: 'vol',
  telStatus: 'niet_nodig',
  gescand: n,
  ...extra,
});
const PRODUCTEN: Record<string, DoosProduct> = {
  g1: { gtin: 'g1', naam: 'OMEPRAZOL SANDOZ CAPSULE MSR 20MG', zi: 'z1' },
  g2: { gtin: 'g2', naam: 'OMEPRAZOL TEVA CAPSULE MSR 20MG', zi: 'z2' },
  g3: { gtin: 'g3', naam: 'MELOXICAM AUROBINDO TABLET 15MG', zi: 'z3' },
  g4: { gtin: 'g4', naam: 'OMEPRAZOL SANDOZ CAPSULE MSR 20MG', zi: 'z1' },
};
const productVan = (d: Doos) => (d.gtin ? PRODUCTEN[d.gtin] : undefined);

describe('nummering', () => {
  it('letter per kolom, cijfers van boven naar beneden', () => {
    const p = ladePlekken(2, 3, 'letter', 'A');
    expect(p.map((x) => x.nummer)).toEqual(['A-01', 'B-01', 'C-01', 'A-02', 'B-02', 'C-02']);
    expect(ladePlekken(1, 3, 'letter', 'Y').map((x) => x.nummer)).toEqual(['Y-01', 'Z-01', 'AA-01']);
  });
  it('rij voor rij', () => {
    const p = ladePlekken(2, 3, 'rij', 'A');
    expect(p.map((x) => x.nummer)).toEqual(['A-01', 'A-02', 'A-03', 'A-04', 'A-05', 'A-06']);
  });
  it('kolom voor kolom', () => {
    const p = ladePlekken(2, 3, 'kolom', 'A');
    expect(p.map((x) => x.nummer)).toEqual(['A-01', 'A-03', 'A-05', 'A-02', 'A-04', 'A-06']);
  });
  it('1×1 en 12×8', () => {
    expect(ladePlekken(1, 1, 'rij', 'B')).toEqual([{ nummer: 'B-01', rij: 0, kolom: 0 }]);
    expect(ladePlekken(12, 8, 'rij', 'A').at(-1)?.nummer).toBe('A-96');
  });
  it('14 hoog en 14 wijd', async () => {
    const kast = await maakKast({ rijen: 14, kolommen: 14, nummering: 'letter' });
    expect([kast.rijen, kast.kolommen]).toEqual([14, 14]);
    const p = ladePlekken(14, 14, 'letter', 'A');
    expect(p).toHaveLength(196);
    expect(p.at(-1)?.nummer).toBe('N-14');
    // meer dan 14 rijen kan niet
    expect((await maakKast({ rijen: 20, kolommen: 1, nummering: 'letter' })).rijen).toBe(14);
  });
  it('vrije letter', () => {
    expect(vrijeLetter([])).toBe('A');
    expect(vrijeLetter([{ letter: 'A', nummering: 'rij', kolommen: 4 }])).toBe('B');
    // elke kolom heeft een letter: A t/m D zijn bezet
    expect(vrijeLetter([{ letter: 'A', nummering: 'letter', kolommen: 4 }])).toBe('E');
  });
});

describe('kast in de database', () => {
  it('aanmaken en raster wijzigen behoudt indeling en hernoemt scan-vakken', async () => {
    const kast = await maakKast({ rijen: 2, kolommen: 2, nummering: 'rij' });
    expect(kast.naam).toBe('Ladekast A');
    const laden = await ladenVan(kast.id);
    expect(laden.map((l) => l.nummer)).toEqual(['A-01', 'A-02', 'A-03', 'A-04']);
    const l2 = laden[1];
    l2.kolommen[0].vakken.push({ id: 'x', volgorde: 0, middel: 'Omeprazol', sterkte: '20 mg', merk: 'Sandoz', gtins: [] });
    const { bewaarLade } = await import('./kast');
    await bewaarLade(l2);
    const t = await nieuweTelling('t');
    await nieuwVak(t.id, 'Lade A-02 – vak 1');
    await wijzigRaster(kast.id, 3, 2, 'kolom');
    const zelfde = await getLade(l2.id);
    expect(zelfde?.nummer).toBe('A-04');
    expect(zelfde?.kolommen[0].vakken).toHaveLength(1);
    expect((await ladenVan(kast.id)).length).toBe(6);
    expect((await vakken(t.id))[0].naam).toBe('Lade A-04 – vak 1');
    const k2 = await maakKast({ rijen: 1, kolommen: 1, nummering: 'rij' });
    expect(k2.letter).toBe('B');
  });
});

describe('ladestand', () => {
  const lade = (): Lade => ({
    id: 'l',
    kastId: 'k',
    nummer: 'A-14',
    bereik: '',
    rij: 0,
    kolom: 0,
    kolommen: [
      { vakken: [{ id: 'v1', volgorde: 0, middel: 'Omeprazol', sterkte: '20 mg', merk: 'Sandoz', gtins: ['g1'], zi: 'z1' }] },
      { vakken: [{ id: 'v2', volgorde: 0, middel: 'Omeprazol', sterkte: '20 mg', merk: 'Teva', gtins: [] }] },
    ],
  });
  it('niet geteld zonder scan-vakken', () => {
    expect(ladeStand(lade(), [], productVan, termijn, nu).status).toBe('nietGeteld');
  });
  it('pas geteld als beide kolommen geteld zijn', () => {
    const inKolom = (gtin: string, kolom: 0 | 1, extra: Partial<Doos> = {}) =>
      doos(gtin, { plek: { foto: 1, schotvak: 1, kolom, x: 25, y: 0, film: 1 }, ...extra });
    const met = (dozen: Doos[], extra: Partial<Lade> = {}) => ladeStand({ ...lade(), ...extra }, dozen, productVan, termijn, nu, 't');
    expect(met([inKolom('g1', 0)])).toMatchObject({ status: 'half', helften: [true, false], leeg: [false, false] });
    expect(met([inKolom('g1', 0), inKolom('g2', 1)])).toMatchObject({ status: 'geteld', helften: [true, true] });
    // de plek telt, niet het vak: g1 heeft een vak in de linkerkolom
    expect(met([inKolom('g1', 1)]).helften).toEqual([false, true]);
    // leeg aangemerkt in deze telling; in een vorige telling zegt niets
    const leeg = met([inKolom('g1', 0)], { geteldIn: [null, 't'] });
    expect(leeg).toMatchObject({ status: 'geteld', leeg: [false, true] });
    expect(leeg.kolommen[1][0].leeg).toBe(true);
    expect(met([inKolom('g1', 0)], { geteldIn: [null, 'vorige'] }).status).toBe('half');
    expect(met([], { geteldIn: ['t', 't'] })).toMatchObject({ status: 'geteld', leeg: [true, true] });
    // een vervallen doosje blijft opvallen, ook als de lade half geteld is
    expect(met([inKolom('g1', 0, { expiry: '2025-01-31' })])).toMatchObject({ status: 'thtVerlopen', helften: [true, false] });
    // een telling van vroeger, met een foto van de hele lade
    expect(met([doos('g1')]).status).toBe('geteld');
  });
  it('telt vol en aangebroken per vak, koppelt op GTIN, ZI en naam', () => {
    const s = ladeStand(
      lade(),
      [doos('g1'), doos('g4'), doos('g1', { status: 'aangebroken', aantal: 12 }), doos('g2'), doos('g3', { expiry: '2027-01-31' })],
      productVan,
      termijn,
      nu,
    );
    expect(s.kolommen[0][0].vol).toBe(2);
    expect(s.kolommen[0][0].aangebroken).toEqual([{ doosId: expect.any(String), geschatAantal: 12 }]);
    expect(s.kolommen[1][0].vol).toBe(1);
    expect(s.voorstellen).toHaveLength(1);
    expect(s.voorstellen[0].delen.middel).toBe('Meloxicam');
    expect(s.status).toBe('thtBinnenkort');
  });
  it('THT binnen de termijn in een vak', () => {
    const s = ladeStand(lade(), [doos('g1', { expiry: '2027-02-28' }), doos('g1', { expiry: '2029-01-01' })], productVan, termijn, nu);
    expect(s.kolommen[0][0].tht).toBe('2027-02-28');
    expect(s.kolommen[0][0].thtWaarschuwing).toBe(true);
    expect(s.kolommen[0][0].thtNiveau).toBe('binnenkort');
    expect(s.status).toBe('thtBinnenkort');
  });
  it('THT binnen de termijn zonder vakindeling (eerste scan): waarschuwing bij het voorstel', () => {
    const leeg: Lade = { ...lade(), kolommen: [{ vakken: [] }, { vakken: [] }] };
    const s = ladeStand(
      leeg,
      [doos('g1', { expiry: '2029-01-01' }), doos('g1', { expiry: '2025-01-31' }), doos('g3', { expiry: '2029-01-01' })],
      productVan,
      termijn,
      nu,
    );
    expect(s.voorstellen.map((v) => [v.tht, v.thtNiveau])).toEqual([
      ['2025-01-31', 'verlopen'],
      ['2029-01-01', undefined],
    ]);
    expect(s.status).toBe('thtVerlopen');
  });
  it('een verlopen doosje weegt zwaarder dan een dat binnen de termijn valt', () => {
    const s = ladeStand(
      lade(),
      [doos('g1', { expiry: '2027-02-28' }), doos('g3', { expiry: '2025-01-31' }), doos('g1', { expiry: '2029-01-01' })],
      productVan,
      termijn,
      nu,
    );
    expect(s.kolommen[0][0].thtNiveau).toBe('binnenkort');
    expect(s.voorstellen[0].thtNiveau).toBe('verlopen');
    expect(s.status).toBe('thtVerlopen');
  });
  it('geteld zonder waarschuwing', () => {
    expect(ladeStand(lade(), [doos('g1', { expiry: '2029-01-01' })], productVan, termijn, nu).status).toBe('geteld');
  });
});

describe('voorstel en bereik', () => {
  it('groepeert per merk, alfabetisch, over 2 kolommen', () => {
    const k = voorstelIndeling([doos('g3'), doos('g2'), doos('g1'), doos('g4')], productVan);
    const namen = [...k[0].vakken, ...k[1].vakken].map((v) => `${v.middel} ${v.merk}`);
    expect(namen).toEqual(['Meloxicam Aurobindo', 'Omeprazol Sandoz', 'Omeprazol Teva']);
    expect(k[0].vakken).toHaveLength(2);
    expect(k[0].vakken[1].gtins).toEqual(['g1', 'g4']);
    const l = { kolommen: k } as Lade;
    expect(bereikUitIndeling(l)).toBe('Mel–Ome');
  });
  it('scan-vakken van een lade', () => {
    const v = (naam: string) => ({ id: naam, tellingId: 't', naam, volgorde: 0, gemaakt: 0 });
    expect(scanVakkenVan([v('Lade A-14 – vak 1'), v('Lade A-1 – vak 1'), v('Lade A-14 – vak 2')], 'A-14')).toHaveLength(2);
  });
});

describe('levothyroxine: één vak per sterkte', () => {
  const levo = (g: string): DoosProduct => ({ gtin: g, naam: `Levothyroxinenatrium Teva ${g} microgram, tabletten` });
  const pv = (d: Doos) => (d.gtin ? levo(d.gtin) : undefined);
  const leeg = (kolommen: Lade['kolommen']): Lade => ({ id: 'l', kastId: 'k', nummer: 'A-01', bereik: '', rij: 0, kolom: 0, kolommen });

  it('voorstel: elke sterkte een eigen vak, oplopend', () => {
    const k = voorstelIndeling([doos('100'), doos('25'), doos('50'), doos('25')], pv);
    expect([...k[0].vakken, ...k[1].vakken].map((v) => v.sterkte)).toEqual(['25 mcg', '50 mcg', '100 mcg']);
  });
  it('een eerder samengevoegd vak trekt de sterktes niet meer aan', () => {
    const oud = { id: 'v', volgorde: 0, middel: 'Levothyroxinenatrium', sterkte: '', merk: 'Teva', gtins: ['25', '50'] };
    const s = ladeStand(leeg([{ vakken: [oud] }, { vakken: [] }]), [doos('25'), doos('50')], pv, termijn, nu);
    expect(s.kolommen[0][0].dozen).toHaveLength(0);
    expect(s.voorstellen.map((v) => v.delen.sterkte)).toEqual(['25 mcg', '50 mcg']);
  });
  it('met schotjes: volgorde en kolom zoals in de lade', () => {
    const plek = (schotvak: number, kolom: 0 | 1, y: number) => ({ plek: { foto: 1, schotvak, kolom, x: kolom ? 75 : 25, y } });
    const k = voorstelIndeling([doos('25', plek(3, 1, 75)), doos('50', plek(0, 0, 25)), doos('100', plek(1, 1, 25)), doos('75')], pv);
    expect(k.map((x) => x.vakken.map((v) => v.sterkte))).toEqual([
      ['50 mcg', '75 mcg'],
      ['100 mcg', '25 mcg'],
    ]);
  });
});

describe('letter per kolom', () => {
  it('omzetten houdt tellingen gekoppeld, en een bredere kast schuift de volgende door', async () => {
    for (const k of await alleKasten()) await verwijderKast(k.id);
    const a = await maakKast({ rijen: 2, kolommen: 2, nummering: 'rij' });
    const b = await maakKast({ rijen: 1, kolommen: 1, nummering: 'letter' });
    expect([a.naam, b.naam, b.letter]).toEqual(['Ladekast A', 'Ladekast 2', 'B']);
    const t = await nieuweTelling('letters');
    await nieuwVak(t.id, 'Lade A-02 – vak 1'); // rechtsboven in kast 1
    await nieuwVak(t.id, 'Lade B-01 – vak 1'); // kast 2
    await wijzigRaster(a.id, 2, 2, 'letter');
    expect((await ladenVan(a.id)).map((l) => l.nummer)).toEqual(['A-01', 'B-01', 'A-02', 'B-02']);
    expect((await ladenVan(b.id)).map((l) => l.nummer)).toEqual(['C-01']);
    expect((await vakken(t.id)).map((v) => v.naam)).toEqual(['Lade B-01 – vak 1', 'Lade C-01 – vak 1']);
    expect((await alleKasten()).map((k) => k.naam)).toEqual(['Ladekast 1', 'Ladekast 2']);
  });
});

describe('kast verwijderen', () => {
  it('laat tellingen staan zonder ze aan een nieuwe kast met dezelfde nummers te koppelen', async () => {
    for (const k of await alleKasten()) await verwijderKast(k.id);
    const a = await maakKast({ rijen: 1, kolommen: 1, nummering: 'letter' });
    const b = await maakKast({ rijen: 1, kolommen: 1, nummering: 'letter' });
    const t = await nieuweTelling('verwijderen');
    const v = await nieuwVak(t.id, 'Lade B-01 – vak 2');
    await nieuwVak(t.id, 'Lade A-01 – vak 1');
    await nieuwVak(t.id, 'Koelkast');
    const uit = await verwijderKast(b.id);
    expect(uit).toEqual({ laden: [`${b.id}:0:0`], vakken: [v.id] });
    // de andere kast en losse vakken blijven zoals ze waren
    expect((await vakken(t.id)).map((x) => x.naam)).toEqual(['Lade B-01 (oude kast) – vak 2', 'Lade A-01 – vak 1', 'Koelkast']);
    expect((await alleKasten()).map((k) => k.id)).toEqual([a.id]);
    expect(await ladenVan(b.id)).toEqual([]);
    const c = await maakKast({ rijen: 1, kolommen: 1, nummering: 'letter' });
    expect((await ladenVan(c.id))[0].nummer).toBe('B-01');
    expect(scanVakkenVan(await vakken(t.id), 'B-01')).toEqual([]);
  });
});

describe('ladekast een eigen naam geven', () => {
  beforeEach(resetDbForTests);

  it('bewaart de naam en laat de laden met rust; leeg geeft weer de naam van de app', async () => {
    const kast = await maakKast({ rijen: 2, kolommen: 2, nummering: 'letter' });
    const laden = await ladenVan(kast.id);
    expect(await hernoemKast(kast.id, '  Balie   links ')).toEqual({ ok: true, naam: 'Balie links' });
    expect((await alleKasten())[0]).toMatchObject({ naam: 'Balie links', eigenNaam: true, letter: 'A' });
    expect(await ladenVan(kast.id)).toEqual(laden);
    expect(await hernoemKast(kast.id, ' ')).toEqual({ ok: true, naam: 'Ladekast 1' });
    expect((await alleKasten())[0].eigenNaam).toBeUndefined();
    expect(await hernoemKast(kast.id, 'x'.repeat(60))).toEqual({ ok: true, naam: 'x'.repeat(40) });
    expect(await hernoemKast('weg', 'Balie')).toMatchObject({ ok: false });
  });

  it('weigert een naam die al bestaat, maar niet de eigen naam', async () => {
    const a = await maakKast({ rijen: 1, kolommen: 1, nummering: 'letter' });
    const b = await maakKast({ rijen: 1, kolommen: 1, nummering: 'letter' });
    await hernoemKast(a.id, 'Balie');
    expect(await hernoemKast(b.id, 'balie')).toEqual({ ok: false, fout: 'Er is al een ladekast met de naam “balie”.' });
    expect((await alleKasten()).map((k) => k.naam)).toEqual(['Balie', 'Ladekast 2']);
    expect(await hernoemKast(a.id, 'BALIE')).toEqual({ ok: true, naam: 'BALIE' });
  });

  it('een ander raster verandert een zelfgekozen naam niet, ook niet als die op een app-naam lijkt', async () => {
    const a = await maakKast({ rijen: 1, kolommen: 1, nummering: 'letter' });
    const b = await maakKast({ rijen: 1, kolommen: 1, nummering: 'letter' });
    await hernoemKast(a.id, 'Ladekast 7');
    await hernoemKast(b.id, 'Achterkamer');
    await wijzigRaster(a.id, 2, 3, 'letter');
    expect((await alleKasten()).map((k) => k.naam)).toEqual(['Ladekast 7', 'Achterkamer']);
  });
});

describe('geteldeLades', () => {
  const stand = (...helften: [boolean, boolean]) => ({ helften }) as LadeStand;
  it('vier halve lades zijn twee hele', () => {
    const half = [stand(true, false), stand(false, true), stand(true, false), stand(false, true)];
    expect(geteldeLades(half)).toBe(2);
    expect(geteldeLades([...half.slice(1), stand(true, true), stand(false, false), undefined])).toBe(2.5);
  });
});

describe('artikelNaam: voluit, net als op de pc', () => {
  const p: Record<string, string> = {
    '1': 'TESTAMOL SANDOZ TABLET 500MG',
    '2': 'TESTAMOL SDZ TABL 500MG',
    '3': 'FICTIVA TEVA CAPSULE 20MG',
    '4': 'Onbekend (GTIN 4)',
  };
  const productVan = (d: { gtin?: string }) => (d.gtin && p[d.gtin] ? { naam: p[d.gtin] } : undefined);
  const delen = { middel: 'Testamol', sterkte: '500 mg', merk: 'Sandoz' };
  const naam = (dozen: string[], gtins: string[] = [], d = delen) =>
    artikelNaam({ delen: d, dozen: dozen.map((gtin) => ({ gtin })), vak: { gtins } }, productVan);
  it('uit de productlijst, de doosjes die er liggen voor wat het vak eerder leerde', () => {
    expect(naam(['1', '1'])).toEqual({ naam: 'TESTAMOL SANDOZ TABLET 500MG', merk: '' });
    expect(naam([], ['1']).naam).toBe('TESTAMOL SANDOZ TABLET 500MG');
    expect(naam(['2'], ['1', '2']).naam).toBe('TESTAMOL SDZ TABL 500MG');
    expect(naam(['1', '2']).naam).toBe('TESTAMOL SANDOZ TABLET 500MG (+1)');
  });
  it('een product dat niet bij het vak past geeft het vak geen naam', () => {
    const eigen = { naam: 'Testamol 500 mg', merk: 'Sandoz' };
    expect(naam(['3', '4'], ['9'])).toEqual(eigen);
    expect(naam([])).toEqual(eigen);
    expect(naam([], [], { middel: '', sterkte: '', merk: '' })).toEqual({ naam: 'Middel?', merk: 'Merk onbekend' });
  });
});
