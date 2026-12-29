/** Gewenste voorraad op de pc, zonder telling: nakijken, aanvullen, goedkeuren, zelf aanpassen en bewaken met een nieuw overzicht. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { inventarisatieRapport, pharmacomRapport } from '../src/test/fixtures';
import { nepStam } from '../src/pc/runner/nepstam';
import { PC_HERKOMST } from '../worker/src/koppel';
import { animatiesKlaar } from './hulp';
import { zetNepHost } from './nephost';
import { openPcContext } from './pc';

const UUR = 3_600_000;
const NU = Date.now();
/** Verzonnen artikelen. */
const artikelen = [
  {
    lokatie: 'LK',
    intnr: 'T0001',
    kontr: '99001',
    naam: 'TESTAMOL TABLET 500MG',
    verpakking: '30ST',
    vol: 1,
    min: 1,
    wijze: 'H',
    hoeveelheid: 2,
  },
  {
    lokatie: 'LK',
    intnr: 'T0002',
    kontr: '99002',
    naam: 'VEELOL TABLET 20MG',
    verpakking: '30ST',
    vol: 9,
    min: 3,
    wijze: 'A',
    hoeveelheid: 6,
  },
  {
    lokatie: 'LK',
    intnr: 'T0007',
    kontr: '99007',
    naam: 'NERGENSOL TABLET 5MG',
    verpakking: '20ST',
    vol: 4,
    min: 1,
    wijze: 'A',
    hoeveelheid: 2,
  },
  {
    lokatie: 'OW',
    intnr: 'T0008',
    kontr: '99008',
    naam: 'KLUISOL TABLET 5MG',
    verpakking: '20ST',
    vol: 4,
    min: 1,
    wijze: 'H',
    hoeveelheid: 1,
  },
];

/** Zet een overzicht klaar dat op `t` is gemaakt. */
async function lees(pc: Page, t: number, l = artikelen): Promise<void> {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  const dag = `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`;
  const uur = `${p(d.getHours())}:${p(d.getMinutes())}`;
  await pc.getByLabel('Inventarisatie-overzicht kiezen').setInputFiles({
    name: 'LOG123',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(inventarisatieRapport(l).replaceAll('16-12-2026  17:11', `${dag}  ${uur}`), 'latin1'),
  });
  await expect(pc.getByText(`Vergeleken met het overzicht van ${dag} ${uur}`)).toBeVisible();
}

async function zet(pc: Page, db: string, store: string, rijen: unknown[], leeg = false): Promise<void> {
  await pc.evaluate(
    ([db, store, rijen, leeg]) =>
      new Promise<void>((ok, fout) => {
        const v = indexedDB.open(db);
        v.onerror = () => fout(new Error('database'));
        v.onsuccess = () => {
          const tx = v.result.transaction(store, 'readwrite');
          if (leeg) tx.objectStore(store).clear();
          for (const r of rijen) tx.objectStore(store).put(r);
          tx.oncomplete = () => (v.result.close(), ok());
        };
      }),
    [db, store, rijen, leeg] as const,
  );
}
const wens = (id: string, zi: string, meer: object, gewijzigd = NU - UUR) => ({
  id,
  wens: { id, zi, minimum: 2, wijze: 'A', hoeveelheid: 5, gemaakt: gewijzigd, gewijzigd, ...meer },
});

async function toegankelijk(pc: Page): Promise<void> {
  await animatiesKlaar(pc);
  const axe = await new AxeBuilder({ page: pc }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
}

test('wensen nakijken, goedkeuren, zelf aanpassen en bewaken', async ({ browser }, info) => {
  const { pcContext, naarBuiten } = await openPcContext(browser);
  const pc = await pcContext.newPage();
  const fouten: string[] = [];
  pc.on('pageerror', (e) => fouten.push(e.message));
  await pc.goto(`${PC_HERKOMST}/`);
  await expect(pc.getByText('Er is nog geen telling.')).toBeVisible();
  await pc
    .getByLabel('Assortimentbestand kiezen')
    .setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from(pharmacomRapport(), 'latin1') });
  await expect(pc.getByText(/Assortiment: \d+ interne nummers/)).toBeVisible();
  await zet(
    pc,
    'ladescan',
    'assortiment',
    [
      { zi: '90000011', naam: 'Testamol', intnr: 'T0001' },
      { zi: '90000021', naam: 'Veelol', intnr: 'T0002' },
      { zi: '90000081', naam: 'Kluisol', intnr: 'T0008' },
    ],
    true,
  );
  await zet(pc, 'ladescan-pc', 'wensen', [
    wens('w1', '90000011', { reden: 'vaak_mis' }),
    wens('w2', '90000021', { hoeveelheid: undefined }, NU - 200 * 24 * UUR),
    wens('w3', '99999999', {}),
    wens('w8', '90000081', { minimum: 1 }),
  ]);
  await pc.reload();

  // te bereiken zonder telling
  const nav = pc.getByRole('navigation', { name: 'Onderdelen' });
  await expect(nav.getByRole('button', { name: /^Gewenste voorraad/ })).toHaveText(/4/);
  await nav.getByRole('button', { name: /^Gewenste voorraad/ }).click();
  await expect(pc.getByText('Er is nog geen telling.')).toHaveCount(0);
  await expect(pc.getByText(/Nog geen overzicht ingelezen/)).toBeVisible();
  await lees(pc, NU - 2 * UUR);

  const tabel = pc.getByRole('table', { name: 'Gewenste voorraad' });
  const rij = (n: string | RegExp) => tabel.getByRole('row', { name: n });
  const tab = (naam: string) => pc.getByRole('tab', { name: new RegExp(`^${naam}`) });
  const test1 = rij(/TESTAMOL/);
  await expect(test1).toContainText('T0001');
  await expect(test1).toContainText('minimum 1vaste hoeveelheid 2');
  await expect(test1).toContainText('minimum 2aanvullen tot 5');
  await expect(test1).toContainText('Bestelwijze H → A');
  await expect(test1).toContainText('Reden: vaak mis');
  await expect(rij(/99999999/)).toContainText('geen intern nummer gevonden');
  await expect(rij(/99999999/).getByRole('checkbox')).toBeDisabled();
  await expect(rij(/KLUISOL/)).toContainText('Opiaat: zelf doen in Pharmacom');
  // zonder het Windows-programma is Pharmacom niet te bedienen
  await expect(pc.getByRole('button', { name: /^Instellen in Pharmacom/ })).toBeDisabled();
  await expect(pc.getByRole('button', { name: /^Alleen controleren/ })).toBeDisabled();
  await expect(pc.getByText('Dit werkt alleen in het programma Ladescan voor pc.')).toBeVisible();
  await toegankelijk(pc);
  await pc.screenshot({ path: info.outputPath('lijst.png'), fullPage: true });

  // zonder hoeveelheid is er niets goed te keuren; eerst aanvullen
  const veel = rij(/VEELOL/);
  await expect(veel).toContainText('Vul eerst de hoeveelheid in');
  await expect(veel.getByRole('button', { name: /goedkeuren/ })).toHaveCount(0);
  await expect(veel).toContainText('Nog steeds gewenst?');
  await veel.getByRole('button', { name: /nog steeds gewenst/ }).click();
  await expect(veel).not.toContainText('Nog steeds gewenst?');
  await veel.getByRole('button', { name: /bekijken of wijzigen/ }).click();
  const venster = pc.getByRole('dialog');
  await venster.getByLabel('Aanvullen tot').last().fill('1');
  await expect(venster).toContainText('Aanvullen tot kan niet lager zijn dan het minimum.');
  await expect(venster.getByRole('button', { name: 'Opslaan' })).toBeDisabled();
  await venster.getByRole('radio', { name: 'Vaste hoeveelheid' }).click();
  await expect(venster).toContainText('de bestelwijze in Pharmacom verandert van A naar H');
  await venster.getByRole('radio', { name: 'Aanvullen tot' }).click();
  await venster.getByRole('textbox', { name: 'Aanvullen tot' }).fill('8');
  await toegankelijk(pc);
  await pc.screenshot({ path: info.outputPath('venster.png') });
  await venster.getByRole('button', { name: 'Opslaan' }).click();
  await expect(venster).toHaveCount(0);

  // goedkeuren met selectie; daarna wijzigen laat de goedkeuring vervallen
  await pc.getByRole('checkbox', { name: 'Alles selecteren' }).check();
  await pc.getByRole('button', { name: 'Selectie goedkeuren (3)' }).click();
  await expect(tab('Goedgekeurd')).toHaveText('Goedgekeurd3');
  await expect(pc.getByRole('button', { name: 'Instellen in Pharmacom (2)' })).toBeDisabled();
  await veel.getByRole('button', { name: /bekijken of wijzigen/ }).click();
  await venster.getByRole('textbox', { name: 'Minimum' }).fill('4');
  await venster.getByRole('button', { name: 'Opslaan' }).click();
  await expect(veel).toContainText('Goedkeuring vervallen');

  // zelf aangepast: ingesteld, tot een nieuwer overzicht iets anders zegt
  await test1.getByRole('button', { name: /Zelf aangepast/ }).click();
  await test1.getByRole('button', { name: 'Staat het zo in Pharmacom?' }).click();
  await expect(test1).toContainText('nog niet nagekeken met een nieuwer overzicht');
  await lees(pc, NU - UUR);
  await expect(test1).toContainText('Ingesteld');
  // de klok van de pc een dag vooruit, zodat een nieuw overzicht van na het instellen is
  await pc.clock.setFixedTime(NU + 24 * UUR);
  await pc.reload();
  await nav.getByRole('button', { name: /^Gewenste voorraad/ }).click();
  await lees(pc, NU + 2 * UUR);
  await expect(test1).toContainText('Overschreven');
  await expect(test1).toContainText('minimum 1, vaste hoeveelheid 2, gezien in het overzicht van');
  await lees(
    pc,
    NU + 3 * UUR,
    artikelen.map((a) => (a.intnr === 'T0001' ? { ...a, min: 2, wijze: 'A', hoeveelheid: 5 } : a)),
  );
  await expect(test1).toContainText('klopt met het overzicht');
  await expect(test1).toContainText('eerder 1 keer overschreven');
  await lees(pc, NU + 4 * UUR);
  await expect(test1).toContainText('al 2 keer');
  await tab('Overschreven').click();
  await expect(tabel.getByRole('row')).toHaveCount(2);
  await test1.getByRole('button', { name: /bekijken/ }).click();
  await expect(venster.getByRole('list', { name: 'Verloop' })).toContainText('2 keer overschreven');
  await pc.screenshot({ path: info.outputPath('overschreven.png') });
  await venster.getByRole('button', { name: 'Sluiten' }).last().click();
  await tab('Alle').click();

  // artikel zelf kiezen bij een wens die nergens bij hoort, en een nieuwe wens
  await rij(/99999999/)
    .getByRole('button', { name: /bekijken/ })
    .click();
  await venster.getByRole('button', { name: 'Artikel zelf kiezen' }).click();
  await venster.getByRole('searchbox').fill('nergens');
  await venster.getByRole('button', { name: /NERGENSOL/ }).click();
  await expect(rij(/NERGENSOL/)).toContainText('Nieuw');
  await expect(rij(/99999999/)).toHaveCount(0);
  await rij(/NERGENSOL/)
    .getByRole('button', { name: /bekijken/ })
    .click();
  await venster.getByRole('button', { name: 'Afwijzen' }).click();
  await expect(rij(/NERGENSOL/)).toContainText('Afgewezen');
  await rij(/NERGENSOL/)
    .getByRole('button', { name: /bekijken/ })
    .click();
  await venster.getByRole('button', { name: 'Wens intrekken' }).click();
  await venster.getByRole('button', { name: 'Zeker? De wens vervalt' }).click();
  await expect(rij(/NERGENSOL/)).toHaveCount(0);

  await pc.getByRole('button', { name: 'Wens toevoegen' }).click();
  await venster.getByRole('searchbox').fill('T0007');
  await pc.screenshot({ path: info.outputPath('zoeken.png') });
  await venster.getByRole('button', { name: /NERGENSOL/ }).click();
  await expect(venster).toContainText('Nu in Pharmacom: minimum 1, aanvullen tot 2');
  await expect(venster.getByRole('radio', { name: 'Aanvullen tot' })).toBeChecked();
  await venster.getByRole('textbox', { name: 'Minimum' }).fill('2');
  await venster.getByRole('textbox', { name: 'Aanvullen tot' }).fill('4');
  await venster.getByRole('button', { name: 'Opslaan' }).click();
  await expect(rij(/NERGENSOL/)).toContainText('Nieuw');

  // blijft staan, zonder artikelnaam in de opslag, en er gaat niets naar buiten
  await pc.reload();
  await nav.getByRole('button', { name: /^Gewenste voorraad/ }).click();
  await expect(rij(/NERGENSOL/)).toBeVisible();
  const opslag = await pc.evaluate(
    () =>
      new Promise<string>((ok) => {
        const v = indexedDB.open('ladescan-pc');
        v.onsuccess = () => {
          const r = v.result.transaction('wensen').objectStore('wensen').getAll();
          r.onsuccess = () => (v.result.close(), ok(JSON.stringify(r.result)));
        };
      }),
  );
  expect(opslag).not.toMatch(/nergensol|testamol/i);
  expect(naarBuiten).toEqual([]);
  expect(fouten).toEqual([]);
  await pcContext.close();
});

test('de autorunner stelt in, controleert en stelt opnieuw in', async ({ browser }, info) => {
  const { pcContext, naarBuiten } = await openPcContext(browser);
  const pc = await pcContext.newPage();
  const art = (nr: string, naam: string, verpakking: number, stam: Partial<ReturnType<typeof nepStam>>) => ({
    nr,
    naam,
    verpakking,
    verp: 4,
    los: 0,
    stam: nepStam(stam),
  });
  const nep = await zetNepHost(pc, [
    art('T0001', 'TESTAMOL TABLET 500MG', 30, {}),
    art('T0002', 'VEELOL TABLET 20MG', 30, { minimum: 7, wijze: 'A', hoeveelheid: 9 }),
    art('T0007', 'HEEL IETS ANDERS', 20, {}),
  ]);
  const profiel = JSON.parse(readFileSync('src/pc/runner/pharmacom.json', 'utf8')) as object;
  nep.profiel = JSON.stringify({ ...profiel, uiterlijk: 3000 });
  await pc.goto(`${PC_HERKOMST}/`);
  await expect(pc.getByText('Er is nog geen telling.')).toBeVisible();
  await zet(
    pc,
    'ladescan',
    'assortiment',
    [
      { zi: '90000011', naam: 'Testamol', intnr: 'T0001' },
      { zi: '90000021', naam: 'Veelol', intnr: 'T0002' },
      { zi: '90000071', naam: 'Nergensol', intnr: 'T0007' },
      { zi: '90000081', naam: 'Kluisol', intnr: 'T0008' },
    ],
    true,
  );
  await zet(pc, 'ladescan-pc', 'wensen', [
    wens('w1', '90000011', {}),
    wens('w2', '90000021', {}),
    wens('w7', '90000071', {}),
    wens('w8', '90000081', {}),
  ]);
  await zet(pc, 'ladescan-pc', 'opiaten', [{ intnr: 'T0008', naam: 'KLUISOL' }]);
  await pc.reload();
  const nav = pc.getByRole('navigation', { name: 'Onderdelen' });
  await nav.getByRole('button', { name: /^Gewenste voorraad/ }).click();
  // het Windows-programma laat het overzicht kiezen
  nep.overzicht = Buffer.from(inventarisatieRapport(artikelen), 'latin1');
  await pc.getByRole('button', { name: 'Overzicht kiezen' }).click();
  await expect(pc.getByText(/Vergeleken met het overzicht van/)).toBeVisible();
  const rij = (n: RegExp) => pc.getByRole('table', { name: 'Gewenste voorraad' }).getByRole('row', { name: n });
  const knop = (n: string | RegExp) => pc.getByRole('button', { name: n });
  const status = pc.getByRole('group', { name: 'Gewenste voorraad in Pharmacom' }).getByRole('status');
  const kies = (n: RegExp) => rij(n).getByRole('checkbox').check();

  // zonder goedkeuring valt er niets in te stellen
  await expect(knop('Instellen in Pharmacom (0)')).toBeDisabled();
  await pc.getByRole('checkbox', { name: 'Alles selecteren' }).check();
  await knop('Selectie goedkeuren (4)').click();
  // het opiaat telt niet mee
  await expect(knop('Instellen in Pharmacom (3)')).toBeEnabled();
  await kies(/TESTAMOL/);
  await knop('Instellen in Pharmacom (1)').click();
  await expect(pc.getByText('1 artikel instellen in Pharmacom?')).toBeVisible();
  await toegankelijk(pc);
  await pc.screenshot({ path: info.outputPath('vraag.png'), fullPage: true });
  expect(nep.toetsen).toEqual([]);
  await knop('Ja, 1 artikel instellen').click();
  await expect(status).toHaveText('Klaar.', { timeout: 30_000 });
  expect(nep.opgeslagen).toEqual(['T0001 2 A 5']);
  await expect(rij(/TESTAMOL/)).toContainText('ingesteld door Ladescan');
  await expect(rij(/TESTAMOL/)).toContainText('was minimum 1, vaste hoeveelheid 2');

  // alleen controleren: ook wat niet lukt en wat anders is, zonder iets te wijzigen
  await knop('Alleen controleren (3)').click();
  await knop('Ja, 3 artikelen controleren').click();
  await expect(status).toHaveText('Klaar.', { timeout: 30_000 });
  expect(nep.opgeslagen).toHaveLength(1);
  await expect(rij(/VEELOL/)).toContainText('minimum 7aanvullen tot 9gelezen op');
  await expect(rij(/NERGENSOL/)).toContainText('Naam of verpakking is in Pharmacom anders');
  await pc.getByText(/^Uitslag van controleren/).click();
  await expect(pc.getByText(/T0002 VEELOL TABLET 20MG: anders dan de wens: minimum 7, aanvullen tot 9/)).toBeVisible();
  await expect(pc.getByText(/in het overzicht stond minimum 3, aanvullen tot 6/)).toBeVisible();
  await toegankelijk(pc);
  await pc.screenshot({ path: info.outputPath('controle.png'), fullPage: true });

  // iemand zet het terug: overschreven, en pas met een klik opnieuw
  nep.artikelen.get('T0001')!.stam = nepStam();
  await kies(/TESTAMOL/);
  await knop('Alleen controleren (1)').click();
  await knop('Ja, 1 artikel controleren').click();
  await expect(rij(/TESTAMOL/)).toContainText('Overschreven', { timeout: 30_000 });
  await expect(status).toHaveText('Klaar.');
  await knop('Opnieuw instellen (1)').click();
  await knop('Ja, 1 artikel instellen').click();
  await expect(rij(/TESTAMOL/)).toContainText('eerder 1 keer overschreven', { timeout: 30_000 });
  await expect(status).toHaveText('Klaar.');
  expect(nep.opgeslagen).toEqual(['T0001 2 A 5', 'T0001 2 A 5']);

  // het venster gaat dicht vlak na F8: onzeker, ook na opnieuw openen, tot het is nagekeken
  nep.voorToets = (t) => {
    if (t === '{ESC}' && nep.opgeslagen.length === 3) nep.melding = 'STORING';
  };
  await kies(/VEELOL/);
  await knop('Instellen in Pharmacom (1)').click();
  await knop('Ja, 1 artikel instellen').click();
  await expect(status).toContainText('Gestopt', { timeout: 30_000 });
  await expect(status).toContainText('met Esc en niet met F8');
  await expect(rij(/VEELOL/)).toContainText('niet zeker of dit is opgeslagen');
  await pc.screenshot({ path: info.outputPath('onzeker.png'), fullPage: true });
  await pc.reload();
  await nav.getByRole('button', { name: /^Gewenste voorraad/ }).click();
  await expect(rij(/VEELOL/)).toContainText('niet zeker of dit is opgeslagen');
  await expect(knop('Instellen in Pharmacom (0)')).toBeDisabled();
  nep.voorToets = () => {};
  nep.melding = undefined;
  nep.soort = 'zoeken';
  await kies(/VEELOL/);
  await knop('Alleen controleren (1)').click();
  await knop('Ja, 1 artikel controleren').click();
  await expect(rij(/VEELOL/)).toContainText('ingesteld door Ladescan', { timeout: 30_000 });
  expect(nep.opgeslagen).toHaveLength(3);
  expect(naarBuiten).toEqual([]);
  await pcContext.close();
});

test('meer artikelen tegelijk: stopt hij halverwege, dan blijft de rest goedgekeurd', async ({ browser }) => {
  const { pcContext, naarBuiten } = await openPcContext(browser);
  const pc = await pcContext.newPage();
  const nep = await zetNepHost(
    pc,
    [
      ['T0001', 'TESTAMOL TABLET 500MG'],
      ['T0002', 'VEELOL TABLET 20MG'],
    ].map(([nr, naam]) => ({ nr, naam, verpakking: 30, verp: 4, los: 0, stam: nepStam() })),
  );
  const profiel = JSON.parse(readFileSync('src/pc/runner/pharmacom.json', 'utf8')) as object;
  nep.profiel = JSON.stringify({ ...profiel, uiterlijk: 3000 });
  await pc.goto(`${PC_HERKOMST}/`);
  await expect(pc.getByText('Er is nog geen telling.')).toBeVisible();
  await zet(
    pc,
    'ladescan',
    'assortiment',
    [
      { zi: '90000011', naam: 'Testamol', intnr: 'T0001' },
      { zi: '90000021', naam: 'Veelol', intnr: 'T0002' },
    ],
    true,
  );
  await zet(pc, 'ladescan-pc', 'wensen', [wens('w1', '90000011', {}), wens('w2', '90000021', {})]);
  await zet(pc, 'ladescan-pc', 'opiaten', [{ intnr: 'T0008', naam: 'KLUISOL' }]);
  await pc.reload();
  await pc
    .getByRole('navigation', { name: 'Onderdelen' })
    .getByRole('button', { name: /^Gewenste voorraad/ })
    .click();
  nep.overzicht = Buffer.from(inventarisatieRapport(artikelen), 'latin1');
  await pc.getByRole('button', { name: 'Overzicht kiezen' }).click();
  await expect(pc.getByText(/Vergeleken met het overzicht van/)).toBeVisible();
  const rij = (n: RegExp) => pc.getByRole('table', { name: 'Gewenste voorraad' }).getByRole('row', { name: n });
  const knop = (n: string) => pc.getByRole('button', { name: n });
  const status = pc.getByRole('group', { name: 'Gewenste voorraad in Pharmacom' }).getByRole('status');
  await pc.getByRole('checkbox', { name: 'Alles selecteren' }).check();
  await knop('Selectie goedkeuren (2)').click();

  // het tweede artikel loopt vast voordat er iets is ingevuld
  let eerste = '';
  nep.voorToets = (t) => {
    if (!/^T000/.test(t)) return;
    eerste ||= t;
    if (t !== eerste) nep.melding = 'STORING';
  };
  await knop('Instellen in Pharmacom (2)').click();
  await expect(pc.getByText('2 artikelen instellen in Pharmacom?')).toBeVisible();
  await knop('Ja, 2 artikelen instellen').click();
  await expect(status).toContainText('Gestopt', { timeout: 30_000 });
  expect(nep.opgeslagen).toEqual([`${eerste} 2 A 5`]);
  const [klaar, rest] = eerste === 'T0001' ? [/TESTAMOL/, /VEELOL/] : [/VEELOL/, /TESTAMOL/];
  await expect(rij(klaar)).toContainText('ingesteld door Ladescan');
  await expect(rij(rest)).toContainText('Goedgekeurd');

  // daarna de rest: wat al klaar is, doet niet meer mee
  nep.voorToets = () => {};
  nep.melding = undefined;
  nep.soort = 'zoeken';
  await knop('Instellen in Pharmacom (1)').click();
  await knop('Ja, 1 artikel instellen').click();
  await expect(status).toHaveText('Klaar.', { timeout: 30_000 });
  await expect(rij(rest)).toContainText('ingesteld door Ladescan');
  expect(nep.opgeslagen).toHaveLength(2);
  expect(naarBuiten).toEqual([]);
  await pcContext.close();
});
