import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { extraDoos, KolomVolger } from '../herkenning/volger';
import type { Gs1Data } from './gs1';
import { nieuweTelling, verwijderTelling } from './counting';
import { getDb, resetDbForTests } from './db';
import { bewaarConcept, leesConcept, openOpnames, wisConcept, type FilmConcept } from './filmconcept';
import type { VoorlopigeTelling } from './stripsfoto';
import type { Lade } from './types';

const code = (serial: string) => ({ gtin: '08712345000011', serial, lot: 'LOT1', raw: serial }) as Gs1Data;
const lees = (v: KolomVolger, serie: string, y: number, nu: number) =>
  v.codes([{ data: code(serie), midden: { x: 100, y }, maat: 40 }], { ...v.offset }, nu);
function gefilmd(): KolomVolger {
  const v = new KolomVolger();
  lees(v, 'A1', 100, 50_000);
  v.beweeg(0, -300);
  lees(v, 'A2', 120, 51_000);
  return v;
}
const concept = (volger: KolomVolger, extra: Partial<FilmConcept> = {}): FilmConcept => ({
  tellingId: 't1',
  ladeId: 'l1',
  kolom: 0,
  op: 1,
  fase: 'filmen',
  klaar: [],
  volger: volger.stand(),
  ...extra,
});

beforeEach(async () => {
  await resetDbForTests();
  await (await getDb()).put('laden', { id: 'l1', kastId: 'k1', nummer: 'A-02' } as Lade);
});

describe('een opname die nog niet is opgeslagen', () => {
  it('gaat na het terughalen verder waar hij was: niets dubbel, en nieuwe doosjes krijgen een eigen nummer', async () => {
    const v = gefilmd();
    v.dozen[0].status = 'aangebroken';
    v.dozen[0].strips = { aantal: 7 };
    await bewaarConcept(concept(v, { fase: 'nakijken', klaar: ['x'] }));
    const c = (await leesConcept('t1', 'l1', 0))!;
    expect(c).toMatchObject({ fase: 'nakijken', klaar: ['x'] });
    const w = KolomVolger.herstel(c.volger);
    expect(w.dozen.map((d) => [d.sleutel, d.status, d.strips?.aantal, d.plek])).toEqual(
      v.dozen.map((d) => [d.sleutel, d.status, d.strips?.aantal, d.plek]),
    );
    // na opnieuw openen begint de klok van de pagina weer bij nul
    expect(lees(w, 'A2', 120, 10)).toEqual([]);
    expect(lees(w, 'A3', 400, 20)).toHaveLength(1);
    w.dozen.push(extraDoos({}));
    expect(new Set(w.dozen.map((d) => d.id)).size).toBe(4);
    w.plaats();
    expect(w.dozen.every((d) => Number.isFinite(d.plek.y))).toBe(true);
  });

  it('bewaart een stripfoto zonder Blob (Safari weigert die) en geeft hem heel terug', async () => {
    const v = gefilmd();
    const telling = { beeld: new Blob(['jpeg'], { type: 'image/jpeg' }) } as VoorlopigeTelling;
    v.dozen[0].strips = { aantal: 8, telling };
    v.dozen[1].invoer = { telling };
    await bewaarConcept(concept(v));
    const ruw = (await (await getDb()).get('meta', 'film:t1:l1:0'))!.waarde as FilmConcept;
    expect(ruw.volger.dozen[0].strips!.telling!.beeld).toEqual({ data: expect.any(ArrayBuffer), type: 'image/jpeg' });
    const [a, b] = (await leesConcept('t1', 'l1', 0))!.volger.dozen;
    for (const beeld of [a.strips!.telling!.beeld, b.invoer!.telling!.beeld]) {
      expect(beeld.type).toBe('image/jpeg');
      expect(await beeld.text()).toBe('jpeg');
    }
    expect(a.strips!.aantal).toBe(8);
  });

  it('komt niet terug als er bij het wissen nog een bewaaractie liep', async () => {
    const bezig = bewaarConcept(concept(gefilmd()));
    await wisConcept({ tellingId: 't1', ladeId: 'l1', kolom: 0 });
    await bezig;
    expect(await leesConcept('t1', 'l1', 0)).toBeUndefined();
  });

  it('verandert niet meer mee nadat hij is bewaard', () => {
    const v = gefilmd();
    const s = v.stand();
    v.dozen[0].status = 'aangebroken';
    expect(s.dozen[0].status).toBe('vol');
  });

  it('hoort bij zijn eigen telling en kolom', async () => {
    await bewaarConcept(concept(gefilmd()));
    expect(await leesConcept('t2', 'l1', 0)).toBeUndefined();
    expect(await leesConcept('t1', 'l1', 1)).toBeUndefined();
    expect(await openOpnames('t2')).toEqual([]);
    expect(await openOpnames('t1')).toMatchObject([{ nummer: 'A-02', kolom: 0, aantal: 2 }]);
  });

  it('van voordat er een telling was, blijft vindbaar als die er daarna wel is', async () => {
    await bewaarConcept(concept(gefilmd(), { tellingId: undefined }));
    expect(await leesConcept('t1', 'l1', 0)).toBeDefined();
    expect(await openOpnames('t1')).toHaveLength(1);
  });

  it('verdwijnt na opslaan, en met de telling mee; die van een andere telling blijft', async () => {
    const [a, b] = [await nieuweTelling('a'), await nieuweTelling('b')];
    for (const t of [a, b]) await bewaarConcept(concept(gefilmd(), { tellingId: t.id }));
    await verwijderTelling(a.id);
    expect(await leesConcept(a.id, 'l1', 0)).toBeUndefined();
    expect(await leesConcept(b.id, 'l1', 0)).toBeDefined();
    await wisConcept({ tellingId: b.id, ladeId: 'l1', kolom: 0 });
    expect(await openOpnames(b.id)).toEqual([]);
  });

  it('van een verwijderde lade staat niet meer in de lijst', async () => {
    await bewaarConcept(concept(gefilmd(), { ladeId: 'weg' }));
    expect(await openOpnames('t1')).toEqual([]);
  });
});
