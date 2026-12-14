import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const vraag = vi.fn();
vi.mock('./ai', async (orig) => {
  const echt = await orig<typeof import('./ai')>();
  return { ...echt, aiStaat: () => 'aan', vraagAnalyse: (...a: unknown[]) => vraag(...a) };
});

const { MAX_POGINGEN, WACHTRIJ_MAX, verwerkWachtrij, wachttijd, zetInWachtrij, wachtrijItems, probeerOpnieuw } =
  await import('./aiwachtrij');
const { TijdelijkeFout } = await import('./ai');
const { getDb, resetDbForTests } = await import('./db');
import type { AiTaak } from './types';

const taak = (id: string, gemaakt = 0): AiTaak => ({
  id,
  gemaakt,
  soort: 'vak',
  fotoId: '',
  tellingId: 't',
  vakId: 'v',
  beeld: new Blob(['x']),
  context: { nummers: [] },
  nrNaarDoos: {},
  pogingen: 0,
});
const leeg = { doosjes_met_nummer: [], doosjes_zonder_code: [], lade_label: '', andere_ladelabels: [], opmerking: '' };

beforeEach(async () => {
  await resetDbForTests();
  vraag.mockReset();
});

describe('AI-wachtrij', () => {
  it('back-off verdubbelt en is begrensd', () => {
    expect([1, 2, 3, 4].map(wachttijd)).toEqual([30_000, 60_000, 120_000, 240_000]);
    expect(wachttijd(20)).toBe(30 * 60_000);
  });

  it('begrensd: boven het maximum wordt niets toegevoegd', async () => {
    for (let i = 0; i < WACHTRIJ_MAX; i++) expect(await zetInWachtrij(taak(`t${i}`))).toBe(true);
    expect(await zetInWachtrij(taak('teveel'))).toBe(false);
    expect(await (await getDb()).count('aiWachtrij')).toBe(WACHTRIJ_MAX);
  });

  it('tijdelijke fout: poging telt, wacht met back-off, stopt na de eerste fout', async () => {
    await zetInWachtrij(taak('a', 1));
    await zetInWachtrij(taak('b', 2));
    vraag.mockRejectedValue(new TijdelijkeFout('offline'));
    expect(await verwerkWachtrij(1000)).toBe(0);
    expect(vraag).toHaveBeenCalledTimes(1);
    const [a] = await wachtrijItems();
    expect(a).toMatchObject({ id: 'a', pogingen: 1, status: 'wacht', volgendePoging: 1000 + 30_000, laatsteFout: 'offline' });
    // nog niet aan de beurt: a wordt overgeslagen, b geprobeerd
    vraag.mockClear();
    await verwerkWachtrij(2000);
    expect(vraag).toHaveBeenCalledTimes(1);
  });

  it(`na ${6} mislukte pogingen: status mislukt, niet meer automatisch`, async () => {
    await zetInWachtrij(taak('a'));
    vraag.mockRejectedValue(new TijdelijkeFout('time-out'));
    let nu = 0;
    for (let i = 0; i < MAX_POGINGEN; i++) {
      await verwerkWachtrij(nu);
      nu += 60 * 60_000;
    }
    expect((await wachtrijItems())[0]).toMatchObject({ status: 'mislukt', pogingen: MAX_POGINGEN });
    vraag.mockClear();
    await verwerkWachtrij(nu);
    expect(vraag).not.toHaveBeenCalled();
    await probeerOpnieuw('a');
    vraag.mockResolvedValue({ ok: true, taak: 'vak', antwoord: leeg, model: 'm', pogingen: 1 });
    expect(await verwerkWachtrij(nu)).toBe(1);
    expect(await wachtrijItems()).toEqual([]);
  });

  it('blijvende fout bij één item: dat item mislukt, de rest gaat door', async () => {
    await zetInWachtrij(taak('a', 1));
    await zetInWachtrij(taak('b', 2));
    vraag
      .mockRejectedValueOnce(new Error('kapot'))
      .mockResolvedValueOnce({ ok: true, taak: 'vak', antwoord: leeg, model: 'm', pogingen: 1 });
    expect(await verwerkWachtrij(0)).toBe(1);
    expect(await wachtrijItems()).toEqual([expect.objectContaining({ id: 'a', status: 'mislukt' })]);
  });

  it('geweigerd/ongeldig antwoord: item verdwijnt (foto krijgt de fout)', async () => {
    await zetInWachtrij(taak('a'));
    vraag.mockResolvedValue({ ok: false, fout: 'geweigerd', code: 'geweigerd' });
    expect(await verwerkWachtrij(0)).toBe(1);
    expect(await wachtrijItems()).toEqual([]);
  });
});
