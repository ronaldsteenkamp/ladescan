/** Herkent de schermen van Pharmacom Classic uit 24 regels tekst. Wat niet precies past, is 'onbekend'. */
import { ONLEESBAAR } from './schermlezer';

export interface Voorraad {
  verp: number;
  los: number;
  opRecept: number;
  /** verpakkingen omgerekend, zoals Pharmacom het er tussen haakjes bij zet */
  inStuks: number;
}
export interface Artikel {
  internNummer: string;
  naam: string;
  verpakking: string;
}
export type Scherm =
  | { soort: 'zoeken' }
  | ({ soort: 'artikel' } & Artikel)
  | ({ soort: 'totalen'; voorraad: Voorraad; lokatie: string } & Artikel)
  /** vraag: wat er onderin staat in plaats van de keuzeregel; charge: het antwoord op "Afboeken per charge", als dat er staat */
  | ({ soort: 'muteren'; verp: number; totaal: number; vraag: string; charge?: string; extra: string } & Artikel)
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
  const artikel: Artikel = { internNummer: m[1], naam: r[2].slice(18, 67).trim(), verpakking: r[2].slice(67).trim() };
  if (!artikel.verpakking || artikel.verpakking.includes(ONLEESBAAR)) return ONBEKEND;
  // wat er onder de velden staat: een melding
  const meldingen = (van: number) => [...r.slice(van, 19), r[23]].map((x) => x.trim()).filter(Boolean);
  if (keuze && leeg(r, 3, 19) && !meldingen(7).length) return { soort: 'artikel', ...artikel };

  if (keuze && r[4].includes('** Voorraad-status **')) {
    const v = new RegExp(`^.{34}Voorraad\\s+(-?\\d+) \\(\\s*${G}\\s*\\)\\s+Recept\\s+${G}\\s*$`).exec(r[5]);
    const a = new RegExp(`^.{34}Aangebroken\\s+${G}\\s*$`).exec(r[6]);
    const l = /^Lokatie-kodes : (.{18})Besteld /.exec(r[7]);
    // op de volgende regel staat links niets; anders zijn er misschien meer lokaties
    const rustig = leeg(r, 3, 4) && leeg(r, 10, 12) && leeg(r, 14, 19) && leeg(r, 23, 24) && /geef 'RETURN'.{0,3}$/.test(r[12].trimEnd());
    if (!v || !a || !l || !rustig || r[8].slice(0, 34).trim()) return ONBEKEND;
    const lokatie = l[1].trim();
    if (!lokatie || lokatie.includes(ONLEESBAAR)) return ONBEKEND;
    return {
      soort: 'totalen',
      ...artikel,
      lokatie,
      voorraad: { verp: Number(v[1]), inStuks: Number(v[2]), opRecept: Number(v[3]), los: Number(a[1]) },
    };
  }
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
    return {
      soort: 'muteren',
      ...artikel,
      verp: Number(t[1]),
      totaal: Number(t[2]),
      vraag: keuze ? '' : r[22].replace(/[ _]+$/, '') || '?',
      ...(charge === undefined ? {} : { charge }),
      extra: meldingen(charge === undefined ? 7 : 10).join(' '),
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
