import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiStaat, aiStaatTekst, testVerbinding, TijdelijkeFout, vraagAnalyse } from './ai';
import { getInstellingen, setInstellingen } from './settings';

const leegVak = { doosjes_met_nummer: [], doosjes_zonder_code: [], lade_label: '', andere_ladelabels: [], opmerking: '' };
const fetchMock = vi.fn();
const antwoord = (status: number, body: unknown) => ({ status, json: async () => (body instanceof Error ? Promise.reject(body) : body) });

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  setInstellingen({ workerUrl: 'https://w.example/', token: 'tok', apiVerzoeken: 0 });
});
afterEach(() => vi.unstubAllGlobals());

describe('AI-verbinding', () => {
  it('zonder Worker of token: uit, zonder netwerkverzoek', async () => {
    setInstellingen({ token: '' });
    expect(aiStaat()).toBe('geen_instelling');
    expect(aiStaatTekst('geen_instelling')).toContain('uit');
    expect(await vraagAnalyse('vak', new Blob(['x']))).toMatchObject({ ok: false, code: 'geen_instelling' });
    expect(await testVerbinding()).toContain('Vul eerst');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('geldig antwoord: verzoek met token en base64-beeld; teller telt alle pogingen', async () => {
    fetchMock.mockResolvedValue(antwoord(200, { ok: true, taak: 'vak', antwoord: leegVak, model: 'm', pogingen: 2 }));
    const r = await vraagAnalyse('vak', new Blob(['abc']), { nummers: [] });
    expect(r.ok).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://w.example/analyse');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toMatchObject({ taak: 'vak', beeld: btoa('abc') });
    expect(getInstellingen().apiVerzoeken).toBe(2);
  });

  it('ongeldig antwoord van de Worker wordt niet doorgelaten', async () => {
    fetchMock.mockResolvedValue(antwoord(200, { ok: true, taak: 'vak', antwoord: { onzin: 1 }, model: 'm', pogingen: 1 }));
    expect(await vraagAnalyse('vak', new Blob(['x']))).toMatchObject({ ok: false, code: 'ongeldig' });
  });

  it.each([
    ['geen verbinding', () => fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))],
    ['limiet (429)', () => fetchMock.mockResolvedValue(antwoord(429, { ok: false, fout: 'te veel', code: 'limiet' }))],
    ['API-limiet', () => fetchMock.mockResolvedValue(antwoord(429, { ok: false, fout: 'api', code: 'api_limiet' }))],
    ['502 zonder JSON', () => fetchMock.mockResolvedValue(antwoord(502, new Error('geen json')))],
    ['502 API-fout', () => fetchMock.mockResolvedValue(antwoord(502, { ok: false, fout: 'x', code: 'api' }))],
  ])('tijdelijke fout: %s', async (_, zet) => {
    zet();
    await expect(vraagAnalyse('vak', new Blob(['x']))).rejects.toBeInstanceOf(TijdelijkeFout);
  });

  it('blijvende fouten komen als antwoord terug', async () => {
    fetchMock.mockResolvedValue(antwoord(401, { ok: false, fout: 'Ongeldig toegangstoken', code: 'token' }));
    expect(await vraagAnalyse('vak', new Blob(['x']))).toMatchObject({ ok: false, code: 'token' });
    fetchMock.mockResolvedValue(antwoord(400, new Error('geen json')));
    expect(await vraagAnalyse('vak', new Blob(['x']))).toMatchObject({ ok: false, code: 'intern' });
  });

  it('verbinding testen', async () => {
    fetchMock.mockResolvedValueOnce(antwoord(200, { ok: true, model: 'claude-x', sleutel: true }));
    expect(await testVerbinding()).toBe('Verbonden. Model: claude-x.');
    fetchMock.mockResolvedValueOnce(antwoord(200, { ok: true, model: 'm', sleutel: false }));
    expect(await testVerbinding()).toContain('API-sleutel ontbreekt');
    fetchMock.mockResolvedValueOnce(antwoord(401, { ok: false, fout: 'Ongeldig toegangstoken' }));
    expect(await testVerbinding()).toBe('Mislukt: Ongeldig toegangstoken');
    fetchMock.mockRejectedValueOnce(new Error('dns'));
    expect(await testVerbinding()).toBe('Geen verbinding: dns');
  });

  it('offline', () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(aiStaat()).toBe('offline');
    expect(aiStaatTekst('offline')).toContain('Geen verbinding');
    expect(aiStaatTekst('aan')).toBe('Analyse staat aan');
  });
});
