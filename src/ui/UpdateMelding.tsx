import { useEffect, useState } from 'preact/hooks';
import { onUpdate, werkBij } from '../lib/update';

/**
 * "Nieuwe versie beschikbaar — Bijwerken". Wordt niet getoond tijdens het filmen,
 * zodat bijwerken (en dus herladen) nooit midden in een kolom gebeurt.
 */
export function UpdateMelding({ verbergen }: { verbergen: boolean }) {
  const [beschikbaar, setBeschikbaar] = useState(false);
  const [bezig, setBezig] = useState(false);
  useEffect(() => onUpdate(setBeschikbaar), []);
  if (!beschikbaar || verbergen) return null;
  return (
    <div class="update-melding" role="status">
      <p>Nieuwe versie beschikbaar</p>
      <button
        class="toast-actie"
        disabled={bezig}
        onClick={() => {
          setBezig(true);
          void werkBij();
        }}
      >
        {bezig ? 'Bezig…' : 'Bijwerken'}
      </button>
    </div>
  );
}
