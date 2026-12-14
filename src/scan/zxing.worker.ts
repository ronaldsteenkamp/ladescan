/// <reference lib="webworker" />
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

// WASM uit de eigen build laden (werkt offline), niet van een CDN, en direct starten.
// Pas als het geladen is meldt de worker zich "klaar"; de app stuurt eerder geen beelden.
// (WebKit kan berichten aan een module-worker die nog laadt kwijtraken.)
const geladen = prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
  },
  fireImmediately: true,
});

export interface WorkerVraag {
  id: number;
  image: ImageData;
  /** standaard: DataMatrix + EAN/UPC; voor vaklabels ook QR en Code 128 enz. */
  formats?: string[];
}

export interface WorkerAntwoord {
  id: number;
  resultaten: { text: string; format: string; hoeken: { x: number; y: number }[] }[];
  fout?: string;
}

/** Eerste bericht van de worker: WASM geladen (of niet). */
export interface WorkerKlaar {
  klaar: true;
  fout?: string;
}

self.onmessage = async (e: MessageEvent<WorkerVraag>) => {
  const { id, image, formats } = e.data;
  try {
    const res = await readBarcodes(image, {
      formats: (formats ?? ['DataMatrix', 'EAN13', 'EAN8', 'UPCA']) as never,
      tryHarder: true,
      tryRotate: true,
      tryInvert: false,
      maxNumberOfSymbols: 60,
      textMode: 'Plain',
    });
    const antwoord: WorkerAntwoord = {
      id,
      resultaten: res
        .filter((r) => r.isValid)
        .map((r) => ({
          text: r.text,
          format: r.format,
          hoeken: [r.position.topLeft, r.position.topRight, r.position.bottomRight, r.position.bottomLeft],
        })),
    };
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(antwoord);
  } catch (err) {
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id, resultaten: [], fout: String(err) } satisfies WorkerAntwoord);
  }
};

geladen.then(
  () => (self as unknown as DedicatedWorkerGlobalScope).postMessage({ klaar: true } satisfies WorkerKlaar),
  (err: unknown) => (self as unknown as DedicatedWorkerGlobalScope).postMessage({ klaar: true, fout: String(err) } satisfies WorkerKlaar),
);
