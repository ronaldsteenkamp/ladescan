import { describe, expect, it } from 'vitest';
import { middelSleutel, normSterkte, splitsProductnaam } from './middelnaam';

describe('productnaam splitsen', () => {
  it.each([
    ['OMEPRAZOL SANDOZ CAPSULE MSR 20MG', 'Omeprazol', '20 mg', 'Sandoz'],
    ['OMEPRAZOL PCH CAPSULE MSR 20MG', 'Omeprazol', '20 mg', 'Pharmachemie'],
    ['METOPROLOLSUCCINAAT TEVA TABLET MGA 47,5MG', 'Metoprololsuccinaat', '47,5 mg', 'Teva'],
    ['PARACETAMOL CF TABLET 500MG', 'Paracetamol', '500 mg', 'Centrafarm'],
    ['NEXIUM TABLET MSR 20MG', 'Nexium', '20 mg', 'Nexium'],
    ['MELOXICAM AUROBINDO TABLET 15MG', 'Meloxicam', '15 mg', 'Aurobindo'],
    ['ACETYLSALICYLZUUR CARDIO ACCORD TABLET 80MG', 'Acetylsalicylzuur Cardio', '80 mg', 'Accord'],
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
