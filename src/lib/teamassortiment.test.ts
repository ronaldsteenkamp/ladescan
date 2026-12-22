import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  alleArtikelen,
  bewaarAssortiment,
  laatsteAssortiment,
  laatsteBrocacef,
  resetAssortimentCache,
  type RapportUitslag,
} from './assortiment';
import { getMeta, resetDbForTests } from './db';
import { getInstellingen, setInstellingen } from './settings';
import { deelAssortiment, haalTeamAssortiment, lijstenOmTeDelen, STANDAARD_WORKER } from './teamassortiment';

const PHARMACOM = {
  soort: 'assortiment',
  bestand: 'assortiment.txt',
  rapportDatum: '14-12-2026 14:24',
  geplaatst: 1,
  artikelen: [{ zi: '90000013', naam: 'Proefmiddel tab 10mg', rvg: '12345', intnr: 'A0001' }],
};
const BROCACEF = {
  soort: 'brocacef',
  bestand: 'Lokaal_assortiment.xlsx',
  geplaatst: 2,
  artikelen: [
    { zi: '90000013', naam: 'Proefmiddel tab 10mg' },
    { zi: '90000021', naam: 'Ander middel crème' },
  ],
};

type Antwoord = { status: number; body?: unknown };
let antwoorden: Antwoord[] = [];
const verzoeken: { url: string; init: RequestInit }[] = [];

beforeEach(async () => {
  await resetDbForTests();
  resetAssortimentCache();
  antwoorden = [];
  verzoeken.length = 0;
  setInstellingen({ token: 'team-token' });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    verzoeken.push({ url, init });
    const a = antwoorden.shift() ?? { status: 500, body: { ok: false, fout: 'geen antwoord' } };
    return new Response(a.body === undefined ? null : JSON.stringify(a.body), { status: a.status });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('gedeeld assortiment ophalen', () => {
  it('zonder Worker-instelling: niets doen', async () => {
    setInstellingen({ token: '' });
    expect(await haalTeamAssortiment()).toEqual({ staat: 'geen_instelling' });
    expect(verzoeken).toHaveLength(0);
  });

  it('neemt Pharmacom en Brocacef over, daarna alleen nog met If-None-Match', async () => {
    antwoorden.push({ status: 200, body: { ok: true, versie: 'v1', pharmacom: PHARMACOM, brocacef: BROCACEF } });
    const u = await haalTeamAssortiment();
    expect(u).toEqual({ staat: 'bijgewerkt', aantal: 2 });
    expect(verzoeken[0].url).toBe(`${STANDAARD_WORKER}/assortiment`);
    expect((verzoeken[0].init.headers as Record<string, string>).Authorization).toBe('Bearer team-token');

    const artikelen = await alleArtikelen();
    expect(artikelen.map((a) => [a.zi, a.bron]).sort()).toEqual([
      ['90000013', undefined],
      ['90000021', 'brocacef'],
    ]);
    expect(await laatsteAssortiment()).toMatchObject({ bestand: 'assortiment.txt', aantal: 1 });
    expect(await laatsteBrocacef()).toMatchObject({ bestand: 'Lokaal_assortiment.xlsx', aantal: 1, alBekend: 1 });
    expect(await getMeta('teamAssortiment')).toMatchObject({ versie: 'v1', aantal: 2 });

    antwoorden.push({ status: 304 });
    expect(await haalTeamAssortiment()).toEqual({ staat: 'actueel' });
    expect((verzoeken[1].init.headers as Record<string, string>)['If-None-Match']).toBe('"v1"');
  });

  it('Worker zonder opslag of oude Worker: geen fout', async () => {
    antwoorden.push({ status: 501, body: { ok: false, fout: 'Geen opslag', code: 'geen_opslag' } });
    expect(await haalTeamAssortiment()).toEqual({ staat: 'geen_opslag' });
    antwoorden.push({ status: 404, body: { ok: false, fout: 'Niet gevonden', code: 'pad' } });
    expect(await haalTeamAssortiment()).toEqual({ staat: 'geen_opslag' });
  });

  it('fout token: melding, lokaal assortiment blijft', async () => {
    antwoorden.push({ status: 401, body: { ok: false, fout: 'Ongeldig toegangstoken', code: 'token' } });
    expect(await haalTeamAssortiment()).toEqual({ staat: 'fout', fout: 'Ongeldig toegangstoken', code: 'token' });
    expect(await getMeta('teamAssortiment')).toBeUndefined();
  });

  it('slaat een bron met ongeldige artikelen over', async () => {
    const kapot = { ...BROCACEF, artikelen: [{ zi: '12', naam: 'x' }] };
    antwoorden.push({ status: 200, body: { ok: true, versie: 'v2', brocacef: kapot } });
    expect(await haalTeamAssortiment()).toEqual({ staat: 'bijgewerkt', aantal: 0 });
    expect(await alleArtikelen()).toHaveLength(0);
  });
});

describe('ophalen met het wachtwoord (knop)', () => {
  it('werkt zonder Worker-instelling: vast adres, altijd opnieuw, wachtwoord niet bewaard', async () => {
    setInstellingen({ token: '' });
    antwoorden.push({ status: 200, body: { ok: true, versie: 'v1', brocacef: BROCACEF } });
    expect(await haalTeamAssortiment('mijn-wachtwoord')).toEqual({ staat: 'bijgewerkt', aantal: 2 });
    expect(verzoeken[0].url).toBe(`${STANDAARD_WORKER}/assortiment`);
    expect((verzoeken[0].init.headers as Record<string, string>).Authorization).toBe('Bearer mijn-wachtwoord');

    antwoorden.push({ status: 200, body: { ok: true, versie: 'v1', brocacef: BROCACEF } });
    await haalTeamAssortiment('mijn-wachtwoord');
    expect((verzoeken[1].init.headers as Record<string, string>)['If-None-Match']).toBeUndefined();
    expect(JSON.stringify(getInstellingen())).not.toContain('mijn-wachtwoord');
  });

  it('fout wachtwoord: melding', async () => {
    antwoorden.push({ status: 401, body: { ok: false, fout: 'Wachtwoord klopt niet', code: 'token' } });
    expect(await haalTeamAssortiment('fout')).toEqual({ staat: 'fout', fout: 'Wachtwoord klopt niet', code: 'token' });
  });
});

describe('assortiment delen (beheerder)', () => {
  const uitslag: RapportUitslag = { soort: 'brocacef', rapportDatum: '17-12-2026 14:12', artikelen: BROCACEF.artikelen, zonderZi: 3 };

  it('zonder wachtwoord: niet delen', async () => {
    expect(await deelAssortiment(uitslag, 'x.xlsx', '')).toMatchObject({ ok: false });
    expect(verzoeken).toHaveLength(0);
  });

  it('plaatst met het wachtwoord en onthoudt de versie', async () => {
    antwoorden.push({ status: 200, body: { ok: true, versie: 'brocacef-5', aantal: 2 } });
    expect(await deelAssortiment(uitslag, 'Lokaal_assortiment.xlsx', 'beheer-ww')).toEqual({ ok: true });
    const v = verzoeken[0];
    expect(v.url).toBe(`${STANDAARD_WORKER}/assortiment/brocacef`);
    expect(v.init.method).toBe('PUT');
    expect((v.init.headers as Record<string, string>).Authorization).toBe('Bearer beheer-ww');
    expect(JSON.parse(v.init.body as string)).toMatchObject({
      soort: 'brocacef',
      bestand: 'Lokaal_assortiment.xlsx',
      artikelen: BROCACEF.artikelen,
    });
    expect(await getMeta('teamAssortiment')).toMatchObject({ versie: 'brocacef-5' });
  });

  it('deelt de bewaarde lijsten, ook lang na het inlezen', async () => {
    expect(await lijstenOmTeDelen()).toEqual([]);
    await bewaarAssortiment({ ...PHARMACOM, soort: 'taxe', zonderZi: 0 }, 'taxe.txt');
    await bewaarAssortiment(uitslag, 'Lokaal_assortiment.xlsx');
    resetAssortimentCache(); // zoals na het herstarten van de app
    expect(await lijstenOmTeDelen()).toEqual([
      {
        bestand: 'taxe.txt',
        uitslag: { soort: 'taxe', rapportDatum: PHARMACOM.rapportDatum, artikelen: PHARMACOM.artikelen, zonderZi: 0 },
      },
      {
        // 90000013 staat al in Pharmacom en gaat met die lijst mee
        bestand: 'Lokaal_assortiment.xlsx',
        uitslag: { soort: 'brocacef', rapportDatum: uitslag.rapportDatum, artikelen: [BROCACEF.artikelen[1]], zonderZi: 0 },
      },
    ]);
  });

  it('meldt een fout wachtwoord', async () => {
    antwoorden.push({ status: 401, body: { ok: false, fout: 'Wachtwoord klopt niet', code: 'beheertoken' } });
    expect(await deelAssortiment(uitslag, 'x.xlsx', 'fout')).toEqual({ ok: false, fout: 'Wachtwoord klopt niet' });
  });
});

describe('lijst met GTIN via het team', () => {
  it('de GTIN gaat mee bij ophalen en blijft bij een nieuw opgehaald rapport', async () => {
    const metGtin = { ...PHARMACOM, artikelen: [{ ...PHARMACOM.artikelen[0], gtin: '08712345000011' }] };
    antwoorden.push({ status: 200, body: { ok: true, versie: 'v1', pharmacom: metGtin } });
    await haalTeamAssortiment();
    expect((await alleArtikelen())[0]).toMatchObject({ zi: '90000013', gtin: '08712345000011' });
    antwoorden.push({ status: 200, body: { ok: true, versie: 'v2', pharmacom: PHARMACOM } });
    await haalTeamAssortiment();
    expect((await alleArtikelen())[0].gtin).toBe('08712345000011');
  });
});
