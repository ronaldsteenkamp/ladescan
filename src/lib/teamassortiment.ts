/**
 * Gedeeld assortiment via de Worker: de beheerder plaatst het ingelezen Pharmacom- en Brocacef-assortiment
 * met zijn wachtwoord (knop "Delen met het team"), en haalt het op een ander toestel op met de knop
 * "Assortiment ophalen" en hetzelfde wachtwoord. Het wachtwoord wordt nergens bewaard.
 * Toestellen met een toegangstoken (AI-hulp) halen nieuwe versies daarnaast vanzelf op.
 * De inhoud valt onder de licentie van Z-Index: hij staat alleen achter het token in de Worker en op het toestel.
 */
import {
  alleArtikelen,
  bewaarAssortiment,
  laatsteAssortiment,
  laatsteBrocacef,
  type RapportSoort,
  type RapportUitslag,
} from './assortiment';
import { getMeta, zetMeta } from './db';
import { logRegel } from './fouten';
import { getInstellingen, STANDAARD_WORKER } from './settings';
import type { AssortimentArtikel } from './types';

interface GedeeldeBron {
  soort: RapportSoort;
  bestand: string;
  rapportDatum?: string;
  geplaatst: number;
  artikelen: AssortimentArtikel[];
}

interface GedeeldAssortiment {
  ok: true;
  versie: string;
  pharmacom?: GedeeldeBron;
  brocacef?: GedeeldeBron;
}

export type OphaalUitslag =
  | { staat: 'bijgewerkt'; aantal: number }
  | { staat: 'actueel' }
  | { staat: 'geen_instelling' }
  | { staat: 'geen_opslag' }
  | { staat: 'fout'; fout: string; code?: string };

export { STANDAARD_WORKER } from './settings';

function basis(): string {
  return (getInstellingen().workerUrl || STANDAARD_WORKER).replace(/\/+$/, '');
}

function bruikbaar(b: unknown, soorten: RapportSoort[]): b is GedeeldeBron {
  if (!b || typeof b !== 'object') return false;
  const x = b as Partial<GedeeldeBron>;
  return (
    typeof x.soort === 'string' &&
    soorten.includes(x.soort) &&
    typeof x.bestand === 'string' &&
    Array.isArray(x.artikelen) &&
    x.artikelen.every((a) => a && typeof a.zi === 'string' && /^\d{8}$/.test(a.zi) && typeof a.naam === 'string')
  );
}

/** Zet een gedeelde bron in het lokale assortiment, alsof het bestand hier was ingelezen. */
async function neemOver(b: GedeeldeBron): Promise<number> {
  // eventuele bron-markering van de beheerder niet overnemen: bewaarAssortiment zet die zelf
  const artikelen = b.artikelen.map(({ bron: _bron, ...a }) => a);
  const uitslag: RapportUitslag = { soort: b.soort, rapportDatum: b.rapportDatum, artikelen, zonderZi: 0 };
  return (await bewaarAssortiment(uitslag, b.bestand)).opgeslagen;
}

let bezig: Promise<OphaalUitslag> | undefined;

/**
 * Haalt het gedeelde assortiment op als er een nieuwere versie is dan op dit toestel.
 * Het lokaal ingelezen assortiment blijft staan tot de beheerder een nieuwe versie plaatst.
 */
export function haalTeamAssortiment(wachtwoord?: string): Promise<OphaalUitslag> {
  // met een wachtwoord (knop "Assortiment ophalen") altijd opnieuw; zonder (automatisch) alleen bij een nieuwe versie
  if (wachtwoord) return haal(wachtwoord);
  bezig ??= haal().finally(() => (bezig = undefined));
  return bezig;
}

async function haal(wachtwoord?: string): Promise<OphaalUitslag> {
  const s = getInstellingen();
  const token = wachtwoord ?? (s.workerUrl ? s.token : '');
  if (!token) return { staat: 'geen_instelling' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { staat: 'fout', fout: 'Geen verbinding' };
  const huidig = wachtwoord ? undefined : await getMeta('teamAssortiment');
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (huidig) headers['If-None-Match'] = `"${huidig.versie}"`;
  let res: Response;
  try {
    res = await fetch(`${basis()}/assortiment`, { headers, signal: AbortSignal.timeout(120_000) });
  } catch (e) {
    return { staat: 'fout', fout: `Geen verbinding met de Worker (${(e as Error).name})` };
  }
  if (res.status === 304) return { staat: 'actueel' };
  let body: GedeeldAssortiment | { ok: false; fout: string; code?: string };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    return { staat: 'fout', fout: `Onverwacht antwoord van de Worker (${res.status})` };
  }
  if (!body.ok) {
    // oude Worker zonder assortiment, of nog geen opslag ingesteld: geen fout voor de gebruiker
    if (body.code === 'geen_opslag' || body.code === 'pad') return { staat: 'geen_opslag' };
    return { staat: 'fout', fout: body.fout, code: body.code };
  }
  if (huidig?.versie === body.versie) return { staat: 'actueel' };

  let aantal = 0;
  // eerst Pharmacom, dan Brocacef: Brocacef vult alleen aan wat niet in Pharmacom staat
  if (bruikbaar(body.pharmacom, ['assortiment', 'taxe'])) aantal += await neemOver(body.pharmacom);
  if (bruikbaar(body.brocacef, ['brocacef'])) aantal += await neemOver(body.brocacef);
  await zetMeta('teamAssortiment', { versie: body.versie, opgehaald: Date.now(), aantal });
  if (aantal) logRegel('info', `Gedeeld assortiment opgehaald: ${aantal} artikelen`);
  return { staat: 'bijgewerkt', aantal };
}

/**
 * De lijsten op dit toestel, klaar om te delen; ook als ze eerder of via een ander toestel zijn binnengekomen.
 * Brocacef-artikelen die al in Pharmacom staan zijn bij het inlezen weggelaten. Deel daarom altijd alle lijsten samen.
 */
export async function lijstenOmTeDelen(): Promise<{ uitslag: RapportUitslag; bestand: string }[]> {
  const [artikelen, pharmacom, brocacef] = await Promise.all([alleArtikelen(), laatsteAssortiment(), laatsteBrocacef()]);
  const lijst = (meta: typeof pharmacom, vanBrocacef: boolean) => {
    const eigen = artikelen.filter((a) => (a.bron === 'brocacef') === vanBrocacef).map(({ bron: _bron, ...a }) => a);
    if (!meta || !eigen.length) return [];
    const uitslag = { soort: meta.soort as RapportSoort, rapportDatum: meta.rapportDatum, artikelen: eigen, zonderZi: 0 };
    return [{ uitslag, bestand: meta.bestand }];
  };
  return [...lijst(pharmacom, false), ...lijst(brocacef, true)];
}

/** Plaatst een ingelezen assortiment in de Worker (alleen met het wachtwoord van de beheerder; dat wordt niet bewaard). */
export async function deelAssortiment(
  uitslag: RapportUitslag,
  bestand: string,
  wachtwoord: string,
): Promise<{ ok: true } | { ok: false; fout: string }> {
  if (!wachtwoord) return { ok: false, fout: 'Vul het wachtwoord in' };
  const bron = uitslag.soort === 'brocacef' ? 'brocacef' : 'pharmacom';
  let res: Response;
  try {
    res = await fetch(`${basis()}/assortiment/${bron}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${wachtwoord}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ soort: uitslag.soort, bestand, rapportDatum: uitslag.rapportDatum, artikelen: uitslag.artikelen }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (e) {
    return { ok: false, fout: `Geen verbinding met de Worker (${(e as Error).name})` };
  }
  let body: { ok: true; versie: string } | { ok: false; fout: string };
  try {
    body = (await res.json()) as typeof body;
  } catch {
    return { ok: false, fout: `Onverwacht antwoord van de Worker (${res.status})` };
  }
  if (!body.ok) return { ok: false, fout: body.fout };
  // dit toestel heeft deze versie al: niet opnieuw ophalen
  await zetMeta('teamAssortiment', { versie: body.versie, opgehaald: Date.now(), aantal: uitslag.artikelen.length });
  return { ok: true };
}

export async function laatsteTeamAssortiment() {
  return getMeta('teamAssortiment');
}
