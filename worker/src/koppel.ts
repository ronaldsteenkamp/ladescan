/**
 * Doorgeefpunt voor het koppelen van telefoon en pc: PUT en GET /koppel/{kamer}/{aanbod|antwoord}.
 * Er komen alleen versleutelde verbindingsgegevens langs; de sleutel staat in de QR-code en komt hier nooit.
 * Eén kamer geldt vijf minuten en voor één telefoon: elk bericht kan één keer geplaatst en één keer opgehaald worden.
 * Geen toegangstoken nodig, zodat ook een andere apotheek zonder ons wachtwoord kan koppelen. Er wordt niets gelogd.
 */
export const KAMER_MS = 5 * 60_000;
/** verbindingsgegevens zijn een paar kB */
export const MAX_PAKKET = 16 * 1024;
/** zo lang wacht een GET op een bericht dat er nog niet is */
const WACHT_MS = 25_000;
/** het scherm van Ladescan voor pc (meegeleverd met het programma, geen website) */
export const PC_HERKOMST = 'https://pc.ladescan.example';

export type Rol = 'aanbod' | 'antwoord';
const PAD = /^\/koppel\/([\w-]{22})\/(aanbod|antwoord)$/;

export function leesKoppelPad(pad: string): { kamer: string; rol: Rol } | undefined {
  const m = PAD.exec(pad);
  return m ? { kamer: m[1], rol: m[2] as Rol } : undefined;
}

/** Eén kamer, in het geheugen. Na vijf minuten, of als het antwoord is opgehaald, is alles weg. */
export class Kamer {
  private pakketten = new Map<Rol, string>();
  private gezien = new Set<Rol>();
  private wachters = new Set<() => void>();
  private eind = 0;

  constructor(
    private readonly nu: () => number = Date.now,
    private readonly wachtMs = WACHT_MS,
  ) {}

  private verlopen(): boolean {
    if (this.eind && this.nu() < this.eind) return false;
    this.pakketten.clear();
    return true;
  }

  plaats(rol: Rol, pakket: string): number {
    if (rol === 'aanbod') {
      if (this.eind) return this.verlopen() ? 410 : 409;
      this.eind = this.nu() + KAMER_MS;
    } else if (this.verlopen()) return 410;
    else if (!this.gezien.has('aanbod') || this.pakketten.has(rol) || this.gezien.has(rol)) return 409;
    this.pakketten.set(rol, pakket);
    for (const w of this.wachters) w();
    return 201;
  }

  async haal(rol: Rol): Promise<{ status: number; pakket?: string }> {
    if (this.verlopen()) return { status: 410 };
    if (this.gezien.has(rol)) return { status: 409 };
    if (!this.pakketten.has(rol) && this.wachters.size < 4)
      await new Promise<void>((klaar) => {
        const af = () => {
          clearTimeout(t);
          this.wachters.delete(af);
          klaar();
        };
        const t = setTimeout(af, this.wachtMs);
        this.wachters.add(af);
      });
    const pakket = this.pakketten.get(rol);
    if (pakket === undefined) return { status: this.verlopen() ? 410 : 204 };
    this.pakketten.delete(rol);
    this.gezien.add(rol);
    return { status: 200, pakket };
  }
}

/** Handelt één verzoek voor een kamer af. */
export async function verwerkKamer(kamer: Kamer, methode: string, rol: Rol, body: string | null): Promise<Response> {
  if (methode === 'PUT') {
    if (body === null || body.length > MAX_PAKKET) return new Response(null, { status: 413 });
    if (!/^[\w-]{16}\.[\w-]+$/.test(body)) return new Response(null, { status: 400 });
    return new Response(null, { status: kamer.plaats(rol, body) });
  }
  const { status, pakket } = await kamer.haal(rol);
  return new Response(pakket ?? null, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

/**
 * Durable Object: precies één exemplaar per kamernummer, dus pc en telefoon komen altijd bij dezelfde kamer uit.
 * Bewust alleen in het geheugen: er wordt niets op schijf gezet. Valt het exemplaar weg, dan is de code verlopen.
 */
export class Koppelkamer {
  private kamer = new Kamer();

  async fetch(req: Request): Promise<Response> {
    const p = leesKoppelPad(new URL(req.url).pathname);
    if (!p) return new Response(null, { status: 404 });
    return verwerkKamer(this.kamer, req.method, p.rol, req.method === 'PUT' ? await req.text() : null);
  }
}
