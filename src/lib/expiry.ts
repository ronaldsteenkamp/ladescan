import type { TermijnEenheid } from './settings';

export type VervalStatus = 'verlopen' | 'binnenkort' | 'ok' | 'onbekend';

/** Lokale datum als JJJJ-MM-DD */
export function vandaagIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isoToUtc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Grensdatum: vandaag + termijn (maanden kalendermatig, met clamping op maandeinde). */
export function grensDatum(vandaag: string, waarde: number, eenheid: TermijnEenheid): string {
  const [y, m, d] = vandaag.split('-').map(Number);
  let t: Date;
  if (eenheid === 'maanden') {
    const doelMaand = m - 1 + waarde;
    const laatste = new Date(Date.UTC(y, doelMaand + 1, 0)).getUTCDate();
    t = new Date(Date.UTC(y, doelMaand, Math.min(d, laatste)));
  } else {
    const dagen = eenheid === 'weken' ? waarde * 7 : waarde;
    t = new Date(Date.UTC(y, m - 1, d + dagen));
  }
  return t.toISOString().slice(0, 10);
}

export function vervalStatus(
  expiry: string | undefined,
  termijn: { waarde: number; eenheid: TermijnEenheid },
  now: Date = new Date(),
): VervalStatus {
  if (!expiry) return 'onbekend';
  const vandaag = vandaagIso(now);
  if (expiry < vandaag) return 'verlopen';
  if (expiry <= grensDatum(vandaag, termijn.waarde, termijn.eenheid)) return 'binnenkort';
  return 'ok';
}

export function dagenTot(expiry: string, now: Date = new Date()): number {
  return Math.round((isoToUtc(expiry) - isoToUtc(vandaagIso(now))) / 86_400_000);
}

export function termijnTekst(waarde: number, eenheid: TermijnEenheid): string {
  const enkel = { dagen: 'dag', weken: 'week', maanden: 'maand' }[eenheid];
  return `${waarde} ${waarde === 1 ? enkel : eenheid}`;
}
