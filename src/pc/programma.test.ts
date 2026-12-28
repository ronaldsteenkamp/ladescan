import { describe, expect, it } from 'vitest';
import { leesProgramma } from './programma';

const begin = { geinstalleerd: true };
const lees = (oud: Parameters<typeof leesProgramma>[0], p: object) => leesProgramma(oud, JSON.stringify({ programma: p }))!;

describe('berichten over het programma', () => {
  it('laat andere berichten met rust', () => {
    expect(leesProgramma(begin, '{"overzicht":null}')).toBeUndefined();
  });
  it('onthoudt een nieuwe versie, ook als het ophalen mislukt', () => {
    const nieuw = lees(begin, { staat: 'nieuw', versie: '9.0.0' });
    expect(nieuw.versie).toBe('9.0.0');
    const mis = lees(nieuw, { staat: 'fout', fout: 'controlewaarde' });
    expect(mis.versie).toBe('9.0.0');
    expect(mis.fout).toContain('niet geplaatst');
    expect(lees(mis, { staat: 'actueel' })).toEqual({ geinstalleerd: true, staat: 'actueel' });
  });
  it('geeft bij een onbekende fout een gewone uitleg', () => {
    expect(lees(begin, { staat: 'fout', fout: 'x' }).fout).toContain('niet veranderd');
  });
});
