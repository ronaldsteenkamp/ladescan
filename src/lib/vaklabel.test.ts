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
vi.mock('../scan/scanner', () => ({ LABEL_FORMATEN: [] }));

const { herkenVaklabel, kiesOfMaakVak, normLabel, uitCode } = await import('./vaklabel');
const { resetDbForTests } = await import('./db');
const { nieuweTelling, nieuwVak, vakken } = await import('./counting');
const { importeerProducten } = await import('./products');
const { TijdelijkeFout } = await import('./ai');

const bron = { width: 100, height: 80 } as ImageBitmap;
const scanner = (codes: { text: string }[]) =>
  ({
    leesBeeld: async () =>
      codes.map((c, i) => ({
        ...c,
        format: 'QRCode',
        hoeken: [
          { x: 0, y: 0 },
          { x: 10 + i, y: 0 },
          { x: 10 + i, y: 10 + i },
          { x: 0, y: 10 + i },
        ],
      })),
  }) as never;
const label = (o: Partial<{ lade: string; vak: string; product: string }>) => ({
  ok: true,
  taak: 'label',
  model: 'm',
  pogingen: 1,
  antwoord: { lade: '', vak: '', product: '', tekst: '', zekerheid: 0.9, ...o },
});

beforeEach(async () => {
  await resetDbForTests();
  vraag.mockReset();
  staat.mockReturnValue('aan');
});

describe('vaklabel', () => {
  it('normLabel en uitCode', async () => {
    expect(normLabel(' Lade F – vak 3! ')).toBe('lade f vak 3');
    await importeerProducten([{ gtin: '08712755205976', naam: 'Iets 30 tabl' }], true);
    expect(await uitCode('8712755205976')).toEqual({ sleutel: 'gtin:08712755205976', naam: 'Iets 30 tabl' });
    expect((await uitCode('F3')).sleutel).toBe('code:F3');
    expect((await uitCode('x'.repeat(50))).naam).toHaveLength(38);
  });

  it('code op het label: vak gekozen of aangemaakt, tweede keer hetzelfde vak', async () => {
    const t = await nieuweTelling('T');
    const a = await herkenVaklabel(bron, scanner([{ text: 'F3' }]), t.id);
    expect(a).toMatchObject({ ok: true, nieuw: true, bron: 'code' });
    const b = await herkenVaklabel(bron, scanner([{ text: 'F3' }]), t.id);
    expect(b).toMatchObject({ ok: true, nieuw: false });
    expect(await vakken(t.id)).toHaveLength(1);
  });

  it('bestaand vak met dezelfde naam krijgt het label', async () => {
    const t = await nieuweTelling('T');
    const v = await nieuwVak(t.id, 'F3');
    expect((await kiesOfMaakVak(t.id, 'code:F3', 'F3')).vak.id).toBe(v.id);
    expect((await vakken(t.id))[0].label).toBe('code:F3');
  });

  it('zonder code: AI leest ladeletters, vaknaam of niets', async () => {
    const t = await nieuweTelling('T');
    vraag.mockResolvedValueOnce(label({ lade: 'A-C', vak: '2' }));
    expect(await herkenVaklabel(bron, scanner([]), t.id)).toMatchObject({ ok: true, bron: 'ai', lade: 'A–C' });
    vraag.mockResolvedValueOnce(label({ vak: 'Vak 9' }));
    expect(await herkenVaklabel(bron, scanner([]), t.id)).toMatchObject({ ok: true, tekst: 'Vak 9' });
    vraag.mockResolvedValueOnce(label({}));
    expect(await herkenVaklabel(bron, scanner([]), t.id)).toMatchObject({ ok: false });
    vraag.mockResolvedValueOnce({ ok: false, fout: 'kapot' });
    expect(await herkenVaklabel(bron, scanner([]), t.id)).toMatchObject({ ok: false, fout: 'Label niet gelezen: kapot' });
    vraag.mockRejectedValueOnce(new TijdelijkeFout('offline'));
    expect((await herkenVaklabel(bron, scanner([]), t.id)).ok).toBe(false);
    staat.mockReturnValue('geen_instelling');
    expect(await herkenVaklabel(bron, scanner([]), t.id)).toMatchObject({ ok: false, fout: expect.stringContaining('analyse staat uit') });
  });
});
