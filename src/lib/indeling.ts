/** De vaste vakindeling van een lade vanzelf maken en aanvullen uit de gescande doosjes. */
import { dozenInTelling, vakken as vakkenVan } from './counting';
import { dataChanged, getDb } from './db';
import { getLade, scanVakkenVan, vindVak, voorstelIndeling, type DoosProduct } from './kast';
import { alleProducten } from './products';
import type { Doos, DoosPlek, Lade, LadeVak } from './types';

type ProductVan = (d: Doos) => (DoosProduct & { onbekend?: boolean }) | undefined;

/** Volgorde in een kolom: eerst de foto (vak 1 eerst), dan van boven naar beneden. */
const eerder = (a: DoosPlek, b: DoosPlek) => a.foto < b.foto || (a.foto === b.foto && a.y < b.y);
const eerste = (dozen: Doos[], kolom?: 0 | 1) =>
  dozen
    .map((d) => d.plek)
    .filter((p): p is DoosPlek => !!p && (kolom === undefined || p.kolom === kolom))
    .reduce<DoosPlek | undefined>((m, p) => (!m || eerder(p, m) ? p : m), undefined);

/**
 * De indeling na een scan, of undefined als er niets bij komt.
 * - Nog geen vakken: een indeling uit alle doosjes.
 * - Wel vakken: alleen producten zonder vak erbij, op hun plek in de kolom. Bestaande vakken blijven staan zoals ze zijn,
 *   ook als er nu geen doosje in ligt: de gebruiker kan ze zelf hebben aangepast, of het middel is even op.
 * Alleen doosjes met een bekend product: van een onbekende code of een door de AI gelezen naam maakt de app geen vast vak.
 */
export function vulIndelingAan(lade: Lade, dozen: Doos[], productVan: ProductVan): Lade['kolommen'] | undefined {
  const bekend = dozen.filter((d) => {
    const p = productVan(d);
    return !!p && !p.onbekend && !p.naam.startsWith('Onbekend');
  });
  const alle = [...lade.kolommen[0].vakken, ...lade.kolommen[1].vakken];
  if (!alle.length) return bekend.length ? voorstelIndeling(bekend, productVan) : undefined;

  const perVak = new Map<string, Doos[]>();
  const los: Doos[] = [];
  for (const d of bekend) {
    const v = vindVak(alle, d, productVan(d));
    if (v) perVak.set(v.id, [...(perVak.get(v.id) ?? []), d]);
    else los.push(d);
  }
  if (!los.length) return undefined;
  const kolommen = lade.kolommen.map((k) => [...k.vakken].sort((a, b) => a.volgorde - b.volgorde)) as [LadeVak[], LadeVak[]];
  for (const nieuw of voorstelIndeling(los, productVan).flatMap((k) => k.vakken)) {
    const eigen = los.filter((d) => vindVak([nieuw], d, productVan(d)));
    const kolom = eerste(eigen)?.kolom ?? (kolommen[0].length <= kolommen[1].length ? 0 : 1);
    const plek = eerste(eigen, kolom);
    const erna = plek
      ? kolommen[kolom].findIndex((v) => {
          const p = eerste(perVak.get(v.id) ?? [], kolom);
          return !!p && eerder(plek, p);
        })
      : -1;
    kolommen[kolom].splice(erna < 0 ? kolommen[kolom].length : erna, 0, nieuw);
    perVak.set(nieuw.id, eigen);
  }
  return kolommen.map((l) => ({ vakken: l.map((v, i) => ({ ...v, volgorde: i })) })) as Lade['kolommen'];
}

/** Na het scannen van een lade: de vakindeling maken of aanvullen uit deze telling. */
export async function werkIndelingBij(ladeId: string, tellingId: string): Promise<void> {
  const lade = await getLade(ladeId);
  if (!lade) return;
  const [vk, dozen, producten] = await Promise.all([vakkenVan(tellingId), dozenInTelling(tellingId), alleProducten()]);
  const ids = new Set(scanVakkenVan(vk, lade.nummer).map((v) => v.id));
  const inLade = dozen.filter((d) => ids.has(d.vakId));
  const tx = (await getDb()).transaction('laden', 'readwrite');
  const nu = await tx.store.get(ladeId);
  const kolommen = nu && vulIndelingAan(nu, inLade, (d) => (d.gtin ? producten.get(d.gtin) : undefined));
  if (kolommen) await tx.store.put({ ...nu, kolommen });
  await tx.done;
  if (kolommen) dataChanged();
}
