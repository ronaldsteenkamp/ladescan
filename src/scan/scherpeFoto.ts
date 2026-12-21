/** Eén scherp beeld terwijl de telefoon stil is: een echte foto als de browser dat kan, anders het scherpste videobeeld. */

type FotoCamera = new (t: MediaStreamTrack) => { takePhoto(): Promise<Blob> };

/** groter maakt het lezen alleen trager */
const MAX_ZIJDE = 4096;
const FOTO_MS = 5000;
const VIDEOBEELDEN = 4;
/** na zoveel mislukte foto's gaat de app over op videobeelden */
const MAX_FOUTEN = 2;
let fouten = 0;

/** Tekent het beeld in `doel`, met dezelfde verhouding en hetzelfde midden als de video. */
export async function maakScherpBeeld(video: HTMLVideoElement, doel: CanvasRenderingContext2D): Promise<'foto' | 'video'> {
  const track = (video.srcObject as MediaStream | null)?.getVideoTracks?.()[0];
  const IC = (globalThis as unknown as { ImageCapture?: FotoCamera }).ImageCapture;
  if (IC && track?.readyState === 'live' && fouten < MAX_FOUTEN) {
    const lamp = (track.getSettings?.() as { torch?: boolean } | undefined)?.torch;
    try {
      const foto = await createImageBitmap(await binnen(new IC(track).takePhoto(), FOTO_MS));
      const past = tekenFoto(foto, video, doel);
      foto.close();
      if (past) {
        fouten = 0;
        return 'foto';
      }
      fouten++;
    } catch (e) {
      fouten++;
      console.warn('Foto tijdens filmen mislukt, verder met videobeeld', e);
    } finally {
      // op sommige toestellen gaat de zaklamp uit na een foto
      if (lamp) await track.applyConstraints({ advanced: [{ torch: true } as MediaTrackConstraintSet] }).catch(() => {});
    }
  }
  await scherpsteVideobeeld(video, doel);
  return 'video';
}

/** Een foto heeft soms een andere verhouding dan de video: dan het middelste deel nemen. Geeft false als hij gedraaid is. */
function tekenFoto(foto: ImageBitmap, video: HTMLVideoElement, doel: CanvasRenderingContext2D): boolean {
  const u = middenDeel(foto.width, foto.height, video.videoWidth, video.videoHeight);
  if (!u) return false;
  const s = Math.min(1, MAX_ZIJDE / Math.max(u.b, u.h));
  doel.canvas.width = Math.round(u.b * s);
  doel.canvas.height = Math.round(u.h * s);
  doel.imageSmoothingQuality = 'high';
  doel.drawImage(foto, u.x, u.y, u.b, u.h, 0, 0, doel.canvas.width, doel.canvas.height);
  return true;
}

/** Het grootste stuk van b × h met de verhouding van de video, uit het midden. */
export function middenDeel(b: number, h: number, vb: number, vh: number): { x: number; y: number; b: number; h: number } | undefined {
  if (!b || !h || !vb || !vh || (b - h) * (vb - vh) < 0) return undefined;
  const v = vb / vh;
  const ub = Math.min(b, h * v),
    uh = Math.min(h, b / v);
  return { x: (b - ub) / 2, y: (h - uh) / 2, b: ub, h: uh };
}

async function scherpsteVideobeeld(video: HTMLVideoElement, doel: CanvasRenderingContext2D): Promise<void> {
  const b = video.videoWidth,
    h = video.videoHeight;
  const proef = document.createElement('canvas');
  proef.width = b;
  proef.height = h;
  const ctx = proef.getContext('2d', { willReadFrequently: true })!;
  doel.canvas.width = b;
  doel.canvas.height = h;
  let beste = -1;
  for (let i = 0; i < VIDEOBEELDEN; i++) {
    if (i) await new Promise((r) => setTimeout(r, 60));
    if (video.videoWidth !== b || video.videoHeight !== h) break;
    ctx.drawImage(video, 0, 0);
    // drie smalle stroken op ware grootte zijn genoeg om de scherpte te vergelijken
    const strook = Math.min(96, b);
    let s = 0;
    for (const deel of [0.3, 0.5, 0.7])
      s += scherpte(ctx.getImageData(Math.min(b - strook, Math.round(b * deel - strook / 2)), 0, strook, h).data, strook, h);
    if (s > beste) {
      beste = s;
      doel.drawImage(proef, 0, 0);
    }
  }
}

/** Hoe groter de sprongen tussen pixels naast elkaar, hoe scherper. */
export function scherpte(rgba: Uint8ClampedArray, b: number, h: number): number {
  let som = 0;
  for (let y = 1; y < h; y++)
    for (let x = 1; x < b; x++) {
      const i = (y * b + x) * 4 + 1;
      const dx = rgba[i] - rgba[i - 4],
        dy = rgba[i] - rgba[i - b * 4];
      som += dx * dx + dy * dy;
    }
  return som / (b * h);
}

function binnen<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((ok, fout) => {
    const t = setTimeout(() => fout(new Error('duurt te lang')), ms);
    p.then(ok, fout).finally(() => clearTimeout(t));
  });
}
