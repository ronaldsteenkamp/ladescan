import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const vraag = vi.fn();
const staat = vi.fn(() => 'aan');
vi.mock('./ai', async (orig) => ({
  ...(await orig<typeof import('./ai')>()),
  aiStaat: () => staat(),
  vraagAnalyse: (...a: unknown[]) => vraag(...a),
}));
vi.mock('./beeld', async (orig) => ({
  ...(await orig<typeof import('./beeld')>()),
  annoteer: async (b: { width: number; height: number }) => ({ blob: new Blob(['geannoteerd']), breedte: b.width, hoogte: b.height }),
  verkleind: async () => new Blob(['klein']),
}));

const { analyseerVakfoto, noemVakNaarLade, nummerVolgorde, zetHandmatig } = await import('./vakfoto');
const { wachtrijItems } = await import('./aiwachtrij');
const { TijdelijkeFout } = await import('./ai');
const { getDb, resetDbForTests } = await import('./db');
const { dozenInTelling, nieuweTelling, nieuwVak, vakken } = await import('./counting');
const { setInstellingen } = await import('./settings');
const { GS } = await import('./gs1');

const bron = { width: 1000, height: 800 } as ImageBitmap;
const hoek = (x: number, y: number) => [
  { x, y },
  { x: x + 10, y },
  { x: x + 10, y: y + 10 },
  { x, y: y + 10 },
];
const code = (sn: string) => `0108712755205976` + `21${sn}${GS}17310600`;
const scanner = (dets: { text: string; x: number; y: number }[]) =>
  ({ leesBeeld: async () => dets.map((d) => ({ text: d.text, format: 'DataMatrix', hoeken: hoek(d.x, d.y) })) }) as never;
const vakAntwoord = (o: object = {}) => ({
  ok: true,
  taak: 'vak',
  model: 'm',
  pogingen: 1,
  antwoord: { doosjes_met_nummer: [], doosjes_zonder_code: [], lade_label: '', andere_ladelabels: [], opmerking: '', ...o },
});

beforeEach(async () => {
  await resetDbForTests();
  vraag.mockReset();
  staat.mockReturnValue('aan');
  setInstellingen({ fotosBewaren: true, drempel: 0.7 });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 10, height: 10, close() {} }));
});

async function opzet() {
  const t = await nieuweTelling('T');
  const v = await nieuwVak(t.id, 'Vak 1');
  return { t, v };
}

describe('vakfoto', () => {
  it('nummert rij voor rij van links naar rechts', () => {
    const d = (x: number, y: number) => ({ text: `${x},${y}`, format: '', hoeken: hoek(x, y) });
    expect(nummerVolgorde([d(500, 10), d(10, 500), d(10, 10)], 800).map((x) => x.text)).toEqual(['10,10', '500,10', '10,500']);
  });

  it('codes registreren, nummers naar de AI, oordeel per nummer, ladeletters als vaknaam', async () => {
    const { t, v } = await opzet();
    vraag.mockResolvedValue(
      vakAntwoord({
        doosjes_met_nummer: [
          { nr: 1, elastiek: true, zekerheid: 0.9 },
          { nr: 2, elastiek: false, zekerheid: 0.9 },
        ],
        lade_label: 'EMTR',
      }),
    );
    const r = await analyseerVakfoto(
      bron,
      scanner([
        { text: code('A'), x: 10, y: 10 },
        { text: code('B'), x: 500, y: 10 },
        { text: code('A'), x: 10, y: 10 },
      ]),
      { tellingId: t.id, vakId: v.id },
    );
    expect(r.aiStatus).toBe('klaar');
    expect(r.codes.map((c) => c.nr)).toEqual([1, 2]);
    const dozen = await dozenInTelling(t.id);
    expect(dozen.map((d) => d.status).sort()).toEqual(['aangebroken', 'vol']);
    expect((await vakken(t.id))[0].naam).toContain('EMTR');
    const foto = await (await getDb()).get('fotos', r.fotoId!);
    expect(foto).toMatchObject({ aiStatus: 'klaar', soort: 'vak' });
  });

  it('zonder AI: doosjes "onbekend"', async () => {
    const { t, v } = await opzet();
    staat.mockReturnValue('geen_instelling');
    const r = await analyseerVakfoto(bron, scanner([{ text: code('A'), x: 10, y: 10 }]), { tellingId: t.id, vakId: v.id });
    expect(r.aiStatus).toBe('geen_ai');
    expect((await dozenInTelling(t.id))[0].status).toBe('onbekend');
  });

  it('offline of tijdelijke fout: in de AI-wachtrij', async () => {
    const { t, v } = await opzet();
    staat.mockReturnValue('offline');
    expect((await analyseerVakfoto(bron, scanner([{ text: code('A'), x: 10, y: 10 }]), { tellingId: t.id, vakId: v.id })).aiStatus).toBe(
      'wacht',
    );
    staat.mockReturnValue('aan');
    vraag.mockRejectedValue(new TijdelijkeFout('time-out'));
    expect((await analyseerVakfoto(bron, scanner([]), { tellingId: t.id, vakId: v.id })).aiStatus).toBe('wacht');
    expect(await wachtrijItems()).toHaveLength(2);
  });

  it('mislukte analyse: melding, foto met fout', async () => {
    const { t, v } = await opzet();
    vraag.mockResolvedValue({ ok: false, fout: 'geweigerd' });
    const r = await analyseerVakfoto(bron, scanner([]), { tellingId: t.id, vakId: v.id });
    expect(r).toMatchObject({ aiStatus: 'fout', melding: expect.stringContaining('Analyse lukt nu niet (geweigerd)') });
  });

  it('testpagina (zonder telling): niets opgeslagen', async () => {
    vraag.mockResolvedValue(vakAntwoord({ lade_label: 'A-C' }));
    const r = await analyseerVakfoto(bron, scanner([{ text: code('A'), x: 10, y: 10 }]));
    expect(r.melding).toContain('A–C');
    expect(await (await getDb()).count('dozen')).toBe(0);
  });

  it('ladeletters: bestaande naam krijgt volgend nummer; vak met label wordt niet hernoemd', async () => {
    const { t, v } = await opzet();
    const w = await nieuwVak(t.id, 'Vak 2');
    expect(await noemVakNaarLade(v.id, 'A-C')).toBe('A–C');
    expect(await noemVakNaarLade(w.id, 'A-C')).toBe('A–C');
    const namen = (await vakken(t.id)).map((x) => x.naam);
    expect(new Set(namen).size).toBe(2);
    expect(await noemVakNaarLade(v.id, 'D-F')).toBeUndefined();
    expect(await noemVakNaarLade(v.id, '')).toBeUndefined();
  });

  it('handmatig vol/aangebroken zetten', async () => {
    const { t, v } = await opzet();
    await analyseerVakfoto(bron, scanner([{ text: code('A'), x: 10, y: 10 }]), { tellingId: t.id, vakId: v.id, metAi: false });
    const [d] = await dozenInTelling(t.id);
    await zetHandmatig(d.id, 'aangebroken');
    expect((await dozenInTelling(t.id))[0]).toMatchObject({ status: 'aangebroken', handmatig: true, telStatus: 'wachtrij' });
    await zetHandmatig(d.id, 'vol');
    expect((await dozenInTelling(t.id))[0]).toMatchObject({ status: 'vol', telStatus: 'niet_nodig' });
  });
});
