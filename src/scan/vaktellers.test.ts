import { describe, expect, it } from 'vitest';
import type { ProductInfo } from '../lib/products';
import type { Doos } from '../lib/types';
import { vakTellers } from './vaktellers';

const d = (extra: Partial<Doos>): Doos =>
  ({ id: 'x', tellingId: 't', vakId: 'v', soort: 'gs1', status: 'vol', telStatus: 'geen', gescand: 1, ...extra }) as Doos;
const termijn = { waarde: 3, eenheid: 'maanden' as const };
const nu = new Date('2026-12-16T12:00:00');

describe('tellers per vak', () => {
  it('telt aangebroken doosjes en THT (verlopen of binnen de termijn)', () => {
    const t = vakTellers(
      [
        d({ status: 'aangebroken', expiry: '2027-12-31' }),
        d({ expiry: '2026-11-30' }),
        d({ expiry: '2027-01-31' }),
        d({ expiry: '2028-12-31' }),
        d({}),
      ],
      new Map(),
      termijn,
      nu,
    );
    expect(t.aangebroken).toBe(1);
    expect(t.tht).toBe(2);
    expect(t.zonderCodeNamen).toEqual([]);
  });
  it('noemt doosjes zonder code: productnaam, anders wat de AI las, anders "Onbekend product"', () => {
    const producten = new Map([['1', { naam: 'Ibuprofen 400' } as ProductInfo]]);
    const t = vakTellers(
      [
        d({ soort: 'zonder_code', gtin: '1' }),
        d({ soort: 'zonder_code', gelezen: { naam: 'Paracetamol' } } as Partial<Doos>),
        d({ soort: 'zonder_code' }),
        d({ soort: 'zonder_code', herkendAanOpdruk: true }),
      ],
      producten,
      termijn,
      nu,
    );
    expect(t.zonderCodeNamen).toEqual(['Ibuprofen 400', 'Paracetamol', 'Onbekend product']);
  });
});
