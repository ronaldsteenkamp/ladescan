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
}));

const { analyseerKoppelfoto, nummerVolgorde } = await import('./koppelfoto');
const { resetAssortimentCache } = await import('./assortiment');
const { TijdelijkeFout } = await import('./ai');
const { getDb, resetDbForTests } = await import('./db');
const { GS } = await import('./gs1');
const { getProduct } = await import('./products');

const bron = { width: 1000, height: 800 } as ImageBitmap;
const hoek = (x: number, y: number) => [
  { x, y },
  { x: x + 10, y },
  { x: x + 10, y: y + 10 },
  { x, y: y + 10 },
];
const GTIN = '08712755205976'; // staat niet in de productlijst
const code = (sn: string) => `01${GTIN}21${sn}${GS}17310600`;
const scanner = (dets: { text: string; x: number; y: number }[]) =>
  ({ leesBeeld: async () => dets.map((d) => ({ text: d.text, format: 'DataMatrix', hoeken: hoek(d.x, d.y) })) }) as never;
const A = { text: code('A'), x: 10, y: 10 };
const opdruk = { naam: 'Testamol', sterkte: '500 mg', verpakking: '50 tabletten', rvg: '99001', product_zekerheid: 0.9 };
const antwoord = {
  ok: true,
  taak: 'vak',
  model: 'm',
  pogingen: 1,
  antwoord: {
    doosjes_met_nummer: [{ nr: 1, elastiek: false, zekerheid: 0.9, ...opdruk }],
    doosjes_zonder_code: [],
    lade_label: '',
    andere_ladelabels: [],
    opmerking: '',
  },
};

beforeEach(async () => {
  await resetDbForTests();
  resetAssortimentCache();
  await (await getDb()).put('assortiment', { zi: '90000011', rvg: '99001', naam: 'TESTAMOL TABLET 500MG', verpakking: 50 });
  vraag.mockReset();
  staat.mockReturnValue('aan');
});

describe('koppelen met foto’s', () => {
  it('nummert rij voor rij van links naar rechts', () => {
    const d = (x: number, y: number) => ({ text: `${x},${y}`, format: '', hoeken: hoek(x, y) });
    expect(nummerVolgorde([d(500, 10), d(10, 500), d(10, 10)], 800).map((x) => x.text)).toEqual(['10,10', '500,10', '10,500']);
  });

  it('laat de AI de opdruk lezen, koppelt de GTIN en slaat geen doosjes of foto op', async () => {
    vraag.mockResolvedValue(antwoord);
    const r = await analyseerKoppelfoto(bron, scanner([A, A, { text: 'geen code', x: 500, y: 10 }]));
    expect(r).toEqual({ codes: 1, onbekend: 1, mislukt: false, koppeling: { gekoppeld: 1, voorstellen: 0 } });
    expect(vraag.mock.calls[0][0]).toBe('vak');
    expect(vraag.mock.calls[0][2]).toEqual({ nummers: [{ nr: 1, naam: undefined, lezen: true }] });
    expect(await getProduct(GTIN)).toMatchObject({ zi: '90000011', naam: 'TESTAMOL TABLET 500MG' });
    const db = await getDb();
    expect([await db.count('dozen'), await db.count('fotos'), await db.count('aiWachtrij')]).toEqual([0, 0, 0]);
  });

  it('alles al bekend, of geen code op de foto: de AI wordt niet gevraagd', async () => {
    await (await getDb()).put('producten', { gtin: GTIN, naam: 'Testamol', zi: '90000011' });
    expect(await analyseerKoppelfoto(bron, scanner([A]))).toEqual({ codes: 1, onbekend: 0, mislukt: false });
    expect(await analyseerKoppelfoto(bron, scanner([]))).toEqual({ codes: 0, onbekend: 0, mislukt: false });
    expect(vraag).not.toHaveBeenCalled();
  });

  it('offline, geweigerd of time-out: mislukt, en er wordt niets gekoppeld', async () => {
    staat.mockReturnValue('offline');
    expect((await analyseerKoppelfoto(bron, scanner([A]))).mislukt).toBe(true);
    expect(vraag).not.toHaveBeenCalled();
    staat.mockReturnValue('aan');
    vraag.mockResolvedValueOnce({ ok: false, fout: 'geweigerd' });
    expect((await analyseerKoppelfoto(bron, scanner([A]))).mislukt).toBe(true);
    vraag.mockRejectedValueOnce(new TijdelijkeFout('time-out'));
    expect((await analyseerKoppelfoto(bron, scanner([A]))).mislukt).toBe(true);
    expect((await getProduct(GTIN)).onbekend).toBe(true);
  });
});
