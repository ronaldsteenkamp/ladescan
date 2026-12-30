/**
 * Herkent het scherm Stamgegevens (ASSORTIMENT) van Pharmacom Classic, bekeken op 28-12-2026. Elke rubriek wordt gelezen op
 * nummer én naam, op zijn vaste plek; het aantal eenheden tussen haakjes moet passen bij de verpakking. Past er iets niet,
 * dan is het scherm onbekend. Vrije tekst (rubriek 20, 21 en 23) blijft binnen dit scherm: die is er alleen om te zien of er
 * niets anders verandert.
 */
import type { Instelling } from '../wens';
import { ONLEESBAAR } from './schermlezer';

export interface StamScherm {
  internNummer: string;
  /** de rubriek waar de cursor in staat; leeg = Pharmacom wacht op een rubrieknummer */
  rubriek: string;
  /** waarden; het veld waar de cursor in staat telt hier niet mee en is dan undefined */
  minimum?: number;
  wijze: 'A' | 'H';
  hoeveelheid?: number;
  /** wat er letterlijk staat in het veld waar de cursor in staat (rubriek 12 of 14) */
  invoer?: string;
  /** rubriek 10, zoals hij er staat: J of U (uitlopend); hij staat ook in `rest` */
  indikatie: string;
  /** al het andere op het scherm, ook Gefixeerd; zonder "L-mut." */
  rest: string;
  /** `rest` zonder rubriek 10 */
  restZonder10: string;
}

/** [schermregel, begin, tekst] die er altijd staan */
const VAST: [number, number, string][] = [
  [6, 33, 'ASSORTIMENT'],
  [7, 0, '10 Assortiments-indik.:'],
  [8, 0, '11 Uitvulverpakking   :'],
  [9, 0, '12 Minimum voorraad   :'],
  [9, 44, '26 '],
  [10, 0, '13 Bestel-wijze       :'],
  [10, 27, 'Gefixeerd:'],
  [10, 44, '27 '],
  [11, 44, '28 '],
  [12, 0, '15 Bewaking voorraad  :'],
];
/** rubriek 14 heet anders per bestelwijze */
const LABEL14 = { H: '14 Bestel-hoeveelheid :', A: '14 Aanvullen tot      :' } as const;
const kaal = (s: string) => s.replaceAll('_', ' ').trim();

/** `n (eenheden)`: het aantal, of undefined als het niet bij de verpakking past. */
function aantal(regel: string, verpakking: number): number | undefined {
  const m = /^ *(\d*) {2}\( *(\d+\.\d\d)\) {2}$/.exec(regel.slice(24, 44));
  if (!m || regel.slice(24, 28).trim() !== m[1]) return undefined;
  const n = Number(m[1]);
  return Math.abs(Number(m[2]) - n * verpakking) < 0.005 ? n : undefined;
}

/**
 * Een artikel zonder assortimentsgegevens: na F10 komt er geen vraag, maar meteen een leeg formulier om ze aan te maken
 * (bekeken op 30-12-2026). Ging iemand daar met Esc uit, dan komt de vraag de volgende keer wel, en meldt lezen
 * "Niet in assortiment". Geeft het interne nummer.
 */
export function leegStam(r: string[]): string | undefined {
  const nr = /^Intern nr\. {2}([0-9A-Z]{5}) /.exec(r[2]);
  if (
    !nr ||
    VAST.some(([y, x, t]) => !r[y].startsWith(t, x)) ||
    !(/^Keuze : N N,W,R,V,P/.test(r[22]) ? !r[23].trim() : /^Niet in assortiment\./.test(r[23]))
  )
    return undefined;
  return r[10][24] === ' ' && [9, 11].every((y) => !r[y].slice(24, 44).trim()) ? nr[1] : undefined;
}

export function leesStam(r: string[], verpakking: number): StamScherm | undefined {
  const nr = /^Intern nr\. {2}([0-9A-Z]{5}) /.exec(r[2]);
  if (!nr || !/^Pharmacom CE\s+Voorraad per geneesmiddel\s/.test(r[0])) return undefined;
  if (r.slice(3, 6).some((x) => x.trim()) || r.slice(7, 21).some((x) => x.includes(ONLEESBAAR))) return undefined;
  if (VAST.some(([y, x, t]) => !r[y].startsWith(t, x))) return undefined;
  const wijze = r[10][24];
  if (wijze !== 'A' && wijze !== 'H') return undefined;
  if (!r[11].startsWith(LABEL14[wijze]) || !/^[JN] {5}$/.test(r[10].slice(38, 44))) return undefined;

  const plek = r[22].slice(49, 80);
  const rubriek = plek.startsWith('Rubriek') ? kaal(plek.slice(7)) : '';
  if (rubriek && !/^1[0234]$/.test(rubriek)) return undefined;
  const lees = (y: number, eigen: string) => (rubriek === eigen ? undefined : aantal(r[y], verpakking));
  const [minimum, hoeveelheid] = [lees(9, '12'), lees(11, '14')];
  if ((minimum === undefined && rubriek !== '12') || (hoeveelheid === undefined && rubriek !== '14')) return undefined;

  const wis = (s: string, van: number, tot: number) => s.slice(0, van) + ' '.repeat(tot - van) + s.slice(tot);
  const maakRest = (zonder10: boolean) =>
    r
      .slice(2, 21)
      .map((s, i) => {
        const y = i + 2;
        // Samenvoeg is leeg of een nummer van 5 tekens; met de cursor erin staan er streepjes in de lege plaatsen
        if (y === 7 && zonder10) return wis(s, 24, 25).slice(0, 38) + s.slice(38, 43).replaceAll('_', ' ') + s.slice(43);
        if (y === 6) return ''; // een getekende lijn, geen tekst
        if (y === 9) return wis(s, 24, 42);
        if (y === 10) return wis(s, 24, 25);
        return y === 11 ? wis(s, 3, 42) : s;
      })
      .join('\n');
  return {
    internNummer: nr[1],
    rubriek,
    minimum,
    wijze,
    hoeveelheid,
    ...(rubriek === '12' && { invoer: kaal(r[9].slice(24, 28)) }),
    ...(rubriek === '14' && { invoer: kaal(r[11].slice(24, 29)) }),
    indikatie: r[7][24],
    rest: maakRest(false),
    restZonder10: maakRest(true),
  };
}
export const waardenVan = (s: StamScherm): Instelling => ({ minimum: s.minimum!, wijze: s.wijze, hoeveelheid: s.hoeveelheid! });
