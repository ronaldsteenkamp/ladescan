/** Foto's maken, verkleinen en nummers tekenen. */

export interface Punt {
  x: number;
  y: number;
}

/** Neemt een foto in de hoogste resolutie: ImageCapture.takePhoto als dat kan, anders een frame uit de video. */
export async function maakFoto(video: HTMLVideoElement, track?: MediaStreamTrack): Promise<ImageBitmap> {
  const IC = (globalThis as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { takePhoto(o?: object): Promise<Blob> } })
    .ImageCapture;
  if (IC && track && track.readyState === 'live') {
    try {
      const blob = await new IC(track).takePhoto({ fillLightMode: 'off' });
      return await createImageBitmap(blob);
    } catch {
      /* val terug op een videoframe */
    }
  }
  return videoFrame(video);
}

/**
 * Eén frame uit de video. Via een canvas, net als de live-scanner: Safari/WebKit geeft bij
 * createImageBitmap(video) op een camerastream soms een leeg beeld.
 */
export async function videoFrame(video: HTMLVideoElement): Promise<ImageBitmap> {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) return createImageBitmap(video);
  const c = maakCanvas(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return createImageBitmap(video);
  ctx.drawImage(video, 0, 0, w, h);
  return createImageBitmap(c);
}

export function maakCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function schaalVoor(w: number, h: number, maxZijde: number): number {
  return Math.min(1, maxZijde / Math.max(w, h));
}

export function naarBlob(c: HTMLCanvasElement, kwaliteit = 0.85): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob mislukt'))), 'image/jpeg', kwaliteit));
}

export async function blobNaarBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Verkleinde JPEG (bijv. om lokaal te bewaren). */
export async function verkleind(
  bron: CanvasImageSource & { width: number; height: number },
  maxZijde: number,
  kwaliteit: number,
): Promise<Blob> {
  const s = schaalVoor(bron.width, bron.height, maxZijde);
  const c = maakCanvas(bron.width * s, bron.height * s);
  c.getContext('2d')!.drawImage(bron, 0, 0, c.width, c.height);
  return naarBlob(c, kwaliteit);
}

export interface Nummer {
  nr: number;
  hoeken: Punt[];
}

/**
 * Kopie van de foto met bij elke code een duidelijk nummer, verkleind tot `maxZijde`
 * (1600 px is genoeg om tekst en RVG-nummers te lezen).
 */
export async function annoteer(
  bron: ImageBitmap,
  nummers: Nummer[],
  maxZijde = 1600,
): Promise<{ blob: Blob; breedte: number; hoogte: number }> {
  const s = schaalVoor(bron.width, bron.height, maxZijde);
  const c = maakCanvas(bron.width * s, bron.height * s);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(bron, 0, 0, c.width, c.height);
  for (const n of nummers) {
    const pts = n.hoeken.map((p) => ({ x: p.x * s, y: p.y * s }));
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const grootte = Math.max(...pts.map((p) => Math.hypot(p.x - cx, p.y - cy)));
    const r = Math.max(16, Math.min(46, grootte * 0.75));
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe600';
    ctx.fill();
    ctx.lineWidth = Math.max(3, r / 6);
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.font = `bold ${Math.round(r * 1.15)}px system-ui, Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n.nr), cx, cy + r * 0.05);
  }
  return { blob: await naarBlob(c, 0.85), breedte: c.width, hoogte: c.height };
}

/** Kleine grijswaardenversie van het videobeeld, om stilstand te meten. */
export class Bewegingsmeter {
  private c = maakCanvas(64, 36);
  private ctx = this.c.getContext('2d', { willReadFrequently: true })!;
  private vorige?: Uint8ClampedArray;

  /** Gemiddeld verschil (0–255) met het vorige beeld. */
  meet(video: HTMLVideoElement): number {
    if (!video.videoWidth) return 255;
    this.ctx.drawImage(video, 0, 0, 64, 36);
    const d = this.ctx.getImageData(0, 0, 64, 36).data;
    let som = 0;
    if (this.vorige) for (let i = 0; i < d.length; i += 4) som += Math.abs(d[i + 1] - this.vorige[i + 1]);
    const verschil = this.vorige ? som / (d.length / 4) : 255;
    this.vorige = new Uint8ClampedArray(d);
    return verschil;
  }

  /** Momentopname om later mee te vergelijken. */
  momentopname(): Uint8ClampedArray | undefined {
    return this.vorige && new Uint8ClampedArray(this.vorige);
  }

  verschilMet(ref: Uint8ClampedArray): number {
    if (!this.vorige) return 255;
    let som = 0;
    for (let i = 0; i < ref.length; i += 4) som += Math.abs(ref[i + 1] - this.vorige[i + 1]);
    return som / (ref.length / 4);
  }
}

/** Afbeelding van punten in de foto naar punten in het videobeeld, geschat uit codes die in beide staan. */
export interface Afbeelding {
  sx: number;
  tx: number;
  sy: number;
  ty: number;
}

export function schatAfbeelding(
  paren: { foto: Punt; video: Punt }[],
  foto: { w: number; h: number },
  video: { w: number; h: number },
): Afbeelding {
  if (paren.length >= 2) {
    const fit = (a: number[], b: number[]) => {
      const n = a.length;
      const ma = a.reduce((s, v) => s + v, 0) / n,
        mb = b.reduce((s, v) => s + v, 0) / n;
      let sab = 0,
        saa = 0;
      for (let i = 0; i < n; i++) {
        sab += (a[i] - ma) * (b[i] - mb);
        saa += (a[i] - ma) ** 2;
      }
      const s = saa > 1 ? sab / saa : video.w / foto.w;
      return { s, t: mb - s * ma };
    };
    const x = fit(
      paren.map((p) => p.foto.x),
      paren.map((p) => p.video.x),
    );
    const y = fit(
      paren.map((p) => p.foto.y),
      paren.map((p) => p.video.y),
    );
    if (x.s > 0 && y.s > 0) return { sx: x.s, tx: x.t, sy: y.s, ty: y.t };
  }
  // Aanname: hetzelfde beeld, gecentreerd bijgesneden naar de beeldverhouding van de video
  const s = Math.max(video.w / foto.w, video.h / foto.h);
  return { sx: s, tx: (video.w - foto.w * s) / 2, sy: s, ty: (video.h - foto.h * s) / 2 };
}

export function pasToe(a: Afbeelding, p: Punt): Punt {
  return { x: p.x * a.sx + a.tx, y: p.y * a.sy + a.ty };
}

export function middelpunt(hoeken: Punt[]): Punt {
  return { x: hoeken.reduce((s, p) => s + p.x, 0) / hoeken.length, y: hoeken.reduce((s, p) => s + p.y, 0) / hoeken.length };
}
