/** Instellingen per ladekast: raster, vakindeling en foto. */
import { alleKasten } from '../../lib/kast';
import { setInstellingen } from '../../lib/settings';
import type { Kast } from '../../lib/types';
import { useQuery } from '../common';
import { Rij, Sectie } from '../ds';

export function KastInstellingen() {
  const kasten = useQuery(alleKasten, [], [] as Kast[]);
  const ga = (k: Kast, pad: string) => {
    setInstellingen({ actieveKastId: k.id });
    location.hash = pad;
  };
  return (
    <>
      {kasten.map((k) => (
        <Sectie
          key={k.id}
          titel={k.naam}
          voet={`${k.rijen} rijen × ${k.kolommen} kolommen · ${{ letter: 'letter per kolom', rij: 'rij voor rij genummerd', kolom: 'kolom voor kolom genummerd' }[k.nummering]}`}
        >
          <Rij label="Raster aanpassen" sub="Rijen, kolommen en nummering" onKlik={() => ga(k, '#/kast/raster')} />
          <Rij label="Vakindeling bewerken" sub="Per lade: vakken, merken en volgorde" onKlik={() => ga(k, '#/kast/indeling')} />
          <Rij
            label={k.foto ? 'Foto vervangen' : 'Foto toevoegen'}
            sub="Tellingen en vakindeling blijven behouden"
            onKlik={() => ga(k, '#/kast/foto')}
          />
        </Sectie>
      ))}
      <Sectie>
        <Rij label="Nieuwe ladekast" href="#/kast/nieuw" />
      </Sectie>
    </>
  );
}
