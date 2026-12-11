import { useState } from 'preact/hooks';
import { nieuwVak, vakken } from '../lib/counting';
import { setInstellingen, useInstellingen } from '../lib/settings';
import type { Vak } from '../lib/types';
import { Check, Tag } from 'lucide-preact';
import { Sheet, useQuery } from './common';
import { I, Sectie } from './ds';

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
      <form class="nieuw-vak" onSubmit={maak}>
        <label class="veld" for="nieuw-vak">Nieuw vak</label>
        <div class="veld-met-knop">
          <input id="nieuw-vak" value={voorstel} onInput={(e) => setNaam(e.currentTarget.value)} onFocus={(e) => e.currentTarget.select()} />
          <button class="knop" type="submit">Beginnen</button>
        </div>
      </form>
      {props.onLabelScan && (
        <button type="button" class="rij rij-tik rij-actie los" onClick={props.onLabelScan}><I als={Tag} maat={18} /> Vaklabel scannen</button>
      )}
      {lijst.length > 0 && (
        <Sectie titel="Vakken in deze telling">
          {[...lijst].reverse().map((v) => (
            <button key={v.id} type="button" class={`rij rij-tik ${v.id === inst.actiefVakId ? 'gekozen' : ''}`} aria-current={v.id === inst.actiefVakId ? 'true' : undefined}
              onClick={() => { setInstellingen({ actiefVakId: v.id }); props.onSluit(); }}>
              <span class="rij-tekst"><span class="rij-label">{v.naam}</span></span>
              {v.id === inst.actiefVakId && <I als={Check} maat={18} class="tekst-accent" />}
            </button>
          ))}
        </Sectie>
      )}
    </Sheet>
  );
}
