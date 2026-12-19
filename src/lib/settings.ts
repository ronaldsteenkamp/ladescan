import { useEffect, useState } from 'preact/hooks';

export type TermijnEenheid = 'dagen' | 'weken' | 'maanden';

export interface Instellingen {
  /** Vervaldatumwaarschuwing */
  termijnWaarde: number;
  termijnEenheid: TermijnEenheid;
  /** Zekerheidsdrempel voor AI-oordelen (0–1) */
  drempel: number;
  /** Om omdraaien vragen bij doosjes zonder leesbare code */
  omdraaien: boolean;
  /** Vakfoto's lokaal bewaren */
  fotosBewaren: boolean;
  /** Fase 2: gecorrigeerde foto's bewaren als trainingsdata */
  trainingsdata: boolean;
  /** Worker-adres en gedeeld toegangstoken */
  workerUrl: string;
  token: string;
  /** Scanner: automatisch kiezen, of geforceerd */
  scanner: 'auto' | 'zxing' | 'native';
  /** deviceId van de gekozen camera; leeg = automatisch (achtercamera) */
  camera: string;
  geluid: boolean;
  trillen: boolean;
  /** Export samenvatting */
  exportScheiding: ';' | ',' | '\t';
  exportKolommen: string[];
  /** Pauze (ms) na een EAN-bevestiging voordat dezelfde EAN opnieuw "+1?" vraagt */
  eanCooldownMs: number;
  /** Teller van API-verzoeken */
  apiVerzoeken: number;
  /** Actieve telling en vak */
  actieveTellingId?: string;
  actiefVakId?: string;
  /** Ladekast: gekozen kast en de lade die nu gescand wordt (na Lade klaar terug naar de kast) */
  actieveKastId?: string;
  actieveLadeId?: string;
  /** het welkomstscherm (wachtwoord, assortiment ophalen) is geweest, of was niet nodig */
  welkomKlaar?: boolean;
}

export const STANDAARD: Instellingen = {
  termijnWaarde: 3,
  termijnEenheid: 'maanden',
  drempel: 0.7,
  omdraaien: true,
  fotosBewaren: true,
  trainingsdata: false,
  workerUrl: 'https://ladescan.ladescan-worker.workers.dev',
  token: '',
  scanner: 'auto',
  camera: '',
  geluid: true,
  trillen: true,
  exportScheiding: ';',
  exportKolommen: ['zi', 'rvg', 'naam', 'vol', 'stuks_aangebroken', 'vervaldatum', 'open'],
  eanCooldownMs: 2500,
  apiVerzoeken: 0,
};

/** De Worker van de apotheek; een ander adres onder Instellingen → AI-hulp gaat voor. Alleen het toegangstoken vul je zelf in. */
export const STANDAARD_WORKER = 'https://ladescan.ladescan-worker.workers.dev';

const KEY = 'ladescan.instellingen';
const OUDE_KOLOMMEN = 'zi,rvg,naam,vol,aangebroken,totaal,vervaldatum';
type Listener = (s: Instellingen) => void;
const listeners = new Set<Listener>();

function load(): Instellingen {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return { ...STANDAARD };
    const s: Instellingen = { ...STANDAARD, ...JSON.parse(raw) };
    // een beheertoken uit een kortlevende eerdere versie: het beheerwachtwoord wordt nooit meer bewaard
    delete (s as unknown as Record<string, unknown>).beheerToken;
    // oude standaardkolommen (totaal in stuks) → Pharmacom-invoer: volle verpakkingen + losse stuks
    if (s.exportKolommen.join() === OUDE_KOLOMMEN) s.exportKolommen = [...STANDAARD.exportKolommen];
    // geen Worker-adres ingevuld: die van de apotheek (dan is alleen het toegangstoken nog nodig)
    if (!s.workerUrl) s.workerUrl = STANDAARD.workerUrl;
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
