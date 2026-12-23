/** De ronde die nu loopt. Er is er hooguit één, en hij begint alleen met een klik op Proefronde of Start. */
import { useEffect, useState } from 'preact/hooks';
import type { Opdracht, Opiaten } from '../controle';
import { heeftHost } from '../host';
import { bewaarLog, logVan } from '../opslag';
import { bezwaren, type Einde, type Modus } from './logboek';
import { haalProfiel, Pharmacom } from './machine';
import { voerUit } from './runner';

export interface Ronde {
  opdracht: string;
  modus: Modus;
  bezig: boolean;
  n: number;
  van: number;
  einde?: Einde;
  tekst?: string;
}
let ronde: Ronde | undefined;
let verzoek: 'stop' | 'pauze' | undefined;
const luisteraars = new Set<() => void>();
const zet = (r: Ronde) => {
  ronde = r;
  for (const f of luisteraars) f();
};

export function useRonde(): Ronde | undefined {
  const [r, set] = useState(ronde);
  useEffect(() => {
    const f = () => set(ronde);
    f();
    luisteraars.add(f);
    return () => void luisteraars.delete(f);
  }, []);
  return r;
}
export const vraagStop = () => void (verzoek = 'stop');
export const vraagPauze = () => void (verzoek ??= 'pauze');

export async function startRonde(opdracht: Opdracht, modus: Modus, opiaten: Opiaten, uren: number): Promise<void> {
  if (ronde?.bezig) return;
  verzoek = undefined;
  const basis: Ronde = { opdracht: opdracht.nummer, modus, bezig: true, n: 0, van: 0 };
  zet(basis);
  try {
    if (!heeftHost()) throw new Error('Dit werkt alleen in het programma Ladescan voor pc.');
    const profiel = await haalProfiel();
    const log = await logVan(opdracht.nummer);
    // de knop kan een minuut oud zijn: alles nog een keer nakijken
    const mis = bezwaren({ opdracht, log, modus, nu: Date.now(), uren, opiaten, boekenBekend: profiel.boeken.bekend });
    if (mis.length) throw new Error(mis[0]);
    const uit = await voerUit({
      opdracht,
      modus,
      log,
      profiel,
      machine: new Pharmacom(profiel),
      schrijf: bewaarLog,
      verzoek: () => verzoek,
      bezig: (_r, n, van) => zet({ ...basis, n, van }),
    });
    zet({ ...ronde!, bezig: false, ...uit });
  } catch (e) {
    zet({ ...basis, bezig: false, einde: 'gestopt', tekst: (e as Error).message });
  }
}
