import { useState } from 'preact/hooks';
import { nieuwVak, vakken } from '../lib/counting';
import { setInstellingen, useInstellingen } from '../lib/settings';
import type { Vak } from '../lib/types';
import { Sheet, useQuery } from './common';

/** Stelt een volgende vaknaam voor: "Lade F – vak 3" → "Lade F – vak 4". */
export function volgendeNaam(laatste?: string): string {
  if (!laatste) return 'Lade A – vak 1';
  const m = laatste.match(/^(.*?)(\d+)(\D*)$/);
  return m ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : `${laatste} 2`;
}

export function VakKiezer(props: { tellingId: string; onSluit: () => void; onLabelScan?: () => void }) {
  const inst = useInstellingen();
  const lijst = useQuery(() => vakken(props.tellingId), [props.tellingId], [] as Vak[]);
  const [naam, setNaam] = useState<string>();
  const voorstel = naam ?? volgendeNaam(lijst[lijst.length - 1]?.naam);

  async function maak(e: Event) {
    e.preventDefault();
    const n = voorstel.trim();
    if (!n) return;
    const v = await nieuwVak(props.tellingId, n);
    setInstellingen({ actiefVakId: v.id });
    props.onSluit();
  }

  return (
    <Sheet titel="Vak kiezen" onSluit={props.onSluit}>
      {props.onLabelScan && (
        <button class="knop-tweede label-knop" onClick={props.onLabelScan}>🏷 Vaklabel scannen (voorkant van het vak)</button>
      )}
      <form class="nieuw-vak" onSubmit={maak}>
        <label>Nieuw vak
          <input value={voorstel} onInput={(e) => setNaam(e.currentTarget.value)} onFocus={(e) => e.currentTarget.select()} />
        </label>
        <button class="knop-groot" type="submit">Begin met dit vak</button>
      </form>
      {lijst.length > 0 && (
        <ul class="keuze-lijst">
          {[...lijst].reverse().map((v) => (
            <li key={v.id}>
              <button class={v.id === inst.actiefVakId ? 'actief' : ''} onClick={() => { setInstellingen({ actiefVakId: v.id }); props.onSluit(); }}>
                {v.naam}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
