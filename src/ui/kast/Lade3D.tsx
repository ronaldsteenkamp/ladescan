/**
 * De lade als 3D-object: bodem met verzonken vakken, vier binnenwanden en een groot front.
 * Schuift uit de kast naar de kijker en kantelt naar een bovenaanzicht (≈950 ms), en terug.
 * Eén Web Animations-tijdlijn voor alle lagen: onderbreekbaar en scrubbable (veeg omlaag om te sluiten).
 */
import type { ComponentChildren, CSSProperties } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { ChevronUp, LayoutPanelTop } from 'lucide-preact';
import { I } from '../ds';
import { EASE, haptiek, minderBeweging, vang } from './beweging';

const DUUR = 950;
const HOEK_START = 84;
const HOEK_TREK = 80;
const SCHAAL_TREK = 0.31 / 0.22; // van 0.22 naar 0.31 in de opdracht: dezelfde verhouding op elke kastmaat
const ZAKKEN = 36;

/** Alle animaties van één opening, als één tijdlijn bestuurd. */
class Tijdlijn {
  constructor(public animaties: Animation[]) {}
  get tijd(): number {
    return Number(this.animaties[0]?.currentTime ?? 0);
  }
  zet(ms: number) {
    for (const a of this.animaties) {
      a.pause();
      a.currentTime = Math.max(0, Math.min(DUUR, ms));
    }
  }
  speel(richting: 1 | -1, snelheid = 1): Promise<void> {
    const klaar = this.animaties.map((a) => {
      a.playbackRate = richting * snelheid;
      a.play();
      return a.finished.catch(() => undefined);
    });
    return Promise.all(klaar).then(() => undefined);
  }
  stop() {
    for (const a of this.animaties) a.cancel();
  }
}

export interface Lade3DProps {
  /** id van het ladefront in de kast (data-lade) waar de lade uit komt */
  ladeId: string;
  nummer: string;
  bereik: string;
  sub: string;
  /** bodem: de kolommen met vakken */
  children: ComponentChildren;
  voet: ComponentChildren;
  /** 'open': uitschuiven bij mount; 'dicht-start': direct open tonen en meteen terugschuiven */
  start: 'open' | 'direct' | 'dicht-start';
  /** zet op true om de lade terug te schuiven (bijv. na Terug in de browser) */
  sluiten: boolean;
  onGesloten: () => void;
  onIndeling: () => void;
}

export function Lade3D(props: Lade3DProps) {
  const laag = useRef<HTMLDivElement>(null);
  const obj = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const gat = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const kop = useRef<HTMLElement>(null);
  const voet = useRef<HTMLElement>(null);
  const bodem = useRef<HTMLDivElement>(null);
  const tl = useRef<Tijdlijn | undefined>(undefined);
  const bezig = useRef(false);
  const sluitend = useRef(false);

  /** Tijdlijn opbouwen vanaf de plek van het front in de kast. Geen front gevonden (of minder beweging): crossfade. */
  function bouw(): Tijdlijn | undefined {
    const o = obj.current!;
    const el = document.querySelector<HTMLElement>(`[data-lade="${CSS.escape(props.ladeId)}"]`);
    if (minderBeweging() || !el) return undefined;
    const f = el.getBoundingClientRect();
    o.style.transform = 'none';
    const r = o.getBoundingClientRect();
    const s0 = f.width / r.width;
    const sin0 = Math.sin((HOEK_START * Math.PI) / 180);
    // front zo hoog dat het bij 84° precies het ladefront in de kast bedekt (en nooit voorbij het perspectief)
    const hf = Math.min(420, f.height / (s0 * sin0));
    front.current!.style.height = `${hf}px`;
    const dx = f.left + f.width / 2 - (r.left + r.width / 2);
    const dy = f.bottom - r.bottom;
    const t = (x: number, y: number, s: number, hoek: number) => `translate(${x}px, ${y}px) scale(${s}) rotateX(${hoek}deg)`;
    const g = gat.current!;
    Object.assign(g.style, { left: `${f.left}px`, top: `${f.top}px`, width: `${f.width}px`, height: `${f.height}px` });
    const opties: KeyframeAnimationOptions = { duration: DUUR, fill: 'both', easing: 'linear' };
    const anims = [
      o.animate(
        [
          { transform: t(dx, dy, s0, HOEK_START), easing: 'cubic-bezier(0.3, 0.6, 0.4, 1)' },
          { offset: 0.32, transform: t(dx, dy + ZAKKEN, s0 * SCHAAL_TREK, HOEK_TREK), easing: EASE },
          { transform: t(0, 0, 1, 0) },
        ],
        opties,
      ),
      front.current!.animate(
        [
          { opacity: 1 },
          { offset: 0.28, opacity: 1, easing: 'ease-in-out' },
          { offset: 0.55, opacity: 0, visibility: 'visible' },
          { offset: 0.56, opacity: 0, visibility: 'hidden' },
          { opacity: 0, visibility: 'hidden' },
        ],
        opties,
      ),
      g.animate([{ opacity: 0 }, { offset: 0.08, opacity: 1 }, { opacity: 1 }], opties),
      scrim.current!.animate([{ opacity: 0 }, { offset: 0.45, opacity: 1 }, { opacity: 1 }], opties),
      ...[kop.current!, voet.current!].map((e) =>
        e.animate(
          [
            { opacity: 0, transform: 'translateY(10px)' },
            { offset: 700 / DUUR, opacity: 0, transform: 'translateY(10px)', easing: EASE },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          opties,
        ),
      ),
    ];
    // het front in de kast verdwijnt in het gat
    el.classList.add('lade-is-uit');
    return new Tijdlijn(anims);
  }

  function crossfade(richting: 1 | -1): Promise<void> {
    const a = laag.current!.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 150,
      fill: 'both',
      easing: 'ease-out',
      direction: richting === 1 ? 'normal' : 'reverse',
    });
    return a.finished.then(() => undefined).catch(() => undefined);
  }

  async function open() {
    tl.current = bouw();
    if (!tl.current) {
      laag.current!.classList.add('lade-plat');
      await crossfade(1);
      return;
    }
    bezig.current = true;
    await tl.current.speel(1);
    bezig.current = false;
  }

  async function dicht(snelheid = 1) {
    if (sluitend.current) return;
    sluitend.current = true;
    if (tl.current) {
      bezig.current = true;
      await tl.current.speel(-1, snelheid);
    } else await crossfade(-1);
    document.querySelector(`[data-lade="${CSS.escape(props.ladeId)}"]`)?.classList.remove('lade-is-uit');
    props.onGesloten();
  }

  useLayoutEffect(() => {
    if (props.start === 'direct') {
      tl.current = bouw();
      if (tl.current) tl.current.zet(DUUR);
      else laag.current!.classList.add('lade-plat');
      return;
    }
    if (props.start === 'dicht-start') {
      tl.current = bouw();
      if (tl.current) tl.current.zet(DUUR);
      else laag.current!.classList.add('lade-plat');
      requestAnimationFrame(() => void dicht());
      return;
    }
    void open();
    return () => tl.current?.stop();
  }, []);

  useLayoutEffect(() => {
    if (props.sluiten) void dicht();
  }, [props.sluiten]);

  /* ---- veeg omlaag: de lade volgt de vinger ---- */
  const veeg = useRef<
    { id: number; y0: number; t0: number; tijd0: number; actief: boolean; laatsteY: number; laatsteT: number; v: number } | undefined
  >(undefined);
  function neer(e: PointerEvent) {
    if (!tl.current || sluitend.current) return;
    if (bodem.current && bodem.current.scrollTop > 0 && (e.target as HTMLElement).closest('.lade-kolommen')) return;
    veeg.current = {
      id: e.pointerId,
      y0: e.clientY,
      t0: e.timeStamp,
      tijd0: tl.current.tijd,
      actief: false,
      laatsteY: e.clientY,
      laatsteT: e.timeStamp,
      v: 0,
    };
  }
  function beweeg(e: PointerEvent) {
    const v = veeg.current;
    if (!v || v.id !== e.pointerId || !tl.current) return;
    const dy = e.clientY - v.y0;
    if (!v.actief) {
      if (dy < 10) return;
      v.actief = true;
      vang(e.currentTarget, e.pointerId);
      laag.current!.classList.add('lade-sleept');
    }
    const hoogte = obj.current!.offsetHeight || 400;
    tl.current.zet(v.tijd0 - (dy / (hoogte * 0.9)) * DUUR);
    const dt = e.timeStamp - v.laatsteT;
    if (dt > 0) v.v = 0.7 * ((e.clientY - v.laatsteY) / dt) + 0.3 * v.v;
    v.laatsteY = e.clientY;
    v.laatsteT = e.timeStamp;
  }
  function los(e: PointerEvent) {
    const v = veeg.current;
    veeg.current = undefined;
    if (!v || !v.actief || !tl.current) return;
    laag.current!.classList.remove('lade-sleept');
    // klik na het slepen niet laten doorgaan naar een vak
    const blok = (k: Event) => {
      k.stopPropagation();
      k.preventDefault();
    };
    e.currentTarget?.addEventListener('click', blok, { capture: true, once: true });
    setTimeout(() => e.currentTarget?.removeEventListener('click', blok, { capture: true }), 0);
    const p = tl.current.tijd / DUUR;
    if (v.v > 0.5 || p < 0.6) {
      haptiek('tik');
      void dicht(Math.min(2.2, Math.max(1, v.v * 1.4)));
    } else void tl.current.speel(1, 1.4);
  }

  return (
    <div ref={laag} class="lade-laag" role="dialog" aria-modal="true" aria-label={`Lade ${props.nummer}, ${props.bereik}`}>
      <div ref={scrim} class="lade-scrim" />
      <div ref={gat} class="lade-gat" aria-hidden="true" />
      <div class="lade-scene" onPointerDown={neer} onPointerMove={beweeg} onPointerUp={los} onPointerCancel={los}>
        <header ref={kop} class="lade-kop">
          <button type="button" class="lade-terug" onClick={() => void dicht()} aria-label="Lade terugschuiven">
            <I als={ChevronUp} maat={22} />
          </button>
          <div class="lade-kop-tekst">
            <h1>Lade {props.nummer}</h1>
            <p>{props.sub}</p>
          </div>
          <button type="button" class="lade-indeling-knop" onClick={props.onIndeling} aria-label="Vakindeling bewerken">
            <I als={LayoutPanelTop} maat={20} />
          </button>
        </header>
        <div class="lade-plek">
          <div ref={obj} class="lade-obj">
            <div class="lade-wand wand-achter" aria-hidden="true" />
            <div class="lade-wand wand-links" aria-hidden="true" />
            <div class="lade-wand wand-rechts" aria-hidden="true" />
            <div ref={bodem} class="lade-bodem">
              {props.children}
            </div>
            <div class="lade-wand wand-voor" aria-hidden="true" />
            <div ref={front} class="lade-front-groot" aria-hidden="true">
              <span class="groot-label">
                <strong>{props.nummer}</strong>
                <span>{props.bereik}</span>
              </span>
              <span class="groot-greep" />
            </div>
          </div>
        </div>
        <footer ref={voet} class="lade-voet">
          {props.voet}
        </footer>
      </div>
    </div>
  );
}

/** Twee kolommen met vakken; zonder indeling lege, gestippelde vakken. */
export function LadeKolommen(props: { kolommen: [ComponentChildren[], ComponentChildren[]]; leeg?: boolean }) {
  return (
    <div class={`lade-kolommen ${props.leeg ? 'lade-kolommen-leeg' : ''}`}>
      {props.kolommen.map((k, i) => (
        <div key={i} class="lade-kolom" style={{ '--vakken': Math.max(1, k.length) } as CSSProperties}>
          {k}
        </div>
      ))}
    </div>
  );
}
