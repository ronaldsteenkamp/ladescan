/**
 * Voor welke artikelen in een vak kun je een gewenste voorraad vastleggen, en hoe staan ze nu in Pharmacom? Zuivere functies.
 *
 * Een wens geldt per artikel, dus per merk. Er wordt niets geraden: zonder gekoppeld product kan er geen wens komen, en de
 * huidige waarden staan er alleen als het interne nummer zeker is.
 */
import type { VakStand } from './kast';
import type { ProductInfo } from './products';
import type { InventarisRegel } from './types';
import { wensVoor, type Wens, type WensArtikel } from './wensen';

export interface VakArtikel extends WensArtikel {
  naam: string;
  /** hoeveel doosjes van dit artikel in dit vak zijn geteld */
  vol: number;
  aangebroken: number;
}

/** De gekoppelde producten in een vak, en de GTIN's die nog bij geen product horen. */
export function artikelenInVak(
  s: Pick<VakStand, 'vak' | 'dozen'>,
  producten: Map<string, ProductInfo>,
): { artikelen: VakArtikel[]; onbekend: string[] } {
  const gtins = new Set([...s.dozen.map((d) => d.gtin), ...s.vak.gtins].filter((g): g is string => !!g));
  const per = new Map<string, VakArtikel>();
  const onbekend: string[] = [];
  for (const gtin of gtins) {
    const p = producten.get(gtin);
    if (!p || p.onbekend || !p.naam) {
      onbekend.push(gtin);
      continue;
    }
    // twee GTIN's met hetzelfde ZI-nummer zijn hetzelfde artikel
    const k = p.zi ? `zi:${p.zi}` : `gtin:${gtin}`;
    const a = per.get(k) ?? { gtin, ...(p.zi && { zi: p.zi }), naam: p.naam, vol: 0, aangebroken: 0 };
    for (const d of s.dozen) if (d.gtin === gtin) a[d.status === 'aangebroken' ? 'aangebroken' : 'vol']++;
    per.set(k, a);
  }
  return { artikelen: [...per.values()], onbekend };
}

/** De wensen die voor dit vak gelden, elk één keer. */
export function wensenInVak(s: Pick<VakStand, 'vak' | 'dozen'>, producten: Map<string, ProductInfo>, wensen: Wens[]): Wens[] {
  const { artikelen } = artikelenInVak(s, producten);
  return [...new Set(artikelen.map((a) => wensVoor(wensen, a)).filter((w): w is Wens => !!w))];
}

export interface HuidigeInstelling {
  minimum: number;
  /** zoals in het overzicht: A, H of een letter die we niet kennen */
  wijze?: string;
  hoeveelheid?: number;
}

/** Het interne nummer uit het assortiment; alleen als er precies één bij dit ZI-nummer hoort. */
export function zekerIntnr(zi: string | undefined, intnrNaarZi: Map<string, string>): string | undefined {
  if (!zi) return undefined;
  const nrs = [...intnrNaarZi].filter(([, z]) => z === zi).map(([n]) => n);
  return nrs.length === 1 ? nrs[0] : undefined;
}

/** Hoe het artikel nu in Pharmacom staat. Het geldt voor alle lokaties samen: spreken die elkaar tegen, dan weten we het niet. */
export function huidigeInstelling(intnr: string | undefined, inventaris: InventarisRegel[]): HuidigeInstelling | undefined {
  const regels = intnr ? inventaris.filter((r) => r.intnr === intnr) : [];
  const [r] = regels;
  if (!r) return undefined;
  const zelfde = regels.every(
    (x) => x.minVoorraad === r.minVoorraad && x.bestelwijze === r.bestelwijze && x.bestelhoeveelheid === r.bestelhoeveelheid,
  );
  return zelfde ? { minimum: r.minVoorraad, wijze: r.bestelwijze, hoeveelheid: r.bestelhoeveelheid } : undefined;
}
