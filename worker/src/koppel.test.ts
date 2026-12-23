import { describe, expect, it, vi } from 'vitest';
import { verwerk, type Env } from './index';
import { Kamer, KAMER_MS, Koppelkamer, leesKoppelPad, MAX_PAKKET, PC_HERKOMST } from './koppel';

const KAMER = 'A'.repeat(22);
const PAKKET = `${'i'.repeat(16)}.versleuteld`;

function omgeving(max = '100'): Env {
  const kamers = new Map<string, Koppelkamer>();
  return {
    ANTHROPIC_API_KEY: 'sk-test',
    TOEGANGSTOKEN: 'geheim-token',
    TOEGESTANE_HERKOMST: 'https://app.example',
    MAX_PER_MINUUT: max,
    KOPPELKAMER: {
      idFromName: (n) => n,
      get: (id: string) => {
        if (!kamers.has(id)) kamers.set(id, new Koppelkamer());
        return kamers.get(id)!;
      },
    },
  };
}
const vraag = (method: string, rol: string, o: { body?: string; origin?: string; ip?: string; kamer?: string } = {}) =>
  new Request(`https://w.example/koppel/${o.kamer ?? KAMER}/${rol}`, {
    method,
    body: o.body,
    headers: { Origin: o.origin ?? 'https://app.example', 'CF-Connecting-IP': o.ip ?? '1.1.1.1' },
  });

describe('kamer', () => {
  it('geeft elk bericht precies één keer', async () => {
    const k = new Kamer(Date.now, 5);
    expect(k.plaats('aanbod', 'a')).toBe(201);
    expect(k.plaats('aanbod', 'b')).toBe(409);
    expect(await k.haal('aanbod')).toEqual({ status: 200, pakket: 'a' });
    expect(await k.haal('aanbod')).toEqual({ status: 409 });
    expect(await k.haal('antwoord')).toEqual({ status: 204 });
    expect(k.plaats('antwoord', 'c')).toBe(201);
    expect(await k.haal('antwoord')).toEqual({ status: 200, pakket: 'c' });
    expect(k.plaats('antwoord', 'd')).toBe(409);
  });
  it('een antwoord kan pas nadat het aanbod is opgehaald', () => {
    const k = new Kamer();
    expect(k.plaats('antwoord', 'x')).toBe(410);
    k.plaats('aanbod', 'a');
    expect(k.plaats('antwoord', 'x')).toBe(409);
  });
  it('verloopt na vijf minuten en is dan leeg', async () => {
    let nu = 1000;
    const k = new Kamer(() => nu, 5);
    k.plaats('aanbod', 'a');
    nu += KAMER_MS;
    expect(await k.haal('aanbod')).toEqual({ status: 410 });
    expect(k.plaats('aanbod', 'b')).toBe(410);
  });
  it('een wachtende pc krijgt het antwoord meteen', async () => {
    const k = new Kamer();
    k.plaats('aanbod', 'a');
    await k.haal('aanbod');
    const w = k.haal('antwoord');
    k.plaats('antwoord', 'z');
    expect(await w).toEqual({ status: 200, pakket: 'z' });
  });
});

describe('koppelroute', () => {
  it('herkent alleen volledige kamernummers', () => {
    expect(leesKoppelPad(`/koppel/${KAMER}/aanbod`)).toEqual({ kamer: KAMER, rol: 'aanbod' });
    for (const p of ['/koppel/kort/aanbod', `/koppel/${KAMER}/iets`, `/koppel/${KAMER}`]) expect(leesKoppelPad(p)).toBeUndefined();
  });
  it('geeft door zonder toegangstoken, ook aan het pc-programma, en logt niets', async () => {
    const env = omgeving();
    const log = (['log', 'info', 'warn', 'error'] as const).map((n) => vi.spyOn(console, n).mockImplementation(() => {}));
    expect((await verwerk(vraag('PUT', 'aanbod', { body: PAKKET, origin: PC_HERKOMST }), env)).status).toBe(201);
    const r = await verwerk(vraag('GET', 'aanbod'), env);
    expect(await r.text()).toBe(PAKKET);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example');
    expect((await verwerk(vraag('GET', 'aanbod'), env)).status).toBe(409);
    for (const l of log) {
      expect(l).not.toHaveBeenCalled();
      l.mockRestore();
    }
  });
  it('weigert vreemde herkomst, te groot, onversleuteld en te veel verzoeken', async () => {
    const env = omgeving('4');
    expect((await verwerk(vraag('PUT', 'aanbod', { body: PAKKET, origin: 'https://kwaad.example' }), env)).status).toBe(403);
    expect((await verwerk(vraag('PUT', 'aanbod', { body: 'x'.repeat(MAX_PAKKET + 1), ip: '2.2.2.2' }), env)).status).toBe(413);
    expect((await verwerk(vraag('PUT', 'aanbod', { body: 'v=0 leesbaar', ip: '2.2.2.2' }), env)).status).toBe(400);
    expect((await verwerk(vraag('DELETE', 'aanbod', { ip: '2.2.2.2' }), env)).status).toBe(405);
    let laatste = 0;
    for (let i = 0; i < 6; i++) laatste = (await verwerk(vraag('GET', 'aanbod', { ip: '3.3.3.3' }), env)).status;
    expect(laatste).toBe(429);
  });
  it('het pc-programma mag nergens anders bij', async () => {
    const r = await verwerk(
      new Request('https://w.example/assortiment', { headers: { Origin: PC_HERKOMST, Authorization: 'Bearer geheim-token' } }),
      omgeving(),
    );
    expect(r.status).toBe(403);
  });
});
