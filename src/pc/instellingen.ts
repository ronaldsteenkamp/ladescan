/** Instellingen van Ladescan voor pc. Staan alleen op deze pc. */
import { useEffect, useState } from 'preact/hooks';

export interface PcInstellingen {
  /** waarschuwen als het overzicht ouder is dan dit aantal uren */
  rapportUren: number;
  /** een opdracht die ouder is dan dit aantal uren voert de autorunner niet uit */
  opdrachtUren: number;
  /** aparte bevestiging bij een verschil van meer dan dit aantal verpakkingen */
  grootVanaf: number;
  /** tellingen, overzicht en opdrachten na dit aantal dagen wissen */
  bewaarDagen: number;
  /** lokaties waarvan de gebruiker heeft aangegeven dat er opiaten liggen */
  opiaatLokaties: string[];
}
/** In Pharmacom is OW de opiumkast. Staat vanzelf aan; uitzetten kan, voor een apotheek die hem anders gebruikt. */
const OPIUM = 'OW';
export const STANDAARD_PC: PcInstellingen = { rapportUren: 2, opdrachtUren: 2, grootVanaf: 3, bewaarDagen: 30, opiaatLokaties: [OPIUM] };

const SLEUTEL = 'ladescan.pc.instellingen';
const luisteraars = new Set<() => void>();

const getal = (v: unknown, min: number, max: number, anders: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : anders;

export function leesPcInstellingen(): PcInstellingen {
  let r: Partial<PcInstellingen> & { owGezet?: boolean } = {};
  try {
    r = (JSON.parse(localStorage.getItem(SLEUTEL) ?? '{}') as typeof r | null) ?? {};
  } catch {
    // onleesbaar: terug naar de standaard
  }
  const op = Array.isArray(r.opiaatLokaties) ? r.opiaatLokaties.filter((l) => typeof l === 'string') : [];
  return {
    rapportUren: getal(r.rapportUren, 0.5, 72, STANDAARD_PC.rapportUren),
    opdrachtUren: getal(r.opdrachtUren, 0.5, 24, STANDAARD_PC.opdrachtUren),
    grootVanaf: getal(r.grootVanaf, 0, 1000, STANDAARD_PC.grootVanaf),
    bewaarDagen: getal(r.bewaarDagen, 1, 365, STANDAARD_PC.bewaarDagen),
    // bewaard door een versie waarin OW nog niet vanzelf aan stond: alsnog aanzetten
    opiaatLokaties: r.owGezet ? op : [...new Set([...op, OPIUM])],
  };
}
export function zetPcInstellingen(p: Partial<PcInstellingen>): void {
  localStorage.setItem(SLEUTEL, JSON.stringify({ ...leesPcInstellingen(), ...p, owGezet: true }));
  for (const f of luisteraars) f();
}
export function usePcInstellingen(): PcInstellingen {
  const [v, set] = useState(leesPcInstellingen);
  useEffect(() => {
    const f = () => set(leesPcInstellingen());
    luisteraars.add(f);
    return () => void luisteraars.delete(f);
  }, []);
  return v;
}
