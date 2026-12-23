import { describe, expect, it, vi } from 'vitest';
import { verwerk, type Env } from './index';
import { CODE_MS, Kamer, Koppelkamer, leesKoppelPad, MAX_MS, MAX_PAKKET, NALOOP_MS, PC_HERKOMST, STIL_MS, type Opslag } from './koppel';

const KAMER = 'A'.repeat(22);
const PC = 'p'.repeat(43);
const TEL = 't'.repeat(43);
const ANDER = 'x'.repeat(43);
const pakket = (s: string) => `${'i'.repeat(16)}.${s}`;

function geheugen() {
  const m = new Map<string, unknown>();
  const o: Opslag & { m: Map<string, unknown>; alarm?: number } = {
    m,
    get: async <T>(k: string) => m.get(k) as T | undefined,
    put: async (w) => Object.entries(w).forEach(([k, v]) => m.set(k, v)),
    deleteAll: async () => m.clear(),
    setAlarm: async (t) => void (o.alarm = t),
  };
  return o;
}
function opzet(wachtMs = 5) {
  const klok = { nu: 1000 };
  const o = geheugen();
  const k = new Kamer(o, () => klok.nu, wachtMs);
  const v = (methode: string, onderdeel: '' | 'telefoon' | 'stand', token: string, na = 0, body = '') =>
    k.verwerk({ methode, onderdeel, token, na, body });
  const st = async (...a: Parameters<typeof v>) => (await v(...a)).status;
  return { klok, o, k, v, st };
}

describe('kamer', () => {
  it('één telefoon, en de pc krijgt alleen de laatste stand', async () => {
    const { v, st, o } = opzet();
    expect(await st('PUT', '', PC)).toBe(201);
    expect(await st('PUT', '', ANDER)).toBe(409);
    expect(await st('PUT', 'telefoon', TEL)).toBe(201);
    expect(await st('PUT', 'telefoon', TEL)).toBe(200);
    expect(await st('PUT', 'telefoon', ANDER)).toBe(409);
    expect(await st('GET', 'stand', PC)).toBe(204);
    await v('PUT', 'stand', TEL, 0, pakket('een'));
    await v('PUT', 'stand', TEL, 0, pakket('twee'));
    const r = await v('GET', 'stand', PC);
    expect([await r.text(), r.headers.get('ETag')]).toEqual([pakket('twee'), '"2"']);
    expect(await st('GET', 'stand', PC, 2)).toBe(204);
    // tokens staan er alleen als hash
    expect(JSON.stringify([...o.m])).not.toMatch(new RegExp(`${PC}|${TEL}`));
  });
  it('wie de tokens niet heeft, komt nergens bij', async () => {
    const { st } = opzet();
    await st('PUT', '', PC);
    await st('PUT', 'telefoon', TEL);
    expect(await st('GET', 'stand', ANDER)).toBe(403);
    expect(await st('GET', 'stand', TEL)).toBe(403);
    expect(await st('PUT', 'stand', ANDER, 0, pakket('x'))).toBe(403);
    expect(await st('DELETE', '', ANDER)).toBe(403);
    expect(await st('GET', 'stand', '')).toBe(401);
    expect(await st('PUT', 'stand', TEL, 0, '{"leesbaar":1}')).toBe(400);
  });
  it('een wachtende pc krijgt een nieuwe stand meteen', async () => {
    const { v } = opzet(5000);
    await v('PUT', '', PC);
    await v('PUT', 'telefoon', TEL);
    const w = v('GET', 'stand', PC);
    await new Promise((r) => setTimeout(r, 20));
    await v('PUT', 'stand', TEL, 0, pakket('nu'));
    expect(await (await w).text()).toBe(pakket('nu'));
  });
  it('ongebruikte code vervalt na vijf minuten', async () => {
    const { klok, st, o } = opzet();
    await st('PUT', '', PC);
    klok.nu += CODE_MS;
    expect(await st('PUT', 'telefoon', TEL)).toBe(410);
    expect(o.m.size).toBe(0);
  });
  it('wist zichzelf met het alarm: na vier uur stilte en uiterlijk na twaalf uur', async () => {
    const { klok, k, st, o } = opzet();
    await st('PUT', '', PC);
    await st('PUT', 'telefoon', TEL);
    for (let i = 0; i < 4; i++) {
      klok.nu += STIL_MS - 1;
      expect(await st('PUT', 'stand', TEL, 0, pakket('a'))).toBe(i < 3 ? 204 : 410);
      if (i === 0) expect(o.alarm).toBe(klok.nu + STIL_MS);
      if (i === 2) expect(o.alarm).toBe(1000 + MAX_MS);
    }
    expect(o.m.size).toBe(0);
    await st('PUT', '', PC);
    await st('PUT', 'telefoon', TEL);
    klok.nu += STIL_MS;
    await k.alarm();
    expect(o.m.size).toBe(0);
  });
  it('ontkoppelen: door de pc meteen weg, na de telefoon kan de pc de laatste stand nog ophalen', async () => {
    const a = opzet();
    await a.st('PUT', '', PC);
    await a.st('PUT', 'telefoon', TEL);
    await a.st('PUT', 'stand', TEL, 0, pakket('laatste'));
    expect(await a.st('DELETE', '', TEL)).toBe(204);
    expect(await (await a.v('GET', 'stand', PC)).text()).toBe(pakket('laatste'));
    expect(await a.st('GET', 'stand', PC, 1)).toBe(410);
    expect(await a.st('PUT', 'stand', TEL, 0, pakket('x'))).toBe(410);
    a.klok.nu += NALOOP_MS;
    await a.k.alarm();
    expect(a.o.m.size).toBe(0);
    const b = opzet();
    await b.st('PUT', '', PC);
    expect(await b.st('DELETE', '', PC)).toBe(204);
    expect(b.o.m.size).toBe(0);
  });
});

function omgeving(): Env {
  const kamers = new Map<string, Koppelkamer>();
  return {
    ANTHROPIC_API_KEY: 'sk-test',
    TOEGANGSTOKEN: 'geheim-token',
    TOEGESTANE_HERKOMST: 'https://app.example',
    KOPPELKAMER: {
      idFromName: (n) => n,
      get: (id: string) => {
        if (!kamers.has(id)) kamers.set(id, new Koppelkamer({ storage: geheugen() }));
        return kamers.get(id)!;
      },
    },
  };
}
const vraag = (method: string, pad: string, token: string, o: { body?: string; origin?: string; ip?: string } = {}) =>
  new Request(`https://w.example/koppel/${KAMER}${pad}`, {
    method,
    body: o.body,
    headers: { Origin: o.origin ?? 'https://app.example', Authorization: `Bearer ${token}`, 'CF-Connecting-IP': o.ip ?? '1.1.1.1' },
  });

describe('koppelroute', () => {
  it('herkent alleen volledige kamernummers', () => {
    expect(leesKoppelPad(`/koppel/${KAMER}`)).toEqual({ kamer: KAMER, onderdeel: '' });
    expect(leesKoppelPad(`/koppel/${KAMER}/stand`)).toEqual({ kamer: KAMER, onderdeel: 'stand' });
    for (const p of ['/koppel/kort', `/koppel/${KAMER}/iets`, `/koppel/${KAMER}/`]) expect(leesKoppelPad(p)).toBeUndefined();
  });
  it('werkt zonder wachtwoord van de apotheek, ook voor het pc-programma, en logt niets', async () => {
    const env = omgeving();
    const log = (['log', 'info', 'warn', 'error'] as const).map((n) => vi.spyOn(console, n).mockImplementation(() => {}));
    expect((await verwerk(vraag('PUT', '', PC, { origin: PC_HERKOMST }), env)).status).toBe(201);
    expect((await verwerk(vraag('PUT', '/telefoon', TEL), env)).status).toBe(201);
    expect((await verwerk(vraag('PUT', '/stand', TEL, { body: pakket('x') }), env)).status).toBe(204);
    const r = await verwerk(vraag('GET', '/stand', PC, { origin: PC_HERKOMST }), env);
    expect(await r.text()).toBe(pakket('x'));
    expect(r.headers.get('ETag')).toBe('"1"');
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(PC_HERKOMST);
    expect(r.headers.get('Access-Control-Expose-Headers')).toContain('ETag');
    for (const l of log) {
      expect(l).not.toHaveBeenCalled();
      l.mockRestore();
    }
  });
  it('weigert vreemde herkomst, te groot, andere methodes en te veel verzoeken', async () => {
    const env = omgeving();
    expect((await verwerk(vraag('PUT', '', PC, { origin: 'https://kwaad.example' }), env)).status).toBe(403);
    expect((await verwerk(vraag('PUT', '/stand', TEL, { body: 'x'.repeat(MAX_PAKKET + 1) }), env)).status).toBe(413);
    expect((await verwerk(vraag('POST', '', PC, { body: 'x' }), env)).status).toBe(405);
    let laatste = 0;
    for (let i = 0; i < 121; i++) laatste = (await verwerk(vraag('PUT', '/telefoon', TEL, { ip: '3.3.3.3' }), env)).status;
    expect(laatste).toBe(429);
  });
  it('het pc-programma mag verder alleen het assortiment ophalen, met wachtwoord', async () => {
    const van = (pad: string, method = 'GET', token = 'geheim-token') =>
      verwerk(
        new Request(`https://w.example${pad}`, { method, headers: { Origin: PC_HERKOMST, Authorization: `Bearer ${token}` } }),
        omgeving(),
      );
    expect((await van('/assortiment', 'OPTIONS')).status).toBe(204);
    expect((await van('/assortiment', 'GET', 'fout')).status).toBe(401);
    expect((await van('/assortiment')).status).toBe(501); // wachtwoord goed; in deze test is er geen opslag
    for (const [pad, m] of [
      ['/assortiment/pharmacom', 'PUT'],
      ['/assortiment/pharmacom', 'DELETE'],
      ['/analyse', 'POST'],
      ['/status', 'GET'],
    ])
      expect((await van(pad, m)).status).toBe(403);
  });
});
