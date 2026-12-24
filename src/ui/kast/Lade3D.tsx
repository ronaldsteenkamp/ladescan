/**
 * De lade als 3D-object: bodem met verzonken vakken, vier binnenwanden en het front uit de kast.
 * Schuift uit de kast naar de kijker, kantelt naar een bovenaanzicht, en terug.
 *
 * De beweging is een veer (ladeFysica.ts, waarden in ladeWaarden.ts) die vooraf wordt uitgerekend en als keyframes op de
 * compositor draait: tijdens het schuiven doet JavaScript niets. Omkeren kan altijd: plek en snelheid volgen uit de
 * formule. Alleen tijdens het slepen zet JavaScript de lade zelf neer, hoogstens één keer per frame.
 */
import type { ComponentChildren, CSSProperties } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { ChevronUp, LayoutPanelTop } from 'lucide-preact';
import { I } from '../ds';
import { haptiek, minderBeweging, naAnimaties, vang } from './beweging';
import { klem, ladeTransform, lijn, meng, metRek, sluitNaLoslaten, veer, vloeiend, type Meting, type Verloop } from './ladeFysica';
import { LADE } from './ladeWaarden';

/** ms tussen twee keyframes; daartussen rekent de compositor zelf */
const STAP = 12;

interface Stijl {
  transform?: string;
  opacity?: number;
}
/** Eén bewegend element met zijn stijl bij voortgang p (0 = in de kast, 1 = open), y px omlaag gesleept, op pad s */
interface Laag {
  el: HTMLElement;
  stijl: (p: number, y: number, s: number) => Stijl;
}
interface Loop {
  doel: 0 | 1;
  p: Verloop;
  y: Verloop;
  /** pad op tijdstip t: 0 = openen, 1 = sluiten (zie ladeTransform) */
  s: (t: number) => number;
  anims: Animation[];
}
interface Veeg {
  id: number;
  x0: number;
  y0: number;
  /** sleepafstand van de lade toen je hem vastpakte */
  begin: number;
  actief: boolean;
  /** laatste punten, voor de snelheid bij het loslaten */
  spoor: { y: number; t: number }[];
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
  /**
   * 'wacht': onzichtbaar klaarzetten (vinger op het front); 'open': uitschuiven; 'direct': meteen open;
   * 'dicht-start': open tonen en meteen terugschuiven
   */
  start: 'wacht' | 'open' | 'direct' | 'dicht-start';
  /** zet op true om de lade terug te schuiven (bijv. na Terug in de browser) */
  sluiten: boolean;
  /** `volgende`: id van een andere lade die tijdens het terugschuiven is aangetikt */
  onGesloten: (volgende?: string) => void;
  /** tijdens het terugschuiven omgekeerd: de lade gaat weer open */
  onHeropen: () => void;
  onIndeling: () => void;
}

export function Lade3D(props: Lade3DProps) {
  const laag = useRef<HTMLDivElement>(null);
  const obj = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const schaduw = useRef<HTMLDivElement>(null);
  const gat = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const kop = useRef<HTMLElement>(null);
  const voet = useRef<HTMLElement>(null);
  const bodem = useRef<HTMLDivElement>(null);

  const eigenschappen = useRef(props);
  eigenschappen.current = props;
  const meting = useRef<Meting | undefined>(undefined);
  const lagen = useRef<Laag[]>([]);
  const loop = useRef<Loop | undefined>(undefined);
  /** stand als er geen animatie loopt (in rust of onder de vinger) */
  const stand = useRef({ p: 0, y: 0, s: 0 });
  const volgende = useRef<string | undefined>(undefined);

  const kastFront = () => document.querySelector<HTMLElement>(`[data-lade="${CSS.escape(props.ladeId)}"]`);

  /** Eén keer meten, vóór de beweging. Geen front in de kast, of minder beweging: crossfade. */
  function meet(): void {
    const l = laag.current!;
    const o = obj.current!;
    const el = kastFront();
    const plat = minderBeweging() || !el;
    l.classList.toggle('lade-plat', plat);
    if (plat) {
      meting.current = undefined;
      lagen.current = [{ el: l, stijl: (p) => ({ opacity: klem(p) }) }];
      return;
    }
    // eerst alles lezen, dan pas schrijven
    const f = el.getBoundingClientRect();
    const r = o.getBoundingClientRect();
    const [fb, fh] = [el.offsetWidth, el.offsetHeight];
    const ingedrukt = new DOMMatrixReadOnly(getComputedStyle(el).transform).a || 1;
    const breedte = f.width / ingedrukt;
    const hoogte = f.height / ingedrukt;
    const [midden, onder] = [f.left + f.width / 2, f.top + f.height / 2 + hoogte / 2];
    const m: Meting = {
      dx: midden - (r.left + r.width / 2),
      dy: onder - r.bottom,
      schaal: breedte / r.width,
      hoogte: r.height,
    };
    meting.current = m;
    // front zo hoog dat het onder de beginhoek precies het ladefront in de kast bedekt (en nooit voorbij het perspectief)
    const frontHoogte = Math.min(420, hoogte / (m.schaal * Math.sin((LADE.hoekInKast * Math.PI) / 180)));
    front.current!.style.height = `${frontHoogte}px`;
    zetKopie(front.current!, el, fb, fh, r.width / fb, frontHoogte / fh);
    Object.assign(gat.current!.style, {
      left: `${midden - breedte / 2}px`,
      top: `${onder - hoogte}px`,
      width: `${breedte}px`,
      height: `${hoogte}px`,
    });
    /** kop en voet: pas aan het eind, en weg zodra je de lade wegtrekt */
    const rand = (p: number, y: number): Stijl => {
      const o = vloeiend(p, 0.7, 0.98) * (1 - klem(y / 90));
      return { opacity: o, transform: `translateY(${((1 - o) * 10).toFixed(2)}px)` };
    };
    lagen.current = [
      { el: o, stijl: (p, y, s) => ({ transform: ladeTransform(Math.max(0, p), y, m, s) }) },
      // sluiten: het front staat er helemaal zodra de lade plat ligt
      {
        el: front.current!,
        stijl: (p, _y, s) => ({ opacity: 1 - vloeiend(p, meng(0.28, LADE.platBij, s), meng(0.58, LADE.platBij + 0.25, s)) }),
      },
      {
        el: schaduw.current!,
        stijl: (p) => ({ opacity: klem(p), transform: `translate3d(0, ${((1 - klem(p)) * -24).toFixed(2)}px, -1px)` }),
      },
      { el: gat.current!, stijl: (p) => ({ opacity: klem(p / 0.06) }) },
      { el: scrim.current!, stijl: (p, y) => ({ opacity: vloeiend(p, 0, 0.6) * (1 - 0.6 * klem(y / m.hoogte)) }) },
      { el: kop.current!, stijl: rand },
      { el: voet.current!, stijl: rand },
    ];
  }

  /** Waar is de lade nu, en hoe snel gaat hij? Uit de formule, zonder de layout te lezen. */
  function nu() {
    const l = loop.current;
    if (!l) return { ...stand.current, vp: 0, vy: 0 };
    const t = Number(l.anims[0]?.currentTime ?? 0);
    return { p: l.p.pos(t), y: l.y.pos(t), s: l.s(t), vp: l.p.snelheid(t), vy: l.y.snelheid(t) };
  }

  /** De lade stilzetten op (p, y): de stijl staat op de elementen, er loopt geen animatie. */
  function zet(p: number, y: number, pad: number): void {
    stand.current = { p, y, s: pad };
    for (const { el, stijl } of lagen.current) {
      const s = stijl(p, y, pad);
      if (s.transform !== undefined) el.style.transform = s.transform;
      if (s.opacity !== undefined) el.style.opacity = String(s.opacity);
    }
    const oud = loop.current;
    loop.current = undefined;
    oud?.anims.forEach((a) => a.cancel());
  }

  /** Open en in rust: dat is de gewone CSS, zonder animaties, inline stijlen of will-change. */
  function rustOpen(): void {
    zet(1, 0, 0);
    for (const { el } of lagen.current) el.style.transform = el.style.opacity = '';
    laag.current!.classList.remove('lade-beweegt');
    laag.current!.classList.add('lade-open');
    if (meting.current) kastFront()?.classList.add('lade-is-uit');
  }

  /** Vanaf de huidige plek en snelheid naar open (1) of dicht (0). `los`: snelheid van de vinger bij het loslaten (px/ms). */
  async function speel(doel: 0 | 1, los?: number): Promise<void> {
    const l = laag.current!;
    const van = nu();
    const uitRust = !loop.current && los === undefined;
    l.classList.remove('lade-wacht');
    if (uitRust) meet(); // in rust staat de lade ongetransformeerd, dus is dit een schone meting
    const m = meting.current;
    let p: Verloop;
    let y: Verloop;
    if (m) {
      const w = doel ? LADE.veerOpen : LADE.veerDicht;
      const vp = los === undefined ? van.vp : doel ? 0 : -klem((los * 1000) / m.hoogte, 0, 5);
      p = veer(van.p, doel, vp, w, 0.0008);
      y = veer(van.y, 0, los === undefined ? van.vy : klem(los, -4, 4) * 1000, w, 0.3);
    } else {
      p = lijn(van.p, doel, LADE.crossfade);
      y = lijn(0, 0, 0);
    }
    // helemaal open zijn beide paden gelijk; onderweg omgekeerd loopt het ene in het andere over
    const pad = doel ? 0 : 1;
    const s = (t: number) => (uitRust || van.p === 1 ? pad : meng(van.s, pad, vloeiend(t, 0, LADE.padWissel)));
    const duur = Math.max(p.duur, y.duur, 1);
    const n = Math.max(1, Math.ceil(duur / STAP));
    const oud = loop.current;
    l.classList.add('lade-beweegt');
    l.classList.remove('lade-open', 'lade-terug-in-kast');
    if (m) kastFront()?.classList.add('lade-is-uit');
    const anims = lagen.current.map(({ el, stijl }) => {
      const beelden: Keyframe[] = [];
      for (let i = 0; i < n; i++) {
        const t = (i / n) * duur;
        beelden.push({ ...stijl(p.pos(t), y.pos(t), s(t)) });
      }
      beelden.push({ ...stijl(doel, 0, pad) });
      return el.animate(beelden, { duration: duur, fill: 'both', easing: 'linear' });
    });
    const deze: Loop = { doel, p, y, s, anims };
    loop.current = deze;
    oud?.anims.forEach((a) => a.cancel());
    if (!doel) {
      let t = 0;
      while (t < duur && p.pos(t) > LADE.kastVanaf) t += STAP;
      setTimeout(() => loop.current === deze && l.classList.add('lade-terug-in-kast'), t);
    }
    const tellingen = doel && uitRust && m ? toonTellingen() : [];
    await naAnimaties(anims, duur);
    if (loop.current !== deze) return; // onderweg omgekeerd, vastgepakt of weggehaald
    haptiek('tik');
    if (doel) {
      // pas opruimen als ook de getallen er staan; tot dan staat de lade stil op zijn laatste keyframe
      if (tellingen.length) await naAnimaties(tellingen, LADE.tellingStart + LADE.tellingSpreiding + LADE.tellingDuur);
      if (loop.current === deze) rustOpen();
      return;
    }
    gesloten();
  }

  function gesloten(): void {
    kastFront()?.classList.remove('lade-is-uit');
    eigenschappen.current.onGesloten(volgende.current);
  }

  /** De lade oogt dicht maar loopt nog uit, en de vinger gaat al naar de kast: meteen klaar, anders blijft hij achter bij de kast. */
  function rondAf(): void {
    const l = laag.current;
    if (!l?.classList.contains('lade-terug-in-kast') || loop.current?.doel !== 0) return;
    l.style.display = 'none';
    const oud = loop.current;
    loop.current = undefined;
    oud.anims.forEach((a) => a.cancel());
    gesloten();
  }
  useLayoutEffect(() => {
    addEventListener('pointerdown', rondAf, true);
    addEventListener('scroll', rondAf, true);
    return () => {
      removeEventListener('pointerdown', rondAf, true);
      removeEventListener('scroll', rondAf, true);
    };
  }, []);

  /** De getallen per vak komen zacht na elkaar op. Staat los van de hoofdbeweging en loopt bij omkeren gewoon door. */
  function toonTellingen(): Animation[] {
    const t = [...bodem.current!.querySelectorAll<HTMLElement>('.vak-telling')];
    const stap = Math.min(LADE.tellingStap, LADE.tellingSpreiding / Math.max(1, t.length - 1));
    return t.map((el, i) =>
      el.animate(
        [
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: LADE.tellingDuur,
          delay: LADE.tellingStart + i * stap,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        },
      ),
    );
  }

  function heropen(): void {
    volgende.current = undefined;
    void speel(1);
    eigenschappen.current.onHeropen();
  }

  useLayoutEffect(() => {
    // de blokjes horen bij de lade: ze vullen alleen aan als er later een telling bij komt
    bodem.current!.getAnimations({ subtree: true }).forEach((a) => a.finish());
    return () => {
      const l = loop.current;
      loop.current = undefined;
      l?.anims.forEach((a) => a.cancel());
      kastFront()?.classList.remove('lade-is-uit');
    };
  }, []);

  useLayoutEffect(() => {
    if (props.start === 'wacht') laag.current!.classList.add('lade-beweegt', 'lade-wacht');
    else if (props.start === 'open') void speel(1);
    else {
      meet();
      rustOpen();
      if (props.start === 'direct') return;
      const f = requestAnimationFrame(() => void speel(0));
      return () => cancelAnimationFrame(f);
    }
  }, [props.start]);

  useLayoutEffect(() => {
    if (props.sluiten && loop.current?.doel !== 0) void speel(0);
  }, [props.sluiten]);

  /* ---- tikken tijdens de beweging: omkeren ---- */
  const negeerKlik = useRef(false);
  function klik(e: MouseEvent) {
    const stop = () => {
      e.stopPropagation();
      e.preventDefault();
    };
    if (negeerKlik.current && e.detail > 0) {
      negeerKlik.current = false;
      return stop();
    }
    const l = loop.current;
    if (!l) return;
    const { p } = nu();
    if (l.doel) {
      if (p >= LADE.tikKeertOmTot) return; // zo goed als open: de tik is voor het vak of de knop
      stop();
      void speel(0);
      return;
    }
    stop();
    // twee keer op "terugschuiven" blijft terugschuiven
    if ((e.target as Element).closest('.lade-terug')) return;
    const ander = p < 0.5 ? frontOnder(e, props.ladeId) : undefined;
    if (ander) volgende.current = ander;
    else heropen();
  }

  /* ---- slepen: de lade volgt de vinger ---- */
  const veeg = useRef<Veeg | undefined>(undefined);
  const teken = useRef(0);
  /** scrollbare vakken: alleen slepen als de lijst bovenaan staat en je omlaag veegt */
  function magSlepen(doel: EventTarget | null, dy: number): boolean {
    const k = (doel as Element | null)?.closest('.lade-kolommen');
    if (!k || loop.current || k.scrollHeight <= k.clientHeight + 1) return true;
    return dy > 0 && k.scrollTop <= 0;
  }
  function neer(e: PointerEvent) {
    negeerKlik.current = false;
    if (!meting.current || veeg.current || e.button !== 0) return;
    veeg.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, begin: 0, actief: false, spoor: [{ y: e.clientY, t: e.timeStamp }] };
  }
  function beweeg(e: PointerEvent) {
    const v = veeg.current;
    const m = meting.current;
    if (!v || !m || v.id !== e.pointerId) return;
    if (!v.actief) {
      const dy = e.clientY - v.y0;
      if (Math.abs(dy) < LADE.sleepVanaf || Math.abs(dy) < Math.abs(e.clientX - v.x0) || !magSlepen(e.target, dy)) return;
      if (loop.current?.doel === 0) {
        // de lade gaat dicht: vegen trekt hem niet weer uit de kast
        veeg.current = undefined;
        negeerKlik.current = true;
        return;
      }
      vang(e.currentTarget, e.pointerId);
      const { p, y, s } = nu();
      laag.current!.classList.add('lade-beweegt', 'lade-sleept');
      laag.current!.classList.remove('lade-open');
      zet(p, y, s); // vastpakken waar de lade nu is
      volgende.current = undefined;
      v.actief = true;
      v.y0 = e.clientY;
      v.begin = y;
    }
    v.spoor.push({ y: e.clientY, t: e.timeStamp });
    while (v.spoor.length > 2 && e.timeStamp - v.spoor[0].t > 80) v.spoor.shift();
    stand.current.y = metRek(v.begin + e.clientY - v.y0, m.hoogte * 0.8);
    teken.current ||= requestAnimationFrame(() => {
      teken.current = 0;
      if (veeg.current?.actief) zet(stand.current.p, stand.current.y, stand.current.s);
    });
  }
  function los(e: PointerEvent) {
    const v = veeg.current;
    if (!v || v.id !== e.pointerId) return;
    veeg.current = undefined;
    cancelAnimationFrame(teken.current);
    teken.current = 0;
    if (!v.actief) return;
    laag.current!.classList.remove('lade-sleept');
    negeerKlik.current = true; // de klik na het slepen is niet voor een vak
    const [a, b] = [v.spoor[0], v.spoor[v.spoor.length - 1]];
    // even stilgehouden vóór het loslaten: geen snelheid
    const snelheid = b.t > a.t && e.timeStamp - b.t < 80 ? (b.y - a.y) / (b.t - a.t) : 0;
    const dicht = sluitNaLoslaten(stand.current.y, snelheid, stand.current.p, meting.current!.hoogte);
    if (!dicht && eigenschappen.current.sluiten) eigenschappen.current.onHeropen();
    void speel(dicht ? 0 : 1, snelheid);
  }
  useLayoutEffect(() => {
    // zonder preventDefault op de eerste touchmove neemt de browser het gebaar over om te scrollen
    const l = laag.current!;
    let y0 = 0;
    const start = (e: TouchEvent) => (y0 = e.touches[0].clientY);
    const move = (e: TouchEvent) => {
      if (!e.cancelable || e.touches.length > 1 || !meting.current) return;
      if (veeg.current?.actief || magSlepen(e.target, e.touches[0].clientY - y0)) e.preventDefault();
    };
    l.addEventListener('touchstart', start, { passive: true });
    l.addEventListener('touchmove', move, { passive: false });
    return () => {
      l.removeEventListener('touchstart', start);
      l.removeEventListener('touchmove', move);
      cancelAnimationFrame(teken.current);
    };
  }, []);

  return (
    <div
      ref={laag}
      class="lade-laag"
      role="dialog"
      aria-modal="true"
      aria-label={`Lade ${props.nummer}, ${props.bereik}`}
      onClickCapture={klik}
    >
      <div ref={scrim} class="lade-scrim" />
      <div ref={gat} class="lade-gat" aria-hidden="true" />
      <div class="lade-scene" onPointerDown={neer} onPointerMove={beweeg} onPointerUp={los} onPointerCancel={los}>
        <header ref={kop} class="lade-kop">
          <button type="button" class="lade-terug" onClick={() => void speel(0)} aria-label="Lade terugschuiven">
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
            <div ref={schaduw} class="lade-schaduw" aria-hidden="true" />
            <div class="lade-wand wand-achter" aria-hidden="true" />
            <div class="lade-wand wand-links" aria-hidden="true" />
            <div class="lade-wand wand-rechts" aria-hidden="true" />
            <div ref={bodem} class="lade-bodem">
              {props.children}
            </div>
            <div class="lade-wand wand-voor" aria-hidden="true" />
            {/* hierin komt een kopie van het front uit de kast (zetKopie) */}
            <div ref={front} class="lade-front-groot" aria-hidden="true" />
          </div>
        </div>
        <footer ref={voet} class="lade-voet">
          {props.voet}
        </footer>
      </div>
    </div>
  );
}

/** Kopie van het ladefront uit de kast, zodat begin en eind van de beweging precies op de kast passen. */
export function zetKopie(doel: HTMLElement, bron: HTMLElement, breedte: number, hoogte: number, sx: number, sy: number): void {
  const k = document.createElement('div');
  k.className = [...bron.classList].filter((c) => !['front-golf', 'front-gloei', 'lade-is-uit'].includes(c)).join(' ');
  k.append(...[...bron.childNodes].map((n) => n.cloneNode(true)));
  // kast met foto: het front is een doorzichtig kader, dus het stukje foto eronder gaat mee
  const foto = bron.parentElement?.querySelector<HTMLImageElement>(':scope > img');
  if (foto) {
    const stuk = foto.cloneNode() as HTMLImageElement;
    stuk.className = 'front-fotostuk';
    stuk.decoding = 'sync';
    Object.assign(stuk.style, {
      left: `${-bron.offsetLeft - bron.clientLeft}px`,
      top: `${-bron.offsetTop - bron.clientTop}px`,
      width: `${foto.offsetWidth}px`,
      height: `${foto.offsetHeight}px`,
    });
    k.prepend(stuk);
  }
  Object.assign(k.style, { width: `${breedte}px`, height: `${hoogte}px`, transform: `scale(${sx}, ${sy})` });
  doel.replaceChildren(k);
}

/** Id van een ander ladefront onder de vinger, achter de lade die terugschuift. */
export function frontOnder(e: MouseEvent, eigen: string): string | undefined {
  for (const el of document.elementsFromPoint(e.clientX, e.clientY)) {
    const id = el.closest<HTMLElement>('[data-lade]')?.dataset.lade;
    if (id && id !== eigen) return id;
  }
  return undefined;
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
