/** Beeldverwerking tijdens het filmen: beweging volgen, codes, doosjes en elastiekjes. Alles op het toestel. */
import type { RefObject } from 'preact';
import { useRef } from 'preact/hooks';
import { anderStuk, naarGrijs, schatVerschuiving, type GrijsBeeld } from '../../herkenning/beweging';
import { zoekDoosjes } from '../../herkenning/doosjes';
import { CODE_PX, FIJNER, gemiddeld, zoekElastiek } from '../../herkenning/elastiek';
import { Stilstand, type FilmStand } from '../../herkenning/stilstand';
import { uitsnede } from '../../herkenning/uitsnede';
import type { KolomVolger, LiveDoos } from '../../herkenning/volger';
import { parseCode, type Gs1Data } from '../../lib/gs1';
import type { Detectie } from '../../scan/scanner';
import { maakScherpBeeld } from '../../scan/scherpeFoto';
import type { LeesBeeld } from '../../scan/useCamera';

/** breedte van het kleine beeld voor beweging en randen */
const KLEIN = 160;
const BEWEGING_MS = 33;
/** zo vaak vergelijkt de app het beeld met dat van de laatste foto; twee keer anders is echt anders */
const VERGELIJK_MS = 300;
const VERGELIJK_KEER = 2;
/** alleen het middelste deel van het beeld hoort bij de kolom */
export const KOLOM_LINKS = 0.1;
export const KOLOM_RECHTS = 0.9;
/** hoogstens zoveel doosjes per beeld beoordelen, zodat het beeld vloeiend blijft */
const ELASTIEK_PER_BEELD = 4;
/** een oordeel op een scherpe foto telt zo zwaar als genoeg losse videobeelden om te beslissen */
const FOTO_GEWICHT = 3;
/** beeldhoogtes per seconde; sneller is het beeld te wazig om over een elastiekje te oordelen */
const SNEL_VOOR_ELASTIEK = 0.25;

export interface GelezenCode {
  data: Gs1Data;
  midden: { x: number; y: number };
  maat: number;
}

const canvas = () => document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;

export function useFilm(
  videoRef: RefObject<HTMLVideoElement | null>,
  volger: KolomVolger,
  opties: {
    /** alleen tijdens het filmen, niet bij het optillen */ fotos: boolean;
    magMee: (c: GelezenCode) => boolean;
    opNieuw: (d: LiveDoos[]) => void;
    opFoto?: (gelezen: number) => void;
  },
) {
  const st = useRef<{
    klein: CanvasRenderingContext2D;
    moment: CanvasRenderingContext2D;
    snede: CanvasRenderingContext2D;
    vorig?: GrijsBeeld;
    vorigNu: number;
    offset: { x: number; y: number };
    snelheid: number;
    beurt: number;
    stil: Stilstand;
    /** videobeeld bij de laatste foto */
    ref?: { beeld: GrijsBeeld; nu: number; anders: number };
    /** het vastgehouden beeld is een scherpe foto */
    foto: boolean;
    /** van pixels in het vastgehouden beeld naar pixels in de video */
    naarVideo: number;
  }>(undefined);
  st.current ??= {
    klein: canvas(),
    moment: canvas(),
    snede: canvas(),
    vorigNu: 0,
    offset: { x: 0, y: 0 },
    snelheid: 0,
    beurt: 0,
    stil: new Stilstand(),
    foto: false,
    naarVideo: 1,
  };
  const s = st.current;

  /** Elk animatieframe: hoe ver is de telefoon bewogen? */
  function volgBeweging(nu: number): void {
    const v = videoRef.current;
    if (!v?.videoWidth || nu - s.vorigNu < BEWEGING_MS) return;
    const h = Math.round((KLEIN * v.videoHeight) / v.videoWidth);
    if (s.klein.canvas.width !== KLEIN || s.klein.canvas.height !== h) {
      s.klein.canvas.width = KLEIN;
      s.klein.canvas.height = h;
      s.vorig = undefined;
    }
    s.klein.drawImage(v, 0, 0, KLEIN, h);
    const g = naarGrijs(s.klein.getImageData(0, 0, KLEIN, h).data, KLEIN, h);
    if (s.vorig) {
      const m = schatVerschuiving(s.vorig, g);
      const schaal = v.videoWidth / KLEIN;
      volger.beweeg(m.dx * schaal, m.dy * schaal);
      // beeldhoogtes per seconde
      const nuSnel = Math.hypot(m.dx, m.dy) / h / Math.max(0.016, (nu - s.vorigNu) / 1000);
      s.snelheid = s.snelheid * 0.8 + nuSnel * 0.2;
      s.stil.meet(s.snelheid, volger.offset, v.videoHeight, nu);
      const r = s.ref;
      if (r && nu - r.nu > VERGELIJK_MS) {
        r.nu = nu;
        r.anders = r.beeld.h === g.h && !anderStuk(r.beeld, g) ? 0 : r.anders + 1;
        if (r.anders >= VERGELIJK_KEER) s.stil.anderBeeld(nu);
      }
    }
    s.vorig = g;
    s.vorigNu = nu;
  }

  /**
   * Vlak voor het lezen: het beeld en de plek van de camera vasthouden, want lezen duurt even.
   * De codes moeten uit ditzelfde beeld komen: in een later beeld staan ze al ergens anders dan het elastiekje.
   * Is de telefoon stil, dan is het een scherpe foto; anders gewoon het videobeeld, zodat er onderweg ook al vinkjes komen.
   */
  async function legVast(): Promise<LeesBeeld | undefined> {
    const v = videoRef.current;
    if (!v?.videoWidth) return undefined;
    volgBeweging(performance.now());
    s.foto = false;
    s.naarVideo = 1;
    // liep het lezen van de vorige foto stuk, dan niet blijven wachten
    s.stil.mislukt();
    if (opties.fotos && s.vorig && s.stil.magFoto(performance.now(), twijfelInBeeld(v))) return legFotoVast(v, s.vorig);
    if (s.moment.canvas.width !== v.videoWidth || s.moment.canvas.height !== v.videoHeight) {
      s.moment.canvas.width = v.videoWidth;
      s.moment.canvas.height = v.videoHeight;
    }
    s.moment.drawImage(v, 0, 0);
    s.offset = { ...volger.offset };
    return { beeld: s.moment.canvas, grondig: false };
  }

  async function legFotoVast(v: HTMLVideoElement, vorig: GrijsBeeld): Promise<LeesBeeld | undefined> {
    const offset = { ...volger.offset };
    // een videobeeld, niet de foto: die heeft op sommige toestellen een andere uitsnede
    s.ref = { beeld: vorig, nu: performance.now(), anders: 0 };
    s.stil.begin();
    try {
      await maakScherpBeeld(v, s.moment);
    } catch (e) {
      s.stil.mislukt();
      throw e;
    }
    s.foto = true;
    s.naarVideo = v.videoWidth / s.moment.canvas.width;
    // een foto komt pas een moment later: hoe ver was de telefoon toen verschoven?
    s.snede.canvas.width = vorig.b;
    s.snede.canvas.height = vorig.h;
    s.snede.drawImage(s.moment.canvas, 0, 0, vorig.b, vorig.h);
    const m = schatVerschuiving(vorig, naarGrijs(s.snede.getImageData(0, 0, vorig.b, vorig.h).data, vorig.b, vorig.h));
    const schaal = v.videoWidth / vorig.b;
    s.offset = { x: offset.x - m.dx * schaal, y: offset.y - m.dy * schaal };
    return { beeld: s.moment.canvas, grondig: true };
  }

  function twijfelInBeeld(v: HTMLVideoElement): boolean {
    return volger.dozen.some((d) => {
      const x = d.plek.x - volger.offset.x,
        y = d.plek.y - volger.offset.y;
      return d.soort === 'code' && d.status === 'twijfel' && !d.handmatig && x > 0 && y > 0 && x < v.videoWidth && y < v.videoHeight;
    });
  }

  /** Gelezen codes van het vastgehouden beeld verwerken. */
  function verwerk(dets: Detectie[]): GelezenCode[] {
    const nu = performance.now();
    // alles hieronder in videopixels, ook als het beeld een grotere foto is
    const f = s.naarVideo;
    const b = s.moment.canvas.width * f,
      h = s.moment.canvas.height * f;
    const codes = leesCodes(dets).map((c) => ({ ...c, midden: { x: c.midden.x * f, y: c.midden.y * f }, maat: c.maat * f }));
    const inKolom = codes.filter((c) => c.midden.x > b * KOLOM_LINKS && c.midden.x < b * KOLOM_RECHTS && opties.magMee(c));
    const voor = { ...volger.offset };
    const nieuw = volger.codes(inKolom, s.offset, nu);
    // dezelfde correctie als de volger op zijn eigen plek toepaste
    const offset = { x: s.offset.x + volger.offset.x - voor.x, y: s.offset.y + volger.offset.y - voor.y };
    if (nieuw.length) opties.opNieuw(nieuw);

    const schaal = b / KLEIN;
    const kh = Math.round(h / schaal);
    s.snede.canvas.width = KLEIN;
    s.snede.canvas.height = kh;
    s.snede.drawImage(s.moment.canvas, 0, 0, KLEIN, kh);
    const grijs = naarGrijs(s.snede.getImageData(0, 0, KLEIN, kh).data, KLEIN, kh);
    const kaders = zoekDoosjes(grijs, KLEIN * KOLOM_LINKS, KLEIN * KOLOM_RECHTS);
    volger.rechthoeken(
      kaders.map((k) => ({ x: k.x * schaal, y: k.y * schaal, b: k.b * schaal, h: k.h * schaal })),
      offset,
      nu,
    );

    if (s.foto) {
      s.stil.klaar(offset, inKolom.length, nu);
      opties.opFoto?.(inKolom.length);
    } else if (s.snelheid > SNEL_VOOR_ELASTIEK) return codes;

    // elastiekjes: om de beurt een paar doosjes die nu in beeld zijn; op een foto allemaal
    const inBeeld = volger.dozen.filter((d) => d.soort === 'code' && d.laatst === nu && d.beeld && !d.handmatig && d.maat > 8);
    for (let i = 0; i < Math.min(s.foto ? Infinity : ELASTIEK_PER_BEELD, inBeeld.length); i++) {
      const d = inBeeld[(s.beurt + i) % inBeeld.length];
      // ook buren die net uit beeld zijn: hun elastiekje kan nog wel te zien zijn
      const midden = d.beeld!;
      const u = uitsnede(midden, d.maat, volger.buren(d.id), b, h);
      if (!u) continue;
      const k = CODE_PX / d.maat;
      const ub = Math.round((u.x1 - u.x0) * k) * FIJNER,
        uh = Math.round((u.y1 - u.y0) * k) * FIJNER;
      s.snede.canvas.width = ub;
      s.snede.canvas.height = uh;
      s.snede.imageSmoothingQuality = 'medium';
      s.snede.drawImage(s.moment.canvas, u.x0 / f, u.y0 / f, (u.x1 - u.x0) / f, (u.y1 - u.y0) / f, 0, 0, ub, uh);
      const code = { x: (midden.x - u.x0) * k, y: (midden.y - u.y0) * k };
      const score = zoekElastiek(gemiddeld({ b: ub, h: uh, rgba: s.snede.getImageData(0, 0, ub, uh).data }, FIJNER), code, u.grens);
      for (let n = 0; n < (s.foto ? FOTO_GEWICHT : 1); n++) volger.elastiek(d.id, score, u.compleet);
    }
    s.beurt += ELASTIEK_PER_BEELD;
    return codes;
  }

  return { volgBeweging, legVast, verwerk, stand: (): FilmStand => s.stil.stand, isFoto: () => s.foto };
}

export function leesCodes(dets: Detectie[]): GelezenCode[] {
  const uit: GelezenCode[] = [];
  for (const d of dets) {
    const r = parseCode(d.text);
    if (!r.ok) continue;
    const h = d.hoeken;
    uit.push({
      data: r.data,
      midden: { x: h.reduce((t, p) => t + p.x, 0) / h.length, y: h.reduce((t, p) => t + p.y, 0) / h.length },
      maat: Math.max(Math.hypot(h[1].x - h[0].x, h[1].y - h[0].y), Math.hypot(h[3].x - h[0].x, h[3].y - h[0].y)),
    });
  }
  return uit;
}
