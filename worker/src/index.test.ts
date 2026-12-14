import { describe, expect, it } from 'vitest';
import { analyseer, verwerk, type Env, type ModelAanroep, OngeldigAntwoord } from './index';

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
});
