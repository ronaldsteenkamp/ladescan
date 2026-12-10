import { useState } from 'preact/hooks';
import { useInstalleren } from '../lib/installeren';

/** Knop of uitleg om Ladescan als app op het beginscherm te zetten. */
export function Installeer(props: { compact?: boolean }) {
  const i = useInstalleren();
  const [uitleg, setUitleg] = useState(false);
  if (i.geinstalleerd) return props.compact ? null : <p class="muted klein">✓ Ladescan is als app geïnstalleerd.</p>;

  if (i.kan) {
    return <button class="knop-groot" onClick={() => void i.installeer()}>⬇ App installeren</button>;
  }
  return (
    <div class="kaart">
      <button class="knop-tweede" onClick={() => setUitleg(!uitleg)} aria-expanded={uitleg}>⬇ App installeren</button>
      {uitleg && (i.ios ? (
        <ol class="klein">
          <li>Open deze pagina in <strong>Safari</strong>.</li>
          <li>Tik op de deelknop <span aria-label="delen">(□↑)</span> onderin.</li>
          <li>Kies <strong>Zet op beginscherm</strong> en tik op <strong>Voeg toe</strong>.</li>
        </ol>
      ) : (
        <ol class="klein">
          <li>Open deze pagina in <strong>Chrome</strong> (of Edge/Samsung Internet).</li>
          <li>Tik op het menu <strong>⋮</strong> rechtsboven.</li>
          <li>Kies <strong>App installeren</strong> of <strong>Toevoegen aan startscherm</strong>.</li>
        </ol>
      ))}
      {uitleg && <p class="muted klein">Daarna start Ladescan als losse app, zonder adresbalk, en werkt scannen ook zonder internet.</p>}
    </div>
  );
}
