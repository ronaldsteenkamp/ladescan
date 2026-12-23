/** Praten met het doorgeefpunt (worker/src/koppel.ts). Wat hier langs komt, is al versleuteld (zie kluis.ts). */
export type KoppelFoutCode = 'verlopen' | 'gebruikt' | 'geen_internet' | 'druk' | 'te_groot' | 'afgebroken';

export class KoppelFout extends Error {
  constructor(
    readonly code: KoppelFoutCode,
    tekst: string,
  ) {
    super(tekst);
    this.name = 'KoppelFout';
  }
}

export interface Doorgeefpunt {
  maak(kamer: string, token: string): Promise<void>;
  neemIn(kamer: string, token: string): Promise<void>;
  stuur(kamer: string, token: string, pakket: string): Promise<void>;
  /** wacht even op een stand die nieuwer is dan `na`; undefined = nog niets nieuws */
  haal(kamer: string, token: string, na: number, stop: AbortSignal): Promise<{ nr: number; pakket: string } | undefined>;
  stop(kamer: string, token: string): Promise<void>;
}

export function doorgeefpunt(basis: string, haalOp: typeof fetch = (...a) => fetch(...a)): Doorgeefpunt {
  async function vraag(pad: string, token: string, init: RequestInit, extra: Record<string, string> = {}): Promise<Response> {
    let r: Response;
    try {
      r = await haalOp(`${basis}/koppel/${pad}`, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(20_000),
        ...init,
        headers: { Authorization: `Bearer ${token}`, ...(init.body === undefined ? {} : { 'Content-Type': 'text/plain' }), ...extra },
      });
    } catch {
      throw new KoppelFout('geen_internet', 'Geen internetverbinding.');
    }
    if (r.ok) return r;
    if (r.status === 404 || r.status === 410) throw new KoppelFout('verlopen', 'Deze koppelcode is verlopen. Maak op de pc een nieuwe.');
    if (r.status === 409 || r.status === 403)
      throw new KoppelFout('gebruikt', 'Deze koppelcode is al door een andere telefoon gebruikt. Maak op de pc een nieuwe.');
    if (r.status === 413) throw new KoppelFout('te_groot', 'De telling is te groot om live te versturen. Gebruik een telbestand.');
    if (r.status === 429) throw new KoppelFout('druk', 'Even te veel verzoeken. De app probeert het zo opnieuw.');
    throw new KoppelFout('geen_internet', `Het doorgeefpunt gaf een fout (${r.status}).`);
  }
  return {
    async maak(kamer, token) {
      await vraag(kamer, token, { method: 'PUT' });
    },
    async neemIn(kamer, token) {
      await vraag(`${kamer}/telefoon`, token, { method: 'PUT' });
    },
    async stuur(kamer, token, pakket) {
      await vraag(`${kamer}/stand`, token, { method: 'PUT', body: pakket });
    },
    async haal(kamer, token, na, stop) {
      // langer dan het doorgeefpunt wacht (25 s), maar niet eindeloos: een dode verbinding merk je anders nooit
      const signal = AbortSignal.any([stop, AbortSignal.timeout(40_000)]);
      const r = await vraag(`${kamer}/stand`, token, { method: 'GET', signal }, { 'If-None-Match': `"${na}"` });
      if (r.status === 204) return undefined;
      const nr = Number(/\d+/.exec(r.headers.get('ETag') ?? '')?.[0]);
      if (!nr) throw new KoppelFout('geen_internet', 'Onverwacht antwoord van het doorgeefpunt.');
      return { nr, pakket: await r.text() };
    },
    async stop(kamer, token) {
      await vraag(kamer, token, { method: 'DELETE' });
    },
  };
}
