/** Kaders rond gelezen codes tekenen over het camerabeeld (video met object-fit: cover). */
import type { VervalStatus } from '../lib/expiry';
import type { DoosStatus } from '../lib/types';
import type { Punt } from './scanner';

export const STATUSKLEUR: Record<DoosStatus | 'ean' | 'genegeerd' | 'zonder_code', string> = {
  nieuw: '#19c3e6',
  vol: '#1d9a50',
  aangebroken: '#8a3ffc',
  twijfel: '#f2c200',
  onbekend: '#c9d1d1',
  ean: '#ffffff',
  genegeerd: '#7c8585',
  zonder_code: '#ff7a00',
};

export const VERVALKLEUR: Partial<Record<VervalStatus, string>> = {
  verlopen: '#e02020',
  binnenkort: '#ff8a00',
};

export interface OverlayItem {
  hoeken: Punt[];
  status: DoosStatus | 'ean' | 'genegeerd' | 'zonder_code';
  verval?: VervalStatus;
  label?: string;
}

/** Zet beeldcoördinaten om naar schermcoördinaten voor object-fit: cover. */
export function coverTransform(vw: number, vh: number, cw: number, ch: number) {
  const schaal = Math.max(cw / vw, ch / vh);
  const dx = (cw - vw * schaal) / 2;
  const dy = (ch - vh * schaal) / 2;
  return (p: Punt): Punt => ({ x: p.x * schaal + dx, y: p.y * schaal + dy });
}

function pad(ctx: CanvasRenderingContext2D, pts: Punt[], uitzetten: number): void {
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  ctx.beginPath();
  pts.forEach((p, i) => {
    const dx = p.x - cx, dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    const x = p.x + (dx / len) * uitzetten, y = p.y + (dy / len) * uitzetten;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

export function tekenOverlay(canvas: HTMLCanvasElement, video: HTMLVideoElement, items: OverlayItem[]): void {
  const dpr = window.devicePixelRatio || 1;
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  if (canvas.width !== Math.round(cw * dpr)) canvas.width = Math.round(cw * dpr);
  if (canvas.height !== Math.round(ch * dpr)) canvas.height = Math.round(ch * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  if (!video.videoWidth) return;
  const map = coverTransform(video.videoWidth, video.videoHeight, cw, ch);

  for (const it of items) {
    const pts = it.hoeken.map(map);
    const kleur = STATUSKLEUR[it.status];
    // binnenste kader: vol/aangebroken-status
    ctx.lineJoin = 'round';
    ctx.setLineDash(it.status === 'ean' ? [8, 6] : it.status === 'zonder_code' ? [14, 8] : []);
    ctx.lineWidth = it.status === 'zonder_code' ? 6 : 4;
    ctx.strokeStyle = kleur;
    ctx.fillStyle = kleur + '33';
    pad(ctx, pts, it.status === 'zonder_code' ? 0 : 4);
    ctx.fill();
    ctx.stroke();
    // buitenste rand: vervaldatumwaarschuwing
    const vk = it.verval ? VERVALKLEUR[it.verval] : undefined;
    if (vk) {
      ctx.setLineDash([]);
      ctx.lineWidth = 7;
      ctx.strokeStyle = vk;
      pad(ctx, pts, 14);
      ctx.stroke();
    }
    // badge rechtsboven
    const rb = pts[1];
    const tekst = it.status === 'zonder_code' ? '⟲' : vk ? '!' : it.label;
    if (tekst) {
      ctx.setLineDash([]);
      ctx.beginPath();
      const groot = it.status === 'zonder_code';
      ctx.arc(rb.x + 10, rb.y - 10, groot ? 20 : 13, 0, Math.PI * 2);
      ctx.fillStyle = vk ?? kleur;
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = groot ? 'bold 26px system-ui, sans-serif' : 'bold 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tekst, rb.x + 10, rb.y - 9);
    }
  }
}
