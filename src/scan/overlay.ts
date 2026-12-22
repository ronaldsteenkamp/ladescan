/**
 * Kaders rond gelezen codes tekenen over het camerabeeld (video met object-fit: cover).
 * Dunne lijn van 2 px met kleine hoekmarkeringen; de status staat als klein label aan het kader.
 * Kleuren komen uit src/design/tokens.css (--overlay-*); het camerabeeld is altijd donker omlijst.
 */
import type { VervalStatus } from '../lib/expiry';
import type { DoosStatus } from '../lib/types';
import type { Punt } from './scanner';

type OverlayStatus = DoosStatus | 'ean' | 'genegeerd' | 'zonder_code';

/** Kleur uit de design tokens (src/design/tokens.css, --overlay-*); terugval als de stylesheet er nog niet is. */
const tokenCache = new Map<string, string>();
function token(naam: string, terugval: string): string {
  let v = tokenCache.get(naam);
  if (v === undefined) {
    v = (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue(`--${naam}`).trim()) || '';
    if (v) tokenCache.set(naam, v);
  }
  return v || terugval;
}

/** Lijnkleur per status. Gescand = groen; aangebroken eigen kleur; twijfel neutraal (gestippeld). */
const STATUSTOKEN: Record<OverlayStatus, [string, string]> = {
  nieuw: ['overlay-ok', '#6cc596'],
  vol: ['overlay-ok', '#6cc596'],
  onbekend: ['overlay-ok', '#6cc596'],
  aangebroken: ['overlay-aangebroken', '#93b2cc'],
  twijfel: ['overlay-twijfel', '#b4b2aa'],
  ean: ['overlay-ean', '#ecebe6'],
  genegeerd: ['overlay-genegeerd', 'rgba(236, 235, 230, 0.45)'],
  zonder_code: ['overlay-zonder-code', '#c9c6bd'],
};
const statusKleur = (s: OverlayStatus) => token(...STATUSTOKEN[s]);

/** Labelachtergrond bij een vervaldatumwaarschuwing: rood als het verlopen is, geel binnen de termijn (zoals in de rest van de app). */
const vervalKleur = (v: VervalStatus) => (v === 'verlopen' ? token('overlay-verlopen', '#b42318') : token('overlay-binnenkort', '#f2c200'));
/** Tekst op dat label: wit op rood, donker op geel. */
const vervalTekst = (v: VervalStatus) => (v === 'verlopen' ? opKleur() : '#1d2b14');

const labelBg = () => token('overlay-label-bg', 'rgba(21, 21, 20, 0.86)');
const labelTekst = () => token('overlay-label-tekst', '#ecebe6');
const opKleur = () => token('op-kleur', '#ffffff');
const MONO = '500 12px "IBM Plex Mono", ui-monospace, monospace';

export interface OverlayItem {
  hoeken: Punt[];
  status: OverlayStatus;
  verval?: VervalStatus;
  /** vervaldatum als MM-JJJJ */
  label?: string;
}

/** Zet beeldcoördinaten om naar schermcoördinaten voor object-fit: cover. */
/** Zet beeldcoördinaten om naar schermcoördinaten voor object-fit: contain (hele beeld zichtbaar). */
export function containTransform(vw: number, vh: number, cw: number, ch: number) {
  return beeldNaarScherm(vw, vh, cw, ch, Math.min(cw / vw, ch / vh));
}

export function coverTransform(vw: number, vh: number, cw: number, ch: number) {
  return beeldNaarScherm(vw, vh, cw, ch, Math.max(cw / vw, ch / vh));
}

function beeldNaarScherm(vw: number, vh: number, cw: number, ch: number, schaal: number) {
  const dx = (cw - vw * schaal) / 2;
  const dy = (ch - vh * schaal) / 2;
  return (p: Punt): Punt => ({ x: p.x * schaal + dx, y: p.y * schaal + dy });
}

function uitzetten(pts: Punt[], d: number): Punt[] {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  return pts.map((p) => {
    const dx = p.x - cx,
      dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * d, y: p.y + (dy / len) * d };
  });
}

function richting(a: Punt, b: Punt, len: number): Punt {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const n = Math.min(len, l * 0.3);
  return { x: a.x + ((b.x - a.x) / l) * n, y: a.y + ((b.y - a.y) / l) * n };
}

// ---- kleine iconen (zelfde vormen als de Lucide-iconen in de interface) ----
function icoon(
  ctx: CanvasRenderingContext2D,
  soort: 'verlopen' | 'binnenkort' | 'aangebroken' | 'twijfel' | 'zonder_code',
  x: number,
  y: number,
  kleur: string,
) {
  const r = 5;
  ctx.save();
  ctx.strokeStyle = kleur;
  ctx.fillStyle = kleur;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.setLineDash([]);
  ctx.beginPath();
  if (soort === 'verlopen') {
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.moveTo(x - r * 0.7, y - r * 0.7);
    ctx.lineTo(x + r * 0.7, y + r * 0.7);
  } else if (soort === 'binnenkort') {
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.moveTo(x, y - r * 0.6);
    ctx.lineTo(x, y);
    ctx.lineTo(x + r * 0.45, y + r * 0.3);
  } else if (soort === 'aangebroken') {
    // doosje met een elastiekje erom
    ctx.rect(x - r * 0.55, y - r, r * 1.1, r * 2);
    ctx.moveTo(x - r, y - r * 0.25);
    ctx.lineTo(x + r, y - r * 0.25);
    ctx.moveTo(x - r, y + r * 0.25);
    ctx.lineTo(x + r, y + r * 0.25);
  } else if (soort === 'zonder_code') {
    ctx.arc(x, y, r, Math.PI * 1.1, Math.PI * 2.75);
    ctx.moveTo(x - r * 1.05, y - r * 0.9);
    ctx.lineTo(x - r * 0.95, y - r * 0.1);
    ctx.lineTo(x - r * 0.2, y - r * 0.3);
  } else {
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', x, y + 0.5);
  }
  ctx.stroke();
  ctx.restore();
}

export function tekenOverlay(canvas: HTMLCanvasElement, video: HTMLVideoElement, items: OverlayItem[]): void {
  const dpr = window.devicePixelRatio || 1;
  const cw = canvas.clientWidth,
    ch = canvas.clientHeight;
  if (canvas.width !== Math.round(cw * dpr)) canvas.width = Math.round(cw * dpr);
  if (canvas.height !== Math.round(ch * dpr)) canvas.height = Math.round(ch * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  if (!video.videoWidth) return;
  const map = containTransform(video.videoWidth, video.videoHeight, cw, ch);

  for (const it of items) {
    const pts = uitzetten(it.hoeken.map(map), it.status === 'zonder_code' ? 0 : 6);
    const kleur = statusKleur(it.status);
    const stippel = it.status === 'ean' || it.status === 'zonder_code' || it.status === 'twijfel';

    // dunne omtrek
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'butt';
    ctx.setLineDash(stippel ? [5, 4] : []);
    ctx.lineWidth = 2;
    ctx.strokeStyle = kleur;
    ctx.globalAlpha = stippel ? 0.95 : 0.55;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.globalAlpha = 1;

    // hoekmarkeringen
    if (!stippel) {
      ctx.setLineDash([]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      pts.forEach((p, i) => {
        const vorige = pts[(i + pts.length - 1) % pts.length],
          volgende = pts[(i + 1) % pts.length];
        const a = richting(p, vorige, 12),
          b = richting(p, volgende, 12);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(p.x, p.y);
        ctx.lineTo(b.x, b.y);
      });
      ctx.stroke();
    }

    // label aan de linkerbovenhoek
    const waarsch = it.verval === 'verlopen' || it.verval === 'binnenkort' ? it.verval : undefined;
    const soortIcoon =
      waarsch ?? (it.status === 'aangebroken' || it.status === 'twijfel' || it.status === 'zonder_code' ? it.status : undefined);
    const tekst = it.status === 'zonder_code' ? 'omdraaien' : it.status === 'ean' ? '+1?' : it.label;
    if (!tekst && !soortIcoon) continue;
    const lb = pts.reduce((m, p) => (p.x + p.y < m.x + m.y ? p : m), pts[0]);
    ctx.font = MONO;
    const tw = tekst ? ctx.measureText(tekst).width : 0;
    const iconW = soortIcoon ? 14 : 0;
    const w = Math.round(6 + iconW + tw + (tekst ? 6 : 2));
    const h = 18;
    const x = Math.max(2, Math.min(cw - w - 2, Math.round(lb.x - 1)));
    const y = Math.max(2, Math.round(lb.y - h - 3));
    ctx.fillStyle = waarsch ? vervalKleur(waarsch) : labelBg();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 3);
    ctx.fill();
    const tk = waarsch ? vervalTekst(waarsch) : labelTekst();
    if (soortIcoon)
      icoon(
        ctx,
        soortIcoon,
        x + 6 + 5,
        y + h / 2,
        waarsch ? tk : soortIcoon in STATUSTOKEN ? statusKleur(soortIcoon as OverlayStatus) : tk,
      );
    if (tekst) {
      ctx.fillStyle = tk;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(tekst, x + 6 + iconW, y + h / 2 + 0.5);
    }
  }
}
