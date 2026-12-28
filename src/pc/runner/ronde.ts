/** De ronde die nu loopt. Er is er hooguit één, en hij begint alleen met een klik op Proefronde of Start. */
import { useEffect, useState } from 'preact/hooks';
import type { Opdracht, Opiaten } from '../controle';
import { importeerInventarisatieBestand } from '../../lib/inventarisatie';
import { heeftHost } from '../host';
import { bewaarLog, logVan } from '../opslag';
import { bezwaren, type Einde, type Modus } from './logboek';
import { haalProfiel, Pharmacom, PharmacomNieuw } from './machine';
import { haalOverzicht } from './overzicht';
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
const roep = () => {
  for (const f of luisteraars) f();
};
const zet = (r: Ronde) => {
  ronde = r;
  roep();
};
function useStand<T>(lees: () => T): T {
  const [r, set] = useState(lees);
  useEffect(() => {
    const f = () => set(lees);
    f();
    luisteraars.add(f);
    return () => void luisteraars.delete(f);
  }, []);
  return r;
}
export const useRonde = () => useStand(() => ronde);

/** Het ophalen van het overzicht. Kan niet tegelijk met een ronde: allebei bedienen ze Pharmacom Classic. */
export interface Ophaal {
  bezig: boolean;
  tekst: string;
  goed?: boolean;
}
let ophaal: Ophaal | undefined;
const zetOphaal = (o: Ophaal) => {
  ophaal = o;
  roep();
};
/** Is de autorunner of het ophalen nu bezig? */
export const rondeBezig = () => !!ronde?.bezig || !!ophaal?.bezig;
export const useOphaal = () => useStand(() => ophaal);

export async function startOphalen(): Promise<void> {
  if (ophaal?.bezig || ronde?.bezig) return;
  verzoek = undefined;
  const begin = Date.now();
  zetOphaal({ bezig: true, tekst: 'Ladescan begint.' });
  try {
    const profiel = await haalProfiel();
    const { naam, inhoud, tekst } = await haalOverzicht({
      profiel,
      machine: new Pharmacom(profiel),
      nieuw: new PharmacomNieuw(profiel),
      verzoek: () => verzoek,
      meld: (t) => zetOphaal({ bezig: true, tekst: t }),
    });
    await importeerInventarisatieBestand(new File([inhoud], naam));
    zetOphaal({
      bezig: false,
      goed: true,
      tekst: `Overzicht opgehaald in ${Math.round((Date.now() - begin) / 1000)} seconden.${tekst ? ` ${tekst}` : ''}`,
    });
  } catch (e) {
    zetOphaal({ bezig: false, goed: false, tekst: (e as Error).message });
  }
}
export const vraagStop = () => void (verzoek = 'stop');
export const vraagPauze = () => void (verzoek ??= 'pauze');

export async function startRonde(opdracht: Opdracht, modus: Modus, opiaten: Opiaten, uren: number): Promise<void> {
  if (ronde?.bezig || ophaal?.bezig) return;
  verzoek = undefined;
  const basis: Ronde = { opdracht: opdracht.nummer, modus, bezig: true, n: 0, van: 0 };
  zet(basis);
  try {
    if (!heeftHost()) throw new Error('Dit werkt alleen in het programma Ladescan voor pc.');
    const profiel = await haalProfiel();
    const log = await logVan(opdracht.nummer);
    // de knop kan een minuut oud zijn: alles nog een keer nakijken
    const mis = bezwaren({ opdracht, log, modus, nu: Date.now(), uren, opiaten, boeken: profiel.boeken });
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
