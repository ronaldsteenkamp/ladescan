import { describe, expect, it } from 'vitest';
import { leesVakNaam, vakNaam } from './lade';

describe('vaknamen', () => {
  it('lezen, ook uit oude tellingen met letters', () => {
    expect(leesVakNaam('Lade A–C – vak 12')).toEqual({ lade: 'A–C', nr: 12 });
    expect(leesVakNaam(vakNaam('A-02', 3))).toEqual({ lade: 'A-02', nr: 3 });
    expect(leesVakNaam('Koelkast')).toBeUndefined();
  });
});
