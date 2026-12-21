import { describe, expect, it } from 'vitest';
import { controleer } from './aiSchema';
import type { ProductInfo } from './products';
import type { Doos } from './types';
import {
  kiesTeVervangen,
  matchProduct,
  nieuweZonderCode,
  oordeelNaarStatus,
  verwerkOordeel,
  zonderDubbele,
  productSleutel,
  type ZonderCodeVondst,
} from './vakanalyse';

const doos = (p: Partial<Doos> = {}): Doos => ({
  id: 'd1',
  tellingId: 't',
  vakId: 'v',
  soort: 'gs1',
  status: 'nieuw',
  telStatus: 'niet_nodig',
  gescand: 1,
  ...p,
});
const prod = (p: Partial<ProductInfo>): ProductInfo => ({ gtin: '0', naam: '', onbekend: false, handmatig: false, ...p });

const PRODUCTEN = [
  prod({ gtin: '08712755205976', naam: 'Ferrofumaraat Auro tablet 200mg 90 tabletten', zi: '11111111', rvg: '50165', verpakking: 90 }),
  prod({ gtin: '08712755205983', naam: 'Ferrofumaraat Auro tablet 200mg 30 tabletten', zi: '22222222', rvg: '50165', verpakking: 30 }),
  prod({ gtin: '04150123456782', naam: 'Omeprazol Sandoz capsule msr 20mg 60 capsules', zi: '33333333', rvg: 'RVG 12345', verpakking: 60 }),
  prod({ gtin: '04150123456799', naam: 'Omeprazol Sandoz capsule msr 20mg 60 capsules', zi: '33333333', rvg: 'RVG 12345', verpakking: 60 }),
];

describe('elastiek-oordeel', () => {
  it('drempel bepaalt twijfel', () => {
    expect(oordeelNaarStatus({ elastiek: true, zekerheid: 0.9 }, 0.7)).toBe('aangebroken');
    expect(oordeelNaarStatus({ elastiek: false, zekerheid: 0.9 }, 0.7)).toBe('vol');
    expect(oordeelNaarStatus({ elastiek: true, zekerheid: 0.5 }, 0.7)).toBe('twijfel');
  });
  it('aangebroken komt in de tel-wachtrij', () => {
    expect(verwerkOordeel(doos(), { elastiek: true, zekerheid: 0.9 }, 0.7)).toMatchObject({ status: 'aangebroken', telStatus: 'wachtrij' });
  });
  it('hoogste zekerheid wint', () => {
    const d = doos({ status: 'aangebroken', statusZekerheid: 0.9, elastiek: true, telStatus: 'wachtrij' });
    expect(verwerkOordeel(d, { elastiek: false, zekerheid: 0.8 }, 0.7)).toBeUndefined();
    expect(verwerkOordeel(d, { elastiek: false, zekerheid: 0.95 }, 0.7)).toMatchObject({ status: 'vol', telStatus: 'niet_nodig' });
  });
  it('twijfel wordt overschreven door een zekerder oordeel', () => {
    const d = doos({ status: 'twijfel', statusZekerheid: 0.5 });
    expect(verwerkOordeel(d, { elastiek: false, zekerheid: 0.8 }, 0.7)).toMatchObject({ status: 'vol' });
  });
  it('handmatige keuze blijft staan', () => {
    expect(verwerkOordeel(doos({ handmatig: true, status: 'vol' }), { elastiek: true, zekerheid: 1 }, 0.7)).toBeUndefined();
  });
});

describe('zonder-code koppelen', () => {
  it('via RVG + verpakkingsgrootte', () => {
    expect(matchProduct({ rvg: '50165', verpakking: '90 tabletten' }, PRODUCTEN)?.gtin).toBe('08712755205976');
  });
  it('RVG zonder verpakking is dubbelzinnig', () => {
    expect(matchProduct({ rvg: 'RVG 50165' }, PRODUCTEN)).toBeUndefined();
  });
  it('meerdere GTINs met hetzelfde ZI tellen als uniek', () => {
    expect(matchProduct({ rvg: '12345' }, PRODUCTEN)?.zi).toBe('33333333');
  });
  it('via naam + sterkte + verpakking', () => {
    expect(matchProduct({ naam: 'Ferrofumaraat Auro', sterkte: '200 mg', verpakking: '30 tabletten' }, PRODUCTEN)?.gtin).toBe(
      '08712755205983',
    );
    expect(matchProduct({ naam: 'Ferrofumaraat Auro', sterkte: '100 mg' }, PRODUCTEN)).toBeUndefined();
    expect(matchProduct({ naam: '' }, PRODUCTEN)).toBeUndefined();
  });
});

describe('zonder-code ontdubbelen', () => {
  const item = {
    box: [0, 0, 10, 10],
    naam: 'X',
    sterkte: '',
    verpakking: '',
    rvg: '1',
    elastiek: false,
    zekerheid: 0.8,
    product_zekerheid: 0.8,
  };
  const v = (sleutel: string): ZonderCodeVondst => ({ item, sleutel });
  const sleutelVan = (d: Doos) => productSleutel(d);

  it('hoogste aantal per foto, niet de som', () => {
    const bestaand = [doos({ soort: 'zonder_code', gelezen: { rvg: '1' } })];
    // nieuwe foto ziet er 2 van rvg 1 → 1 erbij
    expect(nieuweZonderCode(bestaand, [v('rvg:1'), v('rvg:1')], sleutelVan)).toHaveLength(1);
    // nieuwe foto ziet er 1 → niets erbij
    expect(nieuweZonderCode(bestaand, [v('rvg:1')], sleutelVan)).toHaveLength(0);
    // ander product telt los
    expect(nieuweZonderCode(bestaand, [v('rvg:2')], sleutelVan)).toHaveLength(1);
  });
});

describe('omgedraaid doosje vervangen', () => {
  const ferro = PRODUCTEN[0];
  const open = [
    doos({ id: 'oud', soort: 'zonder_code', gelezen: { rvg: '50165' }, box: [60, 60, 20, 20], gescand: 1 }),
    doos({ id: 'nieuw', soort: 'zonder_code', gtin: ferro.gtin, box: [10, 10, 20, 20], gescand: 2 }),
    doos({ id: 'ander', soort: 'zonder_code', gelezen: { rvg: '99999' }, box: [10, 10, 20, 20], gescand: 0 }),
  ];
  it('op dezelfde plek gaat voor', () => {
    expect(kiesTeVervangen(open, ferro, { x: 15, y: 15 })?.id).toBe('nieuw');
  });
  it('anders het oudste van hetzelfde product', () => {
    expect(kiesTeVervangen(open, ferro)?.id).toBe('oud');
  });
  it('ander product: niets', () => {
    expect(kiesTeVervangen(open, PRODUCTEN[2])).toBeUndefined();
  });
});

describe('antwoord controleren', () => {
  it('box moet 4 getallen in procenten zijn', () => {
    const a = {
      doosjes_met_nummer: [],
      doosjes_zonder_code: [
        { box: [1, 2, 3], naam: '', sterkte: '', verpakking: '', rvg: '', elastiek: false, zekerheid: 0.5, product_zekerheid: 0.5 },
      ],
      lade_label: '',
      andere_ladelabels: [],
      opmerking: '',
    };
    expect(controleer('vak', a).length).toBe(1);
  });
  it('strips: gevuld niet meer dan totaal', () => {
    expect(
      controleer('strips', { strips: [{ totaal_kuipjes: 10, gevuld: 11 }], los: 0, totaal_gevuld: 11, zekerheid: 0.9, opmerking: '' })
        .length,
    ).toBe(1);
  });
});

describe('sterktes uit elkaar houden', () => {
  const levo = [25, 50].map((n) =>
    prod({ gtin: `g${n}`, naam: `LEVOTHYROXINE TEVA TABLET ${n}MCG`, zi: `z${n}`, rvg: `1000${n}`, verpakking: 90 }),
  );
  it('sleutel: per sterkte anders, ongeacht schrijfwijze en met of zonder code', () => {
    const s = (sterkte: string) => productSleutel({ gelezen: { naam: 'Levothyroxinenatrium Teva', sterkte } });
    expect(s('25 microgram')).not.toBe(s('50 microgram'));
    expect(s('0,025 mg')).toBe(productSleutel({ gtin: 'g25' }, levo[0].naam));
  });
  it('sterkte onleesbaar: niet gokken, ook niet als er maar één product past', () => {
    expect(matchProduct({ naam: 'Levothyroxine Teva' }, [levo[0]])).toBeUndefined();
    expect(matchProduct({ naam: 'Levothyroxine Teva', sterkte: '50 microgram' }, levo)?.gtin).toBe('g50');
  });
  it('RVG-nummer van een andere sterkte dan op de doos telt niet', () => {
    expect(matchProduct({ naam: 'Levothyroxine Teva', sterkte: '50 microgram', rvg: '100025' }, levo)?.gtin).toBe('g50');
  });
  it('een gescande 50 mcg vervangt geen doosje van 25 mcg', () => {
    const open = [doos({ soort: 'zonder_code', gelezen: { naam: 'Levothyroxine Teva', sterkte: '25 microgram' } })];
    expect(kiesTeVervangen(open, levo[1])).toBeUndefined();
    expect(kiesTeVervangen(open, levo[0])).toBeDefined();
  });
});

describe('zelfde doosje twee keer in één antwoord', () => {
  const v = (box: number[], sleutel = 'a'): ZonderCodeVondst => ({ sleutel, item: { box, zekerheid: 0.9 } as ZonderCodeVondst['item'] });
  it('bijna hetzelfde kader telt één keer, twee doosjes naast elkaar twee keer', () => {
    expect(zonderDubbele([v([10, 10, 20, 20]), v([11, 10, 20, 20])], [])).toHaveLength(1);
    expect(zonderDubbele([v([10, 10, 20, 20]), v([30, 10, 20, 20])], [])).toHaveLength(2);
  });
  it('kader om een genummerde code vervalt, maar niet bij een ander product of een code op de rand', () => {
    expect(zonderDubbele([v([10, 10, 20, 20])], [{ x: 20, y: 20, sleutel: 'a' }])).toHaveLength(0);
    expect(zonderDubbele([v([10, 10, 20, 20])], [{ x: 20, y: 20, sleutel: 'b' }])).toHaveLength(1);
    expect(zonderDubbele([v([10, 10, 20, 20])], [{ x: 10.5, y: 20, sleutel: 'a' }])).toHaveLength(1);
  });
});
