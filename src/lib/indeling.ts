/** De vaste vakindeling van een lade vanzelf maken en aanvullen uit de gescande doosjes. */
import { dozenInTelling, vakken as vakkenVan } from './counting';
import { dataChanged, getDb } from './db';
import { getLade, noemVakken, scanVakkenVan, vindVak, voorstelIndeling, type DoosProduct } from './kast';
import { alleProducten } from './products';
import type { Doos, DoosPlek, Lade, LadeVak } from './types';

type ProductVan = (d: Doos) => (DoosProduct & { onbekend?: boolean }) | undefined;

/** Volgorde in een kolom: eerst de foto (vak 1 eerst), dan van boven naar beneden. */
const eerder = (a: DoosPlek, b: DoosPlek) => a.foto < b.foto || (a.foto === b.foto && a.y < b.y);
const eerste = (dozen: Doos[], kolom?: 0 | 1) =>
  dozen
    .map((d) => d.plek)
    .filter((p): p is DoosPlek => !!p && !p.onbekend && (kolom === undefined || p.kolom === kolom))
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
    const kolom = (eerste(eigen) ?? eigen.find((d) => d.plek)?.plek)?.kolom ?? (kolommen[0].length <= kolommen[1].length ? 0 : 1);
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

/** Een gefilmde kolom: welke, en het tijdstip waarmee de doosjes zijn opgeslagen (`plek.film`). */
export interface Film {
  kolom: 0 | 1;
  op: number;
}

/**
 * De vakken van een gefilmde kolom op hun echte plek zetten: van achter naar voren, zoals ze in de lade liggen.
 * Een vak dat volgens de indeling in de andere kolom hoort terwijl alle doosjes hier liggen, verhuist mee.
 * Een vak dat nu niet gezien is (leeg, of maar een deel gefilmd), blijft achter het vak waar het al achter lag.
 */
export function ordenKolom(kolommen: Lade['kolommen'], film: Film, dozen: Doos[], productVan: ProductVan): Lade['kolommen'] {
  const { kolom } = film;
  const ander = kolom ? 0 : 1;
  const alle = [...kolommen[0].vakken, ...kolommen[1].vakken];
  const hoogtes = new Map<string, number[]>();
  const elders = new Set<string>();
  for (const d of dozen) {
    const v = vindVak(alle, d, productVan(d));
    if (!v || !d.plek) continue;
    if (d.plek.kolom === ander) elders.add(v.id);
    else if (d.plek.film === film.op && !d.plek.onbekend) hoogtes.set(v.id, [...(hoogtes.get(v.id) ?? []), d.plek.y]);
  }
  const op = (l: LadeVak[]) => [...l].sort((a, b) => a.volgorde - b.volgorde);
  const verhuist = (v: LadeVak) => hoogtes.has(v.id) && !elders.has(v.id);
  const daar = op(kolommen[ander].vakken);
  const hier = [...op(kolommen[kolom].vakken), ...daar.filter(verhuist)];
  const midden = (v: LadeVak) => {
    const h = hoogtes.get(v.id)!.sort((a, b) => a - b);
    return h[Math.floor(h.length / 2)];
  };
  const gezien = hier.filter((v) => hoogtes.has(v.id)).sort((a, b) => midden(a) - midden(b));
  /** niet geziene vakken, per vak waar ze achter lagen ('' = voorop) */
  const achter = new Map<string, LadeVak[]>();
  let vorige = '';
  for (const v of hier) {
    if (hoogtes.has(v.id)) vorige = v.id;
    else achter.set(vorige, [...(achter.get(vorige) ?? []), v]);
  }
  const lijst = [...(achter.get('') ?? []), ...gezien.flatMap((v) => [{ ...v, gemeten: true }, ...(achter.get(v.id) ?? [])])];
  const nummer = (l: LadeVak[]) => ({ vakken: l.map((v, i) => ({ ...v, volgorde: i })) });
  const uit = { [kolom]: nummer(lijst), [ander]: nummer(daar.filter((v) => !verhuist(v))) };
  return [uit[0], uit[1]];
}

/** Na het scannen van een lade: de vakindeling maken of aanvullen uit deze telling, en na het filmen de volgorde rechtzetten. */
export async function werkIndelingBij(ladeId: string, tellingId: string, film?: Film): Promise<void> {
  const lade = await getLade(ladeId);
  if (!lade) return;
  const [vk, dozen, producten] = await Promise.all([vakkenVan(tellingId), dozenInTelling(tellingId), alleProducten()]);
  const ids = new Set(scanVakkenVan(vk, lade.nummer).map((v) => v.id));
  const inLade = dozen.filter((d) => ids.has(d.vakId));
  const tx = (await getDb()).transaction('laden', 'readwrite');
  const oud = await tx.store.get(ladeId);
  const productVan: ProductVan = (d) => (d.gtin ? producten.get(d.gtin) : undefined);
  const nu = oud && noemVakken(oud, productVan);
  let kolommen = nu && (vulIndelingAan(nu, inLade, productVan) ?? (nu !== oud ? nu.kolommen : undefined));
  if (nu && film) kolommen = ordenKolom(kolommen ?? nu.kolommen, film, inLade, productVan);
  if (nu && kolommen) await tx.store.put({ ...nu, kolommen });
  await tx.done;
  if (kolommen) dataChanged();
}
