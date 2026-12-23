/**
 * De stand "Geen internet": dan doet Ladescan voor pc geen enkel internetverzoek. Twee sloten op de deur:
 *  1. hier: elk verzoek dat niet naar het eigen, meegeleverde scherm gaat, wordt geweigerd;
 *  2. in het Windows-programma: de browser eromheen start dan zonder naamserver en met een dode proxy.
 * Het programma onthoudt de stand in een bestand en geeft hem mee in het adres.
 */
import { naarHost } from './host';

const SLEUTEL = 'ladescan.pc.geeninternet';

export function geenInternet(): boolean {
  return new URLSearchParams(location.search).has('geeninternet') || localStorage.getItem(SLEUTEL) === '1';
}

/** Zet de stand om; het scherm start daarna opnieuw. */
export function zetGeenInternet(aan: boolean): void {
  if (aan) localStorage.setItem(SLEUTEL, '1');
  else localStorage.removeItem(SLEUTEL);
  if (!naarHost(aan ? 'internet uit' : 'internet aan')) location.reload();
}

/** Mag dit verzoek? Alleen eigen bestanden, en wat al in het geheugen staat. */
export function isEigen(url: string, eigen: string): boolean {
  const u = new URL(url, eigen);
  return u.protocol === 'blob:' || u.protocol === 'data:' || u.origin === new URL(eigen).origin;
}

export function installeerSlot(doel: { fetch: typeof fetch } = globalThis, dicht = geenInternet, eigen = () => location.href): void {
  const echt = doel.fetch.bind(doel);
  doel.fetch = (wat, init) => {
    const url = typeof wat === 'string' ? wat : wat instanceof URL ? wat.href : wat.url;
    if (dicht() && !isEigen(url, eigen())) return Promise.reject(new TypeError('De stand Geen internet staat aan.'));
    return echt(wat, init);
  };
}
