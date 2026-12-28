/**
 * Installeren en bijwerken. Het Windows-programma (pc/Update.ahk) doet het werk; het scherm vraagt en toont.
 * Er gaat geen enkel gegeven mee, en een nieuwe versie wordt pas opgehaald na een klik op Bijwerken.
 */
import { useEffect, useState } from 'preact/hooks';
import { heeftHost, naarHost, vanHost } from './host';
import { geenInternet } from './internet';
import { rondeBezig } from './runner/ronde';

export interface Programma {
  geinstalleerd: boolean;
  staat?: 'zoeken' | 'actueel' | 'nieuw' | 'plaatsen' | 'bezig' | 'fout';
  /** de nieuwe versie die klaarstaat */
  versie?: string;
  fout?: string;
}

const FOUTEN: Record<string, string> = {
  internet: 'Zoeken of ophalen lukte niet. Controleer de internetverbinding en probeer het later opnieuw.',
  geen_internet: 'In de stand Geen internet zoekt Ladescan niet naar updates.',
  controlewaarde: 'De nieuwe versie is niet geplaatst: de controlewaarde klopt niet. Je huidige versie is niet veranderd.',
  plaatsen: 'Het programma kon niet op de vaste plek worden gezet. Je huidige versie is niet veranderd.',
};

/** Verwerkt een bericht van het Windows-programma; `undefined` als het ergens anders over gaat. */
export function leesProgramma(oud: Programma, tekst: string): Programma | undefined {
  if (!tekst.startsWith('{"programma":')) return undefined;
  const { programma: p } = JSON.parse(tekst) as { programma: Partial<Programma> };
  if (p.geinstalleerd !== undefined) return { ...oud, geinstalleerd: p.geinstalleerd };
  // een gevonden versie blijft staan als het ophalen mislukt, zodat je het opnieuw kunt proberen
  const versie = p.staat === 'actueel' ? undefined : (p.versie ?? oud.versie);
  return { ...oud, staat: p.staat, versie, fout: p.fout && (FOUTEN[p.fout] ?? FOUTEN.plaatsen) };
}

const VIER_UUR = 4 * 3_600_000;

export function useProgramma() {
  const [stand, setStand] = useState<Programma>({ geinstalleerd: true });
  const zoek = () => {
    if (geenInternet() || rondeBezig()) return;
    setStand((s) => ({ ...s, staat: 'zoeken', fout: undefined }));
    naarHost('programma zoek');
  };
  useEffect(() => {
    if (!heeftHost()) return;
    const stop = vanHost((t) => setStand((s) => leesProgramma(s, t) ?? s));
    naarHost('programma staat');
    zoek();
    const t = setInterval(zoek, VIER_UUR);
    return () => {
      stop();
      clearInterval(t);
    };
  }, []);
  const plaats = (wat: 'programma bijwerken' | 'programma installeer') => {
    if (rondeBezig()) return;
    setStand((s) => ({ ...s, staat: 'plaatsen', fout: undefined }));
    naarHost(wat);
  };
  return { ...stand, zoek, bijwerken: () => plaats('programma bijwerken'), installeer: () => plaats('programma installeer') };
}
export type ProgrammaStand = ReturnType<typeof useProgramma>;
