/**
 * Codes lezen uit een videobeeld. Standaard zxing-wasm in een Web Worker (werkt overal, ook iOS Safari).
 * De native BarcodeDetector wordt alleen gebruikt als die data_matrix ondersteunt; leest die een
 * DataMatrix die we niet kunnen ontleden, dan leest zxing hetzelfde beeld nog eens.
 */
import { parseCode } from '../lib/gs1';
import type { WorkerAntwoord, WorkerKlaar, WorkerVraag } from './zxing.worker';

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

/** 'auto' = systeemscanner als die DataMatrix leest, anders zxing */
export type ScannerKeuze = 'auto' | 'zxing';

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

/** onder zoveel pixels vergroot `leesGrondig` het beeld */
const KLEIN_BEELD = 4_000_000;

export class Scanner {
  private worker?: Worker;
  /** wordt vervuld zodra de huidige worker zijn WASM heeft geladen */
  private gereed?: Promise<Worker>;
  private gereedFout?: (e: Error) => void;
  private laadTimer?: ReturnType<typeof setTimeout>;
  private native?: NativeDetector;
  private volgnr = 0;
  private wachtend = new Map<number, { ok: (a: WorkerAntwoord) => void; fout: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  /** aantal keer dat de worker is vastgelopen of gecrasht (voor diagnose) */
  herstarts = 0;
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  naam: 'zxing' | 'native' = 'zxing';

  static async maak(keuze: ScannerKeuze): Promise<Scanner> {
    const s = new Scanner();
    if (keuze !== 'zxing') s.native = await maakNative();
    s.naam = s.native ? 'native' : 'zxing';
    return s;
  }

  /**
   * De zxing-worker, zodra die klaar is. Een nieuwe worker laadt eerst de WASM (kan op een traag
   * toestel lang duren) en meldt zich dan; pas daarna krijgt hij beelden. Duurt laden langer dan
   * `maxLaadMs`, dan wordt hij herstart.
   */
  private zxingWorker(maxLaadMs: number): Promise<Worker> {
    if (this.gereed) return this.gereed;
    const worker = new Worker(new URL('./zxing.worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    this.gereed = new Promise<Worker>((resolve, reject) => {
      const timer = setTimeout(() => this.herstart(new Error('Scanner laadt niet; opnieuw gestart')), maxLaadMs);
      this.laadTimer = timer;
      this.gereedFout = (e) => {
        clearTimeout(timer);
        reject(e);
      };
      worker.onmessage = (e: MessageEvent<WorkerAntwoord | WorkerKlaar>) => {
        if ('klaar' in e.data) {
          clearTimeout(timer);
          if (e.data.fout) {
            this.herstart(new Error(`Scanner laden mislukt: ${e.data.fout}`));
            return;
          }
          resolve(worker);
          return;
        }
        const w = this.wachtend.get(e.data.id);
        if (!w) return;
        this.wachtend.delete(e.data.id);
        clearTimeout(w.timer);
        if (e.data.fout) console.warn('zxing:', e.data.fout);
        w.ok(e.data);
      };
    });
    // voorkom "unhandled rejection" als niemand meer wacht
    this.gereed.catch(() => undefined);
    worker.onerror = (e) => {
      e.preventDefault();
      this.herstart(new Error(`Scanner-worker gecrasht: ${e.message || 'onbekend'}`));
    };
    return this.gereed;
  }

  /** Worker weggooien (crash of vastgelopen); openstaande verzoeken krijgen een fout, het volgende verzoek start een nieuwe. */
  private herstart(fout: Error): void {
    this.herstarts++;
    console.error(fout.message);
    this.worker?.terminate();
    this.worker = undefined;
    this.gereed = undefined;
    this.gereedFout?.(fout);
    this.gereedFout = undefined;
    for (const w of this.wachtend.values()) {
      clearTimeout(w.timer);
      w.fout(fout);
    }
    this.wachtend.clear();
  }

  /**
   * Leest met zxing uit een ImageData. Hangt de worker langer dan `maxMs`, dan wordt hij herstart.
   * Het laden van een nieuwe worker (WASM) telt niet mee; daarvoor geldt `maxLaadMs`.
   */
  async leesZxing(image: ImageData, formats?: string[], maxMs = 15_000, maxLaadMs = 90_000): Promise<Detectie[]> {
    const worker = await this.zxingWorker(maxLaadMs);
    const id = ++this.volgnr;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.herstart(new Error('Scanner reageert niet meer; opnieuw gestart')), maxMs);
      this.wachtend.set(id, { ok: (a) => resolve(a.resultaten), fout: reject, timer });
      const vraag: WorkerVraag = { id, image, formats };
      worker.postMessage(vraag, [image.data.buffer]);
    });
  }

  private grijpBeeld(bron: HTMLVideoElement | HTMLCanvasElement): ImageData | undefined {
    const w = 'videoWidth' in bron ? bron.videoWidth : bron.width,
      h = 'videoHeight' in bron ? bron.videoHeight : bron.height;
    if (!w || !h) return undefined;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.ctx.drawImage(bron, 0, 0, w, h);
    return this.ctx.getImageData(0, 0, w, h);
  }

  async lees(bron: HTMLVideoElement | HTMLCanvasElement): Promise<Detectie[]> {
    if (this.native) {
      try {
        const res = await this.native.detect(bron);
        const det = res.map((r) => ({ text: r.rawValue, format: r.format, hoeken: r.cornerPoints }));
        const mislukt = det.some((d) => d.format === 'data_matrix' && !parseCode(d.text).ok);
        if (!mislukt) return det;
      } catch {
        /* val terug op zxing */
      }
    }
    const img = this.grijpBeeld(bron);
    return img ? this.leesZxing(img) : [];
  }

  /**
   * Alles uit één scherp beeld halen: zxing én (als die er is) de lezer van het toestel. Een klein beeld gaat twee keer zo groot
   * naar zxing: gemeten leest die dan codes van 36 pixels, en licht bewogen codes, die hij anders mist.
   */
  async leesGrondig(bron: HTMLCanvasElement): Promise<Detectie[]> {
    const k = bron.width * bron.height < KLEIN_BEELD ? 2 : 1;
    this.canvas.width = bron.width * k;
    this.canvas.height = bron.height * k;
    this.ctx.imageSmoothingQuality = 'high';
    this.ctx.drawImage(bron, 0, 0, this.canvas.width, this.canvas.height);
    const zxing = await this.leesZxing(this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height));
    const uit = zxing.map((d) => ({ ...d, hoeken: d.hoeken.map((p) => ({ x: p.x / k, y: p.y / k })) }));
    if (this.native) {
      const eigen = await this.native.detect(bron).catch(() => []);
      for (const r of eigen)
        if (!uit.some((d) => d.text === r.rawValue)) uit.push({ text: r.rawValue, format: r.format, hoeken: r.cornerPoints });
    }
    return uit;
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
    this.gereed = undefined;
    // wachtende lezers blijven wachten (net als vroeger); alleen de laadtimer opruimen
    clearTimeout(this.laadTimer);
    this.gereedFout = undefined;
    for (const w of this.wachtend.values()) clearTimeout(w.timer);
    this.wachtend.clear();
  }
}
