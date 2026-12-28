import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { zetDoos } from '../test/doos';
import { nieuweTelling, nieuwVak } from './counting';
import { resetDbForTests } from './db';
import type { Gs1Data } from './gs1';
import { ordenKolom, vulIndelingAan, werkIndelingBij } from './indeling';
import { bewaarLade, getLade, ladenVan, maakKast, type DoosProduct } from './kast';
import { bewaarProductEdit } from './products';
import type { Doos, Lade, LadeVak } from './types';

beforeEach(resetDbForTests);

const PRODUCTEN: Record<string, DoosProduct & { onbekend?: boolean }> = {
  a: { gtin: 'a', naam: 'Testamol 500 mg tabletten' },
  b: { gtin: 'b', naam: 'Fictivastatine 20 mg tabletten' },
  c: { gtin: 'c', naam: 'Verzinnol 10 mg tabletten' },
  x: { gtin: 'x', naam: 'Onbekend (GTIN x)', onbekend: true },
};
const productVan = (d: Doos) => (d.gtin ? PRODUCTEN[d.gtin] : undefined);
let n = 0;
const doos = (gtin: string | undefined, kolom?: 0 | 1, y = 0, extra: Partial<Doos> = {}): Doos => ({
  id: `d${++n}`,
  tellingId: 't',
  vakId: 'v',
  soort: 'gs1',
  gtin,
  status: 'vol',
  telStatus: 'niet_nodig',
  gescand: n,
  ...(kolom !== undefined && { plek: { foto: 1, schotvak: kolom * 100 + y, kolom, x: kolom ? 75 : 25, y } }),
  ...extra,
});
const vak = (id: string, middel: string, sterkte: string, gtins: string[], volgorde = 0): LadeVak => ({
  id,
  volgorde,
  middel,
  sterkte,
  merk: '',
  gtins,
});
const lade = (links: LadeVak[] = [], rechts: LadeVak[] = []): Lade => ({
  id: 'l',
  kastId: 'k',
  nummer: 'A-01',
  bereik: '',
  rij: 0,
  kolom: 0,
  kolommen: [{ vakken: links }, { vakken: rechts }],
});
const namen = (k?: Lade['kolommen']) => k?.map((x) => x.vakken.map((v) => v.middel));

describe('vakindeling na een scan', () => {
  it('lege lade: elk middel een vak, in de gefilmde kolom en volgorde', () => {
    expect(namen(vulIndelingAan(lade(), [doos('c', 1, 10), doos('a', 1, 50), doos('a', 1, 60)], productVan))).toEqual([
      [],
      ['Verzinnol', 'Testamol'],
    ]);
  });
  it('onbekende doosjes krijgen geen vak', () => {
    const vreemd = [doos('x', 0, 10), doos(undefined, 0, 20), doos('niet-in-lijst', 0, 30)];
    expect(vulIndelingAan(lade(), vreemd, productVan)).toBeUndefined();
    expect(namen(vulIndelingAan(lade(), [...vreemd, doos('a', 0, 40)], productVan))).toEqual([['Testamol'], []]);
  });
  it('tweede kolom: de eerste blijft staan, de nieuwe vakken komen in de gefilmde kolom', () => {
    const eerst = vulIndelingAan(lade(), [doos('a', 0, 10)], productVan)!;
    const l = { ...lade(), kolommen: eerst };
    const na = vulIndelingAan(l, [doos('a', 0, 10), doos('b', 1, 10), doos('c', 1, 50)], productVan)!;
    expect(namen(na)).toEqual([['Testamol'], ['Fictivastatine', 'Verzinnol']]);
    expect(na[0].vakken[0].id).toBe(eerst[0].vakken[0].id);
  });
  it('een nieuw middel komt tussen de vakken waar het ligt; aangepaste en lege vakken blijven', () => {
    const eigen = { ...vak('1', 'Mijn naam', '500 mg', ['a']), merk: 'Eigen' };
    const l = lade([eigen, vak('2', 'Leegamine', '5 mg', ['z'], 1), vak('3', 'Verzinnol', '10 mg', ['c'], 2)]);
    const na = vulIndelingAan(l, [doos('a', 0, 10), doos('b', 0, 30), doos('c', 0, 60)], productVan)!;
    expect(namen(na)).toEqual([['Mijn naam', 'Leegamine', 'Fictivastatine', 'Verzinnol'], []]);
    expect(na[0].vakken.map((v) => v.volgorde)).toEqual([0, 1, 2, 3]);
    expect(na[0].vakken[0]).toEqual(eigen);
  });
  it('niets nieuws: de indeling blijft onaangeroerd', () => {
    expect(vulIndelingAan(lade([vak('1', 'Testamol', '500 mg', ['a'])]), [doos('a', 1, 10)], productVan)).toBeUndefined();
  });
  it('zonder plek: in de kolom met de minste vakken', () => {
    expect(namen(vulIndelingAan(lade([vak('1', 'Testamol', '500 mg', ['a'])]), [doos('b')], productVan))).toEqual([
      ['Testamol'],
      ['Fictivastatine'],
    ]);
  });
});

describe('volgorde na het filmen', () => {
  const film = (gtin: string, kolom: 0 | 1, y: number, op = 5, onbekend = false) =>
    doos(gtin, undefined, 0, { plek: { foto: 1, schotvak: 1, kolom, x: 25, y, film: op, ...(onbekend && { onbekend }) } });
  const V = {
    a: vak('1', 'Testamol', '500 mg', ['a']),
    b: vak('2', 'Fictivastatine', '20 mg', ['b'], 1),
    c: vak('3', 'Verzinnol', '10 mg', ['c'], 2),
  };
  it('een indeling op alfabet wordt de echte volgorde, ook over de kolommen heen', () => {
    const l = lade([V.a, V.b], [{ ...V.c, volgorde: 0 }]);
    const na = ordenKolom(l.kolommen, { kolom: 0, op: 5 }, [film('c', 0, 0), film('b', 0, 50), film('a', 0, 100)], productVan);
    expect(namen(na)).toEqual([['Verzinnol', 'Fictivastatine', 'Testamol'], []]);
    expect(na[0].vakken.every((v) => v.gemeten)).toBe(true);
  });
  it('niet gezien of alleen opgepakt: het vak blijft achter het vak waar het al achter lag', () => {
    const l = lade([V.a, V.b, V.c]);
    const na = ordenKolom(l.kolommen, { kolom: 0, op: 5 }, [film('c', 0, 0), film('a', 0, 60), film('b', 0, 100, 5, true)], productVan);
    expect(namen(na)).toEqual([['Verzinnol', 'Testamol', 'Fictivastatine'], []]);
  });
  it('plekken van een eerdere film tellen niet mee, en wat ook in de andere kolom ligt verhuist niet', () => {
    const l = lade([V.a], [V.b]);
    const na = ordenKolom(l.kolommen, { kolom: 0, op: 5 }, [film('b', 0, 0), film('b', 1, 0, 4), film('a', 0, 50)], productVan);
    expect(namen(na)).toEqual([['Testamol'], ['Fictivastatine']]);
  });
});

describe('opslaan', () => {
  it('bewaart de indeling uit deze telling, alleen van deze lade, en houdt eigen gegevens van de lade', async () => {
    const kast = await maakKast({ rijen: 1, kolommen: 2, nummering: 'rij' });
    const [l, ander] = await ladenVan(kast.id);
    await bewaarLade({ ...l, bereik: 'Eigen bereik' });
    const tid = (await nieuweTelling('t')).id;
    const code = (gtin: string, serial: string) =>
      ({ type: 'gs1', gtin, serial, ais: {}, warnings: [], raw: serial }) as unknown as Gs1Data;
    await bewaarProductEdit('08700000000011', { naam: 'Testamol 500 mg tabletten' });
    await bewaarProductEdit('08700000000028', { naam: 'Verzinnol 10 mg tabletten' });
    await zetDoos(code('08700000000011', '1'), tid, (await nieuwVak(tid, `Lade ${l.nummer} – vak 1`)).id);
    await zetDoos(code('08700000000028', '2'), tid, (await nieuwVak(tid, `Lade ${ander.nummer} – vak 1`)).id);
    await werkIndelingBij(l.id, tid);
    const na = (await getLade(l.id))!;
    expect(namen(na.kolommen)).toEqual([['Testamol'], []]);
    expect(na.bereik).toBe('Eigen bereik');
    expect(namen((await getLade(ander.id))!.kolommen)).toEqual([[], []]);
  });
});

describe('vak van een GTIN die eerst onbekend was', () => {
  it('krijgt de naam van het product zodra dat gekoppeld is, ook in de opgeslagen lade', async () => {
    const GTIN = '08710000000017';
    const kast = await maakKast({ rijen: 1, kolommen: 1, nummering: 'rij' });
    const l = (await ladenVan(kast.id))[0];
    await bewaarLade({ ...l, kolommen: [{ vakken: [vak('v1', `Onbekend (GTIN ${GTIN})`, '', [GTIN])] }, { vakken: [] }] });
    const tid = (await nieuweTelling('T')).id;
    await werkIndelingBij(l.id, tid);
    expect((await getLade(l.id))!.kolommen[0].vakken[0].middel).toMatch(/^Onbekend/);
    await bewaarProductEdit(GTIN, { naam: 'Testamol 500 mg tabletten', zi: '90000011' });
    await werkIndelingBij(l.id, tid);
    expect((await getLade(l.id))!.kolommen[0].vakken).toMatchObject([
      { id: 'v1', middel: 'Testamol', sterkte: '500 mg', zi: '90000011', gtins: [GTIN] },
    ]);
  });
});
