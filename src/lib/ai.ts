/** Verbinding met de Ladescan-Worker. Werkt de AI niet, dan blijft de rest van de app gewoon werken. */
import { controleer, type AnalyseAntwoord, type Context, type Taak } from './aiSchema';
import { blobNaarBase64 } from './beeld';
import { getInstellingen, setInstellingen } from './settings';

export type AiStaat = 'aan' | 'geen_instelling' | 'offline';

export function aiStaat(): AiStaat {
  const s = getInstellingen();
  if (!s.workerUrl || !s.token) return 'geen_instelling';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  return 'aan';
}

export function aiStaatTekst(st: AiStaat): string {
  return st === 'geen_instelling'
    ? 'Analyse staat uit (geen Worker of token ingesteld)'
    : st === 'offline'
      ? 'Geen verbinding. De analyse wordt verstuurd zodra je weer online bent.'
      : 'Analyse staat aan';
}

/** Fout waarbij het zin heeft het later opnieuw te proberen (offline, time-out, limiet). */
export class TijdelijkeFout extends Error {}

function basis(): string {
  return getInstellingen().workerUrl.replace(/\/+$/, '');
}

export async function vraagAnalyse(taak: Taak, beeld: Blob, context?: Context): Promise<AnalyseAntwoord> {
  const s = getInstellingen();
  if (!s.workerUrl || !s.token) return { ok: false, fout: 'Geen Worker ingesteld', code: 'geen_instelling' };
  let res: Response;
  try {
    res = await fetch(`${basis()}/analyse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ taak, beeld: await blobNaarBase64(beeld), context }),
      signal: AbortSignal.timeout(150_000),
    });
  } catch (e) {
    throw new TijdelijkeFout(`Geen verbinding met de Worker (${(e as Error).name})`);
  }
  setInstellingen({ apiVerzoeken: getInstellingen().apiVerzoeken + 1 });
  let body: AnalyseAntwoord;
  try {
    body = (await res.json()) as AnalyseAntwoord;
  } catch {
    if (res.status >= 500 || res.status === 429) throw new TijdelijkeFout(`Worker-fout ${res.status}`);
    return { ok: false, fout: `Onverwacht antwoord van de Worker (${res.status})`, code: 'intern' };
  }
  if (!body.ok && (res.status === 429 || body.code === 'api_limiet' || (res.status >= 500 && body.code === 'api'))) {
    throw new TijdelijkeFout(body.fout);
  }
  if (body.ok) {
    if (body.pogingen > 1) setInstellingen({ apiVerzoeken: getInstellingen().apiVerzoeken + body.pogingen - 1 });
    // ook hier controleren: de app slaat niets ongeldigs op
    const fouten = controleer(taak, body.antwoord, context);
    if (fouten.length) return { ok: false, fout: `Ongeldig antwoord: ${fouten[0]}`, code: 'ongeldig' };
  }
  return body;
}

/** Is dit het toegangstoken voor de analyse? (Het beheerderswachtwoord is dat niet.) */
export async function tokenWerkt(token: string): Promise<boolean> {
  try {
    const res = await fetch(`${basis()}/status`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function testVerbinding(): Promise<string> {
  const s = getInstellingen();
  if (!s.workerUrl || !s.token) return 'Vul eerst het Worker-adres en het toegangstoken in.';
  try {
    const res = await fetch(`${basis()}/status`, { headers: { Authorization: `Bearer ${s.token}` }, signal: AbortSignal.timeout(15_000) });
    const b = (await res.json()) as { ok: boolean; model?: string; sleutel?: boolean; fout?: string };
    if (!b.ok) return `Mislukt: ${b.fout ?? res.status}`;
    if (!b.sleutel) return `Verbonden, maar de API-sleutel ontbreekt in de Worker.`;
    return `Verbonden. Model: ${b.model}.`;
  } catch (e) {
    return `Geen verbinding: ${(e as Error).message}`;
  }
}
