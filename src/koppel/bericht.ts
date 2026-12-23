/**
 * Wat de telefoon naar de pc stuurt: steeds de hele stand van één telling, met een oplopend volgnummer. De pc vervangt
 * de vorige stand. Zo kan een bericht dat dubbel of te laat aankomt nooit dubbele of verouderde aantallen geven.
 * Alleen telgegevens: velden worden stuk voor stuk overgenomen, dus geen foto's of iets wat er later bij komt.
 */
import { z } from 'zod';
import type { ProductInfo } from '../lib/products';
import type { Doos, Telling, Vak } from '../lib/types';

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

// ---- in stukken over het datakanaal ------------------------------------------------------

/** tekens per stuk; ruim onder de grens van 64 KB die elke browser aankan */
const STUK = 12_000;
/** een telling van duizenden doosjes is een paar MB; meer hoort er niet te komen */
const MAX_STUKKEN = 2000;

export function inStukken(tekst: string, id: string): string[] {
  const n = Math.max(1, Math.ceil(tekst.length / STUK));
  return Array.from({ length: n }, (_, i) => JSON.stringify({ id, i, n, t: tekst.slice(i * STUK, (i + 1) * STUK) }));
}

const StukSchema = z.object({
  id: z.string(),
  i: z.number().int().nonnegative(),
  n: z.number().int().positive().max(MAX_STUKKEN),
  t: z.string(),
});

/** Plakt stukken weer aan elkaar. Een half bericht (verbinding weg) vervalt zodra er een nieuw begint. */
export function plakker(): (stuk: string) => string | undefined {
  let id = '';
  let delen: string[] = [];
  return (stuk) => {
    const s = StukSchema.parse(JSON.parse(stuk));
    if (s.id !== id) {
      id = s.id;
      delen = [];
    }
    // het kanaal levert op volgorde; klopt die niet, dan is dit bericht onbruikbaar
    if (s.i !== delen.length) {
      id = '';
      return undefined;
    }
    delen.push(s.t);
    if (delen.length < s.n) return undefined;
    id = '';
    return delen.join('');
  };
}
