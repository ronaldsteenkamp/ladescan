import type { Doos } from './types';

/** Doosje zonder leesbare code dat ook niet aan de opdruk is herkend. */
export function moetOmdraaien(d: Pick<Doos, 'soort' | 'herkendAanOpdruk'>): boolean {
  return d.soort === 'zonder_code' && !d.herkendAanOpdruk;
}

/** Wat er aan een getelde productregel nog moet gebeuren. */
export interface OpenPunten {
  /** vol/aangebroken nog niet beoordeeld (geen AI of AI wacht) */
  onbekend: number;
  /** twijfel over het elastiekje */
  twijfel: number;
  /** aangebroken, nog niet geteld (of telling met twijfel) */
  teTellen: number;
  /** doosjes zonder leesbare code */
  zonderCode: number;
  /** product zonder ZI-nummer */
  geenZi: boolean;
}

export function openTekst(o: OpenPunten): string[] {
  const t: string[] = [];
  if (o.teTellen) t.push(`${o.teTellen} te tellen`);
  if (o.twijfel) t.push(`${o.twijfel} twijfel`);
  if (o.onbekend) t.push(`${o.onbekend} niet beoordeeld`);
  if (o.zonderCode) t.push(`${o.zonderCode} zonder code`);
  if (o.geenZi) t.push('geen ZI-nummer');
  return t;
}
