import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { VakAntwoord } from './aiSchema';
import { resetAssortimentCache } from './assortiment';
import { getDb, resetDbForTests } from './db';
import {
  aiKoppelingen,
  bevestigVoorstel,
  gtinVoorstellen,
  koppelGelezen,
  koppelUitAntwoord,
  maakAiKoppelingOngedaan,
  negeerVoorstel,
  rvgPast,
  zoekArtikel,
} from './gtinkoppeling';
import { bewaarProductEdit, getProduct } from './products';
import type { AssortimentArtikel } from './types';
import { gtin14, TESTPRODUCTEN } from '../test/fixtures';

// Verzonnen artikelen (geen taxe-gegevens)
const ARTIKELEN: AssortimentArtikel[] = [
  { zi: '90000011', rvg: '99001', naam: 'TESTAMOL TABLET 500MG', verpakking: 50, eenheid: 'stuks' },
  { zi: '90000073', rvg: '99001', naam: 'TESTAMOL TABLET 500MG', verpakking: 100, eenheid: 'stuks' },
  { zi: '90000028', rvg: '99002//12345', naam: 'FICTIVASTATINE FICTIEF TABLET FILMOMHULD 20MG', verpakking: 30 },
  { zi: '90000080', rvg: '99002', naam: 'FICTIVASTATINE OUD TABLET 20MG', verpakking: 30, vervallen: '31-10-2010' },
  { zi: '90000097', rvg: 'EU/1/99/003', naam: 'VOORBEELDAZOL CAPSULE MSR 40MG', verpakking: 28 },
  { zi: '90000103', naam: 'VERZINZALF CREME 10MG/G' },
];
const ONBEKEND = gtin14('0871000000099');
const ONBEKEND2 = gtin14('0871000000098');

describe('artikel zoeken bij de opdruk', () => {
  it('RVG-nummer herkennen, ook tussen andere nummers en als EU-nummer', () => {
    expect(rvgPast('99002//12345', 'RVG 99002')).toBe(true);
    expect(rvgPast('99002//12345', '12345')).toBe(true);
    expect(rvgPast('EU/1/99/003', 'EU/1/99/003')).toBe(true);
    expect(rvgPast('99001', '9900')).toBe(false);
    expect(rvgPast(undefined, '99001')).toBe(false);
    expect(rvgPast('99001', '')).toBe(false);
  });

  it('RVG + verpakking wijzen naar één artikel: zeker', () => {
    const u = zoekArtikel({ naam: 'Testamol', rvg: '99001', verpakking: '100 tabletten' }, ARTIKELEN);
    expect(u.zeker?.zi).toBe('90000073');
    expect(u.kandidaten[0].zi).toBe('90000073');
  });

  it('RVG zonder leesbare verpakking bij meerdere verpakkingen: niet zeker, wel kandidaten', () => {
    const u = zoekArtikel({ naam: 'Testamol', rvg: '99001', verpakking: '' }, ARTIKELEN);
    expect(u.zeker).toBeUndefined();
    expect(u.kandidaten.map((a) => a.zi)).toEqual(expect.arrayContaining(['90000011', '90000073']));
  });

  it('vervallen artikelen tellen niet mee als er een actueel artikel is', () => {
    expect(zoekArtikel({ rvg: '99002', verpakking: '30 tabletten' }, ARTIKELEN).zeker?.zi).toBe('90000028');
  });

  it('alleen op naam: nooit zeker, wel kandidaten met de juiste sterkte bovenaan', () => {
    const u = zoekArtikel({ naam: 'Voorbeeldazol Fictief', sterkte: '40 mg', verpakking: '28 capsules' }, ARTIKELEN);
    expect(u.zeker).toBeUndefined();
    expect(u.kandidaten[0].zi).toBe('90000097');
  });

  it('verpakking die niet bestaat: niet zeker', () => {
    expect(zoekArtikel({ rvg: '99001', verpakking: '20 tabletten' }, ARTIKELEN).zeker).toBeUndefined();
  });

  it('niets herkenbaars: geen kandidaten', () => {
    expect(zoekArtikel({ naam: 'Xyz' }, ARTIKELEN).kandidaten).toEqual([]);
  });
});

describe('koppelen in de database', () => {
  beforeEach(async () => {
    await resetDbForTests();
    resetAssortimentCache();
    const db = await getDb();
    for (const a of ARTIKELEN) await db.put('assortiment', a);
  });

  it('eenduidig en zeker genoeg: automatisch gekoppeld, zichtbaar als AI-koppeling', async () => {
    const u = await koppelGelezen(ONBEKEND, { naam: 'Testamol 500 mg', rvg: '99001', verpakking: '100 tabletten' }, 0.9, 0.7);
    expect(u).toBe('gekoppeld');
    const p = await getProduct(ONBEKEND);
    expect(p).toMatchObject({ naam: 'TESTAMOL TABLET 500MG', zi: '90000073', rvg: '99001', verpakking: 100 });
    expect((await aiKoppelingen()).map((e) => e.gtin)).toEqual([ONBEKEND]);
    expect(await gtinVoorstellen()).toEqual([]);
  });

  it('te onzeker of niet eenduidig: voorstel; een betere lezing vervangt het, keer telt op', async () => {
    expect(await koppelGelezen(ONBEKEND, { rvg: '99001', verpakking: '100' }, 0.4, 0.7)).toBe('voorstel');
    expect(await koppelGelezen(ONBEKEND, { naam: 'Testamol', rvg: '99001' }, 0.8, 0.7)).toBe('voorstel');
    const [v] = await gtinVoorstellen();
    expect(v).toMatchObject({ gtin: ONBEKEND, keer: 2, zekerheid: 0.8, gelezen: { naam: 'Testamol' } });
    expect(v.kandidaten).toEqual(expect.arrayContaining(['90000011', '90000073']));
    expect((await getProduct(ONBEKEND)).onbekend).toBe(true);
  });

  it('GTIN met ZI-nummer of door de gebruiker aangevuld: niet aanraken', async () => {
    const bekend = TESTPRODUCTEN[0];
    await (await getDb()).put('producten', bekend);
    expect(await koppelGelezen(bekend.gtin, { rvg: '99001', verpakking: '100' }, 1, 0.7)).toBe('bekend');

    await bewaarProductEdit(ONBEKEND, { verpakking: 100 });
    // wel een aanvulling, maar zonder ZI: niet automatisch, wel een voorstel
    expect(await koppelGelezen(ONBEKEND, { rvg: '99001', verpakking: '100' }, 1, 0.7)).toBe('voorstel');
    expect((await getProduct(ONBEKEND)).zi).toBeUndefined();
  });

  it('zonder leesbare opdruk gebeurt er niets', async () => {
    expect(await koppelGelezen(ONBEKEND, { naam: ' ', rvg: '' }, 1, 0.7)).toBe('niets');
    expect(await gtinVoorstellen()).toEqual([]);
  });

  it('voorstel bevestigen en negeren', async () => {
    await koppelGelezen(ONBEKEND, { naam: 'Testamol', rvg: '99001' }, 0.8, 0.7);
    await koppelGelezen(ONBEKEND2, { naam: 'Verzinzalf' }, 0.8, 0.7);
    await bevestigVoorstel(ONBEKEND, '90000011');
    expect(await getProduct(ONBEKEND)).toMatchObject({ zi: '90000011', verpakking: 50 });
    expect(await aiKoppelingen()).toEqual([]); // bevestigd = handmatig
    await negeerVoorstel(ONBEKEND2);
    expect(await gtinVoorstellen()).toEqual([]);
    await expect(bevestigVoorstel(ONBEKEND2, '12345678')).rejects.toThrow(/niet \(meer\) in het assortiment/);
  });

  it('automatische koppeling ongedaan maken: weer een voorstel, het verkeerde artikel achteraan', async () => {
    await koppelGelezen(ONBEKEND, { naam: 'Testamol', rvg: '99001', verpakking: '100' }, 0.9, 0.7);
    await maakAiKoppelingOngedaan(ONBEKEND);
    expect((await getProduct(ONBEKEND)).onbekend).toBe(true);
    const [v] = await gtinVoorstellen();
    expect(v.kandidaten.at(-1)).toBe('90000073');
    expect(v.kandidaten[0]).not.toBe('90000073');
  });

  it('handmatig aanpassen van een AI-koppeling maakt er een gewone aanvulling van', async () => {
    await koppelGelezen(ONBEKEND, { rvg: '99001', verpakking: '100' }, 0.9, 0.7);
    await bewaarProductEdit(ONBEKEND, { verpakking: 90 });
    expect(await aiKoppelingen()).toEqual([]);
    await maakAiKoppelingOngedaan(ONBEKEND); // geen AI-koppeling meer: niets terugdraaien
    expect(await getProduct(ONBEKEND)).toMatchObject({ zi: '90000073', verpakking: 90 });
  });

  it('uit een vakantwoord: alleen nummers met opdruk, per GTIN de zekerste lezing', async () => {
    const a: VakAntwoord = {
      doosjes_met_nummer: [
        { nr: 1, elastiek: false, zekerheid: 0.9, naam: 'Testamol', rvg: '99001', verpakking: '50', product_zekerheid: 0.5 },
        { nr: 2, elastiek: false, zekerheid: 0.9, naam: 'Testamol', rvg: '99001', verpakking: '100', product_zekerheid: 0.95 },
        { nr: 3, elastiek: false, zekerheid: 0.9 },
        { nr: 4, elastiek: false, zekerheid: 0.9, naam: 'Verzinzalf', product_zekerheid: 0.9 },
      ],
      doosjes_zonder_code: [],
      lade_label: '',
      andere_ladelabels: [],
      opmerking: '',
    };
    const t = await koppelUitAntwoord(a, { 1: ONBEKEND, 2: ONBEKEND, 3: gtin14('0871000000097'), 4: ONBEKEND2 }, 0.7);
    expect(t).toEqual({ gekoppeld: 1, voorstellen: 1 });
    expect((await getProduct(ONBEKEND)).zi).toBe('90000073');
    expect((await gtinVoorstellen()).map((v) => v.gtin)).toEqual([ONBEKEND2]);
  });
});
