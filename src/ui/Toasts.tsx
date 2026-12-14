import { useEffect, useState } from 'preact/hooks';
import { X } from 'lucide-preact';
import { onFoutMelding, type FoutMelding } from '../lib/fouten';
import { I } from './ds';

/** Toont meldingen van de centrale foutafhandeling onderaan het scherm. */
export function Toasts() {
  const [lijst, setLijst] = useState<FoutMelding[]>([]);
  useEffect(
    () =>
      onFoutMelding((m) => {
        setLijst((oud) => [...oud.filter((x) => x.tekst !== m.tekst), m].slice(-3));
        setTimeout(() => setLijst((oud) => oud.filter((x) => x.id !== m.id)), 8000);
      }),
    [],
  );
  if (!lijst.length) return null;
  return (
    <div class="toasts" role="alert" aria-live="assertive">
      {lijst.map((m) => (
        <div key={m.id} class="toast">
          <p>{m.tekst}</p>
          <button onClick={() => setLijst((oud) => oud.filter((x) => x.id !== m.id))} aria-label="Melding sluiten">
            <I als={X} maat={18} />
          </button>
        </div>
      ))}
    </div>
  );
}
