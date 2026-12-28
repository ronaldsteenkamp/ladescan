import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDbForTests } from './db';
import {
  alleWensen,
  bewaarWens,
  maakWens,
  trekIn,
  trekWensIn,
  voegWensenSamen,
  wensFouten,
  wensKort,
  WensSchema,
  wensVoor,
  wensWaarschuwingen,
  wisselWijze,
  zelfdeWensArtikel,
  type Wens,
} from './wensen';

const wens = (w: Partial<Wens> = {}): Wens => ({
  id: 'w1',
  zi: '90000011',
  minimum: 2,
  wijze: 'A',
  hoeveelheid: 5,
  gemaakt: 10,
  gewijzigd: 10,
  ...w,
});
const actief = (w: Wens[]) => w.filter((x) => x.ingetrokken === undefined).map((x) => x.id);

it('korte tekst voor op een vak', () => {
  expect(wensKort({ minimum: 2, wijze: 'A', hoeveelheid: 5 })).toBe('2–5');
  expect(wensKort({ minimum: 2, wijze: 'H', hoeveelheid: 3 })).toBe('min. 2, per 3');
  expect(wensKort({ minimum: 2, wijze: 'A' })).toBe('min. 2');
});

describe('waarden controleren', () => {
  it.each([
    [{ minimum: 2, wijze: 'A', hoeveelheid: 5 }, undefined],
    [{ minimum: 2, wijze: 'A' }, undefined],
    [{ minimum: 0, wijze: 'A', hoeveelheid: 0 }, undefined],
    [{ minimum: 5, wijze: 'H', hoeveelheid: 1 }, undefined],
    [{ minimum: 5, wijze: 'A', hoeveelheid: 4 }, 'niet lager'],
    [{ minimum: 0, wijze: 'H', hoeveelheid: 0 }, 'minstens 1'],
    [{ minimum: 1.5, wijze: 'A' }, 'heel aantal'],
    [{ minimum: -1, wijze: 'A' }, 'heel aantal'],
    [{ minimum: 1000, wijze: 'A' }, 'heel aantal'],
    [{ minimum: 1, wijze: 'H', hoeveelheid: 2.5 }, 'heel aantal'],
    [{ minimum: Number.NaN, wijze: 'A' }, 'heel aantal'],
  ] as const)('%j', (w, fout) => {
    if (fout) expect(wensFouten(w)[0]).toContain(fout);
    else expect(wensFouten(w)).toEqual([]);
  });
  it('waarschuwt alleen bij A als aanvullen tot gelijk is aan het minimum', () => {
    expect(wensWaarschuwingen({ minimum: 3, wijze: 'A', hoeveelheid: 3 })).toHaveLength(1);
    expect(wensWaarschuwingen({ minimum: 3, wijze: 'A', hoeveelheid: 4 })).toEqual([]);
    expect(wensWaarschuwingen({ minimum: 3, wijze: 'H', hoeveelheid: 3 })).toEqual([]);
    expect(wensWaarschuwingen({ minimum: 0, wijze: 'A', hoeveelheid: 0 })).toEqual([]);
  });
  it('neemt de hoeveelheid niet mee bij het wisselen van bestelwijze', () => {
    expect(wisselWijze({ wijze: 'H', hoeveelheid: 5 }, 'A')).toEqual({ wijze: 'A', hoeveelheid: undefined });
    expect(wisselWijze({ wijze: 'A', hoeveelheid: 5 }, 'H')).toEqual({ wijze: 'H', hoeveelheid: undefined });
    expect(wisselWijze({ wijze: 'A', hoeveelheid: 5 }, 'A')).toEqual({ wijze: 'A', hoeveelheid: 5 });
  });
  it('laat geen onbekende velden of een wens zonder artikel door', () => {
    expect(WensSchema.parse({ ...wens(), naam: 'TESTAMOL', opmerking: 'x' })).toEqual(wens());
    expect(WensSchema.safeParse(wens({ zi: undefined })).success).toBe(false);
  });
});

describe('hetzelfde artikel', () => {
  it('het zekerste nummer beslist', () => {
    expect(zelfdeWensArtikel({ gtin: '1', zi: 'z' }, { gtin: '2', zi: 'z' })).toBe(true);
    expect(zelfdeWensArtikel({ gtin: '1', zi: 'z' }, { gtin: '1', zi: 'y' })).toBe(false);
    expect(zelfdeWensArtikel({ gtin: '1' }, { gtin: '1', zi: 'z' })).toBe(true);
    expect(zelfdeWensArtikel({ gtin: '1' }, { zi: 'z' })).toBe(false);
    expect(zelfdeWensArtikel({ intnr: 'T0001', zi: 'z' }, { intnr: 'T0002', zi: 'z' })).toBe(false);
  });
});

describe('samenvoegen', () => {
  const alleVolgordes = (l: Wens[]): Wens[][] =>
    l.length < 2 ? [l] : l.flatMap((x, i) => alleVolgordes([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [x, ...r]));

  it('in welke volgorde berichten ook aankomen, ook dubbel: de nieuwste per artikel blijft', () => {
    const berichten = [
      wens(),
      wens({ minimum: 3, gewijzigd: 20 }),
      wens({ id: 'w2', gewijzigd: 30 }),
      wens({ id: 'w3', zi: '90000012', gewijzigd: 5 }),
    ];
    for (const v of alleVolgordes(berichten)) {
      const uit = [...v, ...v].reduce<Wens[]>((s, w) => voegWensenSamen(s, [w]), []);
      expect(actief(uit).sort()).toEqual(['w2', 'w3']);
    }
  });
  it('een ingetrokken wens komt niet terug, ook niet als oude wens van een andere telefoon', () => {
    const weg = trekIn(wens({ id: 'w2', gewijzigd: 30 }), 40);
    for (const v of alleVolgordes([wens(), wens({ id: 'w2', gewijzigd: 30 }), weg]))
      expect(actief(v.reduce<Wens[]>((s, w) => voegWensenSamen(s, [w]), []))).toEqual([]);
  });
  it('precies dezelfde tijd: er blijft er altijd één over, ook na nog een keer samenvoegen', () => {
    const twee = [wens(), wens({ id: 'w2' })];
    const een = voegWensenSamen([], twee);
    expect(actief(een)).toEqual(['w2']);
    expect(voegWensenSamen(een, twee)).toEqual(een);
    expect(actief(voegWensenSamen([], twee.reverse()))).toEqual(['w2']);
  });
});

describe('maken en bewaren', () => {
  beforeEach(() => resetDbForTests());

  it('een nieuwe wens vervangt de oude; weggehaalde velden verdwijnen', () => {
    const w = maakWens([wens({ reden: 'vaak_mis' })], { zi: '90000011', gtin: '1' }, { minimum: 4, wijze: 'A' }, 50);
    expect(w).toMatchObject({ id: 'w1', gtin: '1', minimum: 4, gemaakt: 10, gewijzigd: 50 });
    expect([w.hoeveelheid, w.reden]).toEqual([undefined, undefined]);
  });
  it('een wijziging is nieuwer dan de vorige, ook als de klok achterloopt', () => {
    expect(maakWens([wens({ gewijzigd: 100 })], { zi: '90000011' }, { minimum: 1, wijze: 'A' }, 50).gewijzigd).toBe(101);
    expect(trekIn(wens({ gewijzigd: 100 }), 50)).toMatchObject({ gewijzigd: 101, ingetrokken: 101 });
    // na intrekken opnieuw beginnen kan ook dan
    const weg = trekIn(wens(), 100);
    const nieuw = maakWens([weg], { zi: '90000011' }, { minimum: 1, wijze: 'A' }, 50);
    expect(nieuw.id).not.toBe('w1');
    expect(actief(voegWensenSamen([weg], [nieuw]))).toEqual([nieuw.id]);
  });
  it('bewaren, wijzigen, weigeren en intrekken', async () => {
    await bewaarWens({ zi: '90000011' }, { minimum: 2, wijze: 'A', hoeveelheid: 5, reden: 'vaak_mis' }, 10);
    await bewaarWens({ zi: '90000011' }, { minimum: 3, wijze: 'A', hoeveelheid: 5 }, 20);
    await expect(bewaarWens({ zi: '90000011' }, { minimum: 6, wijze: 'A', hoeveelheid: 5 }, 30)).rejects.toThrow('niet lager');
    const [w, ...rest] = await alleWensen();
    expect(rest).toEqual([]);
    expect(w).toMatchObject({ minimum: 3, gewijzigd: 20 });
    expect(wensVoor([w], { zi: '90000011' })).toEqual(w);
    await trekWensIn(w.id, 40);
    expect(wensVoor(await alleWensen(), { zi: '90000011' })).toBeUndefined();
    expect(await alleWensen()).toMatchObject([{ ingetrokken: 40 }]);
  });
});
