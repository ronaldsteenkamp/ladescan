/**
 * Gewenste voorraad: per artikel (dus per merk) het minimum en de manier van bestellen die de apotheek in Pharmacom wil
 * hebben. Staat los van een telling: een wens blijft bij een nieuwe telling en verandert niets aan verschillen, doelstanden
 * of voorraadboekingen.
 *
 * Een ingetrokken of vervangen wens blijft als aantekening bewaard. Zonder die aantekening zou een ouder bericht van een
 * telefoon hem weer terugbrengen. Er staan geen artikelnamen, vrije tekst of patiëntgegevens in.
 */
import { z } from 'zod';
import { dataChanged, getDb, uid } from './db';

/** Pharmacom bestelt pas als de voorraad onder het minimum komt. A: vult aan tot de hoeveelheid. H: bestelt steeds die hoeveelheid. */
export const BESTELWIJZEN = ['A', 'H'] as const;
export type Bestelwijze = (typeof BESTELWIJZEN)[number];
export const REDENEN = {
  vaak_mis: 'Vaak mis',
  ligt_te_lang: 'Ligt te lang',
  vaste_patient: 'Vaste patiënt',
  niet_meer: 'Niet meer op voorraad',
  anders: 'Anders',
} as const;
export type Reden = keyof typeof REDENEN;
/** meer verpakkingen is vrijwel zeker een tikfout */
export const MAX_AANTAL = 999;

const aantal = z.number().int().min(0).max(MAX_AANTAL);
const tijd = z.number().finite().nonnegative();
/** Onbekende velden vallen weg, dus ook een naam komt er nooit in. */
export const WensSchema = z
  .object({
    id: z.string().min(1),
    gtin: z.string().min(1).optional(),
    zi: z.string().min(1).optional(),
    /** intern nummer in Pharmacom */
    intnr: z.string().min(1).optional(),
    /** in hele verpakkingen, net als `hoeveelheid` */
    minimum: aantal,
    wijze: z.enum(BESTELWIJZEN),
    /** A: aanvullen tot; H: aantal per bestelling. Ontbreekt zolang het nog niet is ingevuld */
    hoeveelheid: aantal.optional(),
    reden: z.enum(Object.keys(REDENEN) as [Reden, ...Reden[]]).optional(),
    gemaakt: tijd,
    /** ook bijgewerkt bij intrekken: de nieuwste wijziging wint */
    gewijzigd: tijd,
    ingetrokken: tijd.optional(),
  })
  .refine((w) => w.gtin ?? w.zi ?? w.intnr, { message: 'wens zonder artikel' });
export type Wens = z.infer<typeof WensSchema>;
export type WensArtikel = Pick<Wens, 'gtin' | 'zi' | 'intnr'>;
export type WensWaarden = Pick<Wens, 'minimum' | 'wijze' | 'hoeveelheid' | 'reden'>;

/** Hetzelfde artikel? Het zekerste nummer dat ze allebei hebben, beslist: twee GTIN's kunnen bij één artikel horen. */
export function zelfdeWensArtikel(a: WensArtikel, b: WensArtikel): boolean {
  for (const k of ['intnr', 'zi', 'gtin'] as const) if (a[k] && b[k]) return a[k] === b[k];
  return false;
}

/** Wat er niet klopt; leeg = goed. Een lege hoeveelheid mag: die wordt dan op de pc ingevuld. */
export function wensFouten(w: Pick<WensWaarden, 'minimum' | 'wijze' | 'hoeveelheid'>): string[] {
  const goed = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX_AANTAL;
  const uit: string[] = [];
  if (!goed(w.minimum)) uit.push(`Het minimum moet een heel aantal verpakkingen zijn, van 0 tot en met ${MAX_AANTAL}.`);
  if (w.hoeveelheid === undefined) return uit;
  if (!goed(w.hoeveelheid)) uit.push(`De bestelhoeveelheid moet een heel aantal verpakkingen zijn, van 0 tot en met ${MAX_AANTAL}.`);
  else if (w.wijze === 'H' && w.hoeveelheid < 1) uit.push('Een vaste hoeveelheid is minstens 1 verpakking.');
  else if (w.wijze === 'A' && w.hoeveelheid < w.minimum) uit.push('Aanvullen tot kan niet lager zijn dan het minimum.');
  return uit;
}

/** Mag wel, maar iemand moet het weten. */
export function wensWaarschuwingen(w: Pick<WensWaarden, 'minimum' | 'wijze' | 'hoeveelheid'>): string[] {
  return w.wijze === 'A' && w.minimum > 0 && w.hoeveelheid === w.minimum
    ? ['Aanvullen tot is gelijk aan het minimum. Pharmacom bestelt dan mogelijk na bijna elke aflevering.']
    : [];
}

/** Kort, voor op een vak: "2–5", "min. 2, per 3" of "min. 2" als de hoeveelheid nog open is. */
export function wensKort(w: Pick<WensWaarden, 'minimum' | 'wijze' | 'hoeveelheid'>): string {
  if (w.hoeveelheid === undefined) return `min. ${w.minimum}`;
  return w.wijze === 'A' ? `${w.minimum}–${w.hoeveelheid}` : `min. ${w.minimum}, per ${w.hoeveelheid}`;
}

/** Bij A en H betekent de hoeveelheid iets anders. Daarom wordt hij bij wisselen leeg en vul je hem opnieuw in. */
export function wisselWijze<T extends Pick<WensWaarden, 'wijze' | 'hoeveelheid'>>(w: T, wijze: Bestelwijze): T {
  return w.wijze === wijze ? w : { ...w, wijze, hoeveelheid: undefined };
}

/** Twee wensen voor één artikel: de laatst gewijzigde; bij precies dezelfde tijd kiest elk toestel dezelfde. */
const nieuwer = (a: Wens, b: Wens) => a.gewijzigd - b.gewijzigd || (a.id < b.id ? -1 : Number(a.id > b.id));
/** Dezelfde wens uit twee bronnen: bij dezelfde wijziging blijft hij ingetrokken. */
const vervangt = (w: Wens, oud: Wens) =>
  w.gewijzigd > oud.gewijzigd || (w.gewijzigd === oud.gewijzigd && w.ingetrokken !== undefined && oud.ingetrokken === undefined);

/**
 * Voegt wensen samen, bijvoorbeeld uit een bericht van de telefoon. Per wens en per artikel geldt de nieuwste wijziging, in
 * welke volgorde de berichten ook aankomen. Wat daardoor vervalt, telt als ingetrokken.
 */
export function voegWensenSamen(bestaand: Wens[], binnen: Wens[]): Wens[] {
  const perId = new Map(bestaand.map((w) => [w.id, w]));
  for (const w of binnen) {
    const oud = perId.get(w.id);
    if (!oud || vervangt(w, oud)) perId.set(w.id, w);
  }
  const alle = [...perId.values()];
  return alle.map((w) => {
    if (w.ingetrokken !== undefined) return w;
    const door = alle.filter((x) => x.id !== w.id && zelfdeWensArtikel(x, w) && nieuwer(x, w) > 0);
    // `gewijzigd` blijft: alleen echte wijzigingen tellen mee bij het vergelijken
    return door.length ? { ...w, ingetrokken: Math.max(...door.map((x) => x.gewijzigd)) } : w;
  });
}

/** De wens die voor dit artikel geldt. */
export const wensVoor = (wensen: Wens[], a: WensArtikel): Wens | undefined =>
  wensen.filter((w) => w.ingetrokken === undefined && zelfdeWensArtikel(w, a)).sort((x, y) => nieuwer(y, x))[0];

/** Nieuwe of gewijzigde wens. Staat er al een voor dit artikel, dan vervangt deze hem. Gooit een fout als er iets niet klopt. */
export function maakWens(wensen: Wens[], artikel: WensArtikel, waarden: WensWaarden, nu: number): Wens {
  const [fout] = wensFouten(waarden);
  if (fout) throw new Error(fout);
  const zelfde = wensen.filter((w) => zelfdeWensArtikel(w, artikel));
  const oud = wensVoor(wensen, artikel);
  return WensSchema.parse({
    ...oud,
    ...Object.fromEntries(Object.entries(artikel).filter(([, v]) => v)),
    // ook leeg: een weggehaalde reden of hoeveelheid mag niet blijven staan
    minimum: waarden.minimum,
    wijze: waarden.wijze,
    hoeveelheid: waarden.hoeveelheid,
    reden: waarden.reden,
    id: oud?.id ?? uid(),
    gemaakt: oud?.gemaakt ?? nu,
    // altijd nieuwer dan wat er stond, ook als de klok van een ander toestel voorloopt
    gewijzigd: Math.max(nu, ...zelfde.map((w) => w.gewijzigd + 1)),
  });
}

export function trekIn(w: Wens, nu: number): Wens {
  const op = Math.max(nu, w.gewijzigd + 1);
  return { ...w, gewijzigd: op, ingetrokken: op };
}

// ---- opslag op de telefoon --------------------------------------------------------------------

/** Ook de ingetrokken wensen; voor de back-up en de pc. */
export const alleWensen = async (): Promise<Wens[]> => (await getDb()).getAll('wensen');

async function wijzig(f: (wensen: Wens[]) => Wens[]): Promise<void> {
  const tx = (await getDb()).transaction('wensen', 'readwrite');
  const oud = await tx.store.getAll();
  try {
    for (const w of voegWensenSamen(oud, f(oud))) void tx.store.put(w);
  } catch (e) {
    tx.abort();
    await tx.done.catch(() => {});
    throw e;
  }
  await tx.done;
  dataChanged();
}

export async function bewaarWens(artikel: WensArtikel, waarden: WensWaarden, nu = Date.now()): Promise<void> {
  await wijzig((oud) => [maakWens(oud, artikel, waarden, nu)]);
}

export async function trekWensIn(id: string, nu = Date.now()): Promise<void> {
  await wijzig((oud) => oud.filter((w) => w.id === id && w.ingetrokken === undefined).map((w) => trekIn(w, nu)));
}
