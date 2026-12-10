/**
 * Codes lezen uit een videobeeld. Standaard zxing-wasm in een Web Worker (werkt overal, ook iOS Safari).
 * De native BarcodeDetector wordt alleen gebruikt als die data_matrix ondersteunt; leest die een
 * DataMatrix die we niet kunnen ontleden, dan leest zxing hetzelfde beeld nog eens.
 */
import { parseCode } from '../lib/gs1';
import type { WorkerAntwoord, WorkerVraag } from './zxing.worker';

export interface Punt { x: number; y: number }
export interface Detectie {
  text: string;
  format: string;
  /** hoeken in beeldcoördinaten: linksboven, rechtsboven, rechtsonder, linksonder */
  hoeken: Punt[];
}

export type ScannerKeuze = 'auto' | 'zxing' | 'native';

/** Formaten die op vaklabels kunnen staan */
export const LABEL_FORMATEN = ['DataMatrix', 'QRCode', 'Code128', 'Code39', 'EAN13', 'EAN8', 'UPCA', 'ITF'];

interface NativeDetector {
  detect(src: CanvasImageSource): Promise<{ rawValue: string; format: string; cornerPoints: Punt[] }[]>;
}
interface NativeDetectorCtor {
  new (opts: { formats: string[] }): NativeDetector;
  getSupportedFormats(): Promise<string[]>;
}

async function maakNative(): Promise<NativeDetector | undefined> {
  const Ctor = (globalThis as unknown as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector;
  if (!Ctor) return undefined;
  try {
    const formats = await Ctor.getSupportedFormats();
    if (!formats.includes('data_matrix')) return undefined;
    const wil = ['data_matrix', 'ean_13', 'ean_8', 'upc_a'].filter((f) => formats.includes(f));
    return new Ctor({ formats: wil });
  } catch {
    return undefined;
  }
}

export class Scanner {
  private worker?: Worker;
  private native?: NativeDetector;
  private volgnr = 0;
  private wachtend = new Map<number, (a: WorkerAntwoord) => void>();
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  naam: 'zxing' | 'native' = 'zxing';

  static async maak(keuze: ScannerKeuze): Promise<Scanner> {
    const s = new Scanner();
    if (keuze !== 'zxing') s.native = await maakNative();
    if (keuze === 'native' && !s.native) console.warn('Native BarcodeDetector met DataMatrix niet beschikbaar; zxing wordt gebruikt');
    s.naam = s.native ? 'native' : 'zxing';
    return s;
  }

  private zxingWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./zxing.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<WorkerAntwoord>) => {
        const cb = this.wachtend.get(e.data.id);
        this.wachtend.delete(e.data.id);
        cb?.(e.data);
      };
    }
    return this.worker;
  }

  /** Leest met zxing uit een ImageData. */
  leesZxing(image: ImageData, formats?: string[]): Promise<Detectie[]> {
    const id = ++this.volgnr;
    return new Promise((resolve) => {
      this.wachtend.set(id, (a) => resolve(a.resultaten));
      const vraag: WorkerVraag = { id, image, formats };
      this.zxingWorker().postMessage(vraag, [image.data.buffer]);
    });
  }

  private grijpBeeld(video: HTMLVideoElement): ImageData | undefined {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return undefined;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.ctx.drawImage(video, 0, 0, w, h);
    return this.ctx.getImageData(0, 0, w, h);
  }

  async lees(video: HTMLVideoElement): Promise<Detectie[]> {
    if (this.native) {
      try {
        const res = await this.native.detect(video);
        const det = res.map((r) => ({ text: r.rawValue, format: r.format, hoeken: r.cornerPoints }));
        const mislukt = det.some((d) => d.format === 'data_matrix' && !parseCode(d.text).ok);
        if (!mislukt) return det;
      } catch {
        /* val terug op zxing */
      }
    }
    const img = this.grijpBeeld(video);
    return img ? this.leesZxing(img) : [];
  }

  /** Leest codes uit een stilstaand beeld (foto, bestand). */
  async leesBeeld(bron: ImageBitmap | HTMLImageElement | HTMLCanvasElement, formats?: string[]): Promise<Detectie[]> {
    const w = 'naturalWidth' in bron ? bron.naturalWidth : bron.width;
    const h = 'naturalHeight' in bron ? bron.naturalHeight : bron.height;
    this.canvas.width = w; this.canvas.height = h;
    this.ctx.drawImage(bron, 0, 0, w, h);
    return this.leesZxing(this.ctx.getImageData(0, 0, w, h), formats);
  }

  stop(): void {
    this.worker?.terminate();
    this.worker = undefined;
    this.wachtend.clear();
  }
}
