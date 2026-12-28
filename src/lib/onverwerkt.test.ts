import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { dozenInTelling, nieuweTelling, nieuwVak } from './counting';
import { getDb, resetDbForTests } from './db';
import { onverwerkteVakfotos, ruimVakfotosOp } from './onverwerkt';
import { setInstellingen } from './settings';
import type { AiTaak, LadeFoto } from './types';
import { zetDoos } from '../test/doos';
import { parseCode, type Gs1Data } from './gs1';

const data = (sn: string): Gs1Data => {
  const r = parseCode(`(01)08712755205976(21)${sn}(17)310600`);
  if (!r.ok) throw new Error(r.reason);
  return r.data;
};

const foto = (vakId: string, tellingId: string, naam: string): LadeFoto => ({
  vakId,
  tellingId,
  naam,
  gemaakt: 1,
  data: new ArrayBuffer(4),
  type: 'image/jpeg',
});
const taak = (id: string, vakId: string, tellingId: string, extra: object = {}) =>
  ({
    id,
    gemaakt: 1,
    soort: 'vak',
    fotoId: 'f',
    tellingId,
    vakId,
    beeld: new Blob(['x']),
    context: { nummers: [] },
    nrNaarDoos: {},
    pogingen: 0,
    ...extra,
  }) as AiTaak;

beforeEach(resetDbForTests);

describe('onverwerkte vakfoto’s uit een oudere versie', () => {
  it('niets te melden als er niets ligt', async () => {
    expect(await onverwerkteVakfotos()).toBeUndefined();
  });

  it('noemt elke lade één keer, ook uit een andere telling of van een gewist vak', async () => {
    const t = await nieuweTelling('Nu');
    const oud = await nieuweTelling('Oktober');
    setInstellingen({ actieveTellingId: t.id });
    const a1 = await nieuwVak(t.id, 'Lade A-10 – vak 1');
    const a2 = await nieuwVak(t.id, 'Lade A-10 – vak 2');
    const b = await nieuwVak(oud.id, 'Lade A-02 – vak 1');
    const los = await nieuwVak(t.id, 'Koelkast');
    const db = await getDb();
    await db.put('ladeFotos', foto(a1.id, t.id, a1.naam));
    await db.put('ladeFotos', foto(b.id, oud.id, b.naam));
    await db.put('aiWachtrij', taak('1', a2.id, t.id));
    await db.put('aiWachtrij', taak('2', los.id, t.id, { status: 'mislukt' }));
    await db.put('aiWachtrij', taak('3', 'weg', t.id));
    expect((await onverwerkteVakfotos())?.lades).toEqual(['Een vak dat al is gewist', 'Koelkast', 'Lade A-02 (Oktober)', 'Lade A-10']);
  });

  it('ruimt alleen de gemelde vakfoto’s op; andere taken en de telling blijven', async () => {
    const t = await nieuweTelling('Nu');
    const v = await nieuwVak(t.id, 'Lade A-01 – vak 1');
    await zetDoos(data('SN1'), t.id, v.id);
    const db = await getDb();
    await db.put('ladeFotos', foto(v.id, t.id, v.naam));
    await db.put('aiWachtrij', taak('vak', v.id, t.id));
    await db.put('aiWachtrij', taak('anders', v.id, t.id, { soort: 'strips' }));
    const o = (await onverwerkteVakfotos())!;
    // nog niets weg zolang er niet is bevestigd
    expect([await db.count('ladeFotos'), await db.count('aiWachtrij')]).toEqual([1, 2]);
    await ruimVakfotosOp(o);
    expect(await onverwerkteVakfotos()).toBeUndefined();
    expect((await db.getAll('aiWachtrij')).map((x) => x.id)).toEqual(['anders']);
    expect(await dozenInTelling(t.id)).toHaveLength(1);
  });
});
