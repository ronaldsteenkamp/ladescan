/**
 * Ladenamen uit het letterbereik op de voorkant van de lade ("A – C", "Ab t/m Am").
 * Vakken heten "Lade A–C – vak 1"; een foto van de ladevoorkant kiest of maakt zo'n vak.
 */
import type { Vak } from './types';

const SCHEIDING = /\s*(?:[-–—~/]|t\s*\/\s*m|tm|tot(?:\s+en\s+met)?|to|t\.?m\.?)\s*/i;

/** Losse letters met spaties ertussen ("E M T R", zoals op een ladestrookje) aaneen schrijven. */
function aaneen(deel: string): string {
  const stukken = deel.split(/\s+/);
  return stukken.every((s) => /^\p{L}$/u.test(s)) ? stukken.join('') : deel;
}

/** "a - c" → "A–C", "Ab t/m Am" → "AB–AM", "E M T R" → "EMTR". Geen letters: undefined. */
export function normLadeBereik(invoer?: string): string | undefined {
  const s = (invoer ?? '').trim().replace(/^lade\s+/i, '');
  if (!s) return undefined;
  const delen = s
    .split(SCHEIDING)
    .map((d) => aaneen(d.trim()))
    .filter(Boolean);
  if (delen.length === 0 || delen.length > 2) return undefined;
  if (!delen.every((d) => /^\p{L}{1,6}$/u.test(d))) return undefined;
  return delen.map((d) => d.toUpperCase()).join('–');
}

export function vakNaam(lade: string, nr: number): string {
  return `Lade ${lade} – vak ${nr}`;
}

/** Ladedeel en vaknummer uit een vaknaam als "Lade A–C – vak 3". */
export function leesVakNaam(naam: string): { lade: string; nr: number } | undefined {
  const m = naam.match(/^Lade\s+(.+?)\s+[–-]\s+vak\s+(\d+)\s*$/i);
  return m ? { lade: m[1], nr: Number(m[2]) } : undefined;
}

/**
 * Bij een foto van de ladevoorkant: het vak om mee verder te gaan.
 * Bestaan er al vakken in deze lade, dan het laatst aangemaakte; anders "vak 1" (of het vaknummer op het label).
 */
export function vakVoorLade(vakken: Vak[], lade: string, vakNr?: number): { bestaand?: Vak; naam: string } {
  const inLade = vakken.filter((v) => leesVakNaam(v.naam)?.lade.toLowerCase() === lade.toLowerCase());
  if (vakNr !== undefined) {
    const naam = vakNaam(lade, vakNr);
    return { bestaand: inLade.find((v) => leesVakNaam(v.naam)?.nr === vakNr), naam };
  }
  if (inLade.length) {
    const laatste = [...inLade].sort((a, b) => b.gemaakt - a.gemaakt || b.volgorde - a.volgorde)[0];
    return { bestaand: laatste, naam: laatste.naam };
  }
  return { naam: vakNaam(lade, 1) };
}

/**
 * Na de foto van een vak: het volgende vak in dezelfde lade (vaknummer + 1). Bestaat dat al, dan dat vak; anders de naam om aan te maken.
 * Geen ladevak (vrije naam): undefined, dan kiest de gebruiker zelf.
 */
export function volgendVakInLade(vakken: Vak[], huidig: Vak | undefined): { bestaand?: Vak; naam: string; lade: string } | undefined {
  const info = huidig ? leesVakNaam(huidig.naam) : undefined;
  if (!info) return undefined;
  const nr = info.nr + 1;
  const bestaand = vakken.find((v) => {
    const x = leesVakNaam(v.naam);
    return x?.lade.toLowerCase() === info.lade.toLowerCase() && x.nr === nr;
  });
  return { bestaand, naam: vakNaam(info.lade, nr), lade: info.lade };
}
