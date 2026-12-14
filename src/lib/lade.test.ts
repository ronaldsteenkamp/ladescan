import { describe, expect, it } from 'vitest';
import type { Vak } from './types';
import { leesVakNaam, normLadeBereik, vakVoorLade } from './lade';

const vak = (naam: string, gemaakt: number): Vak => ({ id: naam, tellingId: 't', naam, volgorde: gemaakt, gemaakt });

describe('letterbereik op de lade', () => {
  it.each([
    ['A - C', 'A–C'],
    ['a–c', 'A–C'],
    ['Ab t/m Am', 'AB–AM'],
    ['F', 'F'],
    ['B tot D', 'B–D'],
    ['Lade K-M', 'K–M'],
    ['A/B', 'A–B'],
    ['ab tot en met ap', 'AB–AP'],
    ['E M T R', 'EMTR'],
    ['EMTR', 'EMTR'],
    ['E N A L - E N T A', 'ENAL–ENTA'],
  ])('%s → %s', (in_, uit) => expect(normLadeBereik(in_)).toBe(uit));
  it('geen letters', () => {
    expect(normLadeBereik('')).toBeUndefined();
    expect(normLadeBereik('12')).toBeUndefined();
    expect(normLadeBereik('Paracetamol 500 mg')).toBeUndefined();
  });
});

describe('vak bij de lade', () => {
  const lijst = [vak('Lade A–C – vak 1', 1), vak('Lade A–C – vak 2', 2), vak('Lade D–F – vak 1', 3)];
  it('nieuwe lade begint bij vak 1', () => {
    expect(vakVoorLade(lijst, 'G–H')).toEqual({ naam: 'Lade G–H – vak 1' });
  });
  it('bekende lade gaat verder in het laatste vak', () => {
    expect(vakVoorLade(lijst, 'A–C').bestaand?.naam).toBe('Lade A–C – vak 2');
  });
  it('vaknummer op het label', () => {
    expect(vakVoorLade(lijst, 'A–C', 1).bestaand?.naam).toBe('Lade A–C – vak 1');
    expect(vakVoorLade(lijst, 'A–C', 4)).toEqual({ bestaand: undefined, naam: 'Lade A–C – vak 4' });
  });
  it('vaknaam lezen', () => {
    expect(leesVakNaam('Lade A–C – vak 12')).toEqual({ lade: 'A–C', nr: 12 });
    expect(leesVakNaam('Koelkast')).toBeUndefined();
  });
});
