/**
 * Gedeeld assortiment: de beheerder zet het ingelezen Pharmacom- en Brocacef-assortiment in de Worker,
 * zodat elk toestel met het toegangstoken het bij de eerste start zelf ophaalt.
 * - Ophalen (GET /assortiment) met het gewone toegangstoken of met BEHEERTOKEN (het wachtwoord van de beheerder,
 *   dat die zelf op elk toestel intikt).
 * - Plaatsen (PUT /assortiment/pharmacom of /assortiment/brocacef) en wissen (DELETE) alleen met BEHEERTOKEN.
 * - Maximaal MAX_PER_MINUUT verzoeken per minuut per IP-adres, zodat een kort wachtwoord niet te raden is.
 * - De inhoud valt onder de licentie van Z-Index: hij staat alleen in KV, achter het token, en wordt nooit gelogd.
 */

export interface KvOpslag {
  get(sleutel: string): Promise<string | null>;
  put(sleutel: string, waarde: string): Promise<void>;
  delete(sleutel: string): Promise<void>;
}

export const BRONNEN = ['pharmacom', 'brocacef'] as const;
export type Bron = (typeof BRONNEN)[number];

/** Grootste toegestane upload per bron (KV staat 25 MiB per waarde toe). */
export const MAX_ASSORTIMENT_BYTES = 20 * 1024 * 1024;
const MAX_ARTIKELEN = 100_000;

export interface GedeeldeBron {
  /** "assortiment" | "taxe" | "brocacef" */
  soort: string;
  bestand: string;
  rapportDatum?: string;
  /** moment van plaatsen (ms) */
  geplaatst: number;
  artikelen: Record<string, unknown>[];
}

export interface GedeeldAssortiment {
  ok: true;
  /** verandert bij elke nieuwe upload; de app vergelijkt dit met wat hij al heeft */
  versie: string;
  pharmacom?: GedeeldeBron;
  brocacef?: GedeeldeBron;
}

const TEKST = (v: unknown) => typeof v === 'string';

/** Controleert een upload. Geeft een foutmelding of de opgeschoonde bron terug. */
export function controleerUpload(bron: Bron, data: unknown, nu: number): GedeeldeBron | string {
  if (!data || typeof data !== 'object') return 'Verwacht een JSON-object';
  const d = data as Record<string, unknown>;
  if (!TEKST(d.soort) || !TEKST(d.bestand)) return 'soort en bestand ontbreken';
  const soortKlopt = bron === 'brocacef' ? d.soort === 'brocacef' : d.soort === 'assortiment' || d.soort === 'taxe';
  if (!soortKlopt) return `Soort "${String(d.soort)}" hoort niet bij ${bron}`;
  if (d.rapportDatum !== undefined && !TEKST(d.rapportDatum)) return 'rapportDatum moet tekst zijn';
  if (!Array.isArray(d.artikelen) || d.artikelen.length === 0) return 'Geen artikelen';
  if (d.artikelen.length > MAX_ARTIKELEN) return 'Te veel artikelen';
  for (const a of d.artikelen as unknown[]) {
    const x = a as Record<string, unknown> | null;
    if (!x || typeof x !== 'object' || !TEKST(x.zi) || !/^\d{8}$/.test(x.zi as string) || !TEKST(x.naam))
      return 'Elk artikel heeft een ZI-nummer (8 cijfers) en een naam nodig';
  }
  return {
    soort: d.soort as string,
    bestand: (d.bestand as string).slice(0, 200),
    rapportDatum: d.rapportDatum as string | undefined,
    geplaatst: nu,
    artikelen: d.artikelen as Record<string, unknown>[],
  };
}

const sleutel = (b: Bron) => `assortiment:${b}`;

/** Versie: de plaatsingsmomenten van beide bronnen, zodat elke upload of wis-actie een nieuwe versie geeft. */
async function versie(kv: KvOpslag): Promise<string> {
  return (await kv.get('assortiment:versie')) ?? 'leeg';
}

export async function haalOp(kv: KvOpslag): Promise<{ versie: string; tekst: string }> {
  const [v, ph, br] = await Promise.all([versie(kv), kv.get(sleutel('pharmacom')), kv.get(sleutel('brocacef'))]);
  // de bronnen staan al als JSON-tekst in KV: niet opnieuw parsen, alleen samenvoegen
  const delen = [`"ok":true`, `"versie":${JSON.stringify(v)}`];
  if (ph) delen.push(`"pharmacom":${ph}`);
  if (br) delen.push(`"brocacef":${br}`);
  return { versie: v, tekst: `{${delen.join(',')}}` };
}

export async function plaats(kv: KvOpslag, bron: Bron, inhoud: GedeeldeBron): Promise<string> {
  await kv.put(sleutel(bron), JSON.stringify(inhoud));
  const v = `${bron}-${inhoud.geplaatst}`;
  await kv.put('assortiment:versie', v);
  return v;
}

export async function wis(kv: KvOpslag, bron: Bron, nu: number): Promise<string> {
  await kv.delete(sleutel(bron));
  const v = `wis-${bron}-${nu}`;
  await kv.put('assortiment:versie', v);
  return v;
}
