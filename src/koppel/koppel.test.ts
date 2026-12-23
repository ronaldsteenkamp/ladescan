import { describe, expect, it, vi } from 'vitest';
import type { ProductInfo } from '../lib/products';
import type { Doos, Telling, Vak } from '../lib/types';
import { inStukken, maakStand, neemOver, plakker, volgendNummer, type Standen } from './bericht';
import { koppelLink, leesKoppelLink, nieuweKoppelcode, ontsleutel, versleutel } from './kluis';
import { aantalKandidaten, alleenLokaal, isLokaalAdres } from './lokaal';
import { KoppelFout, workerSignaal } from './signaal';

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
  it('alleen met dezelfde sleutel, kamer en rol te openen', async () => {
    const c = nieuweKoppelcode();
    const p = await versleutel(c, 'aanbod', 'geheim 192.168.1.5');
    expect(p).not.toContain('192.168');
    expect(await ontsleutel(c, 'aanbod', p)).toBe('geheim 192.168.1.5');
    await expect(ontsleutel(c, 'antwoord', p)).rejects.toThrow();
    await expect(ontsleutel({ ...c, kamer: nieuweKoppelcode().kamer }, 'aanbod', p)).rejects.toThrow();
    await expect(ontsleutel({ ...c, sleutel: nieuweKoppelcode().sleutel }, 'aanbod', p)).rejects.toThrow();
  });
});

describe('alleen het eigen netwerk', () => {
  it.each(['10.0.0.4', '192.168.178.20', '172.16.0.1', '172.31.9.9', '169.254.3.3', 'fe80::1', 'fd12:3456::1', '1a2b-3c.local'])(
    '%s is lokaal',
    (a) => expect(isLokaalAdres(a)).toBe(true),
  );
  it.each(['8.8.8.8', '172.32.0.1', '172.15.0.1', '192.169.1.1', '2a02:a44f::1', '10.0.0.999', 'server.example', 'x.local.example'])(
    '%s is niet lokaal',
    (a) => expect(isLokaalAdres(a)).toBe(false),
  );
  it('haalt openbare en omgeleide kandidaten uit de verbindingsgegevens', () => {
    const sdp = [
      'v=0',
      'a=candidate:1 1 udp 2113937151 192.168.1.5 50000 typ host generation 0',
      'a=candidate:2 1 udp 2113937151 2a02:a44f::1 50001 typ host generation 0',
      'a=candidate:3 1 udp 1677729535 192.168.1.5 50002 typ srflx raddr 0.0.0.0 rport 0',
      'a=candidate:4 1 udp 41885439 10.0.0.1 50003 typ relay raddr 0.0.0.0 rport 0',
      'a=mid:0',
      '',
    ].join('\r\n');
    const uit = alleenLokaal(sdp);
    expect(aantalKandidaten(uit)).toBe(1);
    expect(uit).toContain('192.168.1.5 50000 typ host');
    expect(uit).toContain('a=mid:0\r\n');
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
  it('gaat in stukken over het kanaal; een half bericht vervalt', () => {
    const lang = 'é€'.repeat(20_000);
    const plak = plakker();
    const a = inStukken(lang, 'a');
    expect(a.length).toBeGreaterThan(2);
    expect(plak(a[0])).toBeUndefined();
    const uit = inStukken(lang, 'b').map(plak);
    expect(uit.at(-1)).toBe(lang);
    expect(uit.slice(0, -1).every((x) => x === undefined)).toBe(true);
    // begint halverwege: niets
    expect(
      a
        .slice(1)
        .map(plak)
        .every((x) => x === undefined),
    ).toBe(true);
  });
});

describe('doorgeefpunt aanroepen', () => {
  const met = (status: number, tekst?: string) =>
    workerSignaal(
      'https://w.example',
      vi.fn(async () => new Response(tekst ?? null, { status })),
    );
  const stop = new AbortController().signal;
  it('geeft het pakket, of niets als het er nog niet is', async () => {
    expect(await met(200, 'x').haal('k', 'antwoord', stop)).toBe('x');
    expect(await met(204).haal('k', 'antwoord', stop)).toBeUndefined();
  });
  it.each([
    [410, 'verlopen'],
    [404, 'verlopen'],
    [409, 'gebruikt'],
    [429, 'druk'],
    [500, 'geen_internet'],
  ])('status %i → %s', async (status, code) => {
    await expect(met(status).haal('k', 'aanbod', stop)).rejects.toMatchObject({ code });
  });
  it('geen internet geeft een begrijpelijke fout', async () => {
    const s = workerSignaal('https://w.example', async () => Promise.reject(new TypeError('x')));
    await expect(s.plaats('k', 'aanbod', 'p')).rejects.toBeInstanceOf(KoppelFout);
  });
});
