import { describe, expect, it } from 'vitest';
import { dagenTot, grensDatum, vervalStatus } from './expiry';

const NU = new Date(2026, 11, 10, 12); // 10 december 2026, lokale tijd
const T3M = { waarde: 3, eenheid: 'maanden' as const };

describe('vervaldatumstatus', () => {
  it('verlopen vóór vandaag', () => {
    expect(vervalStatus('2026-12-09', T3M, NU)).toBe('verlopen');
  });
  it('vandaag zelf is nog niet verlopen', () => {
    expect(vervalStatus('2026-12-10', T3M, NU)).toBe('binnenkort');
  });
  it('binnen 3 maanden', () => {
    expect(vervalStatus('2027-03-10', T3M, NU)).toBe('binnenkort');
    expect(vervalStatus('2027-03-11', T3M, NU)).toBe('ok');
  });
  it('dagen en weken', () => {
    expect(vervalStatus('2026-12-24', { waarde: 14, eenheid: 'dagen' }, NU)).toBe('binnenkort');
    expect(vervalStatus('2026-12-25', { waarde: 14, eenheid: 'dagen' }, NU)).toBe('ok');
    expect(vervalStatus('2026-12-31', { waarde: 3, eenheid: 'weken' }, NU)).toBe('binnenkort');
  });
  it('zonder datum: onbekend', () => {
    expect(vervalStatus(undefined, T3M, NU)).toBe('onbekend');
  });
  it('maandgrens wordt afgekapt op maandeinde', () => {
    expect(grensDatum('2026-11-30', 3, 'maanden')).toBe('2027-02-28');
    expect(grensDatum('2026-12-31', 2, 'maanden')).toBe('2027-02-28');
  });
  it('dagen tot verval', () => {
    expect(dagenTot('2026-12-20', NU)).toBe(10);
    expect(dagenTot('2026-12-01', NU)).toBe(-9);
  });
});
