import { describe, expect, it } from 'vitest';
import { controleer } from './aiSchema';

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
