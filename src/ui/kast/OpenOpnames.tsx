/** Gefilmde kolommen die nog niet zijn opgeslagen: altijd in beeld, met een knop om verder te gaan. */
import { openOpnames } from '../../lib/filmconcept';
import { KOLOMNAAM } from '../../lib/livekolom';
import { setInstellingen, useInstellingen } from '../../lib/settings';
import { useQuery } from '../common';
import { Pil } from './onderdelen';
import { tijdOfDatum } from './tekst';

export const aantalDoosjes = (n: number) => `${n} ${n === 1 ? 'doosje' : 'doosjes'}`;

export function OpenOpnames(props: { ladeId?: string }) {
  const tid = useInstellingen().actieveTellingId;
  const lijst = useQuery(() => openOpnames(tid), [tid], []).filter((o) => !props.ladeId || o.ladeId === props.ladeId);
  return (
    <>
      {lijst.map((o) => (
        <div key={`${o.ladeId}:${o.kolom}`} class="lade-voorstel open-opname" role="status">
          <p>
            <strong>
              Lade {o.nummer} {KOLOMNAAM[o.kolom]}
            </strong>{' '}
            is nog niet opgeslagen: {aantalDoosjes(o.aantal)}, {tijdOfDatum(o.op)}.
          </p>
          <Pil
            soort="zacht"
            label={`Verder met lade ${o.nummer} ${KOLOMNAAM[o.kolom]}`}
            onClick={() => {
              setInstellingen({ actieveKastId: o.kastId });
              location.hash = `#/kast/film/${encodeURIComponent(o.nummer)}/${o.kolom}`;
            }}
          >
            Verder
          </Pil>
        </div>
      ))}
    </>
  );
}
