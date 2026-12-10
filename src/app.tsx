import { useMemo, useState } from 'preact/hooks';
import { formatExpiry, GS, parseCode } from './lib/gs1';

const VOORBEELD = `]d2${GS}0108712755205976` + `21A1B2C3D4E5F6G7${GS}103801417${GS}17310600`;

/** Stap 1: proefpagina voor de GS1-parser. Het scanscherm volgt in stap 2. */
export function App() {
  const [input, setInput] = useState(VOORBEELD.replaceAll(GS, '<GS>'));
  const result = useMemo(() => parseCode(input), [input]);

  return (
    <main class="page">
      <h1>Ladescan</h1>
      <p class="muted">GS1-proefpagina. Plak de inhoud van een DataMatrix; schrijf het scheidingsteken als &lt;GS&gt;.</p>
      <textarea
        class="code-input"
        rows={3}
        value={input}
        onInput={(e) => setInput((e.target as HTMLTextAreaElement).value)}
        aria-label="Code-inhoud"
      />
      {result.ok ? (
        <dl class="fields">
          <dt>Type</dt><dd>{result.data.type === 'gs1' ? 'GS1 DataMatrix' : 'EAN (zonder serienummer)'}</dd>
          <dt>GTIN</dt><dd>{result.data.gtin}</dd>
          <dt>Serienummer</dt><dd>{result.data.serial ?? '—'}</dd>
          <dt>Lot</dt><dd>{result.data.lot ?? '—'}</dd>
          <dt>Vervaldatum</dt><dd>{formatExpiry(result.data.expiry, true)}</dd>
          {result.data.nhrn && (<><dt>NHRN (AI {result.data.nhrn.ai})</dt><dd>{result.data.nhrn.value}</dd></>)}
          {result.data.warnings.length > 0 && (<><dt>Let op</dt><dd>{result.data.warnings.join('; ')}</dd></>)}
        </dl>
      ) : (
        <p class="error">Niet geldig: {result.reason}</p>
      )}
    </main>
  );
}
