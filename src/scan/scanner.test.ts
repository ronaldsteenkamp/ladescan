import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Nep-Worker: antwoordt alleen als de test dat zegt. */
class NepWorker {
  static laatste: NepWorker;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  vragen: { id: number }[] = [];
  gestopt = false;
  constructor() {
    NepWorker.laatste = this;
  }
  postMessage(v: { id: number }) {
    this.vragen.push(v);
  }
  terminate() {
    this.gestopt = true;
  }
  antwoord(id: number) {
    this.onmessage?.({ data: { id, resultaten: [] } } as MessageEvent);
  }
}

const beeld = () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }) as ImageData;

describe('Scanner: time-out en herstart', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', NepWorker);
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({}) }) });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('geeft een nieuwe worker de tijd om de WASM te laden', async () => {
    const { Scanner } = await import('./scanner');
    const s = new Scanner();
    let fout: unknown;
    s.leesZxing(beeld(), undefined, 100, 1000).catch((e) => (fout = e));
    await vi.advanceTimersByTimeAsync(500);
    expect(fout).toBeUndefined(); // nog aan het laden: niet herstarten
    expect(s.herstarts).toBe(0);
    await vi.advanceTimersByTimeAsync(600);
    expect(fout).toBeInstanceOf(Error);
    expect(s.herstarts).toBe(1);
  });

  it('herstart een geladen worker die vastloopt wel na de korte grens', async () => {
    const { Scanner } = await import('./scanner');
    const s = new Scanner();
    const eerste = s.leesZxing(beeld(), undefined, 100, 1000);
    NepWorker.laatste.antwoord(NepWorker.laatste.vragen[0].id);
    await expect(eerste).resolves.toEqual([]);
    const w = NepWorker.laatste;
    let fout: unknown;
    s.leesZxing(beeld(), undefined, 100, 1000).catch((e) => (fout = e));
    await vi.advanceTimersByTimeAsync(150);
    expect(fout).toBeInstanceOf(Error);
    expect(w.gestopt).toBe(true);
    // de volgende worker moet opnieuw laden en krijgt weer de ruime grens
    let fout2: unknown;
    s.leesZxing(beeld(), undefined, 100, 1000).catch((e) => (fout2 = e));
    expect(NepWorker.laatste).not.toBe(w);
    await vi.advanceTimersByTimeAsync(500);
    expect(fout2).toBeUndefined();
  });
});
