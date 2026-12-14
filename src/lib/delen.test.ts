import { describe, expect, it } from 'vitest';
import { bestandsnaam, csvBestand } from './delen';

describe('delen', () => {
  it('veilige bestandsnaam', () => {
    expect(bestandsnaam('Telling 14-12-2026', 'overzicht')).toBe('Telling-14-12-2026-overzicht.csv');
    expect(bestandsnaam('Lade A/C: "test"', 'doosjes')).toBe('Lade-AC-test-doosjes.csv');
    expect(bestandsnaam('///', 'x')).toBe('telling-x.csv');
  });
  it('CSV met BOM voor Excel', async () => {
    const f = csvBestand('a;b', 't.csv');
    const bytes = new Uint8Array(await f.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(f.type).toContain('text/csv');
  });
});
