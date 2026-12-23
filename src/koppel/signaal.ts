/** Verbindingsgegevens doorgeven via de Worker. Alles wat hier langs komt is al versleuteld (zie kluis.ts). */
import type { Rol } from './kluis';

export class KoppelFout extends Error {
  constructor(
    readonly code: 'verlopen' | 'gebruikt' | 'geen_internet' | 'druk' | 'netwerk' | 'afgebroken',
    tekst: string,
  ) {
    super(tekst);
    this.name = 'KoppelFout';
  }
}

export interface Signaal {
  plaats(kamer: string, rol: Rol, pakket: string): Promise<void>;
  /** wacht tot het er is; leeg = nog niet, probeer opnieuw */
  haal(kamer: string, rol: Rol, stop: AbortSignal): Promise<string | undefined>;
}

export function workerSignaal(basis: string, haalOp: typeof fetch = (...a) => fetch(...a)): Signaal {
  async function vraag(kamer: string, rol: Rol, init: RequestInit): Promise<Response> {
    let r: Response;
    try {
      r = await haalOp(`${basis}/koppel/${kamer}/${rol}`, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        ...init,
      });
    } catch (e) {
      if ((init.signal as AbortSignal | undefined)?.aborted) throw new KoppelFout('afgebroken', 'Koppelen gestopt.');
      throw new KoppelFout(
        'geen_internet',
        `Het doorgeefpunt is niet bereikbaar (${(e as Error).name}). Koppelen heeft even internet nodig.`,
      );
    }
    if (r.ok) return r;
    if (r.status === 404 || r.status === 410) throw new KoppelFout('verlopen', 'Deze koppelcode is verlopen. Maak op de pc een nieuwe.');
    if (r.status === 409) throw new KoppelFout('gebruikt', 'Deze koppelcode is al gebruikt. Maak op de pc een nieuwe.');
    if (r.status === 429) throw new KoppelFout('druk', 'Te veel pogingen. Wacht een minuut en probeer het opnieuw.');
    throw new KoppelFout('geen_internet', `Het doorgeefpunt gaf een fout (${r.status}).`);
  }
  return {
    async plaats(kamer, rol, pakket) {
      await vraag(kamer, rol, {
        method: 'PUT',
        body: pakket,
        headers: { 'Content-Type': 'text/plain' },
        signal: AbortSignal.timeout(15_000),
      });
    },
    async haal(kamer, rol, stop) {
      const r = await vraag(kamer, rol, { method: 'GET', signal: stop });
      return r.status === 204 ? undefined : r.text();
    },
  };
}
