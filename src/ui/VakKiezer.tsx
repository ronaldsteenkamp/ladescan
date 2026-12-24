import { useState } from 'preact/hooks';
import { nieuwVak, vakken } from '../lib/counting';
import { setInstellingen, useInstellingen } from '../lib/settings';
import type { Vak } from '../lib/types';
import { leesVakNaam, vakNaam } from '../lib/lade';
import { Check, Tag } from 'lucide-preact';
import { Sheet, useQuery } from './common';
import { I, Sectie } from './ds';

/** Stelt een volgende vaknaam voor: "Lade F – vak 3" → "Lade F – vak 4". */
export function volgendeNaam(laatste?: string): string {
  if (!laatste) return 'Lade A – vak 1';
  const m = laatste.match(/^(.*?)(\d+)(\D*)$/);
  return m ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : `${laatste} 2`;
}

interface VakKiezerProps {
  tellingId: string;
  onSluit: () => void;
  onLabelScan?: () => void;
  onGekozen?: (v: Vak) => void;
}

/** Pas openen als de vakken er zijn: anders verschuift de knop onder je vinger, of komt het naamvoorstel door je eigen invoer heen. */
export function VakKiezer(props: VakKiezerProps) {
  const lijst = useQuery<Vak[] | undefined>(() => vakken(props.tellingId), [props.tellingId], undefined);
  return lijst ? <Kiezer {...props} lijst={lijst} /> : null;
}

function Kiezer({ lijst, ...props }: VakKiezerProps & { lijst: Vak[] }) {
  const inst = useInstellingen();
  const [naam, setNaam] = useState<string>();
  // verder nummeren vanaf het vak waar je nu bent (bijv. na een foto van de ladevoorkant)
  const huidig = lijst.find((v) => v.id === inst.actiefVakId) ?? lijst[lijst.length - 1];
  const ladeInfo = huidig ? leesVakNaam(huidig.naam) : undefined;
  const hoogsteNr = ladeInfo
    ? Math.max(
        ...lijst
          .map((v) => leesVakNaam(v.naam))
          .filter((x) => x?.lade === ladeInfo.lade)
          .map((x) => x!.nr),
      )
    : 0;
  const voorstel = naam ?? (ladeInfo ? vakNaam(ladeInfo.lade, hoogsteNr + 1) : volgendeNaam(huidig?.naam));

  function kies(v: Vak) {
    setInstellingen({ actiefVakId: v.id });
    props.onSluit();
    props.onGekozen?.(v);
  }

  async function maak(e: Event) {
    e.preventDefault();
    const n = voorstel.trim();
    if (!n) return;
    const v = await nieuwVak(props.tellingId, n);
    kies(v);
  }

  return (
    <Sheet titel="Vak kiezen" onSluit={props.onSluit}>
      <form class="nieuw-vak" onSubmit={maak}>
        <label class="veld" for="nieuw-vak">
          Nieuw vak
        </label>
        <div class="veld-met-knop">
          <input
            id="nieuw-vak"
            value={voorstel}
            onInput={(e) => setNaam(e.currentTarget.value)}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button class="knop" type="submit">
            Beginnen
          </button>
        </div>
      </form>
      {props.onLabelScan && (
        <button type="button" class="rij rij-tik rij-actie los" onClick={props.onLabelScan}>
          <I als={Tag} maat={18} /> Lade of vaklabel fotograferen
        </button>
      )}
      {lijst.length > 0 && (
        <Sectie titel="Vakken in deze telling">
          {[...lijst].reverse().map((v) => (
            <button
              key={v.id}
              type="button"
              class={`rij rij-tik ${v.id === inst.actiefVakId ? 'gekozen' : ''}`}
              aria-current={v.id === inst.actiefVakId ? 'true' : undefined}
              onClick={() => kies(v)}
            >
              <span class="rij-tekst">
                <span class="rij-label">{v.naam}</span>
              </span>
              {v.id === inst.actiefVakId && <I als={Check} maat={18} class="tekst-accent" />}
            </button>
          ))}
        </Sectie>
      )}
    </Sheet>
  );
}
