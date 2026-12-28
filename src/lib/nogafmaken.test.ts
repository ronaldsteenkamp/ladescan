import { describe, expect, it } from 'vitest';
import { aantalTeControleren, afmakenHash, afmakenTekst, nogAfmaken } from './nogafmaken';
import { losDoosje as d } from '../test/doos';

const ids = (x: { id: string }[]) => x.map((y) => y.id).sort();

describe('nog afmaken', () => {
  const dozen = [
    d('vol'),
    d('wacht', { status: 'aangebroken', telStatus: 'wachtrij' }),
    d('geteld', { status: 'aangebroken', telStatus: 'geteld', aantal: 4 }),
    d('onzeker', { status: 'aangebroken', telStatus: 'twijfel', aantal: 4 }),
    d('twijfel', { status: 'twijfel' }),
    d('nieuw', { status: 'onbekend' }),
    d('zonder', { soort: 'zonder_code', status: 'onbekend' }),
    d('zonder-gekozen', { soort: 'zonder_code', status: 'vol', handmatig: true }),
    d('zonder-herkend', { soort: 'zonder_code', status: 'vol', herkendAanOpdruk: true }),
  ];

  it('zet elk open doosje in precies één groep', () => {
    const n = nogAfmaken(dozen);
    expect(ids(n.tellen)).toEqual(['onzeker', 'wacht']);
    expect(ids(n.beoordelen)).toEqual(['nieuw', 'twijfel']);
    expect(ids(n.zonderCode)).toEqual(['zonder']);
    expect(aantalTeControleren(dozen)).toBe(5);
  });

  it('telt een aangebroken doosje zonder code één keer, bij tellen', () => {
    const n = nogAfmaken([d('z', { soort: 'zonder_code', status: 'aangebroken', telStatus: 'wachtrij' })]);
    expect([n.tellen.length, n.beoordelen.length, n.zonderCode.length]).toEqual([1, 0, 0]);
  });

  it('korte uitsplitsing, zonder lege delen', () => {
    expect(afmakenTekst(nogAfmaken(dozen))).toBe('2 te tellen · 2 te beoordelen · 1 zonder code');
    expect(afmakenTekst(nogAfmaken([dozen[1]]))).toBe('1 te tellen');
    expect(afmakenTekst(nogAfmaken([dozen[0]]))).toBe('');
  });

  it('adres met en zonder lade', () => {
    expect(afmakenHash()).toBe('#/afmaken');
    expect(afmakenHash('A 02')).toBe('#/afmaken?lade=A%2002');
  });
});
