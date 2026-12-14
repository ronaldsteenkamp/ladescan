import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb, resetDbForTests } from './db';
import { fotoGebruik, maakOpruimPlan, mb, ruimOp } from './opslag';
import { nieuweTelling, rondTellingAf } from './counting';
import type { Doos } from './types';

beforeEach(resetDbForTests);
const DAG = 86_400_000;

describe('opruimen', () => {
  it('plan toont vooraf wat er vrijkomt; foto’s in de wachtrij blijven; doosjes verliezen alleen de verwijzing', async () => {
    const nu = 1000 * DAG;
    const oud = await nieuweTelling('Oud');
    const lopend = await nieuweTelling('Lopend');
    await rondTellingAf(oud.id);
    const db = await getDb();
    const blob = (n: number) => new Blob([new Uint8Array(n)]);
    await db.put('fotos', { id: 'a', tellingId: oud.id, vakId: 'v', gemaakt: nu, soort: 'vak', blob: blob(100) });
    await db.put('fotos', { id: 'b', tellingId: lopend.id, vakId: 'v', gemaakt: nu - 100 * DAG, soort: 'vak', blob: blob(200) });
    await db.put('fotos', { id: 'c', tellingId: lopend.id, vakId: 'v', gemaakt: nu, soort: 'vak', blob: blob(400) });
    await db.put('fotos', { id: 'w', tellingId: oud.id, vakId: 'v', gemaakt: 0, soort: 'vak', blob: blob(800) });
    await db.put('aiWachtrij', {
      id: 't',
      gemaakt: 0,
      soort: 'vak',
      fotoId: 'w',
      tellingId: oud.id,
      vakId: 'v',
      beeld: blob(10),
      context: { nummers: [] },
      nrNaarDoos: {},
      pogingen: 0,
    });
    await db.put('training', { id: 'tr', taak: 'kuipjes', gemaakt: 0, blob: blob(50), antwoord: {} });
    const doos: Doos = {
      id: 'd',
      tellingId: oud.id,
      vakId: 'v',
      soort: 'gs1',
      status: 'vol',
      telStatus: 'niet_nodig',
      gescand: 0,
      fotoIds: ['a', 'c'],
    };
    await db.put('dozen', doos);

    expect(await fotoGebruik()).toMatchObject({ fotos: { aantal: 4, bytes: 1500 }, training: { aantal: 1, bytes: 50 } });
    const plan = await maakOpruimPlan({ afgerondeTellingen: true, ouderDanDagen: 90, training: true }, nu);
    expect(plan.fotoIds.sort()).toEqual(['a', 'b']);
    expect(plan.trainingIds).toEqual(['tr']);
    expect(plan.bytes).toBe(350);
    expect(await db.count('fotos')).toBe(4); // plan verwijdert nog niets

    await ruimOp(plan);
    expect((await db.getAllKeys('fotos')).sort()).toEqual(['c', 'w']);
    expect(await db.count('training')).toBe(0);
    expect((await db.get('dozen', 'd'))?.fotoIds).toEqual(['c']);
  });

  it('niets geselecteerd: leeg plan', async () => {
    expect(await maakOpruimPlan({ afgerondeTellingen: false, ouderDanDagen: 0, training: false })).toEqual({
      fotoIds: [],
      trainingIds: [],
      bytes: 0,
    });
  });

  it('mb', () => {
    expect(mb(undefined)).toBe('—');
    expect(mb(2048)).toBe('2 kB');
    expect(mb(1.5 * 1024 * 1024)).toBe('1,5 MB');
  });
});
