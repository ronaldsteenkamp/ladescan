/**
 * Codes lezen uit een videobeeld. Standaard zxing-wasm in een Web Worker (werkt overal, ook iOS Safari).
 * De native BarcodeDetector wordt alleen gebruikt als die data_matrix ondersteunt; leest die een
 * DataMatrix die we niet kunnen ontleden, dan leest zxing hetzelfde beeld nog eens.
 */
import { parseCode } from '../lib/gs1';
import type { WorkerAntwoord, WorkerVraag } from './zxing.worker';

export interface Punt {
  x: number;
  y: number;
}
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
  private wachtend = new Map<number, { ok: (a: WorkerAntwoord) => void; fout: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  /** aantal keer dat de worker is vastgelopen of gecrasht (voor diagnose) */
  herstarts = 0;
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  naam: 'zxing' | 'native' = 'zxing';
  /** heeft de huidige worker al eens geantwoord (WASM geladen)? */
  private workerKlaar = false;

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
      this.workerKlaar = false;
      this.worker.onmessage = (e: MessageEvent<WorkerAntwoord>) => {
        this.workerKlaar = true;
        const w = this.wachtend.get(e.data.id);
        if (!w) return;
        this.wachtend.delete(e.data.id);
        clearTimeout(w.timer);
        if (e.data.fout) console.warn('zxing:', e.data.fout);
        w.ok(e.data);
      };
      this.worker.onerror = (e) => {
        e.preventDefault();
        this.herstart(new Error(`Scanner-worker gecrasht: ${e.message || 'onbekend'}`));
      };
    }
    return this.worker;
  }

  /** Worker weggooien (crash of vastgelopen); openstaande verzoeken krijgen een fout, het volgende verzoek start een nieuwe. */
  private herstart(fout: Error): void {
    this.herstarts++;
    console.error(fout.message);
    this.worker?.terminate();
    this.worker = undefined;
    for (const w of this.wachtend.values()) {
      clearTimeout(w.timer);
      w.fout(fout);
    }
    this.wachtend.clear();
  }

  /**
   * Leest met zxing uit een ImageData. Hangt de worker langer dan `maxMs`, dan wordt hij herstart.
   * Zolang een nieuwe worker nog nooit heeft geantwoord, telt het laden van de WASM mee: dan geldt
   * een ruimere grens (`maxEersteMs`), anders herstart hij op een traag toestel eindeloos.
   */
  leesZxing(image: ImageData, formats?: string[], maxMs = 15_000, maxEersteMs = 90_000): Promise<Detectie[]> {
    const id = ++this.volgnr;
    const worker = this.zxingWorker();
    const grens = this.workerKlaar ? maxMs : Math.max(maxMs, maxEersteMs);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.herstart(new Error('Scanner reageert niet meer; opnieuw gestart')), grens);
      this.wachtend.set(id, { ok: (a) => resolve(a.resultaten), fout: reject, timer });
      const vraag: WorkerVraag = { id, image, formats };
      worker.postMessage(vraag, [image.data.buffer]);
    });
  }

  private grijpBeeld(video: HTMLVideoElement): ImageData | undefined {
    const w = video.videoWidth,
      h = video.videoHeight;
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
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx.drawImage(bron, 0, 0, w, h);
    return this.leesZxing(this.ctx.getImageData(0, 0, w, h), formats);
  }

  stop(): void {
    this.worker?.terminate();
    this.worker = undefined;
    for (const w of this.wachtend.values()) clearTimeout(w.timer);
    this.wachtend.clear();
  }
}
