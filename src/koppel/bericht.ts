/**
 * Wat de telefoon naar de pc stuurt: steeds de hele stand van één telling, met een oplopend volgnummer. De pc vervangt
 * de vorige stand. Zo kan een bericht dat dubbel of te laat aankomt nooit dubbele of verouderde aantallen geven.
 * Alleen telgegevens: velden worden stuk voor stuk overgenomen, dus geen foto's of iets wat er later bij komt.
 */
import { z } from 'zod';
import type { ProductInfo } from '../lib/products';
import type { Doos, Telling, Vak } from '../lib/types';
import { WensSchema, type Wens } from '../lib/wensen';

const DoosSchema = z.object({
  id: z.string(),
  vakId: z.string(),
  soort: z.enum(['gs1', 'ean', 'zonder_code']),
  gtin: z.string().optional(),
  serial: z.string().optional(),
  lot: z.string().optional(),
  expiry: z.string().optional(),
  status: z.enum(['nieuw', 'vol', 'aangebroken', 'twijfel', 'onbekend']),
  telStatus: z.enum(['niet_nodig', 'wachtrij', 'geteld', 'twijfel', 'niet_te_tellen']),
  aantal: z.number().optional(),
  gescand: z.number(),
  herkendAanOpdruk: z.boolean().optional(),
  gelezen: z
    .object({
      naam: z.string().optional(),
      sterkte: z.string().optional(),
      verpakking: z.string().optional(),
      rvg: z.string().optional(),
    })
    .optional(),
});
const ProductSchema = z.object({
  gtin: z.string(),
  naam: z.string(),
  zi: z.string().optional(),
  rvg: z.string().optional(),
  verpakking: z.number().optional(),
  eenheid: z.enum(['stuks', 'ml', 'g']).optional(),
  /** om op de pc andere merken te tonen; een oudere pc-versie slaat dit over */
  prk: z.string().optional(),
  onbekend: z.boolean(),
});
export const StandSchema = z.object({
  v: z.literal(1),
  soort: z.literal('stand'),
  volgnr: z.number().int().positive(),
  telling: z.object({ id: z.string(), naam: z.string(), gemaakt: z.number(), afgerond: z.number().optional() }),
  vakken: z.array(z.object({ id: z.string(), naam: z.string(), volgorde: z.number(), gemaakt: z.number() })),
  dozen: z.array(DoosSchema),
  producten: z.array(ProductSchema),
});
export type Stand = z.infer<typeof StandSchema>;

export function maakStand(telling: Telling, vakken: Vak[], dozen: Doos[], producten: Map<string, ProductInfo>, volgnr: number): Stand {
  const gtins = new Set(dozen.map((d) => d.gtin).filter((g): g is string => !!g));
  const ruw: Stand = {
    v: 1,
    soort: 'stand',
    volgnr,
    telling,
    vakken,
    dozen,
    producten: [...gtins].map((g) => producten.get(g)).filter((p): p is ProductInfo => !!p),
  };
  // het schema laat alleen de genoemde velden door
  return StandSchema.parse(ruw);
}

/** Volgnummer dat ook na opnieuw openen van de app hoger is dan het vorige. */
export function volgendNummer(vorige: number, nu = Date.now()): number {
  return Math.max(vorige + 1, nu);
}

/** De nieuwste stand per telling. */
export type Standen = Record<string, Stand>;

/** Neemt een stand over, behalve als er al een nieuwere (of dezelfde) is. */
export function neemOver(standen: Standen, nieuw: Stand): Standen {
  const oud = standen[nieuw.telling.id];
  return oud && oud.volgnr >= nieuw.volgnr ? standen : { ...standen, [nieuw.telling.id]: nieuw };
}

/** Alleen "de telefoon is er", als er nog geen telling loopt. */
export const HALLO = { v: 1, soort: 'hallo' } as const;
/**
 * Het toegangstoken van de telefoon, waarmee de pc het gedeelde assortiment zelf kan ophalen. Alleen in het versleutelde
 * bericht, nooit in het telbestand. Een oudere pc-versie slaat dit veld over.
 */
const toegang = z.string().min(1).max(200).optional();
/**
 * Gewenste voorraad: naast de stand, want een wens hoort niet bij een telling. Altijd alle wensen, ook de ingetrokken. Een
 * oudere pc-versie slaat dit veld over. Een wens die deze versie niet kent, valt weg; de telling komt gewoon binnen.
 */
const wensen = z
  .array(z.unknown())
  .transform((l) => l.map((w) => WensSchema.safeParse(w)).flatMap((r) => (r.success ? [r.data] : [])))
  .optional();
export const BerichtSchema = z.discriminatedUnion('soort', [
  StandSchema.extend({ toegang, wensen }),
  z.object({ v: z.literal(1), soort: z.literal('hallo'), toegang, wensen }),
]);
export type Bericht = z.infer<typeof BerichtSchema>;
export const maakBericht = (b: Stand | typeof HALLO, token: string, wensen: Wens[]): Bericht => ({
  ...b,
  toegang: token || undefined,
  wensen: wensen.length ? wensen : undefined,
});

// ---- telbestand --------------------------------------------------------------------------

const TelbestandSchema = StandSchema.extend({ wensen });
export interface Telbestand {
  stand: Stand;
  wensen: Wens[];
}

/** Dezelfde gegevens als bestand, voor als live koppelen niet kan of niet mag. */
export function telbestand({ stand: s, wensen }: Telbestand): File {
  const naam = s.telling.naam
    .replace(/[^\p{L}\p{N} _-]+/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  return new File([JSON.stringify(wensen.length ? { ...s, wensen } : s)], `${naam || 'telling'}-telbestand.json`, {
    type: 'application/json',
  });
}

export async function leesTelbestand(f: Blob): Promise<Telbestand> {
  try {
    const { wensen = [], ...stand } = TelbestandSchema.parse(JSON.parse(await f.text()));
    return { stand, wensen };
  } catch {
    throw new Error('Dit is geen telbestand van Ladescan. Kies het bestand dat eindigt op “telbestand.json”.');
  }
}
