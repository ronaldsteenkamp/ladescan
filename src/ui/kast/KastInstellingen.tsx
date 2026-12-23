/** Instellingen per ladekast: naam, raster, vakindeling, foto en verwijderen. */
import { useState } from 'preact/hooks';
import { meldFout, toon } from '../../lib/fouten';
import { alleKasten, hernoemKast, MAX_KASTNAAM, verwijderKast } from '../../lib/kast';
import { getInstellingen, setInstellingen } from '../../lib/settings';
import type { Kast } from '../../lib/types';
import { Sheet, useQuery } from '../common';
import { Rij, Sectie } from '../ds';

export function KastInstellingen() {
  const kasten = useQuery(alleKasten, [], [] as Kast[]);
  /** kast waarvan de gebruiker het verwijderen nog moet bevestigen */
  const [weg, setWeg] = useState<Kast>();
  /** kast waarvan de naam wordt aangepast */
  const [naamVan, setNaamVan] = useState<Kast>();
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
          <Rij label="Naam aanpassen" sub="De ladenummers blijven gelijk" onKlik={() => setNaamVan(k)} />
          <Rij label="Raster aanpassen" sub="Rijen, kolommen en nummering" onKlik={() => ga(k, '#/kast/raster')} />
          <Rij label="Vakindeling bewerken" sub="Per lade: vakken, merken en volgorde" onKlik={() => ga(k, '#/kast/indeling')} />
          <Rij
            label={k.foto ? 'Foto vervangen' : 'Foto toevoegen'}
            sub="Tellingen en vakindeling blijven behouden"
            onKlik={() => ga(k, '#/kast/foto')}
          />
          <Rij label={<span class="rij-gevaar">Ladekast verwijderen</span>} sub="Je tellingen blijven bewaard" onKlik={() => setWeg(k)} />
        </Sectie>
      ))}
      <Sectie>
        <Rij label="Nieuwe ladekast" href="#/kast/nieuw" />
      </Sectie>
      {naamVan && <NaamAanpassen kast={naamVan} onSluit={() => setNaamVan(undefined)} />}
      {weg && <Verwijderen kast={weg} onSluit={() => setWeg(undefined)} />}
    </>
  );
}

function NaamAanpassen(props: { kast: Kast; onSluit: () => void }) {
  const [naam, setNaam] = useState(props.kast.naam);
  const [fout, setFout] = useState<string>();
  const [bezig, setBezig] = useState(false);
  async function bewaar(e: Event) {
    e.preventDefault();
    setBezig(true);
    try {
      const uit = await hernoemKast(props.kast.id, naam);
      if (uit.ok) {
        toon(`De ladekast heet nu ${uit.naam}.`);
        props.onSluit();
        return;
      }
      setFout(uit.fout);
    } catch (err) {
      meldFout('het aanpassen van de naam', err);
    }
    setBezig(false);
  }
  return (
    <Sheet titel="Naam aanpassen" sub={props.kast.naam} onSluit={props.onSluit}>
      <form onSubmit={(e) => void bewaar(e)}>
        <label class="veld">
          Naam van de ladekast
          <input
            value={naam}
            maxLength={MAX_KASTNAAM}
            autoFocus
            autocomplete="off"
            aria-invalid={!!fout}
            aria-describedby="kastnaam-uitleg"
            onInput={(e) => {
              setNaam(e.currentTarget.value);
              setFout(undefined);
            }}
          />
        </label>
        <p id="kastnaam-uitleg" role={fout ? 'alert' : undefined} class={fout ? 'rij-gevaar' : undefined}>
          {fout ?? 'Bijvoorbeeld “Balie” of “Achterkamer”. Laat je het veld leeg, dan kiest de app weer een naam.'}
        </p>
        <div class="knoppen">
          <button type="button" class="knop-tweede" onClick={props.onSluit}>
            Annuleren
          </button>
          <button type="submit" class="knop" disabled={bezig}>
            Bewaren
          </button>
        </div>
      </form>
    </Sheet>
  );
}

function Verwijderen(props: { kast: Kast; onSluit: () => void }) {
  const { kast } = props;
  const [bezig, setBezig] = useState(false);
  async function verwijder() {
    setBezig(true);
    try {
      const uit = await verwijderKast(kast.id);
      // niet blijven wijzen naar een lade of vak dat er niet meer is
      const s = getInstellingen();
      setInstellingen({
        ...(s.actieveKastId === kast.id && { actieveKastId: undefined }),
        ...(s.actieveLadeId && uit.laden.includes(s.actieveLadeId) && { actieveLadeId: undefined }),
        ...(s.actiefVakId && uit.vakken.includes(s.actiefVakId) && { actiefVakId: undefined }),
      });
      toon(`${kast.naam} is verwijderd.`);
      props.onSluit();
    } catch (e) {
      meldFout('het verwijderen van de ladekast', e);
      setBezig(false);
    }
  }
  return (
    <Sheet titel={`${kast.naam} verwijderen?`} onSluit={props.onSluit}>
      <p>
        De {kast.rijen * kast.kolommen} laden{kast.foto ? ', de vakindeling en de foto van de kast' : ' en de vakindeling'} worden
        verwijderd. Dit kun je niet ongedaan maken.
      </p>
      <p>Je tellingen blijven bewaard. Je vindt ze bij Telling, met “(oude kast)” achter het ladenummer.</p>
      <div class="knoppen">
        <button type="button" class="knop-tweede" onClick={props.onSluit}>
          Annuleren
        </button>
        <button type="button" class="knop gevaar" disabled={bezig} onClick={() => void verwijder()}>
          Verwijderen
        </button>
      </div>
    </Sheet>
  );
}
