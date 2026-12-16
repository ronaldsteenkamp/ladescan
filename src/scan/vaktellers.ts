/** Tellers in de kop van het scanscherm voor het huidige vak. */
import { vervalStatus } from '../lib/expiry';
import type { ProductInfo } from '../lib/products';
import type { TermijnEenheid } from '../lib/settings';
import type { Doos } from '../lib/types';
import { moetOmdraaien } from '../lib/vakanalyse';

export interface VakTellers {
  aangebroken: number;
  /** doosjes die verlopen zijn of binnen de termijn verlopen */
  tht: number;
  /** doosjes zonder code die nog omgedraaid moeten worden, met hun naam */
  zonderCodeNamen: string[];
}

export function vakTellers(
  dozen: Doos[],
  producten: Map<string, ProductInfo>,
  termijn: { waarde: number; eenheid: TermijnEenheid },
  nu?: Date,
): VakTellers {
  return {
    aangebroken: dozen.filter((d) => d.status === 'aangebroken').length,
    tht: dozen.filter((d) => {
      const v = vervalStatus(d.expiry, termijn, nu);
      return v === 'verlopen' || v === 'binnenkort';
    }).length,
    zonderCodeNamen: dozen
      .filter(moetOmdraaien)
      .map((d) => (d.gtin && producten.get(d.gtin)?.naam) || d.gelezen?.naam || 'Onbekend product'),
  };
}
