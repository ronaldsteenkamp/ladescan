/** Gewenste voorraad op de pc, zonder telling: nakijken, aanvullen, goedkeuren, zelf aanpassen en bewaken met een nieuw overzicht. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inventarisatieRapport, pharmacomRapport } from '../src/test/fixtures';
import { PC_HERKOMST } from '../worker/src/koppel';
import { animatiesKlaar } from './hulp';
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
  // Pharmacom bedienen kan nog niet
  await expect(pc.getByRole('button', { name: /^Instellen in Pharmacom/ })).toBeDisabled();
  await expect(pc.getByRole('button', { name: 'Alleen controleren' })).toBeDisabled();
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
