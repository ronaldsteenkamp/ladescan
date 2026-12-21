import { describe, expect, it } from 'vitest';
import { controleer } from '../../src/lib/aiSchema';
import { maakPrompt } from './prompts';

describe('vakprompt: opdruk lezen bij onbekende GTIN', () => {
  it('markeert alleen de nummers met "lezen"', () => {
    const p = maakPrompt('vak', {
      nummers: [
        { nr: 1, naam: 'Testamol' },
        { nr: 2, lezen: true },
      ],
    });
    expect(p).toContain('- 1: Testamol\n');
    expect(p).toContain('- 2 (onbekend: lees de opdruk)');
    expect(p).toContain('product_zekerheid');
  });

  it('opdrukvelden zijn optioneel (oude antwoorden blijven geldig) en product_zekerheid moet 0–1 zijn', () => {
    const basis = { doosjes_zonder_code: [], lade_label: '', andere_ladelabels: [], opmerking: '' };
    const ctx = { nummers: [{ nr: 1 }] };
    expect(controleer('vak', { ...basis, doosjes_met_nummer: [{ nr: 1, elastiek: false, zekerheid: 0.9 }] }, ctx)).toEqual([]);
    const met = {
      nr: 1,
      elastiek: false,
      zekerheid: 0.9,
      naam: 'Testamol',
      sterkte: '',
      verpakking: '',
      rvg: '99001',
      product_zekerheid: 0.8,
    };
    expect(controleer('vak', { ...basis, doosjes_met_nummer: [met] }, ctx)).toEqual([]);
    expect(controleer('vak', { ...basis, doosjes_met_nummer: [{ ...met, product_zekerheid: 2 }] }, ctx)).toEqual([
      'product_zekerheid van nummer 1 ligt niet tussen 0 en 1',
    ]);
  });

  it('legt uit hoe een elastiekje eruitziet en dat een los elastiekje niet telt', () => {
    const p = maakPrompt('vak', { nummers: [] });
    expect(p).toContain('langs de onder- en bovenrand');
    expect(p).toContain('telt NIET');
  });
});

describe('vakprompt: schotjes', () => {
  it('vraagt om de vakken tussen de schotjes; het veld is optioneel', () => {
    expect(maakPrompt('vak', { nummers: [] })).toContain('Geef in "vakken" elk vak tussen de schotjes');
    const basis = { doosjes_met_nummer: [], doosjes_zonder_code: [], lade_label: '', andere_ladelabels: [], opmerking: '' };
    expect(controleer('vak', basis)).toEqual([]);
    expect(controleer('vak', { ...basis, vakken: [{ box: [0, 0, 50, 100] }] })).toEqual([]);
  });
});
