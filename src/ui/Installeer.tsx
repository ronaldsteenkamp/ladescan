import { useState } from 'preact/hooks';
import { useInstalleren } from '../lib/installeren';
import { Rij, Sectie } from './ds';

/** Rij om Ladescan als app op het beginscherm te zetten. */
export function Installeer(props: { compact?: boolean }) {
  const i = useInstalleren();
  const [uitleg, setUitleg] = useState(false);
  if (i.geinstalleerd) return null;

  if (i.kan) {
    return (
      <Sectie titel="App">
        <Rij label="Op beginscherm zetten" sub="Start zonder adresbalk en werkt offline" onKlik={() => void i.installeer()} />
      </Sectie>
    );
  }
  if (props.compact) return null;
  return (
    <Sectie titel="App">
      <Rij label="Op beginscherm zetten" sub="Start zonder adresbalk en werkt offline" onKlik={() => setUitleg(!uitleg)} />
      {uitleg && (
        <ol class="stappen">
          {i.ios ? (
            <>
              <li>Open deze pagina in Safari.</li>
              <li>Tik op de deelknop onderin.</li>
              <li>
                Kies <strong>Zet op beginscherm</strong> en tik op <strong>Voeg toe</strong>.
              </li>
            </>
          ) : (
            <>
              <li>Open deze pagina in Chrome, Edge of Samsung Internet.</li>
              <li>Tik op het menu rechtsboven.</li>
              <li>
                Kies <strong>App installeren</strong> of <strong>Toevoegen aan startscherm</strong>.
              </li>
            </>
          )}
        </ol>
      )}
    </Sectie>
  );
}
