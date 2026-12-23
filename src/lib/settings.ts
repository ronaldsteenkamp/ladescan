import { useEffect, useState } from 'preact/hooks';

export type TermijnEenheid = 'dagen' | 'weken' | 'maanden';

export type TelWijze = 'zelf' | 'ai';

export interface Instellingen {
  /** Vervaldatumwaarschuwing */
  termijnWaarde: number;
  termijnEenheid: TermijnEenheid;
  /** Vakfoto's lokaal bewaren */
  fotosBewaren: boolean;
  /** Gedeeld toegangstoken van de Worker */
  token: string;
  /** deviceId van de gekozen camera; leeg = automatisch (achtercamera) */
  camera: string;
  geluid: boolean;
  trillen: boolean;
  /** Kolommen in het geëxporteerde overzicht */
  exportKolommen: string[];
  /** Teller van API-verzoeken */
  apiVerzoeken: number;
  /** Actieve telling en vak */
  actieveTellingId?: string;
  actiefVakId?: string;
  /** Ladekast: gekozen kast en de lade die nu gescand wordt (na Lade klaar terug naar de kast) */
  actieveKastId?: string;
  actieveLadeId?: string;
  /** Filmen: hoe je de vorige keer langs de lade ging, en per kolom of voorin toen links (of boven) in beeld was */
  filmAs?: 'x' | 'y';
  filmOm?: [boolean, boolean];
  /** tabletten in een aangebroken doosje: de laatste keuze */
  telWijze?: TelWijze;
  /** het welkomstscherm (wachtwoord, assortiment ophalen) is geweest, of was niet nodig */
  welkomKlaar?: boolean;
}

export const STANDAARD: Instellingen = {
  termijnWaarde: 3,
  termijnEenheid: 'maanden',
  fotosBewaren: true,
  token: '',
  camera: '',
  geluid: true,
  trillen: true,
  exportKolommen: ['zi', 'rvg', 'naam', 'vol', 'stuks_aangebroken', 'vervaldatum', 'open'],
  apiVerzoeken: 0,
};

/** Vaste waarden: voor elk toestel gelijk, zodat elke telefoon hetzelfde oordeelt. */
/** Zekerheidsdrempel voor AI-oordelen (0–1); daaronder komt een doosje bij Let op */
export const DREMPEL = 0.7;
/** Pauze (ms) na een EAN-bevestiging voordat dezelfde EAN opnieuw "+1?" vraagt */
export const EAN_WACHT_MS = 2500;
/** Scheidingsteken in de CSV: puntkomma past bij Nederlandse Excel */
export const EXPORT_SCHEIDING = ';';
/** De Worker van de apotheek. Alleen het toegangstoken vul je in de app in. */
export const STANDAARD_WORKER = 'https://ladescan.ladescan-worker.workers.dev';

const KEY = 'ladescan.instellingen';
const OUDE_KOLOMMEN = 'zi,rvg,naam,vol,aangebroken,totaal,vervaldatum';
/**
 * Instellingen die niet meer bestaan; een bewaarde waarde wordt weggegooid zodat er geen onzichtbare afwijking blijft.
 * `beheerToken`: uit een kortlevende eerdere versie, het beheerwachtwoord wordt nooit meer bewaard.
 */
const VERVALLEN = [
  'telModus',
  'beheerToken',
  'drempel',
  'omdraaien',
  'trainingsdata',
  'workerUrl',
  'scanner',
  'exportScheiding',
  'eanCooldownMs',
];
type Listener = (s: Instellingen) => void;
const listeners = new Set<Listener>();

function load(): Instellingen {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return { ...STANDAARD };
    const s: Instellingen = { ...STANDAARD, ...JSON.parse(raw) };
    for (const k of VERVALLEN) delete (s as unknown as Record<string, unknown>)[k];
    // oude standaardkolommen (totaal in stuks) → Pharmacom-invoer: volle verpakkingen + losse stuks
    if (s.exportKolommen.join() === OUDE_KOLOMMEN) s.exportKolommen = [...STANDAARD.exportKolommen];
    return s;
  } catch {
    return { ...STANDAARD };
  }
}

let current = load();

export function getInstellingen(): Instellingen {
  return current;
}

export function setInstellingen(patch: Partial<Instellingen>): void {
  current = { ...current, ...patch };
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(current));
  } catch {
    /* opslag vol of niet beschikbaar */
  }
  for (const fn of listeners) fn(current);
}

export function useInstellingen(): Instellingen {
  const [s, set] = useState(current);
  useEffect(() => {
    listeners.add(set);
    return () => void listeners.delete(set);
  }, []);
  return s;
}
