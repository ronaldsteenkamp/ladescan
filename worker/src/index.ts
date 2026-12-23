/**
 * Ladescan-proxy: stuurt foto's van lades en strips door naar een AI-model.
 * - Aanbieder (AANBIEDER): "claude" (Claude API, secret ANTHROPIC_API_KEY), "workers-ai" (gratis Cloudflare
 *   Workers AI via de AI-binding), "gemini" of "auto" (standaard): Claude als er een API-sleutel is, anders Gemini,
 *   anders Workers AI.
 * - Met secret GEMINI_API_KEY gaat Google Gemini (gratis niveau) voor; Workers AI is dan de reserve bij een storing
 *   of als de limiet op is (en andersom).
 * - De API-sleutel staat alleen hier (secret ANTHROPIC_API_KEY), nooit in de app.
 * - Alleen verzoeken met het gedeelde toegangstoken (secret TOEGANGSTOKEN) worden doorgelaten.
 *   Bij het wisselen van token blijft het vorige (TOEGANGSTOKEN_VORIG) tijdelijk ook geldig.
 * - Alleen browsers van de toegestane herkomsten (TOEGESTANE_HERKOMST) krijgen CORS-toegang.
 * - Maximaal MAX_PER_MINUUT verzoeken per minuut per IP-adres; verzoeken groter dan MAX_VERZOEK_BYTES worden geweigerd.
 * - Foto's en tokens worden nooit gelogd.
 * - Daarnaast bewaart de Worker het gedeelde assortiment (zie assortiment.ts): ophalen met het toegangstoken,
 *   plaatsen alleen met BEHEERTOKEN.
 * - Antwoord als gestructureerde JSON, gecontroleerd; bij een ongeldig antwoord één keer opnieuw.
 */
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { controleer, SCHEMAS, type AnalyseAntwoord, type AnalyseVraag, type Context, type Taak } from '../../src/lib/aiSchema';
import { BRONNEN, controleerUpload, haalOp, MAX_ASSORTIMENT_BYTES, plaats, wis, type KvOpslag } from './assortiment';
import { leesKoppelPad, MAX_PAKKET, PC_HERKOMST } from './koppel';
import { maakPrompt, SYSTEEM } from './prompts';

interface RateLimiter {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

/** Cloudflare Workers AI-binding (zie [ai] in wrangler.toml) */
/** het deel van een Durable Object-binding dat we gebruiken */
export interface KamerRuimte {
  idFromName(naam: string): unknown;
  get(id: never): { fetch(req: Request): Promise<Response> };
}

export interface WorkersAi {
  run(model: string, input: unknown): Promise<unknown>;
}

export interface Env {
  /** leeg = geen Claude; met AANBIEDER "auto" valt de Worker dan terug op Workers AI */
  ANTHROPIC_API_KEY?: string;
  /** "auto" (standaard), "claude" of "workers-ai" */
  AANBIEDER?: string;
  /** Workers AI-binding (gratis tot een daglimiet) */
  AI?: WorkersAi;
  /** beeldmodel van Workers AI, standaard STANDAARD_WORKERS_AI_MODEL */
  WORKERS_AI_MODEL?: string;
  /** optioneel: Google Gemini (gratis niveau); met AANBIEDER "auto" de eerste keus als er geen Claude-sleutel is */
  GEMINI_API_KEY?: string;
  /** standaard STANDAARD_GEMINI_MODEL */
  GEMINI_MODEL?: string;
  TOEGANGSTOKEN: string;
  /** optioneel: het vorige token, tijdelijk nog geldig tijdens het wisselen (zie docs/beheer.md) */
  TOEGANGSTOKEN_VORIG?: string;
  /** standaard claude-sonnet-5-5 */
  MODEL?: string;
  /** low | medium | high | xhigh | max; leeg = standaard van het model */
  EFFORT?: string;
  /** "default" (standaard) of "uit": server-side fallback bij een weigering */
  FALLBACK?: string;
  /** komma-gescheiden lijst met toegestane herkomsten (Origin), bijv. https://ronaldsteenkamp.github.io */
  TOEGESTANE_HERKOMST?: string;
  MAX_PER_MINUUT?: string;
  /** optionele Cloudflare rate-limit-binding (zie wrangler.toml) */
  LIMIET?: RateLimiter;
  /** KV-opslag voor het gedeelde assortiment (zie wrangler.toml) */
  ASSORTIMENT?: KvOpslag;
  /** kamers voor het koppelen van telefoon en pc (zie koppel.ts) */
  KOPPELKAMER?: KamerRuimte;
  /** eigen, ruimere limiet voor het koppelen: elke wijziging in de telling is een verzoek */
  KOPPEL_LIMIET?: RateLimiter;
  /** token waarmee alleen de beheerder het gedeelde assortiment mag plaatsen of wissen */
  BEHEERTOKEN?: string;
}

export const STANDAARD_MODEL = 'claude-sonnet-5-5';
/** getest 18-12-2026: leest naam, sterkte en verpakking van doosjes goed, ondersteunt een JSON-schema; ~70–160 neurons per foto */
export const STANDAARD_WORKERS_AI_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
export const STANDAARD_GEMINI_MODEL = 'gemini-3.5-flash-lite';
/** pauze voor de tweede poging als Gemini overbelast is (in de tests 0) */
export let GEMINI_PAUZE_MS = 2000;
export function zetGeminiPauze(ms: number): void {
  GEMINI_PAUZE_MS = ms;
}
const MAX_BEELD_TEKENS = 10 * 1024 * 1024; // ~7,5 MB JPEG als base64
/** hele verzoek (foto + context), in bytes */
export const MAX_VERZOEK_BYTES = MAX_BEELD_TEKENS + 256 * 1024;
const TAKEN: Taak[] = ['vak', 'strips', 'label'];

// ---- hulpfuncties ----------------------------------------------------------------

const tekst = new TextEncoder();

/** Vergelijkt twee tokens in constante tijd (via hun SHA-256, dus ook onafhankelijk van de lengte). */
export async function gelijk(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const [ha, hb] = await Promise.all([crypto.subtle.digest('SHA-256', tekst.encode(a)), crypto.subtle.digest('SHA-256', tekst.encode(b))]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let verschil = 0;
  for (let i = 0; i < x.length; i++) verschil |= x[i] ^ y[i];
  return verschil === 0;
}

/** Is dit token geldig? Het huidige token, of tijdens het wisselen het vorige. */
export async function tokenGeldig(env: Env, token: string): Promise<boolean> {
  const geldig = [env.TOEGANGSTOKEN, env.TOEGANGSTOKEN_VORIG].filter((t): t is string => !!t);
  // altijd alle tokens vergelijken, zodat de tijd niet verraadt welke klopte
  const uitslagen = await Promise.all(geldig.map((t) => gelijk(token, t)));
  return uitslagen.includes(true);
}

function herkomsten(env: Env): string[] {
  return (env.TOEGESTANE_HERKOMST ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const VEILIG = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

/** CORS alleen voor toegestane herkomsten; zonder lijst krijgt geen enkele browser toegang. */
function corsHeaders(lijst: string[], origin: string | null): Record<string, string> {
  const h: Record<string, string> = { ...VEILIG, Vary: 'Origin' };
  if (origin && lijst.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'POST, GET, PUT, DELETE, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type, If-None-Match, X-Aanbieder';
    h['Access-Control-Expose-Headers'] = 'ETag';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}

/** Leest de body, maar stopt zodra die groter wordt dan `max` bytes (ook als Content-Length ontbreekt of liegt). */
export async function leesBegrensd(req: Request, max: number): Promise<string | null> {
  const lengte = Number(req.headers.get('Content-Length') ?? '0');
  if (lengte > max) return null;
  if (!req.body) return '';
  const lezer = req.body.getReader();
  const delen: Uint8Array[] = [];
  let totaal = 0;
  for (;;) {
    const { done, value } = await lezer.read();
    if (done) break;
    totaal += value.byteLength;
    if (totaal > max) {
      await lezer.cancel().catch(() => undefined);
      return null;
    }
    delen.push(value);
  }
  const alles = new Uint8Array(totaal);
  let pos = 0;
  for (const d of delen) {
    alles.set(d, pos);
    pos += d.byteLength;
  }
  return new TextDecoder().decode(alles);
}

/** Logt alleen het soort fout, nooit de inhoud van het verzoek (geen foto's, geen tokens). */
function logFout(code: string, e: unknown): void {
  const naam = e instanceof Error ? e.name : typeof e;
  const status = e instanceof Anthropic.APIError ? ` ${e.status ?? ''}` : '';
  console.error(`ladescan: ${code}: ${naam}${status}`);
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
}

/** Eenvoudige teller per isolate als er geen rate-limit-binding is. */
const tellers = new Map<string, { minuut: number; aantal: number }>();
async function binnenLimiet(env: Env, sleutel: string, limiet = env.LIMIET, max = Number(env.MAX_PER_MINUUT ?? '20')): Promise<boolean> {
  if (limiet) return (await limiet.limit({ key: sleutel })).success;
  const minuut = Math.floor(Date.now() / 60_000);
  const t = tellers.get(sleutel);
  if (!t || t.minuut !== minuut) {
    tellers.set(sleutel, { minuut, aantal: 1 });
    return true;
  }
  t.aantal++;
  return t.aantal <= max;
}

// ---- het model aanroepen ------------------------------------------------------------

export class OngeldigAntwoord extends Error {}
export class Geweigerd extends Error {}

export interface ModelUitkomst {
  data: unknown;
  model: string;
  gebruik?: { input_tokens: number; output_tokens: number };
}
export type ModelAanroep = (env: Env, taak: Taak, beeld: string, context?: Context) => Promise<ModelUitkomst>;

export const roepClaude: ModelAanroep = async (env, taak, beeld, context) => {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 120_000 });
  const fallback = (env.FALLBACK ?? 'default') !== 'uit';
  const effort = env.EFFORT?.trim() as 'low' | 'medium' | 'high' | 'xhigh' | 'max' | undefined;
  let msg;
  try {
    msg = await client.beta.messages.parse({
      model: env.MODEL?.trim() || STANDAARD_MODEL,
      max_tokens: 16000,
      system: SYSTEEM,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: beeld } },
            { type: 'text', text: maakPrompt(taak, context) },
          ],
        },
      ],
      output_config: { format: betaZodOutputFormat(SCHEMAS[taak]), ...(effort ? { effort } : {}) },
      ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    });
  } catch (e) {
    // Fouten van de API zelf doorgeven; een JSON-/parsefout telt als ongeldig antwoord
    if (e instanceof Anthropic.APIError) throw e;
    throw new OngeldigAntwoord(String(e));
  }
  if (msg.stop_reason === 'refusal') throw new Geweigerd(msg.stop_details?.explanation ?? 'Het model weigerde deze foto te beoordelen');
  if (msg.stop_reason === 'max_tokens') throw new OngeldigAntwoord('Antwoord afgebroken (max_tokens)');
  if (msg.parsed_output == null) throw new OngeldigAntwoord('Geen geldige JSON ontvangen');
  return {
    data: msg.parsed_output,
    model: msg.model,
    gebruik: { input_tokens: msg.usage.input_tokens, output_tokens: msg.usage.output_tokens },
  };
};

/** Fout van Workers AI (bijv. de gratis daglimiet is op). */
export class WorkersAiFout extends Error {
  constructor(
    message: string,
    readonly limiet: boolean,
  ) {
    super(message);
    this.name = 'WorkersAiFout';
  }
}

/** JSON uit een modelantwoord: een object, of tekst met (eventueel tussen ```-blokken) een JSON-object. */
export function leesJson(antwoord: unknown): unknown {
  if (antwoord && typeof antwoord === 'object') return antwoord;
  if (typeof antwoord !== 'string') throw new OngeldigAntwoord('Geen antwoord ontvangen');
  const begin = antwoord.indexOf('{');
  const eind = antwoord.lastIndexOf('}');
  if (begin < 0 || eind <= begin) throw new OngeldigAntwoord('Geen JSON in het antwoord');
  try {
    return JSON.parse(antwoord.slice(begin, eind + 1));
  } catch {
    throw new OngeldigAntwoord('Geen geldige JSON ontvangen');
  }
}

/** JSON-schema per taak voor Workers AI (zonder $schema-veld). */
function jsonSchema(taak: Taak): Record<string, unknown> {
  const s = z.toJSONSchema(SCHEMAS[taak]) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

/** Gratis Cloudflare Workers AI met een open beeldmodel. Minder nauwkeurig dan Claude, maar zonder API-sleutel. */
export const roepWorkersAi: ModelAanroep = async (env, taak, beeld, context) => {
  if (!env.AI) throw new WorkersAiFout('Workers AI is niet gekoppeld aan de Worker', false);
  const model = env.WORKERS_AI_MODEL?.trim() || STANDAARD_WORKERS_AI_MODEL;
  let r: {
    response?: unknown;
    choices?: { message?: { content?: unknown } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  try {
    r = (await env.AI.run(model, {
      messages: [
        { role: 'system', content: SYSTEEM },
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${beeld}` } },
            { type: 'text', text: maakPrompt(taak, context) },
          ],
        },
      ],
      response_format: { type: 'json_schema', json_schema: jsonSchema(taak) },
      max_tokens: 4000,
      temperature: 0.1,
    })) as typeof r;
  } catch (e) {
    const tekst = String(e instanceof Error ? e.message : e);
    // 4006: gratis daglimiet (neurons) op; 3040/429: te druk
    const limiet = /4006|neuron|daily|limit|3040|429|capacity/i.test(tekst);
    throw new WorkersAiFout(limiet ? 'Workers AI: daglimiet bereikt of te druk' : 'Workers AI-fout', limiet);
  }
  const inhoud = r.response ?? r.choices?.[0]?.message?.content;
  return {
    data: leesJson(inhoud),
    model,
    gebruik: r.usage ? { input_tokens: r.usage.prompt_tokens ?? 0, output_tokens: r.usage.completion_tokens ?? 0 } : undefined,
  };
};

/** Fout van Gemini (bijv. de gratis limiet is op). */
export class GeminiFout extends WorkersAiFout {
  constructor(message: string, limiet: boolean) {
    super(message, limiet);
    this.name = 'GeminiFout';
  }
}

interface GeminiAntwoord {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

/** Gemini tekent vakjes het nauwkeurigst in zijn eigen formaat; dat rekent de Worker om (zie vanGeminiBox). */
const GEMINI_BOX =
  '\n\nLet op, voor "box": geef elk vakje als [ymin, xmin, ymax, xmax], genormaliseerd op 0–1000 ' +
  '(dus NIET in procenten en NIET als x, y, breedte, hoogte).';

/** [ymin, xmin, ymax, xmax] op 0–1000 → [x, y, breedte, hoogte] in procenten. */
export function vanGeminiBox(b: unknown): unknown {
  if (!Array.isArray(b) || b.length !== 4 || b.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return b;
  const knip = (n: number) => Math.min(1000, Math.max(0, n)) / 10;
  const [y1, x1, y2, x2] = (b as number[]).map(knip);
  const rond = (n: number) => Math.round(n * 10) / 10;
  return [rond(Math.min(x1, x2)), rond(Math.min(y1, y2)), rond(Math.abs(x2 - x1)), rond(Math.abs(y2 - y1))];
}

function zetGeminiBoxenOm(taak: Taak, data: unknown): unknown {
  if (taak !== 'vak' || !data || typeof data !== 'object') return data;
  const d = data as { doosjes_zonder_code?: { box?: unknown }[]; vakken?: { box?: unknown }[] };
  for (const lijst of [d.doosjes_zonder_code, d.vakken])
    if (Array.isArray(lijst)) for (const x of lijst) if (x && typeof x === 'object') x.box = vanGeminiBox(x.box);
  return data;
}

/** Google Gemini (generateContent) op het gratis niveau. `haal` is te vervangen in de tests. */
export function maakGeminiAanroep(haal: typeof fetch = (...a) => fetch(...a)): ModelAanroep {
  return async (env, taak, beeld, context) => {
    const sleutel = env.GEMINI_API_KEY;
    if (!sleutel) throw new GeminiFout('Gemini-sleutel ontbreekt in de Worker', false);
    const model = env.GEMINI_MODEL?.trim() || STANDAARD_GEMINI_MODEL;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const vraag = (metSchema: boolean) =>
      haal(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': sleutel },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEEM }] },
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: 'image/jpeg', data: beeld } },
                { text: maakPrompt(taak, context) + (taak === 'vak' ? GEMINI_BOX : '') },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            ...(metSchema ? { responseJsonSchema: jsonSchema(taak) } : {}),
            maxOutputTokens: 8000,
          },
        }),
      });
    let r: Response;
    try {
      r = await vraag(true);
      // schema niet geaccepteerd: nog eens zonder (de opdracht vraagt ook om JSON, en controleer() checkt het antwoord)
      if (r.status === 400) r = await vraag(false);
      // model even overbelast (503) of interne fout (500): na een korte pauze nog één keer
      if (r.status === 503 || r.status === 500) {
        await new Promise((klaar) => setTimeout(klaar, GEMINI_PAUZE_MS));
        r = await vraag(true);
      }
    } catch {
      throw new GeminiFout('Gemini is niet bereikbaar', false);
    }
    if (r.status === 429) throw new GeminiFout('Gemini: limiet bereikt', true);
    if (r.status === 503) throw new GeminiFout('Gemini: te druk, probeer het zo opnieuw', true);
    if (!r.ok) throw new GeminiFout(`Gemini-fout ${r.status}`, false);
    const a = (await r.json()) as GeminiAntwoord;
    const c = a.candidates?.[0];
    if (!c)
      throw new Geweigerd(
        a.promptFeedback?.blockReason ? `Gemini weigerde de foto (${a.promptFeedback.blockReason})` : 'Gemini gaf geen antwoord',
      );
    if (c.finishReason === 'MAX_TOKENS') throw new OngeldigAntwoord('Antwoord afgebroken (MAX_TOKENS)');
    const tekst = (c.content?.parts ?? [])
      .filter((p) => !p.thought)
      .map((p) => p.text ?? '')
      .join('');
    const u = a.usageMetadata;
    return {
      data: zetGeminiBoxenOm(taak, leesJson(tekst)),
      model,
      gebruik: u ? { input_tokens: u.promptTokenCount ?? 0, output_tokens: u.candidatesTokenCount ?? 0 } : undefined,
    };
  };
}
export const roepGemini = maakGeminiAanroep();

/** Eerst `eerste`; faalt die door een storing of limiet (niet bij een ongeldig antwoord of weigering), dan `reserve`. */
export function metReserve(eerste: ModelAanroep, reserve: ModelAanroep): ModelAanroep {
  return async (env, taak, beeld, context) => {
    try {
      return await eerste(env, taak, beeld, context);
    } catch (e) {
      if (!(e instanceof WorkersAiFout)) throw e;
      return reserve(env, taak, beeld, context);
    }
  };
}

/** Welke aanbieder deze Worker gebruikt, of undefined als er geen AI beschikbaar is. */
export function kiesAanbieder(env: Env): 'claude' | 'workers-ai' | 'gemini' | undefined {
  const keuze = (env.AANBIEDER ?? 'auto').trim().toLowerCase();
  if (keuze === 'claude') return env.ANTHROPIC_API_KEY ? 'claude' : undefined;
  if (keuze === 'gemini') return env.GEMINI_API_KEY ? 'gemini' : undefined;
  if (keuze === 'workers-ai') return env.AI ? 'workers-ai' : undefined;
  // auto: Claude (betaald) als er een sleutel is; anders Gemini (gratis, herkent het best); anders Workers AI
  if (env.ANTHROPIC_API_KEY) return 'claude';
  if (env.GEMINI_API_KEY) return 'gemini';
  return env.AI ? 'workers-ai' : undefined;
}

/** De aanroep voor een aanbieder: Gemini en Workers AI zijn elkaars reserve (bij een storing of limiet). */
export function aanroepVoor(env: Env, aanbieder: ReturnType<typeof kiesAanbieder>): ModelAanroep | undefined {
  if (aanbieder === 'claude') return roepClaude;
  if (aanbieder === 'gemini') return env.AI ? metReserve(roepGemini, roepWorkersAi) : roepGemini;
  if (aanbieder === 'workers-ai') return env.GEMINI_API_KEY ? metReserve(roepWorkersAi, roepGemini) : roepWorkersAi;
  return undefined;
}

/** Het reservemodel voor de statusroute, of null. */
function reserveModel(env: Env, aanbieder: ReturnType<typeof kiesAanbieder>): string | null {
  if (aanbieder === 'gemini' && env.AI) return env.WORKERS_AI_MODEL?.trim() || STANDAARD_WORKERS_AI_MODEL;
  if (aanbieder === 'workers-ai' && env.GEMINI_API_KEY) return env.GEMINI_MODEL?.trim() || STANDAARD_GEMINI_MODEL;
  return null;
}

/** Vraagt het model en controleert het antwoord; bij een ongeldig antwoord één keer opnieuw. */
export async function analyseer(env: Env, vraag: AnalyseVraag, aanroep: ModelAanroep = roepClaude): Promise<AnalyseAntwoord> {
  let laatsteFout = '';
  for (let poging = 1; poging <= 2; poging++) {
    try {
      const u = await aanroep(env, vraag.taak, vraag.beeld, vraag.context);
      const fouten = controleer(vraag.taak, u.data, vraag.context);
      if (fouten.length === 0) {
        return { ok: true, taak: vraag.taak, antwoord: u.data, model: u.model, pogingen: poging, gebruik: u.gebruik };
      }
      laatsteFout = `Ongeldig antwoord: ${fouten.slice(0, 5).join('; ')}`;
    } catch (e) {
      if (e instanceof OngeldigAntwoord) {
        laatsteFout = e.message;
        continue;
      }
      if (e instanceof Geweigerd) return { ok: false, fout: e.message, code: 'geweigerd' };
      throw e;
    }
  }
  return { ok: false, fout: laatsteFout, code: 'ongeldig' };
}

// ---- HTTP ------------------------------------------------------------------------------

export async function verwerk(req: Request, env: Env, aanroepTest?: ModelAanroep): Promise<Response> {
  const origin = req.headers.get('Origin');
  const url = new URL(req.url);
  const koppelPad = leesKoppelPad(url.pathname);
  // het scherm van Ladescan voor pc mag alleen bij het doorgeefpunt en het gedeelde assortiment ophalen (niet plaatsen)
  const ophalen = url.pathname === '/assortiment' && ['GET', 'OPTIONS'].includes(req.method);
  const lijst = koppelPad || ophalen ? [...herkomsten(env), PC_HERKOMST] : herkomsten(env);
  const cors = corsHeaders(lijst, origin);
  if (origin && !lijst.includes(origin)) return json({ ok: false, fout: 'Herkomst niet toegestaan', code: 'herkomst' }, 403, cors);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  if (koppelPad) return verwerkKoppel(req, env, koppelPad.kamer, cors);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (url.pathname === '/assortiment' || url.pathname.startsWith('/assortiment/')) return verwerkAssortiment(req, env, url, token, cors);

  const route = url.pathname === '/status' ? 'GET' : url.pathname === '/analyse' ? 'POST' : null;
  if (!route) return json({ ok: false, fout: 'Niet gevonden', code: 'pad' }, 404, cors);
  if (req.method !== route)
    return json({ ok: false, fout: 'Methode niet toegestaan', code: 'methode' }, 405, { ...cors, Allow: `${route}, OPTIONS` });

  if (!(await tokenGeldig(env, token))) return json({ ok: false, fout: 'Ongeldig toegangstoken', code: 'token' }, 401, cors);

  if (route === 'GET') {
    const aanbieder = kiesAanbieder(env);
    const model =
      aanbieder === 'workers-ai'
        ? env.WORKERS_AI_MODEL?.trim() || STANDAARD_WORKERS_AI_MODEL
        : aanbieder === 'gemini'
          ? env.GEMINI_MODEL?.trim() || STANDAARD_GEMINI_MODEL
          : env.MODEL?.trim() || STANDAARD_MODEL;
    const reserve = reserveModel(env, aanbieder);
    // "sleutel": er is een AI om mee te analyseren (Claude-sleutel, Workers AI of Gemini)
    return json(
      { ok: true, model, aanbieder: aanbieder ?? null, reserve, sleutel: !!aanbieder, assortiment: !!env.ASSORTIMENT },
      200,
      cors,
    );
  }

  const ip = req.headers.get('CF-Connecting-IP') ?? 'onbekend';
  if (!(await binnenLimiet(env, ip)))
    return json({ ok: false, fout: 'Te veel verzoeken; wacht een minuut', code: 'limiet' }, 429, { ...cors, 'Retry-After': '60' });

  const soort = (req.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
  if (soort !== 'application/json') return json({ ok: false, fout: 'Verwacht JSON', code: 'verzoek' }, 415, cors);

  const body = await leesBegrensd(req, MAX_VERZOEK_BYTES);
  if (body === null) return json({ ok: false, fout: 'Foto is te groot', code: 'te_groot' }, 413, cors);

  let vraag: AnalyseVraag;
  try {
    vraag = JSON.parse(body) as AnalyseVraag;
  } catch {
    return json({ ok: false, fout: 'Verzoek is geen geldige JSON', code: 'verzoek' }, 400, cors);
  }
  if (!vraag || typeof vraag !== 'object' || !TAKEN.includes(vraag.taak))
    return json({ ok: false, fout: 'Onbekende taak', code: 'verzoek' }, 400, cors);
  if (typeof vraag.beeld !== 'string' || vraag.beeld.length < 100)
    return json({ ok: false, fout: 'Geen foto meegestuurd', code: 'verzoek' }, 400, cors);
  if (vraag.beeld.length > MAX_BEELD_TEKENS) return json({ ok: false, fout: 'Foto is te groot', code: 'te_groot' }, 413, cors);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(vraag.beeld.slice(-64)))
    return json({ ok: false, fout: 'Foto is geen base64-JPEG', code: 'verzoek' }, 400, cors);
  // Testoptie (alleen met geldig token, al gecontroleerd): header X-Aanbieder dwingt één aanbieder af, zonder reserve
  const gevraagd = (req.headers.get('X-Aanbieder') ?? '').trim().toLowerCase();
  const aanbieder = gevraagd ? kiesAanbieder({ ...env, AANBIEDER: gevraagd }) : kiesAanbieder(env);
  if (gevraagd && !aanbieder) return json({ ok: false, fout: `Aanbieder ${gevraagd} is niet beschikbaar`, code: 'sleutel' }, 400, cors);
  const aanroep =
    aanroepTest ?? (gevraagd === 'gemini' ? roepGemini : gevraagd === 'workers-ai' ? roepWorkersAi : aanroepVoor(env, aanbieder));
  if (!aanroep) return json({ ok: false, fout: 'API-sleutel ontbreekt in de Worker', code: 'sleutel' }, 500, cors);

  try {
    const r = await analyseer(env, vraag, aanroep);
    return json(r, r.ok ? 200 : 422, cors);
  } catch (e) {
    if (e instanceof WorkersAiFout) {
      logFout(e.limiet ? 'workers_ai_limiet' : 'workers_ai', e);
      return e.limiet
        ? json({ ok: false, fout: e.message, code: 'api_limiet' }, 429, { ...cors, 'Retry-After': '60' })
        : json({ ok: false, fout: e.message, code: 'api' }, 502, cors);
    }
    if (e instanceof Anthropic.RateLimitError) {
      logFout('api_limiet', e);
      return json({ ok: false, fout: 'Claude API: limiet bereikt', code: 'api_limiet' }, 429, { ...cors, 'Retry-After': '60' });
    }
    if (e instanceof Anthropic.AuthenticationError) {
      logFout('sleutel', e);
      return json({ ok: false, fout: 'Claude API: API-sleutel ongeldig', code: 'sleutel' }, 502, cors);
    }
    if (e instanceof Anthropic.APIError) {
      logFout('api', e);
      return json({ ok: false, fout: `Claude API-fout ${e.status ?? ''}`.trim(), code: 'api' }, 502, cors);
    }
    logFout('intern', e);
    return json({ ok: false, fout: 'Onverwachte fout in de Worker', code: 'intern' }, 500, cors);
  }
}

const KOPPEL_PER_MINUUT = 120;

/** Geeft de versleutelde telling door. Zonder token, dus met een limiet per IP-adres. */
async function verwerkKoppel(req: Request, env: Env, kamer: string, cors: Record<string, string>): Promise<Response> {
  if (!['PUT', 'GET', 'DELETE'].includes(req.method))
    return new Response(null, { status: 405, headers: { ...cors, Allow: 'PUT, GET, DELETE, OPTIONS' } });
  if (!env.KOPPELKAMER) return new Response(null, { status: 501, headers: cors });
  const ip = req.headers.get('CF-Connecting-IP') ?? 'onbekend';
  if (!(await binnenLimiet(env, `koppel:${ip}`, env.KOPPEL_LIMIET, KOPPEL_PER_MINUUT)))
    return new Response(null, { status: 429, headers: { ...cors, 'Retry-After': '60' } });
  const body = req.method === 'PUT' ? await leesBegrensd(req, MAX_PAKKET) : undefined;
  if (body === null) return new Response(null, { status: 413, headers: cors });
  // alleen wat de kamer nodig heeft doorgeven: geen IP-adres, herkomst of andere kopregels
  const headers = new Headers();
  for (const h of ['Authorization', 'If-None-Match']) if (req.headers.has(h)) headers.set(h, req.headers.get(h)!);
  const r = await env.KOPPELKAMER.get(env.KOPPELKAMER.idFromName(kamer) as never).fetch(
    new Request(req.url, { method: req.method, headers, body }),
  );
  const uit = new Headers({ ...cors, 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' });
  if (r.headers.has('ETag')) uit.set('ETag', r.headers.get('ETag')!);
  return new Response(r.body, { status: r.status, headers: uit });
}

/** GET /assortiment (toegangstoken), PUT en DELETE /assortiment/{pharmacom|brocacef} (beheertoken). */
async function verwerkAssortiment(req: Request, env: Env, url: URL, token: string, cors: Record<string, string>): Promise<Response> {
  const deel = url.pathname.slice('/assortiment'.length).replace(/^\//, '');
  const bron = BRONNEN.find((b) => b === deel);
  const toegestaan = deel === '' ? 'GET' : bron ? 'PUT, DELETE' : null;
  if (!toegestaan) return json({ ok: false, fout: 'Niet gevonden', code: 'pad' }, 404, cors);
  if (!toegestaan.split(', ').includes(req.method))
    return json({ ok: false, fout: 'Methode niet toegestaan', code: 'methode' }, 405, { ...cors, Allow: `${toegestaan}, OPTIONS` });

  // het beheerwachtwoord kan kort zijn: raden afremmen met dezelfde limiet per IP-adres
  const ip = req.headers.get('CF-Connecting-IP') ?? 'onbekend';
  if (!(await binnenLimiet(env, `assortiment:${ip}`)))
    return json({ ok: false, fout: 'Te veel pogingen; wacht een minuut', code: 'limiet' }, 429, { ...cors, 'Retry-After': '60' });

  const beheer = !!env.BEHEERTOKEN && (await gelijk(token, env.BEHEERTOKEN));
  // ophalen: met het toegangstoken of het beheerwachtwoord; plaatsen en wissen: alleen met het beheerwachtwoord
  if (deel === '') {
    if (!beheer && !(await tokenGeldig(env, token))) return json({ ok: false, fout: 'Wachtwoord klopt niet', code: 'token' }, 401, cors);
  } else if (!beheer) {
    return json({ ok: false, fout: 'Wachtwoord klopt niet', code: 'beheertoken' }, 401, cors);
  }
  if (!env.ASSORTIMENT)
    return json({ ok: false, fout: 'Geen opslag voor het assortiment ingesteld in de Worker', code: 'geen_opslag' }, 501, cors);

  if (req.method === 'GET') {
    const { versie, tekst } = await haalOp(env.ASSORTIMENT);
    const etag = `"${versie}"`;
    const h = { ...cors, ETag: etag };
    if (req.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: h });
    return new Response(tekst, { status: 200, headers: { ...h, 'Content-Type': 'application/json; charset=utf-8' } });
  }
  if (req.method === 'DELETE') return json({ ok: true, versie: await wis(env.ASSORTIMENT, bron!, Date.now()) }, 200, cors);

  const soort = (req.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
  if (soort !== 'application/json') return json({ ok: false, fout: 'Verwacht JSON', code: 'verzoek' }, 415, cors);
  const body = await leesBegrensd(req, MAX_ASSORTIMENT_BYTES);
  if (body === null) return json({ ok: false, fout: 'Assortiment is te groot', code: 'te_groot' }, 413, cors);
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return json({ ok: false, fout: 'Verzoek is geen geldige JSON', code: 'verzoek' }, 400, cors);
  }
  const inhoud = controleerUpload(bron!, data, Date.now());
  if (typeof inhoud === 'string') return json({ ok: false, fout: inhoud, code: 'verzoek' }, 400, cors);
  try {
    const versie = await plaats(env.ASSORTIMENT, bron!, inhoud);
    return json({ ok: true, versie, aantal: inhoud.artikelen.length }, 200, cors);
  } catch (e) {
    logFout('opslag', e);
    return json({ ok: false, fout: 'Opslaan in de Worker mislukt', code: 'opslag' }, 502, cors);
  }
}

export { Koppelkamer } from './koppel';

export default {
  fetch: (req: Request, env: Env) => verwerk(req, env),
};
