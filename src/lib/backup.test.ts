import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { backupNodig, exporteerBackup, leesBackup, maakBackup, voorbeeld, zetBackupTerug } from './backup';
import { getDb, resetDbForTests } from './db';
import { dozenInTelling, nieuweTelling, nieuwVak, rondTellingAf, tellingen } from './counting';
import { bewaarProductEdit, getProduct } from './products';
import { zetDoos } from '../test/doos';
import { GS, parseCode } from './gs1';
import { getInstellingen, setInstellingen } from './settings';
import { alleWensen, bewaarWens, trekWensIn } from './wensen';

const data = (sn: string) => {
  const r = parseCode(`0108712755205976` + `21${sn}${GS}17310600`);
  if (!r.ok) throw new Error();
  return r.data;
};

beforeEach(async () => {
  await resetDbForTests();
  setInstellingen({ token: 'GEHEIM-TOKEN-123', termijnWaarde: 3 });
});

async function vulTelling() {
  const t = await nieuweTelling('Telling A');
  const v = await nieuwVak(t.id, 'Lade A – vak 1');
  await zetDoos(data('SN1'), t.id, v.id);
  await zetDoos(data('SN2'), t.id, v.id);
  await bewaarProductEdit('08712755205976', { naam: 'Zelf aangevuld', verpakking: 30 });
  return { t, v };
}

describe('back-up', () => {
  it('bevat tellingen, vakken, doosjes, aanvullingen en instellingen, maar nooit het token', async () => {
    await vulTelling();
    const b = await maakBackup();
    expect(b).toMatchObject({ formaat: 'ladescan-backup', versie: 1 });
    expect(b.tellingen).toHaveLength(1);
    expect(b.vakken).toHaveLength(1);
    expect(b.dozen).toHaveLength(2);
    expect(b.productEdits).toHaveLength(1);
    expect(b.instellingen.termijnWaarde).toBe(3);
    expect(b.instellingen).not.toHaveProperty('token');
    expect(JSON.stringify(b)).not.toContain('GEHEIM-TOKEN-123');
  });

  it('export → terugzetten geeft dezelfde gegevens terug; token blijft van dit toestel', async () => {
    const { t } = await vulTelling();
    const tekst = await (await exporteerBackup()).text();
    await resetDbForTests();
    setInstellingen({ termijnWaarde: 9, token: 'ANDER-TOKEN' });
    const r = leesBackup(tekst);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const vb = await voorbeeld(r.backup);
    expect(vb.tellingen).toEqual([expect.objectContaining({ naam: 'Telling A', doosjes: 2 })]);
    expect(vb.huidig).toEqual({ tellingen: 0, doosjes: 0, productEdits: 0 });
    await zetBackupTerug(r.backup);
    expect((await tellingen()).map((x) => x.naam)).toEqual(['Telling A']);
    expect(await dozenInTelling(t.id)).toHaveLength(2);
    expect((await getProduct('08712755205976')).naam).toBe('Zelf aangevuld');
    expect(getInstellingen().termijnWaarde).toBe(3);
    expect(getInstellingen().token).toBe('ANDER-TOKEN');
    expect(getInstellingen().actieveTellingId).toBe(t.id);
  });

  it('terugzetten vervangt tellingen en verwijdert foto’s van tellingen die er niet meer zijn', async () => {
    await vulTelling();
    const b = await maakBackup();
    const ander = await nieuweTelling('Wordt overschreven');
    const db = await getDb();
    await db.put('fotos', { id: 'f', tellingId: ander.id, vakId: 'x', gemaakt: 1, soort: 'vak', blob: new Blob(['abc']) });
    await zetBackupTerug(b);
    expect((await tellingen()).map((x) => x.naam)).toEqual(['Telling A']);
    expect(await db.count('fotos')).toBe(0);
  });

  it('wensen gaan mee zonder naam, en een latere wijziging of intrekking blijft', async () => {
    await bewaarWens({ gtin: '1', zi: '90000011' }, { minimum: 2, wijze: 'A', hoeveelheid: 5 }, 10);
    await bewaarWens({ zi: '90000012' }, { minimum: 1, wijze: 'A' }, 10);
    const b = await maakBackup();
    expect(b.wensen).toHaveLength(2);
    expect(Object.keys(b.wensen![0]).filter((k) => k.includes('naam'))).toEqual([]);
    // iemand zet er met de hand een naam in: die komt er niet in
    const r = leesBackup(JSON.stringify({ ...b, wensen: b.wensen!.map((w) => ({ ...w, naam: 'TESTAMOL' })) }));
    if (!r.ok) throw new Error(r.fout);
    expect(JSON.stringify(r.backup.wensen)).not.toContain('TESTAMOL');

    await trekWensIn(b.wensen!.find((w) => w.zi === '90000011')!.id, 20);
    await bewaarWens({ zi: '90000012' }, { minimum: 3, wijze: 'A' }, 20);
    await zetBackupTerug(r.backup);
    const nu = await alleWensen();
    expect(nu.find((w) => w.zi === '90000011')).toMatchObject({ ingetrokken: 20 });
    expect(nu.find((w) => w.zi === '90000012')).toMatchObject({ minimum: 3 });

    await resetDbForTests();
    await zetBackupTerug(r.backup);
    expect(await alleWensen()).toHaveLength(2);
  });

  it('een oude back-up zonder wensen blijft leesbaar en laat de wensen staan', async () => {
    const { wensen: _w, ...oud } = await maakBackup();
    await bewaarWens({ zi: '90000011' }, { minimum: 2, wijze: 'A' });
    const r = leesBackup(JSON.stringify(oud));
    if (!r.ok) throw new Error(r.fout);
    await zetBackupTerug(r.backup);
    expect(await alleWensen()).toHaveLength(1);
  });

  it.each([
    ['geen JSON', 'nee{', 'geen geldig'],
    ['ander bestand', '{"a":1}', 'geen back-up van Ladescan'],
    ['nieuwere versie', '{"formaat":"ladescan-backup","versie":99}', 'nieuwere versie'],
  ])('weigert %s', (_, tekst, fout) => {
    const r = leesBackup(tekst);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fout).toContain(fout);
  });

  it('weigert een beschadigde back-up (doosje in onbekend vak) zonder iets te wijzigen', async () => {
    await vulTelling();
    const b = await maakBackup();
    b.dozen[0].vakId = 'bestaat-niet';
    const r = leesBackup(JSON.stringify(b));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.fout).toContain('dozen.0');
    expect(await (await getDb()).count('dozen')).toBe(2);
  });

  it('herinnering na afronden tot er een back-up is gemaakt', async () => {
    const { t } = await vulTelling();
    expect((await backupNodig()).nodig).toBe(false);
    await rondTellingAf(t.id);
    expect(await backupNodig()).toMatchObject({ nodig: true, telling: 'Telling A' });
    await new Promise((r) => setTimeout(r, 2));
    await exporteerBackup();
    expect((await backupNodig()).nodig).toBe(false);
  });
});
