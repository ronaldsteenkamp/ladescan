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

const { analyseerVakfoto, koppelMelding, noemVakNaarLade, nummerVolgorde, zetHandmatig } = await import('./vakfoto');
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
  setInstellingen({ fotosBewaren: true });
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

describe('melding na koppelen', () => {
  it('telt gekoppelde producten en voorstellen, of niets', () => {
    expect(koppelMelding(undefined)).toBeUndefined();
    expect(koppelMelding({ gekoppeld: 0, voorstellen: 0 })).toBeUndefined();
    expect(koppelMelding({ gekoppeld: 1, voorstellen: 0 })).toBe('1 onbekend product gekoppeld via de opdruk');
    expect(koppelMelding({ gekoppeld: 2, voorstellen: 1 })).toBe(
      '2 onbekende producten gekoppeld via de opdruk · 1 voorstel om te koppelen (Instellingen → Productbestand)',
    );
  });
});

describe('onbekende GTIN koppelen via de opdruk', () => {
  const GTIN = '08712755205976'; // de GTIN in code(): staat niet in de productlijst
  const opdruk = { naam: 'Testamol', sterkte: '500 mg', verpakking: '50 tabletten', rvg: '99001', product_zekerheid: 0.9 };

  beforeEach(async () => {
    const { resetAssortimentCache } = await import('./assortiment');
    resetAssortimentCache();
    await (await getDb()).put('assortiment', { zi: '90000011', rvg: '99001', naam: 'TESTAMOL TABLET 500MG', verpakking: 50 });
  });

  it('bij tellen: de AI leest de opdruk van onbekende nummers en de GTIN wordt gekoppeld', async () => {
    const { t, v } = await opzet();
    vraag.mockResolvedValue(vakAntwoord({ doosjes_met_nummer: [{ nr: 1, elastiek: false, zekerheid: 0.9, ...opdruk }] }));
    const r = await analyseerVakfoto(bron, scanner([{ text: code('A'), x: 10, y: 10 }]), { tellingId: t.id, vakId: v.id });
    expect(vraag.mock.calls[0][2]).toEqual({ nummers: [{ nr: 1, naam: undefined, lezen: true }] });
    expect(r.koppeling).toEqual({ gekoppeld: 1, voorstellen: 0 });
    expect(r.melding).toContain('1 onbekend product gekoppeld');
    const { getProduct } = await import('./products');
    expect(await getProduct(GTIN)).toMatchObject({ zi: '90000011', naam: 'TESTAMOL TABLET 500MG' });
  });

  it('bekende GTIN (met ZI): geen "lezen", en de koppelmodus slaat de AI over', async () => {
    await (await getDb()).put('producten', { gtin: GTIN, naam: 'Testamol', zi: '90000011' });
    const r = await analyseerVakfoto(bron, scanner([{ text: code('A'), x: 10, y: 10 }]), { koppelen: true, alleenBijOnbekend: true });
    expect(vraag).not.toHaveBeenCalled();
    expect(r.melding).toBe('Alle codes op deze foto zijn al bekend.');
    expect((await analyseerVakfoto(bron, scanner([]), { alleenBijOnbekend: true })).melding).toMatch(/Geen DataMatrix/);
  });

  it('koppelmodus zonder telling: wel koppelen; testpagina: niet', async () => {
    vraag.mockResolvedValue(vakAntwoord({ doosjes_met_nummer: [{ nr: 1, elastiek: false, zekerheid: 0.9, ...opdruk }] }));
    const { getProduct } = await import('./products');
    await analyseerVakfoto(bron, scanner([{ text: code('A'), x: 10, y: 10 }]));
    expect((await getProduct(GTIN)).onbekend).toBe(true);
    const r = await analyseerVakfoto(bron, scanner([{ text: code('A'), x: 10, y: 10 }]), { koppelen: true });
    expect(r.koppeling?.gekoppeld).toBe(1);
    expect(await (await getDb()).count('dozen')).toBe(0);
  });

  it('offline: de wachtrij onthoudt de GTIN per nummer en koppelt na de analyse', async () => {
    const { t, v } = await opzet();
    staat.mockReturnValue('offline');
    await analyseerVakfoto(bron, scanner([{ text: code('A'), x: 10, y: 10 }]), { tellingId: t.id, vakId: v.id });
    expect((await (await getDb()).getAll('aiWachtrij'))[0].nrNaarGtin).toEqual({ 1: GTIN });
    staat.mockReturnValue('aan');
    vraag.mockResolvedValue(vakAntwoord({ doosjes_met_nummer: [{ nr: 1, elastiek: false, zekerheid: 0.9, ...opdruk }] }));
    const { verwerkWachtrij } = await import('./aiwachtrij');
    expect(await verwerkWachtrij()).toBe(1);
    const { getProduct } = await import('./products');
    expect((await getProduct(GTIN)).zi).toBe('90000011');
  });
});

describe('elk doosje telt één keer in de lade', () => {
  const GTIN = '08712755205976';
  const zonder = (naam: string, sterkte: string, box = [60, 60, 20, 20]) => ({
    box,
    naam,
    sterkte,
    verpakking: '',
    rvg: '',
    elastiek: false,
    zekerheid: 0.9,
    product_zekerheid: 0.9,
  });
  async function lade() {
    await (await getDb()).put('producten', { gtin: GTIN, naam: 'LEVOTHYROXINE TEVA TABLET 25MCG', zi: '90000025' });
    const t = await nieuweTelling('T');
    const v1 = await nieuwVak(t.id, 'Lade A-01 – vak 1');
    const v2 = await nieuwVak(t.id, 'Lade A-01 – vak 2');
    const foto = (vakId: string, codes: { text: string; x: number; y: number }[], antwoord: object) => {
      vraag.mockResolvedValueOnce(vakAntwoord(antwoord));
      return analyseerVakfoto(bron, scanner(codes), { tellingId: t.id, vakId });
    };
    return { t, v1, v2, foto };
  }

  it('doosje met code ook op de foto van vak 2: krijgt een nummer en telt niet nog eens', async () => {
    const { t, v1, v2, foto } = await lade();
    await foto(v1.id, [{ text: code('A'), x: 10, y: 10 }], {});
    const r = await foto(v2.id, [{ text: code('A'), x: 10, y: 10 }], {});
    expect(r.codes).toMatchObject([{ nr: 1, elders: true }]);
    expect(vraag.mock.calls[1][2]).toMatchObject({ nummers: [{ nr: 1 }] });
    expect(await dozenInTelling(t.id)).toHaveLength(1);
  });

  it('code op foto 1 gelezen, op foto 2 niet: de AI ziet hetzelfde doosje aan de opdruk', async () => {
    const { t, v1, v2, foto } = await lade();
    await foto(v1.id, [{ text: code('A'), x: 10, y: 10 }], {});
    await foto(v2.id, [], { doosjes_zonder_code: [zonder('Levothyroxinenatrium Teva', '25 microgram')] });
    expect(await dozenInTelling(t.id)).toHaveLength(1);
  });

  it('doosje zonder code op twee foto’s telt één keer; een andere sterkte telt apart', async () => {
    const { t, v1, v2, foto } = await lade();
    await foto(v1.id, [], { doosjes_zonder_code: [zonder('Levothyroxine Teva', '50 microgram')] });
    await foto(v2.id, [], {
      doosjes_zonder_code: [zonder('Levothyroxine Teva', '50 microgram'), zonder('Levothyroxine Teva', '75 microgram', [10, 10, 20, 20])],
    });
    expect((await dozenInTelling(t.id)).map((d) => d.gelezen?.sterkte).sort()).toEqual(['50 microgram', '75 microgram']);
  });

  it('op foto 1 zonder code, op foto 2 wel gelezen: de code vervangt het', async () => {
    const { t, v1, v2, foto } = await lade();
    await foto(v1.id, [], { doosjes_zonder_code: [zonder('Levothyroxine Teva', '25 microgram')] });
    await foto(v2.id, [{ text: code('A'), x: 10, y: 10 }], {});
    expect((await dozenInTelling(t.id)).map((d) => d.soort)).toEqual(['gs1']);
  });

  it('genummerd doosje plus een extra doosje van hetzelfde product: samen twee', async () => {
    const { t, v1, foto } = await lade();
    await foto(v1.id, [{ text: code('A'), x: 100, y: 100 }], { doosjes_zonder_code: [zonder('Levothyroxine Teva', '25 microgram')] });
    expect(await dozenInTelling(t.id)).toHaveLength(2);
  });

  it('een andere lade telt apart, en onleesbare doosjes in twee vakken ook', async () => {
    const { t, v1, v2, foto } = await lade();
    const v3 = await nieuwVak(t.id, 'Lade A-02 – vak 1');
    for (const v of [v1, v3]) await foto(v.id, [], { doosjes_zonder_code: [zonder('Levothyroxine Teva', '50 microgram')] });
    expect(await dozenInTelling(t.id)).toHaveLength(2);
    for (const v of [v1, v2]) await foto(v.id, [], { doosjes_zonder_code: [zonder('', '')] });
    expect(await dozenInTelling(t.id)).toHaveLength(4);
  });

  it('schotjes: plek per doosje, en de foto van het eerste vak gaat voor', async () => {
    const { t, v1, v2, foto } = await lade();
    const nrs = { doosjes_met_nummer: [{ nr: 1, elastiek: false, zekerheid: 0.9 }] };
    const vakken = [{ box: [0, 0, 50, 100] }, { box: [50, 0, 50, 100] }];
    await foto(v1.id, [{ text: code('A'), x: 700, y: 100 }], { ...nrs, vakken });
    await foto(v2.id, [{ text: code('A'), x: 100, y: 100 }], { ...nrs, vakken });
    expect((await dozenInTelling(t.id))[0].plek).toMatchObject({ foto: 1, schotvak: 1, kolom: 1 });
  });

  it('ladeletters op het front hernoemen een vak uit de ladekast niet', async () => {
    const { maakKast } = await import('./kast');
    await maakKast({ rijen: 1, kolommen: 1, nummering: 'rij' });
    const { t, v1 } = await lade();
    expect(await noemVakNaarLade(v1.id, 'L')).toBeUndefined();
    expect((await vakken(t.id))[0].naam).toBe('Lade A-01 – vak 1');
  });
});
