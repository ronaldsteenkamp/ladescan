import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDbForTests } from './db';
import { GS, parseCode, type Gs1Data } from './gs1';
import { dozenInTelling, nieuweTelling, nieuwVak, registreerScan, verplaatsDoos, voegEanToe } from './counting';
import { bewaarProductEdit, getProduct, importeerProducten } from './products';

function code(raw: string): Gs1Data {
  const r = parseCode(raw);
  if (!r.ok) throw new Error(r.reason);
  return r.data;
}
const doos1 = code(`0108712755205976` + `21SN001${GS}103801417${GS}17310600`);
const doos2 = code(`0108712755205976` + `21SN002${GS}103801417${GS}17310600`);
const ean = code('8712755205976');

beforeEach(resetDbForTests);

describe('ontdubbelen', () => {
  it('zelfde GTIN+SN telt één keer', async () => {
    const t = await nieuweTelling('Test');
    const v = await nieuwVak(t.id, 'Lade F – vak 3');
    expect((await registreerScan(doos1, t.id, v.id)).soort).toBe('nieuw');
    expect((await registreerScan(doos1, t.id, v.id)).soort).toBe('al_gescand');
    expect((await registreerScan(doos2, t.id, v.id)).soort).toBe('nieuw');
    expect(await dozenInTelling(t.id)).toHaveLength(2);
  });

  it('in een ander vak: melding en verplaatsen', async () => {
    const t = await nieuweTelling('Test');
    const a = await nieuwVak(t.id, 'A');
    const b = await nieuwVak(t.id, 'B');
    await registreerScan(doos1, t.id, a.id);
    const u = await registreerScan(doos1, t.id, b.id);
    expect(u.soort).toBe('ander_vak');
    if (u.soort !== 'ander_vak') return;
    expect(u.vak?.naam).toBe('A');
    await verplaatsDoos(u.doos.id, b.id);
    const dozen = await dozenInTelling(t.id);
    expect(dozen).toHaveLength(1);
    expect(dozen[0].vakId).toBe(b.id);
  });

  it('andere telling telt los', async () => {
    const t1 = await nieuweTelling('1');
    const t2 = await nieuweTelling('2');
    const v1 = await nieuwVak(t1.id, 'A');
    const v2 = await nieuwVak(t2.id, 'A');
    await registreerScan(doos1, t1.id, v1.id);
    expect((await registreerScan(doos1, t2.id, v2.id)).soort).toBe('nieuw');
  });

  it('EAN zonder SN vraagt bevestiging', async () => {
    const t = await nieuweTelling('Test');
    const v = await nieuwVak(t.id, 'A');
    expect((await registreerScan(ean, t.id, v.id)).soort).toBe('bevestig_ean');
    await voegEanToe(ean, t.id, v.id);
    await voegEanToe(ean, t.id, v.id);
    expect(await dozenInTelling(t.id)).toHaveLength(2);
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
  it('scannen, vak toevoegen en verwijderen weigeren; verwerkt-vinkje mag; heropenen wordt vastgelegd', async () => {
    const { rondTellingAf, heropenTelling, zetVerwerkt, nieuwVak: nv, verwijderDoos, TellingAfgerondFout } = await import('./counting');
    const t = await nieuweTelling('T');
    const v = await nv(t.id, 'V');
    const u = await registreerScan(doos1, t.id, v.id);
    await rondTellingAf(t.id);
    await expect(registreerScan(doos2, t.id, v.id)).rejects.toBeInstanceOf(TellingAfgerondFout);
    await expect(nv(t.id, 'W')).rejects.toBeInstanceOf(TellingAfgerondFout);
    await expect(verwijderDoos(u.soort === 'nieuw' ? u.doos.id : '')).rejects.toBeInstanceOf(TellingAfgerondFout);
    await zetVerwerkt(t.id, 'zi:1', { op: 1, vol: 1, stuks: 0 });
    await heropenTelling(t.id);
    expect((await registreerScan(doos2, t.id, v.id)).soort).toBe('nieuw');
    const { tellingen: alle } = await import('./counting');
    const na = (await alle())[0];
    expect(na.afgerond).toBeUndefined();
    expect(na.historie?.map((h) => h.actie)).toEqual(['afgerond', 'heropend']);
    expect(na.verwerkt?.['zi:1']).toBeDefined();
  });
});
