import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { nieuweTelling, nieuwVak, verwijderTelling, verwijderVak } from './counting';
import { resetDbForTests } from './db';
import { bewaarLadeFoto, ladeFotosVan, verwijderLadeFoto } from './ladefotos';

beforeEach(resetDbForTests);

describe('wachtende vakfoto’s van een lade', () => {
  it('bewaart per vak één foto, in volgorde van maken', async () => {
    const t = await nieuweTelling('T');
    await bewaarLadeFoto({ vakId: 'v1', tellingId: t.id, naam: 'Lade A – vak 1', blob: new Blob(['1']) });
    await new Promise((r) => setTimeout(r, 2));
    await bewaarLadeFoto({ vakId: 'v2', tellingId: t.id, naam: 'Lade A – vak 2', blob: new Blob(['2']) });
    await new Promise((r) => setTimeout(r, 2));
    await bewaarLadeFoto({ vakId: 'v1', tellingId: t.id, naam: 'Lade A – vak 1', blob: new Blob(['1b']) });
    const lijst = await ladeFotosVan(t.id);
    expect(lijst.map((f) => f.vakId)).toEqual(['v2', 'v1']);
    expect(await lijst[1].blob.text()).toBe('1b');
    await verwijderLadeFoto('v2');
    expect((await ladeFotosVan(t.id)).map((f) => f.vakId)).toEqual(['v1']);
  });

  it('verdwijnt mee met het vak of de telling', async () => {
    const t = await nieuweTelling('T');
    const a = await nieuwVak(t.id, 'Lade A – vak 1');
    const b = await nieuwVak(t.id, 'Lade A – vak 2');
    await bewaarLadeFoto({ vakId: a.id, tellingId: t.id, naam: a.naam, blob: new Blob(['a']) });
    await bewaarLadeFoto({ vakId: b.id, tellingId: t.id, naam: b.naam, blob: new Blob(['b']) });
    await verwijderVak(a.id);
    expect((await ladeFotosVan(t.id)).map((f) => f.vakId)).toEqual([b.id]);
    await verwijderTelling(t.id);
    expect(await ladeFotosVan(t.id)).toEqual([]);
  });
});
