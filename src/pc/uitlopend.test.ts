import { describe, expect, it } from 'vitest';
import type { AssortimentArtikel, InventarisRegel } from '../lib/types';
import type { UitlopendLog } from './runner/uitlopend';
import { leesUitlopendLijst, magOpUitlopend, pasUitlopendToe, uitlopendRijen, type UitlopendRecord } from './uitlopend';

/** Verzonnen ZI-nummers met een kloppend controlecijfer. */
const zi = (n: number): string => {
  for (let i = n * 10; ; i += 10) {
    const s = String(i).padStart(8, '0').slice(0, 7);
    const c = (11 - ([...s].reduce((som, x, k) => som + Number(x) * (8 - k), 0) % 11)) % 11;
    if (c < 10) return s + c;
  }
};
const [A, B, C, D] = [zi(9000001), zi(9000002), zi(9000003), zi(12345)];

describe('lijst lezen', () => {
  it('zoekt de kolom op naam, telt dubbele één keer en vult nullen aan', () => {
    const uit = leesUitlopendLijst([
      ['Lijst'],
      [],
      ['PRK-code', 'Artikelomschrijving', 'ZI-nummer'],
      ['1', ' TESTAMOL ', A],
      ['1', 'TESTAMOL', A],
      ['2', 'VEELOL', '12345678901'],
      ['', '', ''],
      ['3', 'NULLOL', String(Number(D))],
    ]);
    expect(uit).toEqual({
      artikelen: [
        { id: A, zi: A, naam: 'TESTAMOL' },
        { id: D, zi: D, naam: 'NULLOL' },
      ],
      ongeldig: 1,
    });
  });
  it('zonder kolom of zonder nummers: een duidelijke fout', () => {
    expect(() => leesUitlopendLijst([['Naam'], ['x']])).toThrow('geen kolom ZI-nummer');
    expect(() => leesUitlopendLijst([['ZI nr.'], ['x']])).toThrow('geen geldige');
  });
});

const rec = (id: string, r: Partial<UitlopendRecord> = {}): UitlopendRecord => ({ id, zi: id, naam: 'UIT LIJST', toegevoegd: 1, ...r });
const ass = (z: string, intnr?: string, r: Partial<AssortimentArtikel> = {}): AssortimentArtikel => ({
  zi: z,
  naam: `ASS ${intnr}`,
  intnr,
  verpakking: 30,
  eenheid: 'stuks',
  ...r,
});
const inv = (intnr: string): InventarisRegel => ({
  lokatie: 'LK',
  intnr,
  naam: `OVERZICHT ${intnr}`,
  verpakking: 30,
  eenheid: 'stuks',
  verpakkingTekst: '30ST',
  vol: 0,
  los: 0,
  opRecept: 0,
  minVoorraad: 0,
});
const rij = (records: UitlopendRecord[], assortiment: AssortimentArtikel[], opiaten: string[] = [], inventaris = [inv('T0001')]) =>
  uitlopendRijen(records, { inventaris, assortiment, opiaten: new Set(opiaten) });
const gelezen = (waarde: string) => ({ gelezen: { op: 5, intnr: 'T0001', waarde } });

describe('status', () => {
  it('uit het overzicht, anders uit het assortiment, anders niet', () => {
    const l = rij([rec(A), rec(B), rec(C)], [ass(A, 'T0001'), ass(B, 'T0002')]);
    const van = (id: string) => l.find((r) => r.record.id === id)!;
    expect(van(A)).toMatchObject({ status: 'controleren', leesbaar: true, artikel: { naam: 'OVERZICHT T0001', verpakkingTekst: '30ST' } });
    expect(van(B)).toMatchObject({ status: 'controleren', artikel: { naam: 'ASS T0002', verpakking: 30, eenheid: 'stuks' } });
    expect(van(B).artikel!.verpakkingTekst).toBeUndefined();
    expect(van(C)).toMatchObject({ status: 'onbekend', leesbaar: false, naam: 'UIT LIJST' });
  });
  it.each([
    ['J', 'klaar'],
    ['', 'klaar'],
    ['U', 'uitlopend'],
    ['N', 'handmatig'],
  ])('rubriek 10 op %s: %s', (w, status) => expect(rij([rec(A, gelezen(w))], [ass(A, 'T0001')])[0].status).toBe(status));
  it('hoort het gelezene bij een ander intern nummer, dan telt het niet', () =>
    expect(rij([rec(A, gelezen('J'))], [ass(A, 'T0002')])[0].status).toBe('controleren'));
  it('twijfel en opiaten: nooit door de autorunner', () => {
    for (const [r, reden] of [
      [rij([rec(A)], [ass(A, 'T0001')], ['T0001'])[0], 'opiaat'],
      [rij([rec(A), rec('nr-T0001', { zi: undefined, intnr: 'T0001' })], [ass(A, 'T0001')])[0], 'twee keer'],
      [rij([rec(A)], [ass(A, 'T0001'), ass(B, 'T0001')])[0], 'meer artikelen'],
      [rij([rec(A)], [ass(A, 'T0002', { verpakking: undefined })])[0], 'verpakking'],
    ] as const) {
      expect(r).toMatchObject({ status: 'handmatig', leesbaar: false });
      expect(r.reden).toContain(reden);
    }
  });
});

describe('een andere letter goedkeuren', () => {
  const T = { ...gelezen('T'), akkoord: { op: 6, intnr: 'T0001', waarde: 'T' } };
  const van = (r: Partial<UitlopendRecord>, opiaten: string[] = []) => rij([rec(A, r)], [ass(A, 'T0001')], opiaten)[0];
  it('dan kan het op uitlopend, zolang die letter er staat', () => {
    expect(van(gelezen('T'))).toMatchObject({ status: 'handmatig', goedTeKeuren: true, goedgekeurd: false });
    expect(van(T)).toMatchObject({ status: 'klaar', goedTeKeuren: false, goedgekeurd: true, reden: undefined });
    expect(van({ ...T, ...gelezen('N') })).toMatchObject({ status: 'handmatig', goedTeKeuren: true, goedgekeurd: false });
    const regel = { internNummer: 'T0001', van: 'T' };
    expect(magOpUitlopend(rec(A, T), regel)).toBe(true);
    expect(magOpUitlopend(rec(A, T), { internNummer: 'T0001' })).toBe(false);
    expect(magOpUitlopend(rec(A, gelezen('T')), regel)).toBe(false);
    expect(magOpUitlopend(rec(A, { ...T, onzeker: { op: 7 } }), regel)).toBe(false);
  });
  it('niet bij een opiaat, iets onzekers, iets mislukts of een lege letter', () => {
    expect(van(T, ['T0001'])).toMatchObject({ status: 'handmatig', goedTeKeuren: false, goedgekeurd: false });
    expect(van({ ...T, onzeker: { op: 7 } }).status).toBe('handmatig');
    expect(van({ ...gelezen('T'), onzeker: { op: 7 } }).goedTeKeuren).toBe(false);
    expect(van({ ...gelezen('T'), mislukt: { op: 7, tekst: 'x' } }).goedTeKeuren).toBe(false);
    expect(van(gelezen(' '))).toMatchObject({ status: 'handmatig', goedTeKeuren: false });
  });
});

describe('logboek verwerken', () => {
  const log = (l: Partial<UitlopendLog>): UitlopendLog => ({
    op: 9,
    opdracht: 'U',
    ronde: 'x',
    modus: 'uitlopend_zetten',
    soort: 'regel',
    ...l,
  });
  const doe = (r: UitlopendRecord, l: Partial<UitlopendLog>) => pasUitlopendToe(r, log(l), { internNummer: 'T0001' });
  it('onzeker vanaf het opslaan tot het teruglezen', () => {
    const start = rec(A, gelezen('J'));
    expect(magOpUitlopend(start, { internNummer: 'T0001' })).toBe(true);
    expect(magOpUitlopend(start, { internNummer: 'T0002' })).toBe(false);
    const onzeker = doe(start, { soort: 'opslaan' });
    expect(magOpUitlopend(onzeker, { internNummer: 'T0001' })).toBe(false);
    expect(rij([onzeker], [ass(A, 'T0001')])[0]).toMatchObject({ status: 'handmatig', leesbaar: true });
    const gezet = doe(onzeker, { uitslag: 'gezet', oud: 'J' });
    expect(gezet).toMatchObject({ gelezen: { waarde: 'U' }, gezet: { op: 9 } });
    expect(gezet.onzeker).toBeUndefined();
    expect(doe(onzeker, { uitslag: 'gelezen', oud: 'U' })).toMatchObject({ gezet: { op: 9 } });
    expect(magOpUitlopend(doe(onzeker, { uitslag: 'gelezen', oud: 'J' }), { internNummer: 'T0001' })).toBe(true);
  });
  it('zonder assortimentsgegevens: alleen als dat ook zo in de opdracht staat', () => {
    const leeg = doe(rec(A), { uitslag: 'gelezen', oud: '' });
    expect(magOpUitlopend(leeg, { internNummer: 'T0001', nieuw: true })).toBe(true);
    expect(magOpUitlopend(leeg, { internNummer: 'T0001' })).toBe(false);
    expect(magOpUitlopend(rec(A, gelezen('J')), { internNummer: 'T0001', nieuw: true })).toBe(false);
  });
  it('niet gelukt blijft staan tot het opnieuw is gelezen', () => {
    const r = doe(rec(A), { uitslag: 'handmatig', tekst: 'Naam anders.' });
    expect(rij([r], [ass(A, 'T0001')])[0]).toMatchObject({ status: 'handmatig', reden: 'Naam anders' });
    expect(doe(r, { uitslag: 'gelezen', oud: 'J' }).mislukt).toBeUndefined();
    expect(doe(r, { uitslag: 'overgeslagen' })).toBe(r);
  });
});
