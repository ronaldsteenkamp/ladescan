import { describe, expect, it } from 'vitest';
import { afterEach, vi } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import {
  analyseer,
  gelijk,
  leesBegrensd,
  MAX_VERZOEK_BYTES,
  tokenGeldig,
  verwerk,
  type Env,
  type ModelAanroep,
  OngeldigAntwoord,
  kiesAanbieder,
  leesJson,
  roepWorkersAi,
  STANDAARD_WORKERS_AI_MODEL,
  maakGeminiAanroep,
  metReserve,
  STANDAARD_GEMINI_MODEL,
  WorkersAiFout,
  zetGeminiPauze,
  vanGeminiBox,
} from './index';

const env: Env = {
  ANTHROPIC_API_KEY: 'sk-test',
  TOEGANGSTOKEN: 'geheim-token',
  TOEGESTANE_HERKOMST: 'https://ronaldsteenkamp.github.io',
  MAX_PER_MINUUT: '3',
};
const BEELD = 'A'.repeat(200);
const goedVak = {
  doosjes_met_nummer: [
    { nr: 1, elastiek: true, zekerheid: 0.9 },
    { nr: 2, elastiek: false, zekerheid: 0.6 },
  ],
  doosjes_zonder_code: [
    {
      box: [10, 20, 15, 30],
      naam: 'Ferrofumaraat Auro',
      sterkte: '200 mg',
      verpakking: '90 tabletten',
      rvg: '50165',
      elastiek: false,
      zekerheid: 0.8,
      product_zekerheid: 0.9,
    },
  ],
  lade_label: 'EMTR',
  andere_ladelabels: [],
  opmerking: '',
};
const ctx = { nummers: [{ nr: 1 }, { nr: 2 }] };

function verzoek(body: unknown, opts: { token?: string; origin?: string; ip?: string } = {}) {
  return new Request('https://w.example/analyse', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${opts.token ?? 'geheim-token'}`,
      Origin: opts.origin ?? 'https://ronaldsteenkamp.github.io',
      'CF-Connecting-IP': opts.ip ?? '1.2.3.4',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('analyseer', () => {
  it('geldig antwoord in één poging', async () => {
    const r = await analyseer(env, { taak: 'vak', beeld: BEELD, context: ctx }, async () => ({ data: goedVak, model: 'm' }));
    expect(r).toMatchObject({ ok: true, pogingen: 1 });
  });

  it('ongeldige JSON: één keer opnieuw', async () => {
    let n = 0;
    const aanroep: ModelAanroep = async () => {
      n++;
      if (n === 1) throw new OngeldigAntwoord('geen JSON');
      return { data: goedVak, model: 'm' };
    };
    const r = await analyseer(env, { taak: 'vak', beeld: BEELD, context: ctx }, aanroep);
    expect(r).toMatchObject({ ok: true, pogingen: 2 });
  });

  it('inhoudelijk ongeldig (nummer bestaat niet): na twee pogingen fout', async () => {
    let n = 0;
    const slecht = { ...goedVak, doosjes_met_nummer: [{ nr: 7, elastiek: true, zekerheid: 0.9 }] };
    const r = await analyseer(env, { taak: 'vak', beeld: BEELD, context: ctx }, async () => {
      n++;
      return { data: slecht, model: 'm' };
    });
    expect(n).toBe(2);
    expect(r).toMatchObject({ ok: false, code: 'ongeldig' });
  });

  it('zekerheid buiten 0–1 is ongeldig', async () => {
    const slecht = { ...goedVak, doosjes_met_nummer: [{ nr: 1, elastiek: true, zekerheid: 90 }] };
    const r = await analyseer(env, { taak: 'vak', beeld: BEELD, context: ctx }, async () => ({ data: slecht, model: 'm' }));
    expect(r.ok).toBe(false);
  });
});

describe('HTTP', () => {
  const ok: ModelAanroep = async () => ({ data: goedVak, model: 'claude-sonnet-5-5' });

  it('weigert zonder geldig token', async () => {
    const r = await verwerk(verzoek({ taak: 'vak', beeld: BEELD }, { token: 'fout' }), env, ok);
    expect(r.status).toBe(401);
  });

  it('weigert een vreemde herkomst', async () => {
    const r = await verwerk(verzoek({ taak: 'vak', beeld: BEELD }, { origin: 'https://evil.example' }), env, ok);
    expect(r.status).toBe(403);
  });

  it('beantwoordt preflight met CORS-headers', async () => {
    const r = await verwerk(
      new Request('https://w.example/analyse', { method: 'OPTIONS', headers: { Origin: 'https://ronaldsteenkamp.github.io' } }),
      env,
      ok,
    );
    expect(r.status).toBe(204);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('https://ronaldsteenkamp.github.io');
  });

  it('geldig verzoek → 200 met antwoord', async () => {
    const r = await verwerk(verzoek({ taak: 'vak', beeld: BEELD, context: ctx }, { ip: '9.9.9.9' }), env, ok);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, taak: 'vak' });
  });

  it('beperkt het aantal verzoeken per minuut', async () => {
    const statussen: number[] = [];
    for (let i = 0; i < 5; i++)
      statussen.push((await verwerk(verzoek({ taak: 'vak', beeld: BEELD, context: ctx }, { ip: '5.5.5.5' }), env, ok)).status);
    expect(statussen).toEqual([200, 200, 200, 429, 429]);
  });

  it('weigert onbekende taak en ontbrekende foto', async () => {
    expect((await verwerk(verzoek({ taak: 'iets', beeld: BEELD }, { ip: '7.7.7.7' }), env, ok)).status).toBe(400);
    expect((await verwerk(verzoek({ taak: 'vak', beeld: '' }, { ip: '7.7.7.8' }), env, ok)).status).toBe(400);
  });

  it('geeft een vreemde herkomst geen CORS-toegang', async () => {
    const r = await verwerk(
      new Request('https://w.example/analyse', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }),
      env,
      ok,
    );
    expect(r.status).toBe(403);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('zonder ingestelde herkomsten krijgt geen enkele browser toegang', async () => {
    const r = await verwerk(verzoek({ taak: 'vak', beeld: BEELD }, { ip: '6.6.6.1' }), { ...env, TOEGESTANE_HERKOMST: '' }, ok);
    expect(r.status).toBe(403);
  });

  it('weigert een verkeerd content-type (415)', async () => {
    const req = new Request('https://w.example/analyse', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer geheim-token',
        Origin: 'https://ronaldsteenkamp.github.io',
        'CF-Connecting-IP': '6.6.6.2',
        'Content-Type': 'text/plain',
      },
      body: JSON.stringify({ taak: 'vak', beeld: BEELD }),
    });
    expect((await verwerk(req, env, ok)).status).toBe(415);
  });

  it('weigert een te groot verzoek voordat het model wordt aangeroepen (413)', async () => {
    const aanroep = vi.fn(ok);
    const groot = verzoek({ taak: 'vak', beeld: 'A'.repeat(MAX_VERZOEK_BYTES + 10) }, { ip: '6.6.6.3' });
    const r = await verwerk(groot, env, aanroep);
    expect(r.status).toBe(413);
    expect(await r.json()).toMatchObject({ code: 'te_groot' });
    expect(aanroep).not.toHaveBeenCalled();
  });

  it('leest een body zonder Content-Length begrensd', async () => {
    const stroom = new ReadableStream({
      start(c) {
        for (let i = 0; i < 5; i++) c.enqueue(new TextEncoder().encode('x'.repeat(100)));
        c.close();
      },
    });
    const req = new Request('https://w.example/analyse', { method: 'POST', body: stroom, duplex: 'half' } as RequestInit);
    expect(await leesBegrensd(req, 300)).toBeNull();
    const req2 = new Request('https://w.example/analyse', { method: 'POST', body: 'hallo' });
    expect(await leesBegrensd(req2, 300)).toBe('hallo');
  });

  it('ongeldige JSON → 400, verkeerde methode → 405, onbekend pad → 404', async () => {
    const req = new Request('https://w.example/analyse', {
      method: 'POST',
      headers: { Authorization: 'Bearer geheim-token', 'CF-Connecting-IP': '6.6.6.4', 'Content-Type': 'application/json' },
      body: '{kapot',
    });
    expect((await verwerk(req, env, ok)).status).toBe(400);
    const get = await verwerk(new Request('https://w.example/analyse', { headers: { Authorization: 'Bearer geheim-token' } }), env, ok);
    expect(get.status).toBe(405);
    expect(get.headers.get('Allow')).toContain('POST');
    expect((await verwerk(new Request('https://w.example/iets'), env, ok)).status).toBe(404);
  });

  it('status-route werkt met token', async () => {
    const r = await verwerk(new Request('https://w.example/status', { headers: { Authorization: 'Bearer geheim-token' } }), env, ok);
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
  });

  it('API-fouten worden nette foutcodes, zonder foto of token in het log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fout: ModelAanroep = async () => {
      throw new Anthropic.APIError(500, undefined, 'stuk', new Headers());
    };
    const r = await verwerk(verzoek({ taak: 'vak', beeld: BEELD, context: ctx }, { ip: '6.6.6.5' }), env, fout);
    expect(r.status).toBe(502);
    expect(await r.json()).toMatchObject({ code: 'api' });
    const gelogd = log.mock.calls.flat().join(' ');
    expect(gelogd).not.toContain(BEELD);
    expect(gelogd).not.toContain('geheim-token');
    const onverwacht = await verwerk(verzoek({ taak: 'vak', beeld: BEELD, context: ctx }, { ip: '6.6.6.6' }), env, async () => {
      throw new Error('boem');
    });
    expect(onverwacht.status).toBe(500);
  });
});

describe('toegangstoken', () => {
  afterEach(() => vi.restoreAllMocks());

  it('vergelijkt exact, ook bij verschillende lengte', async () => {
    expect(await gelijk('abc', 'abc')).toBe(true);
    expect(await gelijk('abc', 'abd')).toBe(false);
    expect(await gelijk('abc', 'abcd')).toBe(false);
    expect(await gelijk('', '')).toBe(false);
  });

  it('accepteert tijdens het wisselen zowel het nieuwe als het vorige token', async () => {
    const wissel: Env = { ...env, TOEGANGSTOKEN: 'nieuw-token-0123456789', TOEGANGSTOKEN_VORIG: 'geheim-token' };
    expect(await tokenGeldig(wissel, 'nieuw-token-0123456789')).toBe(true);
    expect(await tokenGeldig(wissel, 'geheim-token')).toBe(true);
    expect(await tokenGeldig(wissel, 'iets-anders')).toBe(false);
    expect(await tokenGeldig({ ...wissel, TOEGANGSTOKEN_VORIG: undefined }, 'geheim-token')).toBe(false);
    expect(await tokenGeldig({ ...env, TOEGANGSTOKEN: '' }, '')).toBe(false);
  });
});

describe('Workers AI (gratis)', () => {
  const zonderSleutel: Env = { ...env, ANTHROPIC_API_KEY: '' };

  it('kiest Claude met een sleutel, anders Workers AI; AANBIEDER kan het afdwingen', () => {
    const ai = { run: async () => ({}) };
    expect(kiesAanbieder(env)).toBe('claude');
    expect(kiesAanbieder({ ...zonderSleutel, AI: ai })).toBe('workers-ai');
    expect(kiesAanbieder(zonderSleutel)).toBeUndefined();
    expect(kiesAanbieder({ ...env, AI: ai, AANBIEDER: 'workers-ai' })).toBe('workers-ai');
    expect(kiesAanbieder({ ...zonderSleutel, AI: ai, AANBIEDER: 'claude' })).toBeUndefined();
  });

  it('stuurt de foto als data-URI met het JSON-schema en leest het antwoord', async () => {
    let invoer: { messages: { content: unknown }[]; response_format: { type: string; json_schema: { properties: object } } } | undefined;
    const ai = {
      run: async (model: string, i: unknown) => {
        expect(model).toBe(STANDAARD_WORKERS_AI_MODEL);
        invoer = i as typeof invoer;
        return { response: goedVak, usage: { prompt_tokens: 2000, completion_tokens: 100 } };
      },
    };
    const u = await roepWorkersAi({ ...zonderSleutel, AI: ai }, 'vak', BEELD, ctx);
    expect(u.data).toEqual(goedVak);
    expect(u.gebruik).toEqual({ input_tokens: 2000, output_tokens: 100 });
    expect(JSON.stringify(invoer!.messages)).toContain(`data:image/jpeg;base64,${BEELD}`);
    expect(invoer!.response_format.type).toBe('json_schema');
    expect(invoer!.response_format.json_schema.properties).toHaveProperty('doosjes_zonder_code');
  });

  it('leest ook JSON uit tekst met een codeblok', () => {
    expect(leesJson('Hier is het:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => leesJson('geen json')).toThrow(OngeldigAntwoord);
  });

  it('zonder Claude-sleutel analyseert de Worker via Workers AI; daglimiet wordt een 429', async () => {
    const goed = { run: async () => ({ response: JSON.stringify(goedVak) }) };
    const r = await verwerk(verzoek({ taak: 'vak', beeld: BEELD, context: ctx }, { ip: '8.8.8.1' }), { ...zonderSleutel, AI: goed });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, model: STANDAARD_WORKERS_AI_MODEL });

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const op = {
      run: async () => {
        throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
      },
    };
    const l = await verwerk(verzoek({ taak: 'vak', beeld: BEELD, context: ctx }, { ip: '8.8.8.2' }), { ...zonderSleutel, AI: op });
    expect(l.status).toBe(429);
    expect(await l.json()).toMatchObject({ code: 'api_limiet' });
    vi.restoreAllMocks();

    const st = await verwerk(new Request('https://w.example/status', { headers: { Authorization: 'Bearer geheim-token' } }), {
      ...zonderSleutel,
      AI: goed,
    });
    expect(await st.json()).toMatchObject({ aanbieder: 'workers-ai', sleutel: true, model: STANDAARD_WORKERS_AI_MODEL });
  });
});

describe('Gemini als reserve', () => {
  const metGemini: Env = { ...env, ANTHROPIC_API_KEY: '', GEMINI_API_KEY: 'gemini-test' };
  const geminiJson = (data: unknown, status = 200) =>
    new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(data) }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 200 },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    );

  it('stuurt foto, opdracht en JSON-schema naar generateContent met de sleutel in een header', async () => {
    const verzoeken: { url: string; init: RequestInit }[] = [];
    const gemini = maakGeminiAanroep(async (url, init) => {
      verzoeken.push({ url: String(url), init: init! });
      return geminiJson(goedVak);
    });
    const u = await gemini(metGemini, 'vak', BEELD, ctx);
    expect(u.data).toEqual(alsGemini(goedVak));
    expect(u.model).toBe(STANDAARD_GEMINI_MODEL);
    expect(u.gebruik).toEqual({ input_tokens: 1500, output_tokens: 200 });
    expect(verzoeken[0].url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${STANDAARD_GEMINI_MODEL}:generateContent`);
    expect(verzoeken[0].url).not.toContain('gemini-test');
    expect((verzoeken[0].init.headers as Record<string, string>)['x-goog-api-key']).toBe('gemini-test');
    const body = JSON.parse(String(verzoeken[0].init.body));
    expect(body.contents[0].parts[0].inlineData).toEqual({ mimeType: 'image/jpeg', data: BEELD });
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseJsonSchema.properties).toHaveProperty('doosjes_zonder_code');
  });

  it('probeert zonder schema als Gemini het schema weigert (400); 429 is een limiet', async () => {
    let n = 0;
    const gemini = maakGeminiAanroep(async (_url, init) => {
      n++;
      const body = JSON.parse(String(init!.body));
      return body.generationConfig.responseJsonSchema ? new Response('{}', { status: 400 }) : geminiJson(goedVak);
    });
    expect((await gemini(metGemini, 'vak', BEELD, ctx)).data).toEqual(alsGemini(goedVak));
    expect(n).toBe(2);
    const vol = maakGeminiAanroep(async () => new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 }));
    await expect(vol(metGemini, 'vak', BEELD, ctx)).rejects.toMatchObject({ limiet: true });
  });

  it('Workers AI vol → Gemini neemt het over; een ongeldig antwoord valt niet terug', async () => {
    const vol: ModelAanroep = async () => {
      throw new WorkersAiFout('Workers AI: daglimiet bereikt of te druk', true);
    };
    const reserve: ModelAanroep = async () => ({ data: goedVak, model: STANDAARD_GEMINI_MODEL });
    expect((await metReserve(vol, reserve)(metGemini, 'vak', BEELD, ctx)).model).toBe(STANDAARD_GEMINI_MODEL);
    const ongeldig: ModelAanroep = async () => {
      throw new OngeldigAntwoord('kapot');
    };
    await expect(metReserve(ongeldig, reserve)(metGemini, 'vak', BEELD, ctx)).rejects.toBeInstanceOf(OngeldigAntwoord);
  });

  it('met Gemini-sleutel gaat Gemini voor, met Workers AI als reserve', async () => {
    const ai = { run: async () => ({}) };
    const st = await verwerk(new Request('https://w.example/status', { headers: { Authorization: 'Bearer geheim-token' } }), {
      ...metGemini,
      AI: ai,
    });
    expect(await st.json()).toMatchObject({ aanbieder: 'gemini', model: STANDAARD_GEMINI_MODEL, reserve: STANDAARD_WORKERS_AI_MODEL });
    expect(kiesAanbieder({ ...metGemini, AI: ai, AANBIEDER: 'workers-ai' })).toBe('workers-ai');
    expect(kiesAanbieder(metGemini)).toBe('gemini');
    expect(kiesAanbieder({ ...metGemini, AI: ai, AANBIEDER: 'gemini' })).toBe('gemini');
  });
});

describe('testoptie X-Aanbieder', () => {
  it('weigert een aanbieder die er niet is; zonder token helpt de header niet', async () => {
    const zonder = verzoek({ taak: 'vak', beeld: BEELD, context: ctx }, { ip: '4.4.4.1' });
    zonder.headers.set('X-Aanbieder', 'gemini');
    const r = await verwerk(zonder, { ...env, ANTHROPIC_API_KEY: '' });
    expect(r.status).toBe(400);
    const geenToken = verzoek({ taak: 'vak', beeld: BEELD, context: ctx }, { ip: '4.4.4.2', token: 'fout' });
    geenToken.headers.set('X-Aanbieder', 'gemini');
    expect((await verwerk(geenToken, { ...env, GEMINI_API_KEY: 'g' })).status).toBe(401);
  });
});

describe('Gemini overbelast', () => {
  it('probeert na een 503 nog één keer; blijft het 503, dan is het een limiet (vakfoto blijft bewaard)', async () => {
    zetGeminiPauze(0);
    const env2: Env = { ...env, ANTHROPIC_API_KEY: '', GEMINI_API_KEY: 'g' };
    let n = 0;
    const eenmaal = maakGeminiAanroep(async () => {
      n++;
      return n === 1
        ? new Response('{}', { status: 503 })
        : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(goedVak) }] } }] }), { status: 200 });
    });
    expect((await eenmaal(env2, 'vak', BEELD, ctx)).data).toEqual(alsGemini(goedVak));
    expect(n).toBe(2);
    const altijd = maakGeminiAanroep(async () => new Response('{}', { status: 503 }));
    await expect(altijd(env2, 'vak', BEELD, ctx)).rejects.toMatchObject({ limiet: true });
  });
});

describe('Gemini-vakjes', () => {
  it('rekent [ymin, xmin, ymax, xmax] op 0–1000 om naar [x, y, b, h] in procenten', () => {
    expect(vanGeminiBox([200, 100, 500, 350])).toEqual([10, 20, 25, 30]);
    expect(vanGeminiBox([500, 350, 200, 100])).toEqual([10, 20, 25, 30]);
    expect(vanGeminiBox([0, 0, 1200, 1000])).toEqual([0, 0, 100, 100]);
    expect(vanGeminiBox('kapot')).toBe('kapot');
  });

  it('vraagt het eigen formaat en levert een antwoord dat door de controle komt', async () => {
    zetGeminiPauze(0);
    let prompt = '';
    const antwoord = {
      ...goedVak,
      doosjes_zonder_code: [{ ...goedVak.doosjes_zonder_code[0], box: [200, 100, 500, 250] }],
      vakken: [{ box: [0, 0, 1000, 500] }],
    };
    const gemini = maakGeminiAanroep(async (_u, init) => {
      prompt = JSON.parse(String(init!.body)).contents[0].parts[1].text;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(antwoord) }] } }] }), { status: 200 });
    });
    const r = await analyseer({ ...env, GEMINI_API_KEY: 'g' }, { taak: 'vak', beeld: BEELD, context: ctx }, gemini);
    expect(prompt).toContain('[ymin, xmin, ymax, xmax]');
    expect(r.ok).toBe(true);
    if (r.ok) expect((r.antwoord as typeof goedVak).doosjes_zonder_code[0].box).toEqual([10, 20, 15, 30]);
    if (r.ok) expect((r.antwoord as { vakken: unknown }).vakken).toEqual([{ box: [0, 0, 50, 100] }]);
  });
});

/** Zoals de Worker een Gemini-antwoord omzet: vakjes van [ymin, xmin, ymax, xmax] op 0–1000 naar procenten. */
function alsGemini(v: typeof goedVak): typeof goedVak {
  return { ...v, doosjes_zonder_code: v.doosjes_zonder_code.map((d) => ({ ...d, box: vanGeminiBox(d.box) as number[] })) };
}
