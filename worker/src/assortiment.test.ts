import { describe, expect, it } from 'vitest';
import { controleerUpload, type KvOpslag } from './assortiment';
import { verwerk, type Env } from './index';

function maakKv(): KvOpslag & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: async (k) => data.get(k) ?? null,
    put: async (k, v) => void data.set(k, v),
    delete: async (k) => void data.delete(k),
  };
}

const HERKOMST = 'https://ronaldsteenkamp.github.io';
function maakEnv(kv: KvOpslag = maakKv()): Env {
  return {
    ANTHROPIC_API_KEY: 'sk-test',
    TOEGANGSTOKEN: 'team-token',
    BEHEERTOKEN: 'beheer-token',
    TOEGESTANE_HERKOMST: HERKOMST,
    MAX_PER_MINUUT: '1000',
    ASSORTIMENT: kv,
  };
}

const BROCACEF = {
  soort: 'brocacef',
  bestand: 'Lokaal_assortiment.xlsx',
  rapportDatum: '17-12-2026 14:12',
  artikelen: [{ zi: '90000013', naam: 'Proefmiddel tab 10mg' }],
};
const PHARMACOM = { soort: 'assortiment', bestand: 'assortiment.txt', artikelen: [{ zi: '90000021', naam: 'Ander middel', rvg: '12345' }] };

function vraag(pad: string, opts: { methode?: string; token?: string; body?: unknown; etag?: string; ip?: string } = {}) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${opts.token ?? 'team-token'}`,
    Origin: HERKOMST,
    'CF-Connecting-IP': opts.ip ?? '10.0.0.1',
  };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.etag) headers['If-None-Match'] = opts.etag;
  return new Request(`https://w.example${pad}`, {
    method: opts.methode ?? 'GET',
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
}

describe('controleerUpload', () => {
  it('accepteert een geldige Brocacef-upload', () => {
    const r = controleerUpload('brocacef', BROCACEF, 5);
    expect(r).toMatchObject({ soort: 'brocacef', geplaatst: 5, artikelen: BROCACEF.artikelen });
  });
  it('weigert een verkeerde soort, lege lijst of artikel zonder ZI', () => {
    expect(controleerUpload('pharmacom', BROCACEF, 1)).toBeTypeOf('string');
    expect(controleerUpload('brocacef', { ...BROCACEF, artikelen: [] }, 1)).toBeTypeOf('string');
    expect(controleerUpload('brocacef', { ...BROCACEF, artikelen: [{ zi: '123', naam: 'x' }] }, 1)).toBeTypeOf('string');
    expect(controleerUpload('brocacef', null, 1)).toBeTypeOf('string');
  });
});

describe('gedeeld assortiment via de Worker', () => {
  it('plaatsen met het beheertoken, ophalen met het teamtoken', async () => {
    const env = maakEnv();
    const p1 = await verwerk(vraag('/assortiment/brocacef', { methode: 'PUT', token: 'beheer-token', body: BROCACEF }), env);
    expect(p1.status).toBe(200);
    expect(await p1.json()).toMatchObject({ ok: true, aantal: 1 });
    const p2 = await verwerk(vraag('/assortiment/pharmacom', { methode: 'PUT', token: 'beheer-token', body: PHARMACOM }), env);
    expect(p2.status).toBe(200);

    const r = await verwerk(vraag('/assortiment'), env);
    expect(r.status).toBe(200);
    expect(r.headers.get('Access-Control-Expose-Headers')).toBe('ETag');
    const b = (await r.json()) as Record<string, { artikelen: unknown[] }> & { versie: string };
    expect(b.brocacef.artikelen).toEqual(BROCACEF.artikelen);
    expect(b.pharmacom.artikelen).toEqual(PHARMACOM.artikelen);
    expect(r.headers.get('ETag')).toBe(`"${b.versie}"`);

    // zelfde versie: niets opnieuw versturen
    const r2 = await verwerk(vraag('/assortiment', { etag: r.headers.get('ETag')! }), env);
    expect(r2.status).toBe(304);
  });

  it('het teamtoken mag niet plaatsen of wissen', async () => {
    const env = maakEnv();
    const p = await verwerk(vraag('/assortiment/brocacef', { methode: 'PUT', body: BROCACEF }), env);
    expect(p.status).toBe(401);
    const d = await verwerk(vraag('/assortiment/brocacef', { methode: 'DELETE' }), env);
    expect(d.status).toBe(401);
  });

  it('zonder beheertoken in de Worker kan niemand plaatsen', async () => {
    const env = { ...maakEnv(), BEHEERTOKEN: undefined };
    const p = await verwerk(vraag('/assortiment/brocacef', { methode: 'PUT', token: '', body: BROCACEF }), env);
    expect(p.status).toBe(401);
  });

  it('ophalen kan ook met het beheerwachtwoord', async () => {
    const env = maakEnv();
    await verwerk(vraag('/assortiment/brocacef', { methode: 'PUT', token: 'beheer-token', body: BROCACEF }), env);
    const r = await verwerk(vraag('/assortiment', { token: 'beheer-token' }), env);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ brocacef: { artikelen: BROCACEF.artikelen } });
  });

  it('remt raden af: na de limiet per minuut 429', async () => {
    const env = { ...maakEnv(), MAX_PER_MINUUT: '3' };
    const ip = '10.9.9.9';
    for (let i = 0; i < 3; i++) expect((await verwerk(vraag('/assortiment', { token: `fout${i}`, ip }), env)).status).toBe(401);
    expect((await verwerk(vraag('/assortiment', { token: 'beheer-token', ip }), env)).status).toBe(429);
  });

  it('ophalen zonder geldig token wordt geweigerd', async () => {
    const r = await verwerk(vraag('/assortiment', { token: 'fout' }), maakEnv());
    expect(r.status).toBe(401);
  });

  it('wissen geeft een nieuwe versie en haalt de bron weg', async () => {
    const env = maakEnv();
    await verwerk(vraag('/assortiment/brocacef', { methode: 'PUT', token: 'beheer-token', body: BROCACEF }), env);
    const voor = (await (await verwerk(vraag('/assortiment'), env)).json()) as { versie: string };
    const d = await verwerk(vraag('/assortiment/brocacef', { methode: 'DELETE', token: 'beheer-token' }), env);
    expect(d.status).toBe(200);
    const na = (await (await verwerk(vraag('/assortiment'), env)).json()) as { versie: string; brocacef?: unknown };
    expect(na.brocacef).toBeUndefined();
    expect(na.versie).not.toBe(voor.versie);
  });

  it('ongeldige upload: 400; onbekend pad: 404; verkeerde methode: 405', async () => {
    const env = maakEnv();
    const p = await verwerk(vraag('/assortiment/brocacef', { methode: 'PUT', token: 'beheer-token', body: { soort: 'brocacef' } }), env);
    expect(p.status).toBe(400);
    expect((await verwerk(vraag('/assortiment/iets'), env)).status).toBe(404);
    expect((await verwerk(vraag('/assortiment', { methode: 'PUT', token: 'beheer-token', body: {} }), env)).status).toBe(405);
  });

  it('zonder KV-opslag: duidelijke melding', async () => {
    const r = await verwerk(vraag('/assortiment'), { ...maakEnv(), ASSORTIMENT: undefined });
    expect(r.status).toBe(501);
    expect(await r.json()).toMatchObject({ code: 'geen_opslag' });
  });
});
