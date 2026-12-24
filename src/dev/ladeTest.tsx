/**
 * Testpagina voor de lade-animatie: alleen op de dev-server (lade-test.html zit niet in de build).
 * De app draait in een venster; daaronder staan de knoppen. Met ?kaal toont de pagina alleen de app (dat venster zelf).
 */
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { App } from '../app';
import { setInstellingen } from '../lib/settings';
import { ladeProef } from '../ui/kast/ladeProef';
// @ts-expect-error gewoon JavaScript, gedeeld met de scripts
import { zetFoto, zetTestdata } from '../../scripts/lade-testdata.mjs';
import '@fontsource/nunito-sans/latin-400.css';
import '@fontsource/nunito-sans/latin-700.css';
import '@fontsource/nunito-sans/latin-800.css';
import '@fontsource/nunito-sans/latin-900.css';
import '../design/tokens.css';
import '../style.css';
import '../design/benu.css';
import '../ui/kast/kast.css';
import './ladeTest.css';

type Variant = typeof ladeProef.variant;
type Richting = 'openen' | 'sluiten';

/** Wat het venster met de app aanbiedt aan de knoppen eronder. */
interface Bediening {
  laden(): string[];
  tempo(x: number): void;
  /** zet de beweging van deze lade stil op deel `f` (0–1) */
  schuif(lade: string, richting: Richting, f: number): Promise<number>;
  los(): void;
  speel(lade: string): Promise<void>;
  foto(): Promise<void>;
}

const vraag = new URLSearchParams(location.search);

function maakBediening(): Bediening {
  let tempo = 1;
  let stil = false;
  let wachtend: (() => void)[] = [];
  let vast: { sleutel: string; anims: Animation[]; duur: number } | undefined;
  // de app ruimt de lade op met een timer: die moet meelopen met kwart snelheid en wachten als de beweging stilstaat
  const echt = window.setTimeout.bind(window);
  window.setTimeout = ((f: () => void, ms = 0) =>
    echt(() => (stil && ms > 90 ? void wachtend.push(f) : f()), ms / tempo)) as typeof window.setTimeout;
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...a) {
    const anim = animate.apply(this, a);
    anim.playbackRate = tempo;
    return anim;
  };
  const laag = () => document.querySelector<HTMLElement>('.lade-laag:not(.lade-wacht)');
  const wacht = async (klaar: () => boolean) => {
    for (let i = 0; i < 600 && !klaar(); i++) await new Promise((r) => requestAnimationFrame(r));
  };
  const front = (nr: string) => document.querySelector<HTMLElement>(`[aria-label^="Lade ${nr},"]`);
  const b: Bediening = {
    laden: () => [...document.querySelectorAll('[data-lade]')].map((e) => e.getAttribute('aria-label')!.replace(/^Lade ([^,]+),.*/, '$1')),
    tempo(x) {
      tempo = x;
      document
        .getAnimations()
        .forEach((a) => a.effect && (a.effect as KeyframeEffect).target?.closest('.lade-laag') && (a.playbackRate = x));
    },
    async schuif(lade, richting, f) {
      const sleutel = `${lade}:${richting}`;
      if (vast?.sleutel !== sleutel) {
        b.los();
        const oud = tempo;
        b.tempo(4);
        if (laag()) {
          await wacht(() => laag()!.classList.contains('lade-open') || !laag());
          if (richting === 'openen' || !document.querySelector(`.lade-laag[aria-label^="Lade ${lade},"]`)) {
            document.querySelector<HTMLElement>('.lade-terug')?.click();
            await wacht(() => !laag());
          }
        }
        if (richting === 'sluiten' && !laag()) {
          front(lade)?.click();
          await wacht(() => !!laag()?.classList.contains('lade-open'));
        }
        b.tempo(oud);
        stil = true;
        if (richting === 'openen') front(lade)?.click();
        else document.querySelector<HTMLElement>('.lade-terug')?.click();
        await wacht(() => !!laag()?.getAnimations({ subtree: true }).length);
        const anims = (laag()?.getAnimations({ subtree: true }) ?? []).filter((a) => !(a instanceof CSSAnimation));
        anims.forEach((a) => a.pause());
        const hoofd = anims.find((a) => (a.effect as KeyframeEffect).target?.matches('.lade-obj'));
        vast = { sleutel, anims, duur: Number(hoofd?.effect?.getComputedTiming().duration ?? 0) };
      }
      const t = f * vast.duur;
      vast.anims.forEach((a) => (a.currentTime = t));
      return t;
    },
    los() {
      if (!vast) return;
      stil = false;
      vast.anims.forEach((a) => a.play());
      vast = undefined;
      const w = wachtend;
      wachtend = [];
      w.forEach((f) => echt(f, 700 / tempo));
    },
    async speel(lade) {
      if (vast) return b.los();
      if (laag()) document.querySelector<HTMLElement>('.lade-terug')?.click();
      else front(lade)?.click();
    },
    async foto() {
      await zetFoto();
      location.reload();
    },
  };
  return b;
}

async function startKaal() {
  ladeProef.variant = (vraag.get('variant') as Variant) ?? 'NU';
  setInstellingen({ welkomKlaar: true });
  (window as unknown as { bediening: Bediening }).bediening = maakBediening();
  render(<App />, document.getElementById('app')!);
}

function Paneel() {
  const venster = useRef<HTMLIFrameElement>(null);
  const [variant, setVariant] = useState<Variant>('A');
  const [klaar, setKlaar] = useState(false);
  const [traag, setTraag] = useState(false);
  const [lade, setLade] = useState('A-14');
  const [laden, setLaden] = useState<string[]>([]);
  const [richting, setRichting] = useState<Richting>('openen');
  const [plek, setPlek] = useState(0);
  const [ms, setMs] = useState<number>();
  const [dicht, setDicht] = useState(false);
  const app = () => (venster.current?.contentWindow as unknown as { bediening?: Bediening } | null)?.bediening;

  useEffect(() => {
    void (async () => {
      const { getDb } = await import('../lib/db');
      if (!(await (await getDb()).count('kasten'))) await zetTestdata();
      setKlaar(true);
    })();
  }, []);

  function geladen() {
    app()?.tempo(traag ? 0.25 : 1);
    setMs(undefined);
    setPlek(0);
    let n = 0;
    const kijk = () => {
      const l = app()?.laden() ?? [];
      if (l.length) {
        setLaden(l);
        if (!l.includes(lade)) setLade(l[0]);
      } else if (n++ < 40) setTimeout(kijk, 100);
    };
    kijk();
  }
  // de laatste stand van de schuif telt; tussenliggende slaan we over zolang de lade nog wordt klaargezet
  const bezig = useRef(false);
  const straks = useRef<() => Promise<void>>(undefined);
  async function schuif(l: string, r: Richting, x: number) {
    setPlek(x);
    straks.current = async () => setMs(await app()?.schuif(l, r, x / 1000));
    if (bezig.current) return;
    bezig.current = true;
    while (straks.current) {
      const f: () => Promise<void> = straks.current;
      straks.current = undefined;
      await f();
    }
    bezig.current = false;
  }
  function los() {
    app()?.los();
    setMs(undefined);
  }

  if (!klaar) return <p>Testkast klaarzetten…</p>;
  return (
    <div class="proef">
      <iframe ref={venster} key={variant} src={`/lade-test.html?kaal&variant=${variant}#/kast`} onLoad={geladen} title="De app" />
      {dicht ? (
        <button type="button" class="proef-toon" onClick={() => setDicht(false)}>
          {variant} · knoppen
        </button>
      ) : (
        <div class="proef-paneel">
          <div class="proef-rij">
            {(['NU', 'A', 'B'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={v === variant} onClick={() => setVariant(v)}>
                {{ NU: 'NU', A: 'A Realistisch', B: 'B Vlot' }[v]}
              </button>
            ))}
            <button type="button" onClick={() => setDicht(true)}>
              Verberg
            </button>
          </div>
          <div class="proef-rij">
            <select aria-label="Lade" value={lade} onChange={(e) => (los(), setLade(e.currentTarget.value))}>
              {laden.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const r = richting === 'openen' ? 'sluiten' : 'openen';
                setRichting(r);
                void schuif(lade, r, 0);
              }}
            >
              Schuif: {richting}
            </button>
            <button type="button" aria-pressed={traag} onClick={() => (setTraag(!traag), app()?.tempo(traag ? 1 : 0.25))}>
              ¼ snelheid
            </button>
            <button type="button" onClick={() => void (app()?.speel(lade), setMs(undefined))}>
              Speel
            </button>
            <button type="button" onClick={() => void app()?.foto()}>
              Foto
            </button>
          </div>
          <label class="proef-rij">
            <input
              type="range"
              min={0}
              max={1000}
              value={plek}
              aria-label="Door de beweging schuiven"
              onInput={(e) => void schuif(lade, richting, Number(e.currentTarget.value))}
            />
            <span>{ms === undefined ? '–' : `${Math.round(ms)} ms`}</span>
          </label>
        </div>
      )}
    </div>
  );
}

if (vraag.has('kaal')) void startKaal();
else render(<Paneel />, document.getElementById('app')!);
