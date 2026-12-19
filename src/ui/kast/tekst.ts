/** "2027-03-31" → "03-27" (maand-jaar zoals op de doos) */
export function formatTht(iso: string): string {
  const [j, m] = iso.split('-');
  return `${m}-${j.slice(2)}`;
}

/** Tijd als "13:52", of datum als het niet vandaag is. */
export function tijdOfDatum(ms: number, nu = new Date()): string {
  const d = new Date(ms);
  const zelfdeDag = d.toDateString() === nu.toDateString();
  return zelfdeDag
    ? d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
}

/** Samenvatting op "Lade klaar". Bij de eerste scan is er nog geen vakindeling; dan zegt "0 van 0 vakken" niets. */
export function ladeKlaarTekst(gevuld: number, vakken: number, zonderVak: number): string {
  if (!vakken) {
    const merken = zonderVak ? `${zonderVak} ${zonderVak === 1 ? 'merk' : 'merken'} gevonden · ` : '';
    return merken ? `${merken}nog geen vakindeling` : 'Nog geen vakindeling';
  }
  const nieuw = zonderVak ? ` · ${zonderVak} ${zonderVak === 1 ? 'nieuw merk' : 'nieuwe merken'}` : '';
  return `${gevuld} van ${vakken} ${vakken === 1 ? 'vak' : 'vakken'} gevuld${nieuw}`;
}
