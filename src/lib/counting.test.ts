import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDbForTests } from './db';
import { GS, parseCode, type Gs1Data } from './gs1';
import { dozenInTelling, nieuweTelling, nieuwVak, zetHandmatig } from './counting';
import { zetDoos } from '../test/doos';
import { bewaarProductEdit, getProduct, importeerProducten } from './products';

function code(raw: string): Gs1Data {
  const r = parseCode(raw);
  if (!r.ok) throw new Error(r.reason);
  return r.data;
}
const doos1 = code(`0108712755205976` + `21SN001${GS}103801417${GS}17310600`);

beforeEach(resetDbForTests);

describe('zelf vol of aangebroken kiezen', () => {
  it('aangebroken wacht daarna op tellen, vol niet meer', async () => {
    const t = await nieuweTelling('T');
    const v = await nieuwVak(t.id, 'V');
    const d = await zetDoos(doos1, t.id, v.id);
    await zetHandmatig(d.id, 'aangebroken');
    expect((await dozenInTelling(t.id))[0]).toMatchObject({ status: 'aangebroken', handmatig: true, telStatus: 'wachtrij' });
    await zetHandmatig(d.id, 'vol');
    expect((await dozenInTelling(t.id))[0]).toMatchObject({ status: 'vol', telStatus: 'niet_nodig' });
  });
});

describe('productgegevens', () => {
  it('onbekende GTIN en handmatige aanvulling', async () => {
    const p = await getProduct('08712755205976');
    expect(p.onbekend).toBe(true);
    expect(p.naam).toBe('Onbekend (GTIN 08712755205976)');
    await bewaarProductEdit('08712755205976', { naam: 'Ferrofumaraat 200mg 90 tabl', zi: '12345678' });
    const q = await getProduct('08712755205976');
    expect(q.onbekend).toBe(false);
    expect(q.zi).toBe('12345678');
    expect(q.verpakking).toBe(90);
  });

  it('handmatige gegevens gaan voor de import', async () => {
    await importeerProducten([{ gtin: '08712755205976', naam: 'Ferro', zi: '11111111', rvg: '50165' }], true);
    await bewaarProductEdit('08712755205976', { verpakking: 100 });
    const p = await getProduct('08712755205976');
    expect(p).toMatchObject({ naam: 'Ferro', zi: '11111111', rvg: '50165', verpakking: 100, onbekend: false });
  });
});

describe('afgeronde telling is alleen-lezen', () => {
  it('wijzigen, vak toevoegen en verwijderen weigeren; verwerkt-vinkje mag; heropenen wordt vastgelegd', async () => {
    const { rondTellingAf, heropenTelling, zetVerwerkt, nieuwVak: nv, verwijderDoos, TellingAfgerondFout } = await import('./counting');
    const t = await nieuweTelling('T');
    const v = await nv(t.id, 'V');
    const d = await zetDoos(doos1, t.id, v.id);
    await rondTellingAf(t.id);
    await expect(zetHandmatig(d.id, 'aangebroken')).rejects.toBeInstanceOf(TellingAfgerondFout);
    await expect(nv(t.id, 'W')).rejects.toBeInstanceOf(TellingAfgerondFout);
    await expect(verwijderDoos(d.id)).rejects.toBeInstanceOf(TellingAfgerondFout);
    await zetVerwerkt(t.id, 'zi:1', { op: 1, vol: 1, stuks: 0 });
    await heropenTelling(t.id);
    await zetHandmatig(d.id, 'aangebroken');
    expect((await dozenInTelling(t.id))[0].status).toBe('aangebroken');
    const { tellingen: alle } = await import('./counting');
    const na = (await alle())[0];
    expect(na.afgerond).toBeUndefined();
    expect(na.historie?.map((h) => h.actie)).toEqual(['afgerond', 'heropend']);
    expect(na.verwerkt?.['zi:1']).toBeDefined();
  });
});
