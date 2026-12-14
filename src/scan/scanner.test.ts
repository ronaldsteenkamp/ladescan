import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Nep-Worker: meldt zich alleen klaar en antwoordt alleen als de test dat zegt. */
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
  klaar(fout?: string) {
    this.onmessage?.({ data: { klaar: true, fout } } as MessageEvent);
  }
  antwoord(id: number) {
    this.onmessage?.({ data: { id, resultaten: [] } } as MessageEvent);
  }
}

const beeld = () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }) as ImageData;

describe('Scanner: laden, time-out en herstart', () => {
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

  it('stuurt pas een beeld als de worker zich klaar meldt, en geeft hem de tijd om te laden', async () => {
    const { Scanner } = await import('./scanner');
    const s = new Scanner();
    let uitslag: unknown;
    void s.leesZxing(beeld(), undefined, 100, 1000).then((r) => (uitslag = r));
    await vi.advanceTimersByTimeAsync(500);
    const w = NepWorker.laatste;
    expect(w.vragen).toHaveLength(0); // nog niets gestuurd: zou in WebKit verloren kunnen gaan
    expect(s.herstarts).toBe(0);
    w.klaar();
    await vi.advanceTimersByTimeAsync(0);
    expect(w.vragen).toHaveLength(1);
    w.antwoord(w.vragen[0].id);
    await vi.advanceTimersByTimeAsync(0);
    expect(uitslag).toEqual([]);
  });

  it('herstart een worker die niet laadt of het laden niet haalt', async () => {
    const { Scanner } = await import('./scanner');
    const s = new Scanner();
    let fout: unknown;
    s.leesZxing(beeld(), undefined, 100, 1000).catch((e) => (fout = e));
    await vi.advanceTimersByTimeAsync(1100);
    expect(fout).toBeInstanceOf(Error);
    expect(s.herstarts).toBe(1);

    let fout2: unknown;
    s.leesZxing(beeld(), undefined, 100, 1000).catch((e) => (fout2 = e));
    NepWorker.laatste.klaar('WASM kapot');
    await vi.advanceTimersByTimeAsync(0);
    expect(fout2).toBeInstanceOf(Error);
    expect(s.herstarts).toBe(2);
  });

  it('herstart een geladen worker die vastloopt na de korte grens, en de nieuwe laadt opnieuw', async () => {
    const { Scanner } = await import('./scanner');
    const s = new Scanner();
    const p = s.leesZxing(beeld(), undefined, 100, 1000);
    const w = NepWorker.laatste;
    w.klaar();
    await vi.advanceTimersByTimeAsync(0);
    w.antwoord(w.vragen[0].id);
    await expect(p).resolves.toEqual([]);

    let fout: unknown;
    s.leesZxing(beeld(), undefined, 100, 1000).catch((e) => (fout = e));
    await vi.advanceTimersByTimeAsync(150);
    expect(fout).toBeInstanceOf(Error);
    expect(w.gestopt).toBe(true);

    let fout2: unknown;
    s.leesZxing(beeld(), undefined, 100, 1000).catch((e) => (fout2 = e));
    expect(NepWorker.laatste).not.toBe(w);
    await vi.advanceTimersByTimeAsync(500);
    expect(fout2).toBeUndefined();
  });
});
