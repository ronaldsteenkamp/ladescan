/**
 * De lade die echt uit de kast schuift: front en bak komen samen over hun eigen diepte naar voren, wat nog binnen is valt
 * weg achter de rand van de opening (.lade-masker), en pas daarna kantelt het beeld naar het bovenaanzicht. Sluiten is
 * precies dezelfde weg terug. De meetkunde staat in ladeGeometrie.ts, de gevoelswaarden in ladeWaarden.ts.
 *
 * De beweging wordt vooraf uitgerekend en draait als keyframes op de compositor; alleen tijdens het slepen zet JavaScript
 * de lade zelf neer, hoogstens één keer per frame.
 */
import type { ComponentChildren, CSSProperties } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { ChevronUp, LayoutPanelTop } from 'lucide-preact';
import { I } from '../ds';
import { haptiek, minderBeweging, naAnimaties, vang } from './beweging';
import { glij, klem, lijn, metRek, sluitNaLoslaten, vloeiend, type Verloop } from './ladeFysica';
import { camera, cameraTransform, FRONT_DIKTE, maskerBoven, projecteer, WAND, type Plaats } from './ladeGeometrie';
import { LADE } from './ladeWaarden';

/** ms tussen twee keyframes; daartussen rekent de compositor zelf */
const STAP = 12;

interface Stijl {
  transform?: string;
  opacity?: number;
}
/** Eén bewegend element met zijn stijl bij voortgang p (0 = in de kast, 1 = open) en y px omlaag gesleept */
interface Laag {
  el: HTMLElement;
  stijl: (p: number, y: number) => Stijl;
}
interface Loop {
  doel: 0 | 1;
  p: Verloop;
  y: Verloop;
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
  const slag = useRef<HTMLDivElement>(null);
  const randSchaduw = useRef<HTMLDivElement>(null);
  const masker = useRef<HTMLDivElement>(null);
  const tegen = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const kop = useRef<HTMLElement>(null);
  const voet = useRef<HTMLElement>(null);
  const bodem = useRef<HTMLDivElement>(null);

  const eigenschappen = useRef(props);
  eigenschappen.current = props;
  const meting = useRef<Plaats | undefined>(undefined);
  const lagen = useRef<Laag[]>([]);
  const loop = useRef<Loop | undefined>(undefined);
  /** stand als er geen animatie loopt (in rust of onder de vinger) */
  const stand = useRef({ p: 0, y: 0 });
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
    const boven = onder - hoogte;
    const m: Plaats = {
      midden: r.left + r.width / 2,
      onder: r.bottom,
      breedte: r.width,
      hoogte: r.height,
      frontMidden: midden,
      frontBoven: boven,
      frontBreedte: breedte,
      frontHoogte: hoogte,
      schermHoogte: innerHeight,
    };
    meting.current = m;
    // het front hangt met zijn bovenrand op de rand van de bak en is op ware grootte even hoog als in de kast
    const hoog = (hoogte * r.width) / breedte;
    front.current!.style.height = `${hoog}px`;
    front.current!.style.transform = `rotateX(-90deg) translate3d(0, ${hoog - WAND}px, ${FRONT_DIKTE}px)`;
    zetKopie(front.current!, el, fb, fh, r.width / fb, hoog / fh);
    const opFront = { left: `${midden - breedte / 2}px`, top: `${boven}px`, width: `${breedte}px` };
    Object.assign(gat.current!.style, opFront, { height: `${hoogte}px` });
    Object.assign(slag.current!.style, opFront, { height: `${hoogte}px` });
    Object.assign(randSchaduw.current!.style, opFront);
    const cam = (p: number) => camera(p, m);
    /** waar het front nu staat ten opzichte van zijn plek in de kast */
    const frontNu = (p: number) => {
      const c = cam(p);
      const b = projecteer(c, 0, FRONT_DIKTE, WAND);
      return { c, dx: m.midden + b.x - midden, dy: m.onder + b.y - boven, f: (b.f * c.schaal * r.width) / breedte };
    };
    /** kop en voet: pas aan het eind, en weg zodra je de lade wegtrekt */
    const rand = (p: number, y: number): Stijl => {
      const o = vloeiend(cam(p).k, 0.6, 0.97) * (1 - klem(y / 90));
      return { opacity: o, transform: `translateY(${((1 - o) * 10).toFixed(2)}px)` };
    };
    lagen.current = [
      { el: o, stijl: (p, y) => ({ transform: cameraTransform(cam(p), y) }) },
      // masker en inhoud schuiven precies tegen elkaar in: de rand beweegt, de lade niet
      { el: masker.current!, stijl: (p) => ({ transform: `translateY(${maskerBoven(cam(p), m).toFixed(3)}px)` }) },
      { el: tegen.current!, stijl: (p) => ({ transform: `translateY(${(-maskerBoven(cam(p), m)).toFixed(3)}px)` }) },
      { el: schaduw.current!, stijl: (p) => ({ opacity: vloeiend(cam(p).k, 0.35, 1) }) },
      {
        // schaduw op de kast: van de opening tot onder het front, dus langer naarmate de lade verder uitsteekt
        el: slag.current!,
        stijl: (p) => {
          const { c, dx, dy, f } = frontNu(p);
          const lang = (dy + f * hoogte - 14 * c.u) / hoogte;
          return {
            opacity: klem(c.u * 1.6) * (1 - vloeiend(c.k, 0, 0.3)),
            transform: `translate(${dx.toFixed(2)}px, ${(10 * c.u).toFixed(2)}px) scale(${f.toFixed(4)}, ${lang.toFixed(4)})`,
          };
        },
      },
      {
        // binnenin is het donker, en de rand van de kast werpt schaduw op wat net naar buiten komt. Nooit langer dan het
        // stuk bak dat je ziet, dus nooit op het front.
        el: randSchaduw.current!,
        stijl: (p) => {
          const { c, dy } = frontNu(p);
          return { opacity: 1 - vloeiend(c.u, 0.75, 1), transform: `scaleY(${klem(dy / 34).toFixed(4)})` };
        },
      },
      { el: gat.current!, stijl: (p) => ({ opacity: klem(cam(p).u / 0.02) * (1 - vloeiend(cam(p).k, 0.1, 0.45)) }) },
      {
        el: scrim.current!,
        stijl: (p, y) => {
          const { u, k } = cam(p);
          return {
            opacity: (LADE.dimUittrekken * u + (1 - LADE.dimUittrekken) * vloeiend(k, 0.05, 0.75)) * (1 - 0.6 * klem(y / m.hoogte)),
          };
        },
      },
      { el: kop.current!, stijl: rand },
      { el: voet.current!, stijl: rand },
    ];
  }

  /** Waar is de lade nu, en hoe snel gaat hij? Uit de formule, zonder de layout te lezen. */
  function nu() {
    const l = loop.current;
    if (!l) return { ...stand.current, vp: 0, vy: 0 };
    const t = Number(l.anims[0]?.currentTime ?? 0);
    return { p: l.p.pos(t), y: l.y.pos(t), vp: l.p.snelheid(t), vy: l.y.snelheid(t) };
  }

  /** De lade stilzetten op (p, y): de stijl staat op de elementen, er loopt geen animatie. */
  function zet(p: number, y: number): void {
    stand.current = { p, y };
    for (const { el, stijl } of lagen.current) {
      const s = stijl(p, y);
      if (s.transform !== undefined) el.style.transform = s.transform;
      if (s.opacity !== undefined) el.style.opacity = String(s.opacity);
    }
    const oud = loop.current;
    loop.current = undefined;
    oud?.anims.forEach((a) => a.cancel());
  }

  /** Open en in rust: dat is de gewone CSS, zonder animaties, inline stijlen of will-change. */
  function rustOpen(): void {
    zet(1, 0);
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
      const vol = doel ? LADE.duurOpen : LADE.duurDicht;
      // een kort stukje terug duurt korter, maar nooit zo kort dat het een sprong wordt
      const T = vol * klem(Math.sqrt(Math.abs(doel - van.p)), 0.45, 1);
      const rukje = ((doel ? 1 : -1) * LADE.rukje * 1000) / vol;
      const vp = los !== undefined ? (doel ? 0 : Math.min(rukje, -klem((los * 1000) / m.hoogte, 0, 5))) : uitRust ? rukje : van.vp;
      p = glij(van.p, doel, vp, T);
      // het wegslepen is verdwenen voordat de lade de kast in gaat
      y = van.y || van.vy ? glij(van.y, 0, los === undefined ? van.vy : klem(los, -4, 4) * 1000, T * 0.5) : lijn(0, 0, 0);
    } else {
      p = lijn(van.p, doel, LADE.crossfade);
      y = lijn(0, 0, 0);
    }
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
        beelden.push({ ...stijl(p.pos(t), y.pos(t)) });
      }
      beelden.push({ ...stijl(doel, 0) });
      return el.animate(beelden, { duration: duur, fill: 'both', easing: 'linear' });
    });
    const deze: Loop = { doel, p, y, anims };
    loop.current = deze;
    oud?.anims.forEach((a) => a.cancel());
    if (!doel) {
      let t = 0;
      while (t < duur && p.pos(t) > LADE.kastVanaf) t += STAP;
      setTimeout(() => loop.current === deze && l.classList.add('lade-terug-in-kast'), t);
    }
    await naAnimaties(anims, duur);
    if (loop.current !== deze) return; // onderweg omgekeerd, vastgepakt of weggehaald
    haptiek('tik');
    if (doel) {
      rustOpen();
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
      // dicht aan het gaan: vegen trekt hem niet weer uit de kast. Nog aan het opengaan: omlaag vegen keert hem om. Pas een
      // lade die uit de kast is, volgt de vinger; anders zou hij los van zijn opening komen te hangen.
      const l = loop.current;
      if (l && (!l.doel || nu().p < LADE.tikKeertOmTot)) {
        veeg.current = undefined;
        negeerKlik.current = true;
        if (l.doel && dy > 0) void speel(0);
        return;
      }
      vang(e.currentTarget, e.pointerId);
      const { p, y } = nu();
      laag.current!.classList.add('lade-beweegt', 'lade-sleept');
      laag.current!.classList.remove('lade-open');
      zet(p, y); // vastpakken waar de lade nu is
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
      if (veeg.current?.actief) zet(stand.current.p, stand.current.y);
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
      onPointerDown={neer}
      onPointerMove={beweeg}
      onPointerUp={los}
      onPointerCancel={los}
    >
      <div ref={scrim} class="lade-scrim" />
      <div ref={gat} class="lade-gat" aria-hidden="true" />
      <div ref={slag} class="lade-slagschaduw" aria-hidden="true" />
      <div ref={masker} class="lade-masker">
        <div ref={tegen} class="lade-tegen">
          <div class="lade-scene">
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
      </div>
      <div ref={randSchaduw} class="lade-randschaduw" aria-hidden="true" />
    </div>
  );
}

/** Kopie van het ladefront uit de kast, zodat begin en eind van de beweging precies op de kast passen. */
function zetKopie(doel: HTMLElement, bron: HTMLElement, breedte: number, hoogte: number, sx: number, sy: number): void {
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
function frontOnder(e: MouseEvent, eigen: string): string | undefined {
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
