import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAssortimentCache } from './assortiment';
import { nieuweTelling } from './counting';
import { resetDbForTests } from './db';
import { getInstellingen, setInstellingen } from './settings';
import { isEersteStart, startMetWachtwoord } from './welkom';

const ASSORTIMENT = {
  ok: true,
  versie: 'v1',
  brocacef: { soort: 'brocacef', bestand: 'lijst.xlsx', geplaatst: 1, artikelen: [{ zi: '90000021', naam: 'Ander middel crème' }] },
};
let worker: (url: string) => { status: number; body: unknown };

beforeEach(async () => {
  await resetDbForTests();
  resetAssortimentCache();
  setInstellingen({ workerUrl: 'https://w.example', token: '', welkomKlaar: undefined });
  vi.stubGlobal('fetch', async (url: string) => {
    const a = worker(url);
    return new Response(JSON.stringify(a.body), { status: a.status });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('eerste start', () => {
  it('een lege app krijgt het welkomstscherm, een app in gebruik niet', async () => {
    expect(await isEersteStart()).toBe(true);
    await nieuweTelling('Telling');
    expect(await isEersteStart()).toBe(false);
    expect(getInstellingen().welkomKlaar).toBe(true);
  });

  it('met een toegangstoken is de app al ingesteld', async () => {
    setInstellingen({ token: 'team-token' });
    expect(await isEersteStart()).toBe(false);
  });

  it('toegangstoken: haalt het assortiment op en zet de analyse aan', async () => {
    worker = (url) => ({ status: 200, body: url.endsWith('/status') ? { ok: true } : ASSORTIMENT });
    expect(await startMetWachtwoord('team-token')).toEqual({ staat: 'klaar', aantal: 1, analyse: true });
    expect(getInstellingen()).toMatchObject({ token: 'team-token', welkomKlaar: true });
  });

  it('beheerderswachtwoord: haalt op, maar wordt niet bewaard', async () => {
    worker = (url) => (url.endsWith('/status') ? { status: 401, body: { ok: false } } : { status: 200, body: ASSORTIMENT });
    expect(await startMetWachtwoord('beheer-ww')).toEqual({ staat: 'klaar', aantal: 1, analyse: false });
    expect(JSON.stringify(getInstellingen())).not.toContain('beheer-ww');
  });

  it('nog niets gedeeld: wel klaar, met 0 artikelen', async () => {
    worker = () => ({ status: 200, body: { ok: true, versie: 'leeg' } });
    expect(await startMetWachtwoord('team-token')).toMatchObject({ staat: 'klaar', aantal: 0 });
  });

  it('fout wachtwoord of storing: de volgende start vraagt opnieuw', async () => {
    worker = () => ({ status: 401, body: { ok: false, fout: 'Wachtwoord klopt niet', code: 'token' } });
    expect(await startMetWachtwoord('fout')).toEqual({ staat: 'wachtwoord' });
    worker = () => ({ status: 429, body: { ok: false, fout: 'Te veel pogingen; wacht een minuut', code: 'limiet' } });
    expect(await startMetWachtwoord('fout')).toEqual({ staat: 'storing', fout: 'Te veel pogingen; wacht een minuut' });
    expect(await isEersteStart()).toBe(true);
  });
});
