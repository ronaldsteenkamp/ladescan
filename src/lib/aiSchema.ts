/**
 * JSON-vormen van de AI-antwoorden. Gedeeld door de Worker (structured output + validatie)
 * en de app (nogmaals valideren voordat iets wordt opgeslagen).
 */
import { z } from 'zod';

export type Taak = 'vak' | 'strips' | 'label';

// ---- Vakfoto ---------------------------------------------------------------

export const DoosMetNummer = z.object({
  nr: z.number().int(),
  elastiek: z.boolean(),
  zekerheid: z.number(),
  // Alleen bij nummers met een onbekende GTIN (context `lezen`): wat er op de opdruk staat, om de GTIN aan een
  // middel te koppelen. Optioneel, zodat een oudere Worker (zonder deze velden) blijft werken.
  naam: z.string().optional(),
  sterkte: z.string().optional(),
  verpakking: z.string().optional(),
  rvg: z.string().optional(),
  product_zekerheid: z.number().optional(),
});

export const DoosZonderCode = z.object({
  /** [x, y, breedte, hoogte] in procenten van de afbeelding, linksboven = 0,0 */
  box: z.array(z.number()),
  naam: z.string(),
  sterkte: z.string(),
  verpakking: z.string(),
  rvg: z.string(),
  elastiek: z.boolean(),
  zekerheid: z.number(),
  /** 0–1: hoe zeker naam, sterkte en verpakking goed van de opdruk zijn gelezen */
  product_zekerheid: z.number(),
});

/** Eén vak van de lade, begrensd door schotjes en/of de ladewand */
export const SchotVak = z.object({
  /** [x, y, breedte, hoogte] in procenten van de afbeelding */
  box: z.array(z.number()),
});

export const VakAntwoord = z.object({
  doosjes_met_nummer: z.array(DoosMetNummer),
  doosjes_zonder_code: z.array(DoosZonderCode),
  /** letters op de voorkant van de geopende lade zelf (bijv. "A–C" of "EMTR"); leeg als niet zichtbaar */
  lade_label: z.string(),
  /** letters op andere (dichte) laden in beeld */
  andere_ladelabels: z.array(z.string()),
  /** de vakken tussen de schotjes. Optioneel, zodat een oudere Worker (zonder dit veld) blijft werken. */
  vakken: z.array(SchotVak).optional(),
  opmerking: z.string(),
});
export type VakAntwoord = z.infer<typeof VakAntwoord>;
export type DoosZonderCodeT = z.infer<typeof DoosZonderCode>;

// ---- Strips tellen (stap 4) ---------------------------------------------------

export const StripsAntwoord = z.object({
  strips: z.array(z.object({ totaal_kuipjes: z.number().int(), gevuld: z.number().int() })),
  los: z.number().int(),
  totaal_gevuld: z.number().int(),
  zekerheid: z.number(),
  opmerking: z.string(),
});
export type StripsAntwoord = z.infer<typeof StripsAntwoord>;

// ---- Vaklabel (voorkant van het vak) -------------------------------------------

export const LabelAntwoord = z.object({
  /** letterbereik op de voorkant van de lade, bijv. "A–C" of "Ab–Am"; leeg als er geen is */
  lade: z.string(),
  /** vakaanduiding zoals op het label, bijv. "F3" of "Lade F – vak 3"; leeg als er geen is */
  vak: z.string(),
  /** productnaam op het label, als die er staat */
  product: z.string(),
  /** alle leesbare tekst op het label */
  tekst: z.string(),
  zekerheid: z.number(),
});
export type LabelAntwoord = z.infer<typeof LabelAntwoord>;

export const SCHEMAS = { vak: VakAntwoord, strips: StripsAntwoord, label: LabelAntwoord } as const;

// ---- Context die de app meestuurt -------------------------------------------------

export interface VakContext {
  /** `lezen`: de app kent deze GTIN niet (of heeft er geen ZI-nummer bij): lees de opdruk van dit doosje */
  nummers: { nr: number; naam?: string; lezen?: boolean }[];
}
export interface StripsContext {
  naam?: string;
  verpakking?: number;
}
export type Context = VakContext | StripsContext | Record<string, never>;

export interface AnalyseVraag {
  taak: Taak;
  /** JPEG als base64 (zonder data:-voorvoegsel) */
  beeld: string;
  context?: Context;
}

export type AnalyseAntwoord =
  | { ok: true; taak: Taak; antwoord: unknown; model: string; pogingen: number; gebruik?: { input_tokens: number; output_tokens: number } }
  | { ok: false; fout: string; code?: string };

// ---- Inhoudelijke controle (bovenop het schema) ------------------------------------

const zeker = (z: number) => Number.isFinite(z) && z >= 0 && z <= 1;

/** Geeft een lijst met problemen; leeg = geldig. */
export function controleer(taak: Taak, data: unknown, context?: Context): string[] {
  const fouten: string[] = [];
  const r = SCHEMAS[taak].safeParse(data);
  if (!r.success) return r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);

  if (taak === 'vak') {
    const v = r.data as VakAntwoord;
    const verwacht = new Set(((context as VakContext | undefined)?.nummers ?? []).map((n) => n.nr));
    const gezien = new Set<number>();
    for (const d of v.doosjes_met_nummer) {
      if (verwacht.size && !verwacht.has(d.nr)) fouten.push(`nummer ${d.nr} bestaat niet`);
      if (gezien.has(d.nr)) fouten.push(`nummer ${d.nr} staat er dubbel in`);
      gezien.add(d.nr);
      if (!zeker(d.zekerheid)) fouten.push(`zekerheid van nummer ${d.nr} ligt niet tussen 0 en 1`);
      if (d.product_zekerheid !== undefined && !zeker(d.product_zekerheid))
        fouten.push(`product_zekerheid van nummer ${d.nr} ligt niet tussen 0 en 1`);
    }
    v.doosjes_zonder_code.forEach((d, i) => {
      if (d.box.length !== 4 || d.box.some((n) => !Number.isFinite(n) || n < -1 || n > 101))
        fouten.push(`box ${i} is geen [x, y, b, h] in procenten`);
      else if (d.box[2] <= 0 || d.box[3] <= 0) fouten.push(`box ${i} heeft geen afmeting`);
      if (!zeker(d.zekerheid)) fouten.push(`zekerheid van box ${i} ligt niet tussen 0 en 1`);
      if (!zeker(d.product_zekerheid)) fouten.push(`product_zekerheid van box ${i} ligt niet tussen 0 en 1`);
    });
  } else if (taak === 'strips') {
    const s = r.data as StripsAntwoord;
    if (!zeker(s.zekerheid)) fouten.push('zekerheid ligt niet tussen 0 en 1');
    if (s.los < 0) fouten.push('los is negatief');
    s.strips.forEach((st, i) => {
      if (st.totaal_kuipjes <= 0 || st.gevuld < 0 || st.gevuld > st.totaal_kuipjes) fouten.push(`strip ${i}: gevuld/totaal klopt niet`);
    });
  } else {
    const l = r.data as LabelAntwoord;
    if (!zeker(l.zekerheid)) fouten.push('zekerheid ligt niet tussen 0 en 1');
  }
  return fouten;
}
