import { describe, expect, it } from 'vitest';
import type { Doos } from './types';
import { beoordeelStrips, handmatigPatch, telLijst, telPatch } from './strips';

const doos = (p: Partial<Doos> = {}): Doos => ({
  id: 'd',
  tellingId: 't',
  vakId: 'v',
  soort: 'gs1',
  status: 'aangebroken',
  telStatus: 'wachtrij',
  gescand: 1,
  ...p,
});
const antw = (strips: [number, number][], los = 0, totaal?: number, zekerheid = 0.9) => ({
  strips: strips.map(([t, g]) => ({ totaal_kuipjes: t, gevuld: g })),
  los,
  totaal_gevuld: totaal ?? strips.reduce((s, [, g]) => s + g, 0) + los,
  zekerheid,
  opmerking: '',
});

describe('strips beoordelen', () => {
  it('telt strips en losse tabletten', () => {
    const u = beoordeelStrips(
      antw(
        [
          [10, 10],
          [10, 4],
        ],
        2,
      ),
      0.7,
      30,
    );
    expect(u).toMatchObject({ aantal: 16, telStatus: 'geteld' });
  });
  it('rekent zelf na als het totaal niet klopt', () => {
    const u = beoordeelStrips(
      antw(
        [
          [10, 10],
          [10, 4],
        ],
        0,
        15,
      ),
      0.7,
    );
    expect(u.aantal).toBe(14);
    expect(u.telStatus).toBe('twijfel');
  });
  it('lage zekerheid is twijfel', () => {
    expect(beoordeelStrips(antw([[14, 7]], 0, undefined, 0.4), 0.7).telStatus).toBe('twijfel');
  });
  it('meer dan een volle verpakking is twijfel', () => {
    expect(
      beoordeelStrips(
        antw([
          [14, 14],
          [14, 14],
          [14, 3],
        ]),
        0.7,
        28,
      ).telStatus,
    ).toBe('twijfel');
  });
  it('waarschuwt bij precies vol en bij ontbrekende strips', () => {
    expect(
      beoordeelStrips(
        antw([
          [14, 14],
          [14, 14],
        ]),
        0.7,
        28,
      ).waarschuwingen.join(),
    ).toMatch(/volle verpakking/);
    expect(beoordeelStrips(antw([[10, 5]]), 0.7, 30).waarschuwingen.join()).toMatch(/1 van 3 strips/);
  });
});

describe('aantal opslaan', () => {
  const u = beoordeelStrips(antw([[10, 6]]), 0.7);
  it('AI-telling vult het aantal', () => {
    expect(telPatch(doos(), u)).toMatchObject({ aantal: 6, telStatus: 'geteld' });
  });
  it('handmatig aantal blijft staan', () => {
    expect(telPatch(doos({ aantal: 8, aantalHandmatig: true }), u)).toBeUndefined();
  });
  it('correctie bewaart wat de AI telde', () => {
    expect(handmatigPatch(doos({ aantal: 6 }), 7)).toMatchObject({ aantal: 7, aantalAi: 6, aantalHandmatig: true, telStatus: 'geteld' });
    expect(handmatigPatch(doos({ aantal: 6 }), 6).aantalAi).toBeUndefined();
    expect(handmatigPatch(doos({ aantal: 7, aantalAi: 6, aantalHandmatig: true }), 9).aantalAi).toBe(6);
  });
});

describe('tel-lijst', () => {
  it('verdeelt de doosjes', () => {
    const l = telLijst([
      doos({ id: 'a' }),
      doos({ id: 'b', telStatus: 'twijfel' }),
      doos({ id: 'c', telStatus: 'geteld' }),
      doos({ id: 'd', status: 'onbekend', telStatus: 'niet_nodig' }),
      doos({ id: 'e', status: 'vol', telStatus: 'niet_nodig' }),
    ]);
    expect([l.teTellen, l.twijfel, l.geteld, l.onbeoordeeld].map((x) => x.map((d) => d.id).join())).toEqual(['a', 'b', 'c', 'd']);
  });
});
