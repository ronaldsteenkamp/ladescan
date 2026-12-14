/**
 * Ladescan-proxy: stuurt foto's van lades en strips door naar de Claude API.
 * - De API-sleutel staat alleen hier (secret ANTHROPIC_API_KEY), nooit in de app.
 * - Alleen verzoeken met het gedeelde toegangstoken (secret TOEGANGSTOKEN) worden doorgelaten.
 * - Maximaal MAX_PER_MINUUT verzoeken per minuut per IP-adres.
 * - Antwoord als gestructureerde JSON, gecontroleerd; bij een ongeldig antwoord één keer opnieuw.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { controleer, SCHEMAS, type AnalyseAntwoord, type AnalyseVraag, type Context, type Taak } from '../../src/lib/aiSchema';
import { maakPrompt, SYSTEEM } from './prompts';

interface RateLimiter {
  limit(opts: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  ANTHROPIC_API_KEY: string;
  TOEGANGSTOKEN: string;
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
}

export const STANDAARD_MODEL = 'claude-sonnet-5-5';
const MAX_BEELD_TEKENS = 10 * 1024 * 1024; // ~7,5 MB JPEG als base64
const TAKEN: Taak[] = ['vak', 'strips', 'label'];

// ---- hulpfuncties ----------------------------------------------------------------

function gelijk(a: string, b: string): boolean {
  if (!a || !b) return false;
  let verschil = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) verschil |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return verschil === 0;
}

function herkomsten(env: Env): string[] {
  return (env.TOEGESTANE_HERKOMST ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function corsHeaders(env: Env, origin: string | null): Record<string, string> {
  const lijst = herkomsten(env);
  const toegestaan = origin && (lijst.length === 0 || lijst.includes(origin)) ? origin : (lijst[0] ?? '*');
  return {
    'Access-Control-Allow-Origin': toegestaan,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
}

/** Eenvoudige teller per isolate als er geen rate-limit-binding is. */
const tellers = new Map<string, { minuut: number; aantal: number }>();
async function binnenLimiet(env: Env, sleutel: string): Promise<boolean> {
  if (env.LIMIET) return (await env.LIMIET.limit({ key: sleutel })).success;
  const max = Number(env.MAX_PER_MINUUT ?? '20');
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

export async function verwerk(req: Request, env: Env, aanroep: ModelAanroep = roepClaude): Promise<Response> {
  const origin = req.headers.get('Origin');
  const cors = corsHeaders(env, origin);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const lijst = herkomsten(env);
  if (origin && lijst.length && !lijst.includes(origin))
    return json({ ok: false, fout: 'Herkomst niet toegestaan', code: 'herkomst' }, 403, cors);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!env.TOEGANGSTOKEN || !gelijk(token, env.TOEGANGSTOKEN))
    return json({ ok: false, fout: 'Ongeldig toegangstoken', code: 'token' }, 401, cors);

  const url = new URL(req.url);
  if (req.method === 'GET' && url.pathname === '/status') {
    return json({ ok: true, model: env.MODEL?.trim() || STANDAARD_MODEL, sleutel: !!env.ANTHROPIC_API_KEY }, 200, cors);
  }
  if (req.method !== 'POST' || url.pathname !== '/analyse') return json({ ok: false, fout: 'Niet gevonden', code: 'pad' }, 404, cors);

  const ip = req.headers.get('CF-Connecting-IP') ?? 'onbekend';
  if (!(await binnenLimiet(env, ip))) return json({ ok: false, fout: 'Te veel verzoeken; wacht een minuut', code: 'limiet' }, 429, cors);

  let vraag: AnalyseVraag;
  try {
    vraag = (await req.json()) as AnalyseVraag;
  } catch {
    return json({ ok: false, fout: 'Verzoek is geen JSON', code: 'verzoek' }, 400, cors);
  }
  if (!TAKEN.includes(vraag?.taak)) return json({ ok: false, fout: 'Onbekende taak', code: 'verzoek' }, 400, cors);
  if (typeof vraag.beeld !== 'string' || vraag.beeld.length < 100)
    return json({ ok: false, fout: 'Geen foto meegestuurd', code: 'verzoek' }, 400, cors);
  if (vraag.beeld.length > MAX_BEELD_TEKENS) return json({ ok: false, fout: 'Foto is te groot', code: 'verzoek' }, 413, cors);
  if (!env.ANTHROPIC_API_KEY) return json({ ok: false, fout: 'API-sleutel ontbreekt in de Worker', code: 'sleutel' }, 500, cors);

  try {
    const r = await analyseer(env, vraag, aanroep);
    return json(r, r.ok ? 200 : 422, cors);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError)
      return json({ ok: false, fout: 'Claude API: limiet bereikt', code: 'api_limiet' }, 429, cors);
    if (e instanceof Anthropic.AuthenticationError)
      return json({ ok: false, fout: 'Claude API: API-sleutel ongeldig', code: 'sleutel' }, 502, cors);
    if (e instanceof Anthropic.BadRequestError) return json({ ok: false, fout: `Claude API: ${e.message}`, code: 'api' }, 502, cors);
    if (e instanceof Anthropic.APIError)
      return json({ ok: false, fout: `Claude API-fout ${e.status ?? ''}`.trim(), code: 'api' }, 502, cors);
    return json({ ok: false, fout: 'Onverwachte fout in de Worker', code: 'intern' }, 500, cors);
  }
}

export default {
  fetch: (req: Request, env: Env) => verwerk(req, env),
};
