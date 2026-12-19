/** Raster (rijen × kolommen) en nummering van een bestaande kast aanpassen; indeling en tellingen blijven per plek bewaard. */
import { useState } from 'preact/hooks';
import { ArrowLeft } from 'lucide-preact';
import { MAX_KOLOMMEN, MAX_RIJEN, wijzigRaster } from '../../lib/kast';
import { meldFout } from '../../lib/fouten';
import type { Kast } from '../../lib/types';
import { I } from '../ds';
import { haptiek } from './beweging';
import { KastVoorbeeld } from './NieuweKast';
import { KopKaart, Pil, Stapper } from './onderdelen';

export function RasterAanpassen(props: { kast: Kast }) {
  const [rijen, setRijen] = useState(props.kast.rijen);
  const [kolommen, setKolommen] = useState(props.kast.kolommen);
  const [nummering, setNummering] = useState(props.kast.nummering);
  const kleiner = rijen < props.kast.rijen || kolommen < props.kast.kolommen;

  async function bewaar() {
    try {
      await wijzigRaster(props.kast.id, rijen, kolommen, nummering);
      haptiek('succes');
      location.hash = '#/kast';
    } catch (e) {
      meldFout('het aanpassen van het raster', e);
    }
  }

  return (
    <div class="benu-scherm">
      <KopKaart
        titel="Raster aanpassen"
        sub={props.kast.naam}
        rechts={
          <a class="kop-terug" href="#/kast" aria-label="Terug naar de ladekast">
            <I als={ArrowLeft} maat={22} />
          </a>
        }
      />
      <div class="benu-stapel">
        <div class="stapper-rij">
          <Stapper label="Rijen (hoog)" waarde={rijen} min={1} max={MAX_RIJEN} onWaarde={setRijen} />
          <Stapper label="Kolommen (breed)" waarde={kolommen} min={1} max={MAX_KOLOMMEN} onWaarde={setKolommen} />
        </div>
        <div class="benu-chips" role="radiogroup" aria-label="Nummering">
          {(
            [
              ['rij', 'Rij voor rij'],
              ['kolom', 'Kolom voor kolom'],
            ] as const
          ).map(([id, tekst]) => (
            <button key={id} type="button" role="radio" aria-checked={nummering === id} class="benu-chip" onClick={() => setNummering(id)}>
              {tekst}
            </button>
          ))}
        </div>
        <KastVoorbeeld rijen={rijen} kolommen={kolommen} nummering={nummering} letter={props.kast.letter} />
        <p class="benu-hint">
          {kleiner
            ? 'Laden die buiten het nieuwe raster vallen, verdwijnen met hun vakindeling. De tellingen zelf blijven bewaard.'
            : 'Laden houden hun vakindeling. Verandert het ladenummer, dan verhuizen de tellingen mee.'}
        </p>
        <div class="benu-actie">
          <Pil breed onClick={() => void bewaar()}>
            Raster bewaren
          </Pil>
        </div>
      </div>
    </div>
  );
}
