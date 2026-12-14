/**
 * Race conditions tussen live-scanner, automatische vakfoto en AI-antwoorden (audit R1, R2).
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDbForTests, getDb } from './db';
import { GS, parseCode, type Gs1Data } from './gs1';
import { dozenInTelling, nieuweTelling, nieuwVak, registreerScan, verplaatsDoos, verwijderDoos } from './counting';
import { pasAnalyseToe, vervangZonderCode } from './vakfoto';
import { importeerProducten } from './products';
import type { VakAntwoord } from './aiSchema';

const code = (sn: string): Gs1Data => {
  const r = parseCode(`0108712755205976` + `21${sn}${GS}17310600`);
  if (!r.ok) throw new Error();
  return r.data;
};
const antwoord = (o: Partial<VakAntwoord>): VakAntwoord => ({
  doosjes_met_nummer: [],
  doosjes_zonder_code: [],
  lade_label: '',
  andere_ladelabels: [],
  opmerking: '',
  ...o,
});

beforeEach(resetDbForTests);

async function opzet() {
  const t = await nieuweTelling('T');
  const a = await nieuwVak(t.id, 'A');
  const b = await nieuwVak(t.id, 'B');
  return { t, a, b };
}

describe('dubbele tellingen', () => {
  it('scanner en vakfoto registreren dezelfde code tegelijk: één doosje', async () => {
    const { t, a } = await opzet();
    const uitkomsten = await Promise.all(Array.from({ length: 10 }, () => registreerScan(code('SN1'), t.id, a.id)));
    expect(uitkomsten.filter((u) => u.soort === 'nieuw')).toHaveLength(1);
    expect(uitkomsten.filter((u) => u.soort === 'al_gescand')).toHaveLength(9);
    expect(await dozenInTelling(t.id)).toHaveLength(1);
  });

  it('dezelfde code tegelijk in twee vakken: één doosje, het andere vak krijgt "ander vak"', async () => {
    const { t, a, b } = await opzet();
    const [x, y] = await Promise.all([registreerScan(code('SN1'), t.id, a.id), registreerScan(code('SN1'), t.id, b.id)]);
    expect([x.soort, y.soort].sort()).toEqual(['ander_vak', 'nieuw']);
    expect(await dozenInTelling(t.id)).toHaveLength(1);
  });

  it('twee vakfoto-analyses tegelijk met hetzelfde doosje zonder code: maar één doosje', async () => {
    const { t, a } = await opzet();
    const zc = {
      box: [10, 10, 20, 20],
      naam: 'Iets',
      sterkte: '',
      verpakking: '',
      rvg: '',
      elastiek: false,
      zekerheid: 0.9,
      product_zekerheid: 0.1,
    };
    await Promise.all([
      pasAnalyseToe(antwoord({ doosjes_zonder_code: [zc] }), {}, { tellingId: t.id, vakId: a.id }),
      pasAnalyseToe(antwoord({ doosjes_zonder_code: [zc] }), {}, { tellingId: t.id, vakId: a.id }),
    ]);
    expect((await dozenInTelling(t.id)).filter((d) => d.soort === 'zonder_code')).toHaveLength(1);
  });
});

describe('verdwijnende of terugkomende doosjes', () => {
  it('doosje verplaatst terwijl het AI-antwoord binnenkomt: blijft in het nieuwe vak en krijgt het oordeel', async () => {
    const { t, a, b } = await opzet();
    const u = await registreerScan(code('SN1'), t.id, a.id);
    if (u.soort !== 'nieuw') throw new Error();
    await Promise.all([
      verplaatsDoos(u.doos.id, b.id),
      pasAnalyseToe(
        antwoord({ doosjes_met_nummer: [{ nr: 1, elastiek: true, zekerheid: 0.95 }] }),
        { 1: u.doos.id },
        { tellingId: t.id, vakId: a.id },
      ),
    ]);
    const d = (await getDb()).get('dozen', u.doos.id);
    expect(await d).toMatchObject({ vakId: b.id, status: 'aangebroken', telStatus: 'wachtrij' });
  });

  it('doosje verwijderd voordat het AI-antwoord binnenkomt: komt niet terug', async () => {
    const { t, a } = await opzet();
    const u = await registreerScan(code('SN1'), t.id, a.id);
    if (u.soort !== 'nieuw') throw new Error();
    await verwijderDoos(u.doos.id);
    await pasAnalyseToe(
      antwoord({ doosjes_met_nummer: [{ nr: 1, elastiek: false, zekerheid: 0.9 }] }),
      { 1: u.doos.id },
      { tellingId: t.id, vakId: a.id },
    );
    expect(await dozenInTelling(t.id)).toHaveLength(0);
  });

  it('twee codes van hetzelfde product vervangen tegelijk elk een ander omgedraaid doosje', async () => {
    const { t, a } = await opzet();
    await importeerProducten([{ gtin: '08712755205976', naam: 'Iets 30 tabl', zi: '12345678' }], true);
    const zc = (x: number) => ({
      box: [x, 10, 10, 10],
      naam: 'Iets',
      sterkte: '',
      verpakking: '',
      rvg: '',
      elastiek: false,
      zekerheid: 0.9,
      product_zekerheid: 0.1,
    });
    await pasAnalyseToe(antwoord({ doosjes_zonder_code: [zc(10), zc(50)] }), {}, { tellingId: t.id, vakId: a.id });
    expect((await dozenInTelling(t.id)).length).toBe(2);
    const p = { gtin: '08712755205976', naam: 'Iets 30 tabl', zi: '12345678', onbekend: false, handmatig: false };
    const weg = await Promise.all([vervangZonderCode(a.id, p), vervangZonderCode(a.id, p)]);
    const ids = weg.map((w) => w?.id).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
