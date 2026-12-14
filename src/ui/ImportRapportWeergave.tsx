import type { ImportRapport } from '../lib/types';
import { PROFIELNAMEN } from '../import/client';
import { Melding } from './ds';

/** Rapport na een productimport: wat is er nieuw, gewijzigd, vervallen en overgeslagen. */
export function ImportRapportWeergave({ rapport: r }: { rapport: ImportRapport }) {
  const rij = (label: string, n: number, uitleg?: string) => (
    <li>
      <span class="mono">{n}</span> {label}
      {uitleg ? <span class="hint"> · {uitleg}</span> : null}
    </li>
  );
  const problemen = r.ongeldigeGtin + r.dubbeleGtin + r.overgeslagen;
  return (
    <Melding soort={r.volledig ? 'info' : 'fout'} role="status" class="import-rapport">
      <strong>{r.volledig ? 'Import klaar' : 'Import niet afgemaakt'}</strong>: <span class="mono">{r.bestand}</span> (
      {PROFIELNAMEN[r.profiel] ?? r.profiel}, {new Date(r.datum).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' })})
      <ul class="rapport-lijst">
        {rij('regels in het bestand', r.regels)}
        {rij('producten ingelezen', r.ingelezen)}
        {rij('nieuw', r.nieuw)}
        {rij('gewijzigd', r.gewijzigd)}
        {rij('ongewijzigd', r.ongewijzigd)}
        {rij('vervallen', r.vervallen, r.vervangen ? 'verwijderd uit de productlijst' : 'blijven staan (lijst niet vervangen)')}
        {rij('ongeldige GTIN’s', r.ongeldigeGtin, 'controlecijfer klopt niet')}
        {rij('dubbele GTIN’s', r.dubbeleGtin, 'de laatste regel telt')}
        {r.overgeslagen > 0 && rij('overige regels overgeslagen', r.overgeslagen)}
      </ul>
      {!r.volledig && <p>Het opslaan is onderbroken. Importeer het bestand opnieuw.</p>}
      {problemen > 0 && r.voorbeelden.length > 0 && (
        <details class="uitklap-tekst">
          <summary>Overgeslagen regels bekijken</summary>
          <ul class="hint">
            {r.voorbeelden.map((o) => (
              <li key={o.regel}>
                Regel {o.regel}: {o.reden}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p class="hint">Handmatig aangevulde productgegevens blijven altijd bewaard.</p>
    </Melding>
  );
}
