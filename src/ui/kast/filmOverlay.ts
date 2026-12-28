/** Vinkjes en markeringen over het camerabeeld tijdens het filmen van een kolom. */
import type { LiveDoos } from '../../herkenning/volger';
import type { VervalStatus } from '../../lib/expiry';
import { token } from './beweging';

/** Zet beeldcoördinaten om naar schermcoördinaten voor object-fit: contain (hele beeld zichtbaar). */
function containTransform(vw: number, vh: number, cw: number, ch: number) {
  const schaal = Math.min(cw / vw, ch / vh);
  const dx = (cw - vw * schaal) / 2,
    dy = (ch - vh * schaal) / 2;
  return (p: { x: number; y: number }) => ({ x: p.x * schaal + dx, y: p.y * schaal + dy });
}

export interface FilmBeeld {
  dozen: LiveDoos[];
  offset: { x: number; y: number };
  verval: (expiry?: string) => VervalStatus;
  nu: number;
  rustig: boolean;
  /** gevonden schotjes, in kolomcoördinaten */
  schotjes?: number[];
}

/** Waar elk doosje op het scherm staat, voor het aantikken. */
export type TikPlek = { id: string; x: number; y: number };

export function tekenFilm(canvas: HTMLCanvasElement, video: HTMLVideoElement, f: FilmBeeld): TikPlek[] {
  const dpr = window.devicePixelRatio || 1;
  const cw = canvas.clientWidth,
    ch = canvas.clientHeight;
  if (canvas.width !== Math.round(cw * dpr)) canvas.width = Math.round(cw * dpr);
  if (canvas.height !== Math.round(ch * dpr)) canvas.height = Math.round(ch * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  if (!video.videoWidth) return [];
  const map = containTransform(video.videoWidth, video.videoHeight, cw, ch);
  const uit: TikPlek[] = [];
  const groen = token('benu-groen', '#58a618'),
    oranje = token('benu-aangebroken', '#f39200'),
    rood = token('benu-tht-tekst', '#a3122b'),
    geel = token('overlay-binnenkort', '#f2c200');

  // schotjes: een streep over het beeld, zodat je ziet waar de app een nieuw vak laat beginnen
  for (const sy of f.schotjes ?? []) {
    const p = map({ x: 0, y: sy - f.offset.y });
    if (p.y < 0 || p.y > ch) continue;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(0, p.y);
    ctx.lineTo(cw, p.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  for (const d of f.dozen) {
    const p = map({ x: d.plek.x - f.offset.x, y: d.plek.y - f.offset.y });
    if (p.x < -40 || p.x > cw + 40 || p.y < -40 || p.y > ch + 40) continue;
    uit.push({ id: d.id, ...p });
    const vraag = !d.telt || d.status === 'twijfel';
    const verval = d.data ? f.verval(d.data.expiry) : 'ok';

    if (d.kader && d.soort !== 'code') {
      const a = map({ x: d.kader.x - f.offset.x, y: d.kader.y - f.offset.y }),
        b = map({ x: d.kader.x + d.kader.b - f.offset.x, y: d.kader.y + d.kader.h - f.offset.y });
      ctx.strokeStyle = d.telt ? groen : oranje;
      ctx.lineWidth = 2;
      ctx.setLineDash(d.telt ? [] : [7, 6]);
      ctx.beginPath();
      ctx.roundRect(a.x + 3, a.y + 3, Math.max(1, b.x - a.x - 6), Math.max(1, b.y - a.y - 6), 10);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // het vinkje springt erin; een vraag klopt zachtjes
    const t = Math.min(1, (f.nu - d.sinds) / 420);
    const veer = f.rustig ? 1 : 1 + Math.exp(-6 * t) * Math.cos(9 * t) * -1;
    const klop = vraag && !f.rustig ? 1 + 0.05 * Math.sin(f.nu / 220) : 1;
    const r = 19 * veer * klop;
    if (!f.rustig && t < 1 && d.telt) {
      ctx.globalAlpha = (1 - t) * 0.6;
      ctx.strokeStyle = groen;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 19 + 26 * t, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(Math.max(0.01, r / 19), Math.max(0.01, r / 19));
    ctx.fillStyle = vraag ? oranje : groen;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (vraag) {
      ctx.fillStyle = '#1d2b14';
      ctx.font = '900 22px "Nunito Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(d.telt ? '?' : '+', 0, 1);
    } else {
      ctx.moveTo(-8, 1);
      ctx.lineTo(-2, 7);
      ctx.lineTo(9, -6);
      ctx.stroke();
    }
    ctx.restore();

    const tekst = !d.telt
      ? 'Geen code: draai om of tik aan'
      : d.status === 'twijfel'
        ? 'Kantel dit doosje'
        : verval === 'verlopen'
          ? 'Vervallen'
          : verval === 'binnenkort'
            ? 'Binnen termijn'
            : d.status === 'aangebroken'
              ? 'Aangebroken'
              : '';
    if (!tekst) continue;
    ctx.font = '800 13px "Nunito Sans", system-ui, sans-serif';
    const w = ctx.measureText(tekst).width + 18;
    const x = Math.max(4, Math.min(cw - w - 4, p.x - w / 2)),
      y = p.y + 26;
    const tht = !vraag && (verval === 'verlopen' || verval === 'binnenkort') ? verval : undefined;
    ctx.fillStyle = tht === 'verlopen' ? rood : tht === 'binnenkort' ? geel : 'rgba(18, 24, 14, 0.86)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, 24, 12);
    ctx.fill();
    ctx.fillStyle = tht === 'binnenkort' ? '#1d2b14' : '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tekst, x + 9, y + 12.5);
  }
  return uit;
}
