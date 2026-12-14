/**
 * Centrale foutafhandeling: nette melding voor de gebruiker en een lokaal logboek (ringbuffer).
 * Het logboek bevat nooit foto's, tokens of andere geheimen.
 */

export interface LogRegel {
  t: number;
  niveau: 'fout' | 'waarschuwing' | 'info';
  tekst: string;
}

export interface FoutMelding {
  id: number;
  tekst: string;
}

export const LOG_MAX = 500;
const LOG_SLEUTEL = 'ladescan.log';

let log: LogRegel[] | undefined;
let meldingNr = 0;
const meldingLuisteraars = new Set<(m: FoutMelding) => void>();

function laadLog(): LogRegel[] {
  if (log) return log;
  try {
    const raw = globalThis.localStorage?.getItem(LOG_SLEUTEL);
    log = raw ? (JSON.parse(raw) as LogRegel[]) : [];
  } catch {
    log = [];
  }
  return log;
}

function bewaarLog(): void {
  try {
    globalThis.localStorage?.setItem(LOG_SLEUTEL, JSON.stringify(log ?? []));
  } catch {
    /* opslag vol: logboek is niet belangrijk genoeg om iets anders voor te wissen */
  }
}

/** Haalt tokens, sleutels en base64-beelden uit een tekst voordat die in het logboek komt. */
export function schoon(tekst: string): string {
  return tekst
    .replace(/data:[a-z/+.-]+;base64,[A-Za-z0-9+/=]+/gi, '[beeld]')
    .replace(/[A-Za-z0-9+/=]{200,}/g, '[lange data]')
    .replace(/(Bearer\s+)[^\s"']+/gi, '$1[token]')
    .replace(/sk-ant-[A-Za-z0-9_-]+/g, '[sleutel]')
    .replace(/((?:token|sleutel|apikey|api_key|authorization)["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1[verborgen]')
    .slice(0, 2000);
}

export function logRegel(niveau: LogRegel['niveau'], tekst: string): void {
  const l = laadLog();
  l.push({ t: Date.now(), niveau, tekst: schoon(tekst) });
  if (l.length > LOG_MAX) l.splice(0, l.length - LOG_MAX);
  bewaarLog();
}

export function leesLog(): LogRegel[] {
  return [...laadLog()];
}

export function wisLog(): void {
  log = [];
  bewaarLog();
}

export function foutTekst(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}${e.stack ? `\n${e.stack.split('\n').slice(1, 6).join('\n')}` : ''}`;
  if (typeof e === 'string') return e;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

/**
 * Meldt een fout aan de gebruiker ("Er ging iets mis bij …") en zet hem in het logboek.
 * `bewaard` (standaard true): voegt "Je telling is bewaard." toe.
 */
export function meldFout(bij: string, e: unknown, opties: { bewaard?: boolean } = {}): void {
  // verwachte weigering (afgeronde telling): de uitleg zelf tonen, geen "er ging iets mis"
  if (e instanceof Error && e.name === 'TellingAfgerondFout') {
    logRegel('info', `${bij}: ${e.message}`);
    toon(e.message);
    return;
  }
  logRegel('fout', `${bij}: ${foutTekst(e)}`);
  toon(`Er ging iets mis bij ${bij}.${opties.bewaard === false ? '' : ' Je telling is bewaard.'}`);
}

/** Toont een melding zonder iets te loggen. */
export function toon(tekst: string): void {
  const m = { id: ++meldingNr, tekst };
  for (const f of meldingLuisteraars) f(m);
}

/** Omschrijving van de plek waar een onverwachte fout ontstond, voor de melding. */
let huidigeActie = 'het verwerken';
export function zetActie(omschrijving: string): void {
  huidigeActie = omschrijving;
}

/**
 * Vangt alle onverwachte fouten op: gewone fouten, onafgehandelde promises en (via `error`-events) Web Workers.
 * Ook console.error en console.warn komen in het logboek.
 */
export function installeerFoutafhandeling(doel: Pick<Window, 'addEventListener'> = globalThis as unknown as Window): void {
  doel.addEventListener('error', (e: Event) => {
    const ev = e as ErrorEvent;
    // fouten bij het laden van een afbeelding/script hebben geen message
    if (!ev.message && !ev.error) return;
    meldFout(huidigeActie, ev.error ?? `${ev.message} (${ev.filename}:${ev.lineno})`);
  });
  doel.addEventListener('unhandledrejection', (e: Event) => {
    const ev = e as PromiseRejectionEvent;
    // afgebroken verzoeken (gebruiker navigeert weg) zijn geen fout
    if ((ev.reason as Error)?.name === 'AbortError') return;
    meldFout(huidigeActie, ev.reason);
  });
  const c = globalThis.console;
  const origFout = c.error.bind(c),
    origWaarsch = c.warn.bind(c);
  c.error = (...args: unknown[]) => {
    logRegel('fout', args.map(foutTekst).join(' '));
    origFout(...args);
  };
  c.warn = (...args: unknown[]) => {
    logRegel('waarschuwing', args.map(foutTekst).join(' '));
    origWaarsch(...args);
  };
}

export function onFoutMelding(f: (m: FoutMelding) => void): () => void {
  meldingLuisteraars.add(f);
  return () => void meldingLuisteraars.delete(f);
}
