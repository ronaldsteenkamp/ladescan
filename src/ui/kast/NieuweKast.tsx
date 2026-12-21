/** Scherm "Nieuwe ladekast" (G0): zelf invullen (rijen × kolommen, nummering, live voorbeeld) of foto/video. */
import type { CSSProperties } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowLeft } from 'lucide-preact';
import { ladePlekken, maakKast, MAX_KOLOMMEN, MAX_RIJEN } from '../../lib/kast';
import { meldFout } from '../../lib/fouten';
import { setInstellingen } from '../../lib/settings';
import type { Kast } from '../../lib/types';
import { I } from '../ds';
import { haptiek } from './beweging';
import { KastFoto } from './KastFoto';
import { KopKaart, Pil, Stapper } from './onderdelen';
import { Schuif } from './Schuif';

export const NUMMERINGEN = [
  ['letter', 'Letter per kolom'],
  ['rij', 'Rij voor rij'],
  ['kolom', 'Kolom voor kolom'],
] as const;

type Modus = 'zelf' | 'foto';

export function NieuweKast(props: { letter: string; kastId?: string }) {
  const [modus, setModus] = useState<Modus>(props.kastId ? 'foto' : 'zelf');
  const [rijen, setRijen] = useState(7);
  const [kolommen, setKolommen] = useState(4);
  const [nummering, setNummering] = useState<Kast['nummering']>('letter');
  const [bezig, setBezig] = useState(false);
  const [richting, setRichting] = useState<'links' | 'rechts'>('rechts');

  async function aanmaken() {
    setBezig(true);
    try {
      const k = await maakKast({ rijen, kolommen, nummering });
      setInstellingen({ actieveKastId: k.id });
      haptiek('succes');
      location.hash = '#/kast';
    } catch (e) {
      meldFout('het aanmaken van de ladekast', e);
    } finally {
      setBezig(false);
    }
  }

  function kies(m: Modus) {
    setRichting(m === 'foto' ? 'links' : 'rechts');
    setModus(m);
  }

  return (
    <div class="benu-scherm nieuwe-kast">
      <KopKaart
        titel={props.kastId ? 'Foto van de ladekast' : 'Nieuwe ladekast'}
        sub={props.kastId ? 'Het raster wordt gekoppeld aan de bestaande laden' : 'Hoe wil je de kast vastleggen?'}
        rechts={
          <a class="kop-terug" href="#/kast" aria-label="Terug naar de ladekast">
            <I als={ArrowLeft} maat={22} />
          </a>
        }
        onder={
          !props.kastId && (
            <div class="benu-segment" role="radiogroup" aria-label="Hoe leg je de kast vast?">
              <span class={`benu-segment-duim ${modus === 'zelf' ? 'rechts' : ''}`} aria-hidden="true" />
              <button type="button" role="radio" aria-checked={modus === 'foto'} onClick={() => kies('foto')}>
                Foto of video
              </button>
              <button type="button" role="radio" aria-checked={modus === 'zelf'} onClick={() => kies('zelf')}>
                Zelf invullen
              </button>
            </div>
          )
        }
      />
      <div key={modus} class={`modus-wissel van-${richting}`}>
        {modus === 'zelf' ? (
          <div class="benu-stapel">
            <div class="stapper-rij">
              <Stapper label="Rijen (hoog)" waarde={rijen} min={1} max={MAX_RIJEN} onWaarde={setRijen} />
              <Stapper label="Kolommen (breed)" waarde={kolommen} min={1} max={MAX_KOLOMMEN} onWaarde={setKolommen} />
            </div>
            <div class="benu-chips nummering-rij" role="radiogroup" aria-labelledby="nummering-label">
              <span id="nummering-label" class="nummering-label">
                Nummering
              </span>
              {NUMMERINGEN.map(([id, tekst]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={nummering === id}
                  class="benu-chip"
                  onClick={() => setNummering(id)}
                >
                  {tekst}
                </button>
              ))}
            </div>
            <KastVoorbeeld rijen={rijen} kolommen={kolommen} nummering={nummering} letter={props.letter} />
            <p class="benu-hint benu-hint-klein">
              Per lade leg je later de vakindeling vast (2 kolommen, vakken per merk). Een foto van de kast kun je altijd nog toevoegen.
            </p>
            <div class="benu-actie">
              <Pil breed onClick={() => void aanmaken()} disabled={bezig}>
                Ladekast aanmaken
              </Pil>
            </div>
          </div>
        ) : (
          <KastFoto kastId={props.kastId} letter={props.letter} />
        )}
      </div>
    </div>
  );
}

/** Live voorbeeld: nieuwe laden ploppen erin (stagger 20 ms), weggehaalde verdwijnen zacht. */
export function KastVoorbeeld(props: { rijen: number; kolommen: number; nummering: Kast['nummering']; letter: string }) {
  const { rijen, kolommen } = props;
  const [getoond, setGetoond] = useState({ rijen, kolommen });
  const vorige = useRef({ rijen, kolommen });
  const [weg, setWeg] = useState(false);
  useEffect(() => {
    const kleiner = rijen < getoond.rijen || kolommen < getoond.kolommen;
    if (kleiner) {
      setWeg(true);
      const t = setTimeout(() => {
        vorige.current = { rijen, kolommen };
        setGetoond({ rijen, kolommen });
        setWeg(false);
      }, 200);
      return () => clearTimeout(t);
    }
    vorige.current = { rijen: Math.min(getoond.rijen, rijen), kolommen: Math.min(getoond.kolommen, kolommen) };
    setGetoond({ rijen, kolommen });
  }, [rijen, kolommen]);

  const r = weg ? getoond.rijen : rijen;
  const k = weg ? getoond.kolommen : kolommen;
  const plekken = ladePlekken(r, k, props.nummering, props.letter);
  let nieuwIndex = 0;
  return (
    <div class="kast-frame kast-voorbeeld">
      <div class="voorbeeld-kop" aria-hidden="true">
        <span>Voorbeeld</span>
        <span>{rijen * kolommen} laden</span>
      </div>
      <Schuif kolommen={k} naarEind label={`Voorbeeld: ${rijen} rijen bij ${kolommen} kolommen, ${rijen * kolommen} laden`}>
        <div class="kast-raster" style={{ '--kolommen': k, '--rijen': r } as CSSProperties}>
          {plekken.map((p) => {
            const isWeg = weg && (p.rij >= rijen || p.kolom >= kolommen);
            const isNieuw = !isWeg && (p.rij >= vorige.current.rijen || p.kolom >= vorige.current.kolommen);
            const stijl = isNieuw ? ({ '--i': nieuwIndex++ } as CSSProperties) : undefined;
            return (
              <div
                key={`${p.rij}:${p.kolom}`}
                class={`lade-front lade-front-mini ${isWeg ? 'front-weg' : ''} ${isNieuw ? 'front-plop' : ''}`}
                style={stijl}
              >
                <span class="front-nummer">{p.nummer}</span>
                <span class="front-greep" />
              </div>
            );
          })}
        </div>
      </Schuif>
    </div>
  );
}
