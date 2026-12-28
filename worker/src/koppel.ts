/**
 * Doorgeefpunt tussen telefoon en pc. De telefoon stuurt steeds de hele stand van de telling, versleuteld; hier ligt
 * alleen de laatste. De sleutel staat in de QR-code en komt hier nooit, dus de inhoud is hier niet te lezen.
 *
 *   PUT    /koppel/{kamer}            pc maakt een kamer
 *   PUT    /koppel/{kamer}/telefoon   telefoon neemt de kamer in: kan één keer, binnen vijf minuten
 *   PUT    /koppel/{kamer}/stand      telefoon vervangt de stand
 *   GET    /koppel/{kamer}/stand      pc haalt een nieuwere stand op (If-None-Match) en wacht daar even op
 *   DELETE /koppel/{kamer}            koppeling beëindigen
 *
 * Pc en telefoon hebben elk een eigen willekeurig token; hier staat alleen de hash. Geen toegangstoken van de apotheek
 * nodig, zodat ook een andere apotheek zonder ons wachtwoord kan koppelen. Er wordt niets gelogd.
 */
export const CODE_MS = 5 * 60_000;
/** de versleutelde telling zelf blijft hooguit een dag liggen; de koppeling blijft dan bestaan */
export const PAKKET_MS = 24 * 3_600_000;
/** een koppeling blijft tot iemand hem beëindigt; heeft pc noch telefoon zich zo lang gemeld, dan is hij vergeten */
export const VERGETEN_MS = 90 * 24 * 3_600_000;
/** na ontkoppelen krijgt de pc nog even de kans om de laatste stand op te halen */
export const NALOOP_MS = 60_000;
/** ruim genoeg voor duizenden doosjes (ingepakt); de opslag kan maximaal 2 MB per waarde aan */
export const MAX_PAKKET = 1_500_000;
const WACHT_MS = 25_000;
/** het scherm van Ladescan voor pc (meegeleverd met het programma, geen website) */
export const PC_HERKOMST = 'https://pc.ladescan.example';

type Onderdeel = '' | 'telefoon' | 'stand';
const PAD = /^\/koppel\/([\w-]{22})(?:\/(telefoon|stand))?$/;

export function leesKoppelPad(pad: string): { kamer: string; onderdeel: Onderdeel } | undefined {
  const m = PAD.exec(pad);
  return m ? { kamer: m[1], onderdeel: (m[2] ?? '') as Onderdeel } : undefined;
}

/** het deel van de Durable Object-opslag dat we gebruiken */
export interface Opslag {
  get<T>(sleutel: string): Promise<T | undefined>;
  put(waarden: Record<string, unknown>): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(tijd: number): Promise<void>;
}

interface Staat {
  gemaakt: number;
  /** hierna wordt alles gewist */
  tot: number;
  pc: string;
  telefoon?: string;
  /** volgnummer van de stand; 0 = nog geen */
  nr: number;
  /** tot dan ligt de laatste stand hier; daarna is hij gewist */
  pakketTot?: number;
  einde?: boolean;
}

async function hash(token: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** Eén kamer. Een Durable Object: precies één exemplaar per kamernummer. */
export class Kamer {
  private wachters = new Set<() => void>();

  constructor(
    private readonly opslag: Opslag,
    private readonly nu: () => number = Date.now,
    private readonly wachtMs = WACHT_MS,
  ) {}

  private async staat(): Promise<Staat | undefined> {
    const s = await this.opslag.get<Staat>('staat');
    if (s && this.nu() >= s.tot) {
      await this.opslag.deleteAll();
      return undefined;
    }
    if (s?.pakketTot && this.nu() >= s.pakketTot) {
      const zonder = { ...s, pakketTot: undefined };
      await this.bewaar(zonder, '');
      return zonder;
    }
    return s;
  }

  private async bewaar(s: Staat, pakket?: string): Promise<void> {
    await this.opslag.put(pakket === undefined ? { staat: s } : { staat: s, pakket });
    await this.opslag.setAlarm(Math.min(s.tot, s.pakketTot ?? s.tot));
  }

  private wek(): void {
    for (const w of [...this.wachters]) w();
  }

  /** Op de ingestelde tijd: wissen, ook als er niemand meer langskomt. */
  async alarm(): Promise<void> {
    const s = await this.staat();
    if (s) await this.bewaar(s);
    else this.wek();
  }

  async verwerk(req: { methode: string; onderdeel: Onderdeel; token: string; na: number; body: string }): Promise<Response> {
    const leeg = (status: number) => new Response(null, { status });
    if (!/^[\w-]{43}$/.test(req.token)) return leeg(401);
    const wie = await hash(req.token);
    const s = await this.staat();
    const wat = `${req.methode} ${req.onderdeel}`;

    if (wat === 'PUT ') {
      if (s) return leeg(409);
      const nu = this.nu();
      await this.bewaar({ gemaakt: nu, tot: nu + CODE_MS, pc: wie, nr: 0 });
      return leeg(201);
    }
    if (!s) return leeg(410);

    if (wat === 'PUT telefoon') {
      if (s.telefoon) return leeg(s.telefoon === wie ? 200 : 409);
      await this.bewaar({ ...s, telefoon: wie, tot: this.nu() + VERGETEN_MS });
      return leeg(201);
    }
    if (wat === 'PUT stand') {
      if (s.telefoon !== wie) return leeg(403);
      if (s.einde) return leeg(410);
      if (!/^[\w-]{16}\.[\w-]+$/.test(req.body)) return leeg(400);
      const nu = this.nu();
      await this.bewaar({ ...s, nr: s.nr + 1, tot: nu + VERGETEN_MS, pakketTot: nu + PAKKET_MS }, req.body);
      this.wek();
      return leeg(204);
    }
    if (wat === 'GET stand') {
      if (s.pc !== wie) return leeg(403);
      // ook een pc die alleen luistert houdt de koppeling in stand; één keer per dag bijwerken is genoeg
      const tot = this.nu() + VERGETEN_MS;
      const vers = s.telefoon && !s.einde && tot - s.tot > PAKKET_MS ? { ...s, tot } : s;
      // zonder einddatum (van vóór deze regel) mag een oude telling niet blijven liggen
      if (vers !== s) await this.bewaar(vers, vers.pakketTot ? undefined : '');
      return this.haal(vers, req.na);
    }
    if (wat === 'DELETE ') {
      if (s.pc === wie) await this.opslag.deleteAll();
      else if (s.telefoon === wie) await this.bewaar({ ...s, einde: true, tot: Math.min(s.tot, this.nu() + NALOOP_MS) });
      else return leeg(403);
      this.wek();
      return leeg(204);
    }
    return leeg(405);
  }

  private async haal(begin: Staat, na: number): Promise<Response> {
    let s: Staat | undefined = begin;
    const niets = (x: Staat) => x.nr <= na || !x.pakketTot;
    if (niets(s) && !s.einde && this.wachters.size < 4) {
      await new Promise<void>((klaar) => {
        const af = () => {
          clearTimeout(t);
          this.wachters.delete(af);
          klaar();
        };
        const t = setTimeout(af, this.wachtMs);
        this.wachters.add(af);
      });
      s = await this.staat();
    }
    if (!s) return new Response(null, { status: 410 });
    if (niets(s)) return new Response(null, { status: s.einde ? 410 : 204 });
    return new Response(await this.opslag.get<string>('pakket'), {
      headers: { ETag: `"${s.nr}"`, 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

/** Leest een verzoek voor een kamer; `body` is al begrensd gelezen. */
export function verwerkKamer(kamer: Kamer, methode: string, onderdeel: Onderdeel, headers: Headers, body: string): Promise<Response> {
  return kamer.verwerk({
    methode,
    onderdeel,
    token: (headers.get('Authorization') ?? '').replace(/^Bearer /, ''),
    na: Number(/\d+/.exec(headers.get('If-None-Match') ?? '')?.[0] ?? 0),
    body,
  });
}

export class Koppelkamer {
  private kamer: Kamer;
  constructor(state: { storage: Opslag }) {
    this.kamer = new Kamer(state.storage);
  }
  async fetch(req: Request): Promise<Response> {
    const p = leesKoppelPad(new URL(req.url).pathname);
    if (!p) return new Response(null, { status: 404 });
    return verwerkKamer(this.kamer, req.method, p.onderdeel, req.headers, req.method === 'PUT' ? await req.text() : '');
  }
  alarm(): Promise<void> {
    return this.kamer.alarm();
  }
}
