import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const vraag = vi.fn();
const staat = vi.fn(() => 'aan');
vi.mock('./ai', async (orig) => ({
  ...(await orig<typeof import('./ai')>()),
  aiStaat: () => staat(),
  vraagAnalyse: (...a: unknown[]) => vraag(...a),
}));
vi.mock('./beeld', async (orig) => ({ ...(await orig<typeof import('./beeld')>()), verkleind: async () => new Blob(['jpeg']) }));

const { legLiveTellingVast, nietTeTellen, opnieuwTellen, telStrips, telStripsLive, zetAantal } = await import('./stripsfoto');
const { TijdelijkeFout } = await import('./ai');
const { getDb, resetDbForTests } = await import('./db');
const { nieuweTelling, nieuwVak, rondTellingAf, TellingAfgerondFout } = await import('./counting');
const { setInstellingen } = await import('./settings');
import type { Doos } from './types';

const bron = { width: 100, height: 80 } as ImageBitmap;

async function doos(): Promise<Doos> {
  const t = await nieuweTelling('T');
  const v = await nieuwVak(t.id, 'V');
  const d: Doos = {
    id: 'd1',
    tellingId: t.id,
    vakId: v.id,
    soort: 'gs1',
    gtin: '08712755205976',
    status: 'aangebroken',
    telStatus: 'wachtrij',
    gescand: 1,
  };
  await (await getDb()).put('dozen', d);
  return d;
}

beforeEach(async () => {
  await resetDbForTests();
  vraag.mockReset();
  staat.mockReturnValue('aan');
  setInstellingen({ fotosBewaren: true, trainingsdata: true, drempel: 0.7 });
});

describe('strips tellen', () => {
  it('AI telt: aantal op het doosje, foto bewaard en gekoppeld', async () => {
    const d = await doos();
    vraag.mockResolvedValue({
      ok: true,
      taak: 'strips',
      model: 'm',
      pogingen: 1,
      antwoord: { strips: [{ totaal_kuipjes: 10, gevuld: 7 }], los: 1, totaal_gevuld: 8, zekerheid: 0.95, opmerking: '' },
    });
    const r = await telStrips(bron, { doos: d, context: { verpakking: 30 } });
    expect(r.aiStatus).toBe('klaar');
    const na = await (await getDb()).get('dozen', d.id);
    expect(na).toMatchObject({ aantal: 8, telStatus: 'geteld' });
    expect(na?.fotoIds).toHaveLength(1);
    expect((await (await getDb()).get('fotos', na!.fotoIds![0]))?.aiStatus).toBe('klaar');
  });

  it('handmatig corrigeren met trainingsdata aan: voorbeeld bewaard', async () => {
    const d = await doos();
    vraag.mockResolvedValue({
      ok: true,
      taak: 'strips',
      model: 'm',
      pogingen: 1,
      antwoord: { strips: [{ totaal_kuipjes: 10, gevuld: 7 }], los: 0, totaal_gevuld: 7, zekerheid: 0.95, opmerking: '' },
    });
    await telStrips(bron, { doos: d });
    await zetAantal(d.id, 9);
    const db = await getDb();
    expect(await db.get('dozen', d.id)).toMatchObject({ aantal: 9, aantalHandmatig: true });
    expect(await db.count('training')).toBe(1);
  });

  it('zonder AI, offline, fout of tijdelijke fout: met de hand invullen', async () => {
    const d = await doos();
    staat.mockReturnValue('geen_instelling');
    expect((await telStrips(bron, { doos: d })).aiStatus).toBe('geen_ai');
    staat.mockReturnValue('offline');
    expect((await telStrips(bron, { doos: d })).melding).toContain('Geen verbinding');
    staat.mockReturnValue('aan');
    vraag.mockResolvedValue({ ok: false, fout: 'kapot' });
    expect((await telStrips(bron, { doos: d })).melding).toContain('kapot');
    vraag.mockRejectedValue(new TijdelijkeFout('time-out'));
    expect((await telStrips(bron, { doos: d })).aiStatus).toBe('fout');
    vraag.mockRejectedValue(new Error('anders'));
    await expect(telStrips(bron, { doos: d })).rejects.toThrow('anders');
  });

  it('niet te tellen, opnieuw tellen, en afgeronde telling weigert', async () => {
    const d = await doos();
    await nietTeTellen(d.id);
    expect((await (await getDb()).get('dozen', d.id))?.telStatus).toBe('niet_te_tellen');
    await opnieuwTellen(d.id);
    expect((await (await getDb()).get('dozen', d.id))?.telStatus).toBe('wachtrij');
    await rondTellingAf(d.tellingId);
    await expect(zetAantal(d.id, 3)).rejects.toBeInstanceOf(TellingAfgerondFout);
  });
});

describe('live tellen', () => {
  const antwoord = { strips: [{ totaal_kuipjes: 10, gevuld: 7 }], los: 0, totaal_gevuld: 7, zekerheid: 0.95, opmerking: '' };

  it('telt zonder iets op te slaan; pas bij vastleggen komen foto en aantal bij het doosje', async () => {
    const d = await doos();
    vraag.mockResolvedValue({ ok: true, taak: 'strips', model: 'm', pogingen: 1, antwoord });
    const r = await telStripsLive(bron, { verpakking: 30 });
    expect(r.ok && r.telling.uitslag.aantal).toBe(7);
    const db = await getDb();
    expect(await db.count('fotos')).toBe(0);
    expect((await db.get('dozen', d.id))?.aantal).toBeUndefined();

    if (!r.ok) throw new Error('verwacht ok');
    await legLiveTellingVast(d, r.telling);
    await zetAantal(d.id, 6);
    const na = await db.get('dozen', d.id);
    expect(na).toMatchObject({ aantal: 6, aantalAi: 7, telStatus: 'geteld' });
    expect(na?.fotoIds).toHaveLength(1);
    expect(await db.count('training')).toBe(1); // AI zat ernaast: de live foto wordt een trainingsvoorbeeld
  });

  it('limiet of storing: geen fout maar een melding om even te wachten', async () => {
    vraag.mockRejectedValue(new TijdelijkeFout('Te veel verzoeken'));
    const r = await telStripsLive(bron);
    expect(r).toMatchObject({ ok: false, limiet: true });
  });
});
