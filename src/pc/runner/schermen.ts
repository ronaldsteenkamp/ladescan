/** Herkent de schermen van Pharmacom Classic uit 24 regels tekst. Wat niet precies past, is 'onbekend'. */
import { ONLEESBAAR } from './schermlezer';

/** Waar de bestelvraag staat. N weigert niet, maar vraagt welke rubriek anders moet; met aantal 0 zegt Pharmacom zelf "NIET bestellen!!". */
export type BestelStap = 'vraag' | 'rubriek' | 'gekozen' | 'geweigerd' | 'akkoord';
const BESTEL_STAPPEN: Record<string, BestelStap | undefined> = {
  'Bestelling akkoord (J/N)': 'vraag',
  'Bestelling akkoord (J/N) _': 'vraag',
  'Bestelling akkoord (J/N) N Rubriek __': 'rubriek',
  'Bestelling akkoord (J/N) N Rubriek 3_': 'gekozen',
  'Bestelling akkoord (J/N) N NIET bestellen!! Rubriek __': 'geweigerd',
  'Bestelling akkoord (J/N) _ NIET bestellen!! Rubriek __': 'akkoord',
};

export interface Artikel {
  internNummer: string;
  naam: string;
  verpakking: string;
}
export type Scherm =
  | { soort: 'zoeken' }
  | ({ soort: 'artikel' } & Artikel)
  /**
   * vraag: wat er onderin staat in plaats van de keuzeregel; charge: het antwoord op "Afboeken per charge", als dat er staat;
   * herkomst: de lege velden charge-nummer, verval-datum en groothandel staan er (als de voorraad omhoog gaat)
   */
  | ({ soort: 'muteren'; verp: number; totaal: number; vraag: string; charge?: string; herkomst?: true; extra: string } & Artikel)
  /** na een correctie: Pharmacom stelt een bestelling voor (gezien op 29-12-2026) */
  | ({ soort: 'bestelling'; groothandel: string; aantal: number; stap: BestelStap } & Artikel)
  | { soort: 'onbekend' };

const ONBEKEND: Scherm = { soort: 'onbekend' };
const G = '(-?\\d+(?:\\.\\d+)?)';
const leeg = (r: string[], van: number, tot: number) => r.slice(van, tot).every((x) => !x.trim());

export function herken(r: string[]): Scherm {
  if (!/^Pharmacom CE\s+Voorraad per geneesmiddel\s/.test(r[0])) return ONBEKEND;
  if (/Intern nummer\s+:\*/.test(r[4])) return leeg(r, 6, 19) && r[2].trim() === '' ? { soort: 'zoeken' } : ONBEKEND;

  const m = /^Intern nr\. {2}([0-9A-Z]{5}) /.exec(r[2]);
  if (!m) return ONBEKEND;
  const keuze = /^Keuze :.*M:Muteren, R:Recente historie/.test(r[22]);
  // de naam is hooguit 50 tekens en kan dus tot tegen de verpakking aan lopen
  const artikel: Artikel = { internNummer: m[1], naam: r[2].slice(18, 68).trim(), verpakking: r[2].slice(68).trim() };
  if (!artikel.verpakking || artikel.verpakking.includes(ONLEESBAAR)) return ONBEKEND;
  // wat er onder de velden staat: een melding
  const meldingen = (van: number) => [...r.slice(van, 19), r[23]].map((x) => x.trim()).filter(Boolean);
  if (keuze && leeg(r, 3, 19) && !meldingen(7).length) return { soort: 'artikel', ...artikel };

  // onder de correctie; het artikel staat er twee keer in en moet hetzelfde zijn
  const b = /^01\.Groothandel: (.*?) +02\.Datum: [-\d]{10} 03\.Aantal: +(\d+) *$/.exec(r[17]);
  const stap = BESTEL_STAPPEN[r[20].replace(/\s+/g, ' ').trim()];
  if (
    b &&
    stap &&
    r[4].startsWith('Mutatie-reden ') &&
    / Bestel: ([0-9A-Z]{5}) /.exec(r[15])?.[1] === m[1] &&
    r[16].startsWith('*** BESTELLING ***')
  )
    return { soort: 'bestelling', ...artikel, groothandel: b[1].trim(), aantal: Number(b[2]), stap };

  const t = new RegExp(`Voorraad:\\s+(-?\\d+) \\(\\s*${G}\\)\\s*$`).exec(r[3]);
  if (
    t &&
    r[4].startsWith('Mutatie-reden ') &&
    r[5].startsWith('Mutatie aantal hele verpakk. :') &&
    r[6].startsWith('Mutatie-hoeveelheid aangebr. :')
  ) {
    // bij afboeken komen er drie regels bij; met iets anders dan een lege datum en groothandel is het geen gewone boeking
    const c = /^Afboeken per charge \(J\/N\) +: ?(.*)$/.exec(r[7].trimEnd());
    const charge =
      c && /^Ontvangstdatum\/tijd +:[ _]*$/.test(r[8]) && /^Groothandel \(Bij retouren\) +:[ _]*$/.test(r[9]) ? c[1].trim() : undefined;
    const herkomst = ['Charge-nummer', 'Verval-datum', 'Groothandel'].every((x, n) => new RegExp(`^${x} +:[ _]*$`).test(r[7 + n]));
    return {
      soort: 'muteren',
      ...artikel,
      verp: Number(t[1]),
      totaal: Number(t[2]),
      vraag: keuze ? '' : r[22].replace(/[ _]+$/, '') || '?',
      ...(charge === undefined ? {} : { charge }),
      ...(herkomst ? { herkomst } : {}),
      extra: meldingen(charge === undefined && !herkomst ? 7 : 10).join(' '),
    };
  }
  return ONBEKEND;
}

const glad = (s: string) => s.toUpperCase().replaceAll(/\s+/g, ' ').trim();
/** Zelfde artikel? Een lange naam kan op het scherm of in het overzicht zijn afgekapt. */
export function zelfdeArtikel(s: Artikel, r: { internNummer: string; naam: string; verpakkingTekst?: string }): boolean {
  const [a, b] = [glad(s.naam), glad(r.naam)];
  const naam = a === b || (Math.min(a.length, b.length) >= 30 && (a.startsWith(b) || b.startsWith(a)));
  return naam && s.internNummer === r.internNummer && !!r.verpakkingTekst && glad(s.verpakking) === glad(r.verpakkingTekst);
}
