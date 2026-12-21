/** Beeldverwerking tijdens het filmen: beweging volgen, codes, doosjes en elastiekjes. Alles op het toestel. */
import type { RefObject } from 'preact';
import { useRef } from 'preact/hooks';
import { naarGrijs, schatVerschuiving, type GrijsBeeld } from '../../herkenning/beweging';
import { zoekDoosjes } from '../../herkenning/doosjes';
import { CODE_PX, zoekElastiek } from '../../herkenning/elastiek';
import type { KolomVolger, LiveDoos } from '../../herkenning/volger';
import { parseCode, type Gs1Data } from '../../lib/gs1';
import type { Detectie } from '../../scan/scanner';

/** breedte van het kleine beeld voor beweging en randen */
const KLEIN = 160;
const BEWEGING_MS = 33;
/** alleen het middelste deel van het beeld hoort bij de kolom */
export const KOLOM_LINKS = 0.1;
export const KOLOM_RECHTS = 0.9;
/** zoveel codebreedtes rond de code zoekt de app naar een elastiekje */
const VENSTER = 4;
/** hoogstens zoveel doosjes per beeld beoordelen, zodat het beeld vloeiend blijft */
const ELASTIEK_PER_BEELD = 4;

export interface GelezenCode {
  data: Gs1Data;
  midden: { x: number; y: number };
  maat: number;
}

const canvas = () => document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;

export function useFilm(
  videoRef: RefObject<HTMLVideoElement | null>,
  volger: KolomVolger,
  opties: { magMee: (c: GelezenCode) => boolean; opNieuw: (d: LiveDoos[]) => void },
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
  }>(undefined);
  st.current ??= { klein: canvas(), moment: canvas(), snede: canvas(), vorigNu: 0, offset: { x: 0, y: 0 }, snelheid: 0, beurt: 0 };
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
    }
    s.vorig = g;
    s.vorigNu = nu;
  }

  /**
   * Vlak voor het lezen: het beeld en de plek van de camera vasthouden, want lezen duurt even.
   * De codes moeten uit ditzelfde beeld komen: in een later beeld staan ze al ergens anders dan het elastiekje.
   */
  function legVast(): HTMLCanvasElement | undefined {
    const v = videoRef.current;
    if (!v?.videoWidth) return undefined;
    volgBeweging(performance.now());
    if (s.moment.canvas.width !== v.videoWidth || s.moment.canvas.height !== v.videoHeight) {
      s.moment.canvas.width = v.videoWidth;
      s.moment.canvas.height = v.videoHeight;
    }
    s.moment.drawImage(v, 0, 0);
    s.offset = { ...volger.offset };
    return s.moment.canvas;
  }

  /** Gelezen codes van het vastgehouden beeld verwerken. */
  function verwerk(dets: Detectie[]): GelezenCode[] {
    const nu = performance.now();
    const b = s.moment.canvas.width,
      h = s.moment.canvas.height;
    const codes = leesCodes(dets);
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

    // elastiekjes: om de beurt een paar doosjes die nu in beeld zijn
    const inBeeld = volger.dozen.filter((d) => d.soort === 'code' && d.laatst === nu && !d.handmatig && d.maat > 8);
    for (let i = 0; i < Math.min(ELASTIEK_PER_BEELD, inBeeld.length); i++) {
      const d = inBeeld[(s.beurt + i) % inBeeld.length];
      // ook buren die net uit beeld zijn: hun elastiekje kan nog wel te zien zijn
      const u = uitsnede(d, volger.buren(d.id), offset, b, h);
      if (!u) continue;
      const k = CODE_PX / d.maat;
      const ub = Math.round((u.x1 - u.x0) * k),
        uh = Math.round((u.y1 - u.y0) * k);
      s.snede.canvas.width = ub;
      s.snede.canvas.height = uh;
      s.snede.imageSmoothingQuality = 'medium';
      s.snede.drawImage(s.moment.canvas, u.x0, u.y0, u.x1 - u.x0, u.y1 - u.y0, 0, 0, ub, uh);
      const code = { x: (d.plek.x - offset.x - u.x0) * k, y: (d.plek.y - offset.y - u.y0) * k };
      volger.elastiek(d.id, zoekElastiek({ b: ub, h: uh, rgba: s.snede.getImageData(0, 0, ub, uh).data }, code));
    }
    s.beurt += ELASTIEK_PER_BEELD;
    return codes;
  }

  return { volgBeweging, legVast, verwerk, teSnel: () => s.snelheid > 1.1 };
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

/** Het stuk beeld rond een code dat bij dit doosje hoort: niet verder dan halverwege het volgende doosje.
 * Het gevonden kader is hier niet bruikbaar: een elastiekje heeft zelf ook een rechte rand en knipt de doos daar af. */
function uitsnede(d: LiveDoos, buren: { x: number; y: number }[], offset: { x: number; y: number }, b: number, h: number) {
  const x = d.plek.x - offset.x,
    y = d.plek.y - offset.y,
    m = d.maat;
  const u = { x0: x - VENSTER * m, x1: x + VENSTER * m, y0: y - VENSTER * m, y1: y + VENSTER * m };
  for (const { x: dx, y: dy } of buren) {
    if (Math.abs(dy) >= Math.abs(dx)) {
      if (dy > 0) u.y1 = Math.min(u.y1, y + dy / 2);
      else u.y0 = Math.max(u.y0, y + dy / 2);
    } else if (dx > 0) u.x1 = Math.min(u.x1, x + dx / 2);
    else u.x0 = Math.max(u.x0, x + dx / 2);
  }
  const breed = u.x1 - u.x0,
    hoog = u.y1 - u.y0;
  u.x0 = Math.max(0, u.x0);
  u.y0 = Math.max(0, u.y0);
  u.x1 = Math.min(b, u.x1);
  u.y1 = Math.min(h, u.y1);
  // in een van beide richtingen voor meer dan de helft buiten beeld: daar valt niets over te zeggen
  if (u.x1 - u.x0 < Math.max(m, breed / 2) || u.y1 - u.y0 < Math.max(m, hoog / 2)) return undefined;
  return u;
}
