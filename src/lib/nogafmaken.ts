/**
 * Nog afmaken: doosjes waar een mens nog iets mee moet. Elk doosje staat in precies één groep, zodat de badge, de kaart
 * bij Telling en het scherm zelf altijd op hetzelfde aantal uitkomen.
 */
import { telLijst } from './strips';
import type { Doos } from './types';
import { moetOmdraaien } from './vakanalyse';

export interface NogAfmaken {
  /** aangebroken: tabletten nog tellen, daarna wat met twijfel geteld is */
  tellen: Doos[];
  /** vol of aangebroken is niet zeker of nog niet beoordeeld */
  beoordelen: Doos[];
  /** zonder leesbare code en zonder herkend product; klaar zodra iemand zelf vol of aangebroken koos */
  zonderCode: Doos[];
}

export function nogAfmaken(dozen: Doos[]): NogAfmaken {
  const l = telLijst(dozen);
  const tellen = [...l.teTellen, ...l.twijfel];
  const gehad = new Set(tellen.map((d) => d.id));
  const zonderCode = dozen.filter((d) => !gehad.has(d.id) && moetOmdraaien(d) && !d.handmatig);
  for (const d of zonderCode) gehad.add(d.id);
  const beoordelen = [...dozen.filter((d) => d.status === 'twijfel'), ...l.onbeoordeeld].filter((d) => !gehad.has(d.id));
  return { tellen, beoordelen, zonderCode };
}

/** Aantal doosjes dat nog open staat: de badge op de tab Telling. */
export function aantalTeControleren(dozen: Doos[]): number {
  const n = nogAfmaken(dozen);
  return n.tellen.length + n.beoordelen.length + n.zonderCode.length;
}

/** "2 te tellen · 1 zonder code"; leeg als er niets openstaat. */
export function afmakenTekst(n: NogAfmaken): string {
  return [
    n.tellen.length && `${n.tellen.length} te tellen`,
    n.beoordelen.length && `${n.beoordelen.length} te beoordelen`,
    n.zonderCode.length && `${n.zonderCode.length} zonder code`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Adres van het scherm; met een ladenummer alleen de doosjes uit die lade. */
export function afmakenHash(ladeNummer?: string): string {
  return ladeNummer ? `#/afmaken?lade=${encodeURIComponent(ladeNummer)}` : '#/afmaken';
}
