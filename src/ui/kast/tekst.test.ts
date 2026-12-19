import { describe, expect, it } from 'vitest';
import { ladeKlaarTekst } from './tekst';

describe('ladeKlaarTekst', () => {
  it('noemt zonder vakindeling de gevonden merken', () => {
    expect(ladeKlaarTekst(0, 0, 2)).toBe('2 merken gevonden · nog geen vakindeling');
    expect(ladeKlaarTekst(0, 0, 1)).toBe('1 merk gevonden · nog geen vakindeling');
    expect(ladeKlaarTekst(0, 0, 0)).toBe('Nog geen vakindeling');
  });

  it('telt met vakindeling de gevulde vakken en nieuwe merken', () => {
    expect(ladeKlaarTekst(2, 2, 0)).toBe('2 van 2 vakken gevuld');
    expect(ladeKlaarTekst(1, 1, 1)).toBe('1 van 1 vak gevuld · 1 nieuw merk');
    expect(ladeKlaarTekst(3, 4, 2)).toBe('3 van 4 vakken gevuld · 2 nieuwe merken');
  });
});
