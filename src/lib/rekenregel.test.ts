import { describe, expect, it } from 'vitest';
import { berekenVerschil, getalTekst, hoeveelheidTekst, splits } from './rekenregel';

const reken = (geteld: [number, number], pharmacom: [number, number], opRecept: number, verpakking = 30) =>
  berekenVerschil({
    verpakking,
    geteldVol: geteld[0],
    geteldLos: geteld[1],
    pharmacomVol: pharmacom[0],
    pharmacomLos: pharmacom[1],
    opRecept,
  });

describe('vervallen doosjes', () => {
  // alles in volle verpakkingen van 30; geteld is inclusief vervallen
  it.each([
    { wat: 'afboeken', geteld: 2, pharmacom: 2, opRecept: 0, vervallen: 1, verschil: -30, doelstand: 30 },
    { wat: 'al afgeboekt', geteld: 1, pharmacom: 0, opRecept: 0, vervallen: 1, verschil: 0, doelstand: 0 },
    { wat: 'met een echt overschot', geteld: 4, pharmacom: 2, opRecept: 0, vervallen: 1, verschil: 30, doelstand: 90 },
    { wat: 'op recept verbergt de afboeking niet', geteld: 2, pharmacom: 1, opRecept: 30, vervallen: 1, verschil: -30, doelstand: 0 },
  ])('$wat', ({ geteld, pharmacom, opRecept, vervallen, verschil, doelstand }) => {
    const b = berekenVerschil({
      verpakking: 30,
      geteldVol: geteld,
      geteldLos: 0,
      pharmacomVol: pharmacom,
      pharmacomLos: 0,
      opRecept,
      vervallen: vervallen * 30,
    });
    expect(b).toMatchObject({ verschil, doelstand, vervallen: 30 });
  });
});

describe('verschil met Pharmacom, inclusief op recept', () => {
  // verpakking van 30 stuks; geteld en Pharmacom in volle verpakkingen, de rest in stuks
  it.each([
    { geteld: 1, pharmacom: 0, opRecept: 30, verschil: 0, inBestelling: 0, doelstand: 0 },
    { geteld: 0, pharmacom: 0, opRecept: 30, verschil: 0, inBestelling: 30, doelstand: 0 },
    { geteld: 1, pharmacom: 1, opRecept: 30, verschil: 0, inBestelling: 30, doelstand: 30 },
    { geteld: 2, pharmacom: 1, opRecept: 30, verschil: 0, inBestelling: 0, doelstand: 30 },
    { geteld: 3, pharmacom: 1, opRecept: 30, verschil: 30, inBestelling: 0, doelstand: 60 },
    { geteld: 1, pharmacom: 2, opRecept: 30, verschil: -30, inBestelling: 30, doelstand: 30 },
    { geteld: 1, pharmacom: 0, opRecept: 14, verschil: 16, inBestelling: 0, doelstand: 16 },
    { geteld: 2, pharmacom: 1, opRecept: 0, verschil: 30, inBestelling: 0, doelstand: 60 },
  ])('$geteld vol geteld, Pharmacom $pharmacom vol, $opRecept op recept', ({ geteld, pharmacom, opRecept, ...uit }) => {
    expect(reken([geteld, 0], [pharmacom, 0], opRecept)).toMatchObject(uit);
  });

  it('losse stuks', () => {
    // 1 vol + 12 geteld, Pharmacom 20 los, 14 op recept: 22 over, waarvan 14 voor recept
    expect(reken([1, 12], [0, 20], 14)).toMatchObject({ geteld: 42, pharmacom: 20, verrekend: 14, verschil: 8, doelstand: 28 });
    // losse stuks die samen een volle verpakking zijn: geen verschil
    expect(reken([0, 30], [1, 0], 0)).toMatchObject({ verschil: 0, doelstand: 30 });
  });

  it('decimalen (ml) zonder rekenruis', () => {
    expect(reken([1, 0], [0, 0], 3.5, 3.5)).toMatchObject({ verrekend: 3.5, verschil: 0, inBestelling: 0, doelstand: 0 });
    expect(reken([3, 0], [1, 0.1], 0.2, 0.1)).toMatchObject({
      geteld: 0.3,
      pharmacom: 0.2,
      verrekend: 0.1,
      inBestelling: 0.1,
      verschil: 0,
    });
  });

  it('negatieve voorraad en negatief op recept', () => {
    expect(reken([1, 0], [-1, 0], 0)).toMatchObject({ verschil: 60, doelstand: 30 });
    expect(reken([0, 0], [-1, 0], 30)).toMatchObject({ verschil: 0, verrekend: 30, doelstand: -30 });
    expect(reken([2, 0], [1, 0], -30)).toMatchObject({ opRecept: 0, verrekend: 0, verschil: 30, inBestelling: 0 });
  });

  it('op recept maakt een tekort nooit groter of kleiner', () => {
    for (const opRecept of [0, 5, 30, 500]) expect(reken([1, 0], [4, 7], opRecept).verschil).toBe(-97);
  });
});

describe('weergave als verpakkingen + los', () => {
  it('splitst met hetzelfde teken, ook bij decimalen', () => {
    expect(splits(-70, 50)).toEqual({ verp: -1, los: -20 });
    expect(splits(0.3, 0.1)).toEqual({ verp: 3, los: 0 });
    expect(splits(0, 30)).toEqual({ verp: 0, los: 0 });
  });
  it('tekst', () => {
    expect(hoeveelheidTekst(46, 30)).toBe('1 verp. + 16 los');
    expect(hoeveelheidTekst(-46, 30, true)).toBe('−1 verp. · −16 los');
    expect(hoeveelheidTekst(16, 30, true)).toBe('+16 los');
    expect(hoeveelheidTekst(0, 30)).toBe('0 verp.');
    expect(hoeveelheidTekst(2.5, 3.5)).toBe('2,5 los');
    expect(getalTekst(-2.5)).toBe('-2,5');
  });
});
