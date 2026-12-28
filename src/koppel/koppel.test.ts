import { describe, expect, it, vi } from 'vitest';
import type { ProductInfo } from '../lib/products';
import type { Doos, Telling, Vak } from '../lib/types';
import type { Wens } from '../lib/wensen';
import { HALLO, leesTelbestand, maakBericht, maakStand, neemOver, StandSchema, telbestand, volgendNummer, type Standen } from './bericht';
import { koppelLink, leesKoppelLink, nieuweKoppelcode, ontsleutel, versleutel } from './kluis';
import { doorgeefpunt, KoppelFout, type Doorgeefpunt, type KoppelFoutCode } from './punt';
import { luister } from '../pc/luister';

describe('koppelcode en versleuteling', () => {
  it('leest de code terug uit de link, met de sleutel achter het #-teken', () => {
    const c = nieuweKoppelcode();
    const link = koppelLink('https://app.example/ladescan/', c);
    expect(leesKoppelLink(link)).toEqual(c);
    expect(link.split('#')[0]).not.toContain(c.sleutel);
    expect(new URL(link).hash).toContain(c.sleutel);
    expect(nieuweKoppelcode()).not.toEqual(c);
  });
  it('herkent andere QR-codes niet als koppelcode', () => {
    for (const t of ['', 'https://voorbeeld.nl', '#/koppel/kort.kort', '0108712345678906']) expect(leesKoppelLink(t)).toBeUndefined();
  });
  it('alleen met dezelfde sleutel en kamer te openen', async () => {
    const c = nieuweKoppelcode();
    const lang = 'Testamol é € '.repeat(5000);
    const p = await versleutel(c, lang);
    expect(p).toMatch(/^[\w-]{16}\.[\w-]+$/);
    expect(p.length).toBeLessThan(lang.length / 10); // ingepakt
    expect(await ontsleutel(c, p)).toBe(lang);
    expect(await versleutel(c, lang)).not.toBe(p);
    await expect(ontsleutel({ ...c, kamer: nieuweKoppelcode().kamer }, p)).rejects.toThrow();
    await expect(ontsleutel({ ...c, sleutel: nieuweKoppelcode().sleutel }, p)).rejects.toThrow();
  });
});

const telling = { id: 't1', naam: 'Kast', gemaakt: 1, historie: [{ op: 1, actie: 'afgerond' }] } as unknown as Telling;
const vak = { id: 'v1', tellingId: 't1', naam: 'Lade 1', volgorde: 0, gemaakt: 1 } as Vak;
const doos = (id: string) =>
  ({
    id,
    tellingId: 't1',
    vakId: 'v1',
    soort: 'gs1',
    gtin: '08712345678906',
    status: 'vol',
    telStatus: 'niet_nodig',
    gescand: 5,
    raw: 'RUWE-SCAN',
    foto: 'FOTO',
  }) as unknown as Doos;
const product = { gtin: '08712345678906', naam: 'Testamol', onbekend: false, handmatig: false } as ProductInfo;
const stand = (volgnr: number, n: number) =>
  maakStand(
    telling,
    [vak],
    Array.from({ length: n }, (_, i) => doos(`d${i}`)),
    new Map([[product.gtin, product]]),
    volgnr,
  );

const wens: Wens = { id: 'w1', zi: '90000011', minimum: 2, wijze: 'A', hoeveelheid: 5, gemaakt: 1, gewijzigd: 1 };

describe('stand van de telling', () => {
  it('stuurt alleen telgegevens: geen foto’s, ruwe scans of andere velden', () => {
    const tekst = JSON.stringify(stand(1, 2));
    for (const weg of ['FOTO', 'RUWE-SCAN', 'historie']) expect(tekst).not.toContain(weg);
    expect(stand(1, 2).producten).toHaveLength(1);
  });
  it('vervangt de vorige stand en negeert dubbele en verouderde berichten', () => {
    let s: Standen = {};
    s = neemOver(s, stand(5, 3));
    s = neemOver(s, stand(5, 3));
    expect(s.t1.dozen).toHaveLength(3);
    s = neemOver(s, stand(4, 9));
    expect(s.t1.dozen).toHaveLength(3);
    // een verwijderd doosje verdwijnt ook op de pc
    s = neemOver(s, stand(6, 2));
    expect(s.t1.dozen).toHaveLength(2);
  });
  it('volgnummer loopt altijd op, ook als de klok teruggaat', () => {
    expect(volgendNummer(0, 1000)).toBe(1000);
    expect(volgendNummer(1000, 500)).toBe(1001);
  });
  it('telbestand: opslaan en openen geeft dezelfde stand; iets anders wordt geweigerd', async () => {
    const f = telbestand({ stand: stand(3, 2), wensen: [wens] });
    expect(f.name).toBe('Kast-telbestand.json');
    expect(await leesTelbestand(f)).toEqual({ stand: stand(3, 2), wensen: [wens] });
    // uit een oudere versie, zonder wensen; en een oudere pc slaat de wensen over
    expect(await leesTelbestand(new Blob([JSON.stringify(stand(3, 2))]))).toEqual({ stand: stand(3, 2), wensen: [] });
    expect(StandSchema.parse(JSON.parse(await f.text()))).toEqual(stand(3, 2));
    await expect(leesTelbestand(new Blob(['{"iets":1}']))).rejects.toThrow('geen telbestand');
    await expect(leesTelbestand(new Blob(['geen json']))).rejects.toThrow('geen telbestand');
  });
});

describe('doorgeefpunt aanroepen', () => {
  const met = (status: number, tekst?: string, headers = {}) =>
    doorgeefpunt(
      'https://w.example',
      vi.fn(async () => new Response(tekst ?? null, { status, headers })),
    );
  const stop = new AbortController().signal;
  it('geeft de stand met zijn nummer, of niets', async () => {
    expect(await met(200, 'x', { ETag: 'W/"7"' }).haal('k', 't', 0, stop)).toEqual({ nr: 7, pakket: 'x' });
    expect(await met(204).haal('k', 't', 7, stop)).toBeUndefined();
  });
  it.each([
    [410, 'verlopen'],
    [409, 'gebruikt'],
    [413, 'te_groot'],
    [429, 'druk'],
    [500, 'geen_internet'],
  ])('status %i → %s', async (status, code) => {
    await expect(met(status).stuur('k', 't', 'p')).rejects.toMatchObject({ code });
  });
  it('de sleutel gaat nooit mee', async () => {
    const haal = vi.fn(async (..._a: unknown[]) => new Response(null, { status: 201 }));
    const c = nieuweKoppelcode();
    const p = doorgeefpunt('https://w.example', haal as unknown as typeof fetch);
    await p.maak(c.kamer, 'tok');
    await p.neemIn(c.kamer, 'tok');
    await p.stuur(c.kamer, 'tok', await versleutel(c, 'Testamol'));
    expect(haal).toHaveBeenCalledTimes(3);
    for (const a of haal.mock.calls) expect(JSON.stringify(a)).not.toContain(c.sleutel);
    expect(JSON.stringify(haal.mock.calls)).not.toContain('Testamol');
  });
});

describe('pc luistert', () => {
  const c = nieuweKoppelcode();
  const punt = (antwoorden: (() => Promise<{ nr: number; pakket: string } | undefined>)[]) => {
    const na: number[] = [];
    const p = {
      haal: (_k: string, _t: string, n: number) => {
        na.push(n);
        return antwoorden.shift()!();
      },
    } as unknown as Doorgeefpunt;
    return { p, na };
  };
  const fout = (code: KoppelFoutCode) => () => Promise.reject(new KoppelFout(code, ''));
  const pakket = (nr: number, x: unknown) => async () => ({ nr, pakket: await versleutel(c, JSON.stringify(x)) });

  it('herstelt na een storing, slaat een onleesbaar bericht over en stopt aan het eind', async () => {
    const { p, na } = punt([
      async () => undefined,
      pakket(1, HALLO),
      pakket(2, stand(1, 1)),
      fout('geen_internet'),
      async () => ({ nr: 3, pakket: 'kapot.kapot' }),
      pakket(4, stand(2, 3)),
      fout('verlopen'),
    ]);
    const staten: string[] = [];
    const aantallen: number[] = [];
    await luister(
      { code: c, token: 't' },
      p,
      new AbortController().signal,
      { staat: (s) => staten.push(s), stand: (s) => aantallen.push(s.dozen.length) },
      1,
    );
    expect(staten).toEqual(['wacht_op_telefoon', 'open', 'open', 'geen_internet', 'open', 'gestopt']);
    expect(aantallen).toEqual([1, 3]);
    expect(na).toEqual([0, 0, 1, 2, 2, 3, 4]);
  });
  it('geeft het toegangstoken apart door, zodat het niet bij de telling wordt bewaard', async () => {
    const standen: object[] = [];
    const tokens: string[] = [];
    await luister(
      { code: c, token: 't' },
      punt([
        pakket(1, maakBericht(HALLO, 'team', [])),
        pakket(2, maakBericht(stand(1, 1), 'team', [])),
        pakket(3, maakBericht(stand(2, 1), '', [])),
        fout('verlopen'),
      ]).p,
      new AbortController().signal,
      { staat: () => {}, stand: (s) => standen.push(s), toegang: (t) => tokens.push(t) },
    );
    expect(tokens).toEqual(['team', 'team']);
    expect(standen).toEqual([stand(1, 1), stand(2, 1)]);
  });
  it('geeft de gewenste voorraad apart door, ook zonder telling; een onbekende wens houdt de telling niet tegen', async () => {
    const standen: object[] = [];
    const wensen: Wens[][] = [];
    const vreemd = { ...wens, id: 'w2', wijze: 'Z' } as unknown as Wens;
    await luister(
      { code: c, token: 't' },
      punt([
        pakket(1, maakBericht(HALLO, '', [wens])),
        pakket(2, maakBericht(stand(1, 1), '', [{ ...wens, naam: 'TESTAMOL' } as Wens, vreemd])),
        pakket(3, stand(2, 1)), // oudere telefoon
        fout('verlopen'),
      ]).p,
      new AbortController().signal,
      { staat: () => {}, stand: (s) => standen.push(s), wensen: (w) => wensen.push(w) },
    );
    expect(wensen).toEqual([[wens], [wens]]);
    expect(standen).toEqual([stand(1, 1), stand(2, 1)]);
  });
  it('een nooit gebruikte code verloopt', async () => {
    const staten: string[] = [];
    await luister({ code: c, token: 't' }, punt([fout('verlopen')]).p, new AbortController().signal, {
      staat: (s) => staten.push(s),
      stand: () => {},
    });
    expect(staten).toEqual(['verlopen']);
  });
});
