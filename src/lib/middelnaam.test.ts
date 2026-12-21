import { describe, expect, it } from 'vitest';
import { middelSleutel, normSterkte, splitsProductnaam, sterkteBotst, sterkteSleutel } from './middelnaam';

describe('productnaam splitsen', () => {
  it.each([
    ['OMEPRAZOL SANDOZ CAPSULE MSR 20MG', 'Omeprazol', '20 mg', 'Sandoz'],
    ['OMEPRAZOL PCH CAPSULE MSR 20MG', 'Omeprazol', '20 mg', 'Pharmachemie'],
    ['METOPROLOLSUCCINAAT TEVA TABLET MGA 47,5MG', 'Metoprololsuccinaat', '47,5 mg', 'Teva'],
    ['PARACETAMOL CF TABLET 500MG', 'Paracetamol', '500 mg', 'Centrafarm'],
    ['NEXIUM TABLET MSR 20MG', 'Nexium', '20 mg', 'Nexium'],
    ['MELOXICAM AUROBINDO TABLET 15MG', 'Meloxicam', '15 mg', 'Aurobindo'],
    ['ACETYLSALICYLZUUR CARDIO ACCORD TABLET 80MG', 'Acetylsalicylzuur Cardio', '80 mg', 'Accord'],
    ['Levothyroxinenatrium Teva 25 microgram, tabletten', 'Levothyroxinenatrium', '25 mcg', 'Teva'],
    ['Levothyroxinenat tab 25mcg   teva/a', 'Levothyroxinenat', '25 mcg', 'Teva'],
    ['Euthyrox tab 100mcg      3013910202', 'Euthyrox', '100 mcg', 'Euthyrox'],
    ['HYDROCORTISON TEVA CREME 1%', 'Hydrocortison', '1 %', 'Teva'],
    ['METFORMINE XYZPHARMA TABLET 500MG', 'Metformine', '500 mg', 'Xyzpharma'],
  ])('%s', (naam, middel, sterkte, merk) => {
    expect(splitsProductnaam(naam)).toEqual({ middel, sterkte, merk });
  });
  it('sterkte uit de opdruk gaat voor', () => {
    expect(splitsProductnaam('Omeprazol Sandoz', { sterkte: '40mg' })).toEqual({ middel: 'Omeprazol', sterkte: '40 mg', merk: 'Sandoz' });
  });
  it('sterkte normaliseren', () => {
    expect(normSterkte('100MCG/DO')).toBe('100 mcg/do');
    expect(normSterkte('1000IE')).toBe('1000 IE');
  });
  it('sleutel is hoofdletterongevoelig', () => {
    expect(middelSleutel({ middel: 'Omeprazol', sterkte: '20 mg', merk: 'Sandoz' })).toBe(
      middelSleutel({ middel: 'OMEPRAZOL', sterkte: '20 MG', merk: 'sandoz' }),
    );
  });
});

describe('sterktes vergelijken', () => {
  it.each([
    ['0,025 mg', '25 microgram'],
    ['25µg', '25 UG'],
    ['1 g', '1000 mg'],
    ['20 mg/12,5 mg', '20/12,5MG'],
    ['100 mcg/dosis', '100MCG/DO'],
  ])('%s = %s', (a, b) => {
    expect(sterkteSleutel(a)).toBe(sterkteSleutel(b));
    expect(sterkteBotst(a, b)).toBe(false);
  });
  it.each([
    ['25 mcg', '50 mcg'],
    ['25 mcg', '125 mcg'],
    ['20 mg', '20/12,5 mg'],
    ['25', '50 mcg'],
  ])('%s ≠ %s', (a, b) => {
    expect(sterkteBotst(a, b)).toBe(true);
  });
  it('ontbreekt er een sterkte, dan is er geen botsing', () => {
    expect(sterkteBotst('', '25 mcg')).toBe(false);
    expect(sterkteBotst('25', '25 mcg')).toBe(false);
  });
  it('schrijfwijzen van levothyroxine van Teva: zelfde sleutel per sterkte', () => {
    const s = (n: string) => middelSleutel(splitsProductnaam(n));
    expect(s('Levothyroxine -Na tab 112mcg teva/a')).toBe(s('Levothyroxinenatrium Teva 112 microgram'));
    expect(s('LEVOTHYROXINE TEVA TABLET 25MCG')).not.toBe(s('LEVOTHYROXINE TEVA TABLET 50MCG'));
    // een ander zout is wel een ander middel
    expect(s('METOPROLOLSUCCINAAT TEVA TABLET 100MG')).not.toBe(s('METOPROLOLTARTRAAT TEVA TABLET 100MG'));
  });
});
