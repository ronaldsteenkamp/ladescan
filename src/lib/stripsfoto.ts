/**
 * Stripfoto: foto van de strips uit één aangebroken doosje naar de AI, en het aantal opslaan.
 * Zonder AI vul je het aantal met de hand in.
 */
import { aiStaat, TijdelijkeFout, vraagAnalyse } from './ai';
import { bewaarFoto } from './fotobewaren';
import { foutTekst, logRegel } from './fouten';
import type { StripsAntwoord, StripsContext } from './aiSchema';
import { verkleind } from './beeld';
import { wijzigDoos } from './counting';
import { getDb, uid } from './db';
import { getInstellingen } from './settings';
import { beoordeelStrips, handmatigPatch, telPatch, type StripsUitslag } from './strips';
import type { Doos, Foto } from './types';

export interface StripsResultaat {
  aiStatus: 'klaar' | 'geen_ai' | 'fout';
  beeld: Blob;
  fotoId?: string;
  antwoord?: StripsAntwoord;
  uitslag?: StripsUitslag;
  melding?: string;
  duurMs: number;
}

/** Strips op 2000 px: kuipjes zijn klein, dus wat meer detail dan bij een vakfoto. */
const STRIPS_MAX = 2000;

export async function telStrips(bron: ImageBitmap, opties: { doos?: Doos; context?: StripsContext } = {}): Promise<StripsResultaat> {
  const t0 = performance.now();
  const beeld = await verkleind(bron, STRIPS_MAX, 0.85);
  const d = opties.doos;
  let fotoId: string | undefined;
  if (d && getInstellingen().fotosBewaren) {
    const foto: Foto = {
      id: uid(),
      tellingId: d.tellingId,
      vakId: d.vakId,
      gemaakt: Date.now(),
      soort: 'strips',
      blob: beeld,
      breedte: bron.width,
      hoogte: bron.height,
      aiStatus: 'wacht',
    };
    if (await bewaarFoto(await getDb(), foto)) {
      fotoId = foto.id;
      await updateDoosVeld(d.id, (x) => ({ fotoIds: [...new Set([...(x.fotoIds ?? []), foto.id])] }));
    }
  }
  const zetFoto = async (patch: Partial<Foto>) => {
    if (!fotoId) return;
    const db = await getDb();
    const f = await db.get('fotos', fotoId);
    if (f) await db.put('fotos', { ...f, ...patch });
  };
  const klaar = (r: Omit<StripsResultaat, 'beeld' | 'fotoId' | 'duurMs'>): StripsResultaat => ({
    ...r,
    beeld,
    fotoId,
    duurMs: performance.now() - t0,
  });

  const staat = aiStaat();
  if (staat !== 'aan') {
    await zetFoto({ aiStatus: 'geen_ai' });
    return klaar({
      aiStatus: 'geen_ai',
      melding:
        staat === 'offline'
          ? 'Geen verbinding. Vul het aantal met de hand in, of probeer het later opnieuw.'
          : 'Analyse staat uit. Vul het aantal met de hand in.',
    });
  }
  try {
    const r = await vraagAnalyse('strips', beeld, opties.context);
    if (!r.ok) {
      await zetFoto({ aiStatus: 'fout', aiFout: r.fout });
      return klaar({ aiStatus: 'fout', melding: `Tellen mislukt: ${r.fout}. Vul het aantal met de hand in.` });
    }
    const antwoord = r.antwoord as StripsAntwoord;
    const uitslag = beoordeelStrips(antwoord, getInstellingen().drempel, opties.context?.verpakking);
    await zetFoto({ aiStatus: 'klaar', analyse: antwoord });
    if (d) await updateDoosVeld(d.id, (x) => telPatch(x, uitslag) ?? {});
    return klaar({ aiStatus: 'klaar', antwoord, uitslag, melding: antwoord.opmerking || undefined });
  } catch (e) {
    if (e instanceof TijdelijkeFout) {
      await zetFoto({ aiStatus: 'fout', aiFout: e.message });
      return klaar({ aiStatus: 'fout', melding: `${e.message}. Vul het aantal met de hand in, of probeer het later opnieuw.` });
    }
    throw e;
  }
}

function updateDoosVeld(id: string, f: (d: Doos) => Partial<Doos>): Promise<Doos | undefined> {
  return wijzigDoos(id, (d) => ({ ...d, ...f(d) }), { controleerAfgerond: true });
}

/** Aantal invullen of bevestigen. Wijkt het af van de AI en staat trainingsdata aan, dan wordt het voorbeeld bewaard. */
export async function zetAantal(doosId: string, aantal: number): Promise<void> {
  const nieuw = await updateDoosVeld(doosId, (d) => handmatigPatch(d, aantal));
  if (!nieuw || nieuw.aantalAi === undefined || !getInstellingen().trainingsdata) return;
  const db = await getDb();
  const fotoId = nieuw.fotoIds?.slice().reverse().find(Boolean);
  const foto = fotoId ? await db.get('fotos', fotoId) : undefined;
  if (foto?.soort !== 'strips') return;
  try {
    await db.put('training', {
      id: uid(),
      taak: 'kuipjes',
      gemaakt: Date.now(),
      blob: foto.blob,
      antwoord: { ai: nieuw.aantalAi, juist: aantal, analyse: foto.analyse },
    });
  } catch (e) {
    // trainingsvoorbeeld is een extraatje; het aantal is al opgeslagen
    logRegel('waarschuwing', `Trainingsvoorbeeld niet bewaard: ${foutTekst(e)}`);
  }
}

export async function nietTeTellen(doosId: string): Promise<void> {
  await updateDoosVeld(doosId, () => ({ telStatus: 'niet_te_tellen', aantal: undefined, aantalHandmatig: true }));
}

/** Terug naar de wachtrij (bijv. om opnieuw te fotograferen). */
export async function opnieuwTellen(doosId: string): Promise<void> {
  await updateDoosVeld(doosId, () => ({
    telStatus: 'wachtrij',
    aantal: undefined,
    aantalHandmatig: false,
    aantalAi: undefined,
    telOpmerking: undefined,
  }));
}
