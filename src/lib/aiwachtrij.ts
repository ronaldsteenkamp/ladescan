/**
 * Wachtrij voor vakfoto's die (nog) niet naar de AI konden: offline, time-out of limiet.
 * - begrensd: maximaal WACHTRIJ_MAX foto's (elke foto is ~300 kB)
 * - herpogingen met exponentiële back-off, maximaal MAX_POGINGEN; daarna status 'mislukt'
 * - een blijvende fout (ongeldig antwoord, geweigerd) beëindigt het item meteen; de rest gaat door
 */
import { aiStaat, TijdelijkeFout, vraagAnalyse } from './ai';
import type { VakAntwoord } from './aiSchema';
import { dataChanged, getDb } from './db';
import { foutTekst, logRegel } from './fouten';
import type { AiTaak } from './types';
import { noemVakNaarLade, pasAnalyseToe, wijzigFoto } from './vakfoto';
import { koppelUitAntwoord } from './gtinkoppeling';
import { DREMPEL } from './settings';

export const WACHTRIJ_MAX = 50;
export const MAX_POGINGEN = 6;
const BASIS_MS = 30_000;
const MAX_WACHT_MS = 30 * 60_000;

/** Wachttijd na `pogingen` mislukte pogingen: 30 s, 1, 2, 4, 8, 16 min, hooguit 30 min. */
export function wachttijd(pogingen: number): number {
  return Math.min(MAX_WACHT_MS, BASIS_MS * 2 ** Math.max(0, pogingen - 1));
}

export function isAanDeBeurt(t: AiTaak, nu: number): boolean {
  return t.status !== 'mislukt' && (t.volgendePoging ?? 0) <= nu;
}

/** Zet een taak in de wachtrij. Geeft false als de wachtrij vol is of de foto niet bewaard kan worden. */
export async function zetInWachtrij(taak: AiTaak): Promise<boolean> {
  const db = await getDb();
  const tx = db.transaction('aiWachtrij', 'readwrite');
  const n = await tx.store.count();
  if (n >= WACHTRIJ_MAX) {
    await tx.done;
    logRegel('waarschuwing', `AI-wachtrij vol (${n}); vakfoto niet in de wachtrij gezet`);
    return false;
  }
  try {
    await tx.store.put({ status: 'wacht', ...taak });
    await tx.done;
  } catch (e) {
    // bijv. Safari in privémodus: geen foto's (Blob) in IndexedDB
    logRegel('waarschuwing', `Vakfoto niet in de wachtrij gezet: ${foutTekst(e)}`);
    return false;
  }
  dataChanged();
  return true;
}

let bezig = false;

/**
 * Verstuurt de taken die aan de beurt zijn, oudste eerst. Stopt bij een tijdelijke fout (waarschijnlijk geen verbinding).
 * Geeft het aantal afgehandelde taken.
 */
export async function verwerkWachtrij(nu = Date.now()): Promise<number> {
  if (bezig || aiStaat() !== 'aan') return 0;
  bezig = true;
  let klaar = 0;
  try {
    const db = await getDb();
    const taken = (await db.getAll('aiWachtrij')).filter((t) => isAanDeBeurt(t, nu)).sort((a, b) => a.gemaakt - b.gemaakt);
    for (const t of taken) {
      try {
        const r = await vraagAnalyse('vak', t.beeld, t.context);
        if (r.ok) {
          const antwoord = r.antwoord as VakAntwoord;
          await pasAnalyseToe(antwoord, t.nrNaarDoos, {
            tellingId: t.tellingId,
            vakId: t.vakId,
            fotoId: t.fotoId || undefined,
            nrPlek: t.nrPlek,
          });
          if (t.nrNaarGtin) await koppelUitAntwoord(antwoord, t.nrNaarGtin, DREMPEL);
          await noemVakNaarLade(t.vakId, antwoord.lade_label);
          await wijzigFoto(t.fotoId || undefined, { aiStatus: 'klaar', analyse: antwoord });
        } else {
          logRegel('waarschuwing', `AI-wachtrij: analyse mislukt (${r.code ?? ''}): ${r.fout}`);
          await wijzigFoto(t.fotoId || undefined, { aiStatus: 'fout', aiFout: r.fout });
        }
        await db.delete('aiWachtrij', t.id);
        klaar++;
      } catch (e) {
        const pogingen = t.pogingen + 1;
        const tijdelijk = e instanceof TijdelijkeFout;
        const mislukt = !tijdelijk || pogingen >= MAX_POGINGEN;
        const bijgewerkt: AiTaak = {
          ...t,
          pogingen,
          laatsteFout: e instanceof Error ? e.message : String(e),
          status: mislukt ? 'mislukt' : 'wacht',
          volgendePoging: mislukt ? undefined : nu + wachttijd(pogingen),
        };
        await db.put('aiWachtrij', bijgewerkt);
        logRegel(mislukt ? 'fout' : 'waarschuwing', `AI-wachtrij: poging ${pogingen} mislukt: ${foutTekst(e)}`);
        if (mislukt) await wijzigFoto(t.fotoId || undefined, { aiStatus: 'fout', aiFout: bijgewerkt.laatsteFout });
        if (tijdelijk) break; // geen verbinding of limiet: de rest heeft nu ook geen zin
      }
    }
  } finally {
    bezig = false;
    dataChanged();
  }
  return klaar;
}

export async function wachtrijLengte(): Promise<number> {
  return (await getDb()).count('aiWachtrij');
}

export interface WachtrijItem {
  id: string;
  gemaakt: number;
  pogingen: number;
  status: 'wacht' | 'mislukt';
  volgendePoging?: number;
  laatsteFout?: string;
  bytes: number;
}

export async function wachtrijItems(): Promise<WachtrijItem[]> {
  const lijst = await (await getDb()).getAll('aiWachtrij');
  return lijst
    .sort((a, b) => a.gemaakt - b.gemaakt)
    .map((t) => ({
      id: t.id,
      gemaakt: t.gemaakt,
      pogingen: t.pogingen,
      status: t.status ?? 'wacht',
      volgendePoging: t.volgendePoging,
      laatsteFout: t.laatsteFout,
      bytes: t.beeld.size,
    }));
}

/** Mislukt item opnieuw laten proberen (teller op nul). */
export async function probeerOpnieuw(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('aiWachtrij', 'readwrite');
  const t = await tx.store.get(id);
  if (t) await tx.store.put({ ...t, status: 'wacht', pogingen: 0, volgendePoging: undefined });
  await tx.done;
  dataChanged();
}

export async function verwijderUitWachtrij(id: string): Promise<void> {
  await (await getDb()).delete('aiWachtrij', id);
  dataChanged();
}
