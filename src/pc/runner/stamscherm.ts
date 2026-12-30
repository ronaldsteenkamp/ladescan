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
  /** al het andere op het scherm, ook Gefixeerd; zonder "L-mut." */
  rest: string;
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

/** Het formulier waarmee Pharmacom assortimentsgegevens aanmaakt; elke Enter vult een veld met wat Pharmacom voorstelt. */
export interface NieuwScherm {
  internNummer: string;
  indikatie: string;
  /** alle velden zijn langs geweest en Pharmacom vraagt om akkoord */
  akkoord: boolean;
  regels: string[];
}
export function leesNieuw(r: string[]): NieuwScherm | undefined {
  const nr = /^Intern nr\. {2}([0-9A-Z]{5}) /.exec(r[2]);
  const vraag = /^Keuze : N N,W,R,V,P\S*(.*)$/.exec(r[22]);
  if (!nr || !vraag || r[23].trim() || VAST.some(([y, x, t]) => !r[y].startsWith(t, x))) return undefined;
  const akkoord = /^ +Akkoord \(J\/N\)[ _]*$/.test(vraag[1]);
  return akkoord || !vraag[1].trim() ? { internNummer: nr[1], indikatie: r[7][24], akkoord, regels: r } : undefined;
}
/**
 * Een artikel zonder assortimentsgegevens: na F10 komt er geen vraag, maar meteen een leeg formulier om ze aan te maken
 * (bekeken op 30-12-2026). Ging iemand daar met Esc uit, dan komt de vraag de volgende keer wel, en meldt lezen
 * "Niet in assortiment". Geeft het interne nummer.
 */
export function leegStam(r: string[]): string | undefined {
  const melding = /^Niet in assortiment\./.test(r[23]);
  const x = leesNieuw(melding ? [...r.slice(0, 22), 'Keuze : N N,W,R,V,P', ''] : r);
  return x && !x.akkoord && r[10][24] === ' ' && [9, 11].every((y) => !r[y].slice(24, 44).trim()) ? x.internNummer : undefined;
}

/** zoveel keer Enter van Samenvoeg tot het laatste veld; daarna nog één tot de vraag om akkoord */
export const NIEUW_ENTERS = 31;
/** na de zoveelste Enter staat hier een waarde: [schermregel, begin, wat Pharmacom voorstelt] (bekeken op 30-12-2026) */
const NIEUW_VELDEN: Record<number, [number, number, string]> = {
  1: [8, 24, 'N'],
  2: [8, 38, 'J'],
  4: [10, 24, 'H'],
  5: [10, 38, 'N'],
  7: [12, 24, 'J'],
  8: [12, 42, 'J'],
  9: [13, 24, '000'],
  11: [14, 24, '000'],
  19: [7, 68, 'N'],
  20: [8, 68, 'N'],
  21: [9, 68, 'N'],
  30: [18, 68, 'N'],
};
/** Is de cursor na deze Enter bij het volgende veld? Bij velden die leeg blijven, is dat niet te zien. */
export function nieuwGevuld(r: string[], enter: number): boolean {
  const v = NIEUW_VELDEN[enter];
  return !v || !!kaal(r[v[0]].slice(v[1], v[1] + v[2].length));
}
/** Staat overal precies wat Pharmacom bij een uitlopend artikel zelf voorstelt? */
export function nieuwKlopt(r: string[], verpakking: number): boolean {
  const l = r.map((x) => x.replaceAll('_', ' ').padEnd(80));
  return (
    Object.values(NIEUW_VELDEN).every(([y, x, t]) => l[y].slice(x, x + t.length) === t) &&
    [9, 11].every((y) => aantal(l[y], verpakking) === 0) &&
    l[10].slice(68, 80).replaceAll(' ', '') === '1/1' &&
    !l[7].slice(38, 44).trim() &&
    [15, 16, 17, 18, 19, 20].every((y) => !l[y].slice(24, 44).trim())
  );
}
/** Staat in de leesstand wat er is aangemaakt? */
export const nieuwOpgeslagen = (s: IndikatieScherm, verpakking: number): boolean =>
  [9, 11].every((y) => aantal(s.rest[y - 2], verpakking) === 0) && s.rest[8][24] === 'H';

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
  const rest = r
    .slice(2, 21)
    .map((s, i) => {
      const y = i + 2;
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
    rest,
  };
}

/** Stamgegevens, maar alleen rubriek 10. Oude artikelen hebben soms velden die leeg zijn; dat maakt hier niet uit. */
export interface IndikatieScherm {
  internNummer: string;
  /** '10' als de cursor daar of bij Samenvoeg staat; leeg = Pharmacom wacht op een rubrieknummer */
  rubriek: string;
  indikatie: string;
  /** al het andere, letterlijk; zonder "L-mut." */
  rest: string[];
}
export function leesIndikatie(r: string[]): IndikatieScherm | undefined {
  const nr = /^Intern nr\. {2}([0-9A-Z]{5}) /.exec(r[2]);
  if (!nr || !/^Pharmacom CE\s+Voorraad per geneesmiddel\s/.test(r[0]) || r.slice(3, 6).some((x) => x.trim())) return undefined;
  if (VAST.some(([y, x, t]) => !r[y].startsWith(t, x)) || !Object.values(LABEL14).some((t) => r[11].startsWith(t))) return undefined;
  const plek = r[22].slice(49, 80);
  const rubriek = plek.startsWith('Rubriek') ? kaal(plek.slice(7)) : '';
  const indikatie = r[7][24];
  if ((rubriek && rubriek !== '10') || indikatie === ONLEESBAAR) return undefined;
  const rest = r.slice(2, 21);
  rest[4] = ''; // een getekende lijn, geen tekst
  // Samenvoeg is leeg of een nummer van 5 tekens; met de cursor erin staan er streepjes in de lege plaatsen
  rest[5] = `${r[7].slice(0, 24)} ${r[7].slice(25, 38)}${r[7].slice(38, 43).replaceAll('_', ' ')}${r[7].slice(43)}`;
  return { internNummer: nr[1], rubriek, indikatie, rest };
}
/** Is alles op dit scherm te lezen? Zo niet, dan is niet te zien of er iets anders verandert. */
export const leesbaar = (s: IndikatieScherm) => !s.rest.some((x) => x.includes(ONLEESBAAR));

export const waardenVan = (s: StamScherm): Instelling => ({ minimum: s.minimum!, wijze: s.wijze, hoeveelheid: s.hoeveelheid! });
