/**
 * Drie tabs, Nog afmaken (badge en kaart bij Telling, knop in de lade), oude links en de melding over vakfoto's uit een
 * oudere versie die nooit zijn verwerkt.
 */
import { expect, test, type Page } from '@playwright/test';
import {
  animatiesKlaar,
  beeld,
  leesProducten,
  nepCamera,
  nepWorker,
  nieuweKast,
  nogNietsAangewezen,
  opPlek,
  pakOp,
  teller,
  zetInDb,
  zetTelling,
} from './hulp';

const menu = (page: Page) => page.getByRole('navigation', { name: 'Hoofdmenu' });
const actieveTab = (page: Page) => menu(page).locator('[aria-current] .tab-label');
const badge = (page: Page) =>
  menu(page)
    .getByRole('link', { name: /Telling/ })
    .locator('.badge');
const kaart = (page: Page) => page.locator('.afmaken-kaart');
const WACHT = { status: 'aangebroken', telStatus: 'wachtrij' };

async function telMetDeHand(page: Page, aantal: string): Promise<void> {
  await page.locator('#tel-aantal').fill(aantal);
  await page.getByRole('button', { name: /^(Aantal opslaan|Opslaan, volgende)$/ }).click();
}

test('drie tabs: Ladekast, Telling en Instellingen', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await page.goto('');
  // zonder ladekast: ook daar geen tandwiel in de kop
  await expect(page.getByRole('heading', { name: 'Nog geen ladekast' })).toBeVisible();
  await expect(menu(page).locator('.tab-label')).toHaveText(['Ladekast', 'Telling', 'Instellingen']);
  await expect(page.getByRole('link', { name: 'Instellingen' })).toHaveCount(1);
  await expect(actieveTab(page)).toHaveText('Ladekast');
  await nieuweKast(page);
  await expect(page.getByRole('link', { name: 'Instellingen' })).toHaveCount(1);

  await menu(page).getByRole('link', { name: 'Instellingen' }).click();
  await expect(page.getByRole('heading', { name: 'Instellingen', exact: true })).toBeVisible();
  await expect(page.locator('.kop-terug')).toHaveCount(0);
  for (const scherm of ['producten', 'gegevens', 'diagnose', 'koppel']) {
    await page.goto(`#/${scherm}`);
    await expect(actieveTab(page), scherm).toHaveText('Instellingen');
    await page.locator('.kop-terug').click();
    await expect(page).toHaveURL(/#\/instellingen$/);
  }

  await menu(page)
    .getByRole('link', { name: /^Telling/ })
    .click();
  await expect(actieveTab(page)).toHaveText('Telling');

  // tijdens het filmen geen tabbalk
  await page.goto('#/kast/film/A-01/0');
  await expect(page.getByRole('heading', { name: 'Lade A-01 linkerkolom' })).toBeVisible();
  await expect(menu(page)).toHaveCount(0);
});

test('later tellen: via de lade afmaken, daarna zijn de badge en de kaart weg', async ({ page }, info) => {
  test.setTimeout(120_000);
  const fouten: string[] = [];
  page.on('pageerror', (e) => fouten.push(e.message));
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => ((window as unknown as { __kijk: unknown }).__kijk = { y: 0, naar: 0 }));
  await nepWorker(page);
  await leesProducten(page);
  await nieuweKast(page);
  await expect(badge(page)).toHaveCount(0);

  // kolom filmen, een doosje op Later tellen zetten en opslaan
  await page.getByRole('button', { name: /^Lade A-02,/ }).click();
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(teller(page, 'vol')).toHaveText('2', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await nogNietsAangewezen(page);
  const deel = await pakOp(page, 520, 'Testamol 500 mg');
  await deel.getByRole('button', { name: 'Later tellen' }).click();
  await page.getByRole('button', { name: 'Klaar met aangebroken' }).click();
  await page.getByRole('button', { name: 'Opslaan en strips tellen' }).click();
  await page.getByRole('button', { name: 'Ja, gecontroleerd' }).click();
  await expect(page.getByRole('heading', { name: 'Strips tellen' })).toBeVisible();
  await page.getByRole('button', { name: 'Later tellen' }).click();
  await expect(page).toHaveURL(/#\/kast\/lade\/A-02$/);
  await animatiesKlaar(page);

  // de lade, de badge en de kaart zeggen hetzelfde
  const nogTellen = page.getByRole('button', { name: '1 doosje nog tellen' });
  await expect(nogTellen).toBeVisible();
  await page.screenshot({ path: info.outputPath('lade.png') });
  await opPlek(page);
  await page.goto('#/overzicht');
  await expect(kaart(page)).toContainText('1 te tellen');
  await expect(badge(page)).toContainText('1');
  await expect(menu(page).getByRole('link', { name: /^Telling ?, 1 open$/ })).toBeVisible();

  // via de lade afmaken: alleen deze lade, en daarna terug naar dezelfde lade
  await page.goto('#/kast/lade/A-02');
  await animatiesKlaar(page);
  await nogTellen.click();
  await expect(page.getByRole('heading', { name: 'Nog afmaken' })).toBeVisible();
  await expect(page.getByText('Alleen lade A-02')).toBeVisible();
  await expect(actieveTab(page)).toHaveText('Telling');
  await page.locator('.lijst-rij', { hasText: 'Testamol' }).click();
  await telMetDeHand(page, '9');
  await expect(page).toHaveURL(/#\/kast\/lade\/A-02$/);
  await opPlek(page);
  await animatiesKlaar(page);
  await expect(page.locator('.lade-tellen')).toHaveCount(0);
  await expect(page.locator('.vak').filter({ hasText: 'Testamol' })).toHaveAccessibleName(/1 vol, 1 aangebroken, ongeveer 9 tabletten/);

  // de terugknop gaat naar de ladekast, niet weer naar Nog afmaken
  await page.goBack();
  await expect(page).toHaveURL(/#\/kast$/);
  await expect(page.getByRole('button', { name: /^Lade A-02,/ })).toBeVisible();

  await page.goto('#/overzicht');
  await expect(page.locator('.prod', { hasText: 'Testamol' }).first()).toBeVisible();
  await expect(kaart(page)).toHaveCount(0);
  await expect(badge(page)).toHaveCount(0);
  expect(fouten).toEqual([]);
});

test('doosjes zonder plek uit een oude telling: vanuit de lade bereikbaar, alleen die lade', async ({ page }) => {
  await leesProducten(page);
  await nieuweKast(page);
  await zetTelling(page, {
    'Lade A-01 – vak 1': [WACHT, WACHT, { soort: 'zonder_code', gtin: undefined, status: 'onbekend', gelezen: { naam: 'Proefsiroop' } }],
    'Lade A-02 – vak 1': [WACHT],
  });
  await expect(badge(page)).toContainText('4');
  await page.goto('#/kast/lade/A-01');
  await animatiesKlaar(page);
  await page.getByRole('button', { name: '2 doosjes nog tellen' }).click();
  await expect(page.locator('.lijst-rij')).toHaveCount(2);
  await expect(page.getByText('Zonder leesbare code')).toBeVisible();
  await expect(page.getByText(/Film de kolom opnieuw/)).toBeVisible();
  // een leeg onderdeel staat er niet
  await expect(
    page
      .getByText('Vol of aangebroken', { exact: false })
      .locator('visible=true')
      .filter({ hasText: /^Vol of aangebroken/ }),
  ).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Alles tonen (nog 1 buiten deze lade)' })).toBeVisible();

  // twee achter elkaar tellen, dan terug in de lade
  await page.getByRole('button', { name: 'Tellen starten' }).click();
  await telMetDeHand(page, '5');
  await expect(page.locator('#tel-aantal')).not.toHaveValue('5');
  await telMetDeHand(page, '6');
  await expect(page).toHaveURL(/#\/kast\/lade\/A-01$/);
  await opPlek(page);

  // bij Telling staat wat er in de andere lade en zonder code nog open is
  await page.goto('#/overzicht');
  await expect(kaart(page)).toContainText('1 te tellen · 1 zonder code');
  await kaart(page).click();
  await expect(page).toHaveURL(/#\/afmaken$/);
  await page
    .getByRole('group', { name: /Proefsiroop/ })
    .getByRole('button', { name: 'Vol', exact: true })
    .click();
  await expect(page.getByText('Zonder leesbare code')).toHaveCount(0);
  await page.locator('.kop-terug').click();
  await expect(kaart(page)).toContainText('1 te tellen');
  await expect(kaart(page)).not.toContainText('zonder code');
});

test('oude links en oude verwijzingen naar een vak of lade lopen niet dood', async ({ page }) => {
  const fouten: string[] = [];
  page.on('pageerror', (e) => fouten.push(e.message));
  await nieuweKast(page);
  await zetInDb(page, { tellingen: [] }, { actiefVakId: 'bestaat-niet', actieveLadeId: 'ook-niet', actieveTellingId: 'weg' });
  // teruggaan loopt via de geschiedenis van de browser: pas verder als dat klaar is, anders haalt het de volgende link in
  const naarInstellingen = async () => {
    await page.goto('#/instellingen');
    await expect(actieveTab(page)).toHaveText('Instellingen');
    await opPlek(page);
  };
  for (const oud of ['controleren', 'tellen']) {
    await page.goto(`#/${oud}`);
    await expect(page.getByRole('heading', { name: 'Nog afmaken' })).toBeVisible();
    await expect(actieveTab(page)).toHaveText('Telling');
    await opPlek(page);
    await naarInstellingen();
  }
  for (const oud of ['scan', 'kast/klaar/A-02', 'kast?gloei=weg']) {
    await page.goto(`#/${oud}`);
    await expect(page.getByRole('heading', { name: /^Ladekast/ })).toBeVisible();
    await expect(actieveTab(page)).toHaveText('Ladekast');
    await opPlek(page);
    await naarInstellingen();
  }
  expect(fouten).toEqual([]);
});

test('Telling zonder doosjes: naar de ladekast', async ({ page }) => {
  await page.goto('#/overzicht');
  await page.getByRole('button', { name: 'Telling beginnen' }).click();
  await expect(kaart(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'Naar de ladekast' }).click();
  await expect(page).toHaveURL(/#\/kast$/);
});

test('onverwerkte vakfoto’s: melding met de lades, en pas weg na bevestigen', async ({ page }, info) => {
  await nieuweKast(page);
  await zetTelling(page, { 'Lade A-02 – vak 1': [{}], 'Lade B-01 – vak 1': [{}] });
  const tellingId = 'oude-telling';
  await page.evaluate(
    (tellingId) =>
      new Promise((ok) => {
        const v = indexedDB.open('ladescan');
        v.onsuccess = () => {
          const tx = v.result.transaction(['ladeFotos', 'aiWachtrij'], 'readwrite');
          const foto = { vakId: 'vak0', tellingId, naam: 'Lade A-02 – vak 1', gemaakt: 1, data: new ArrayBuffer(8), type: 'image/jpeg' };
          tx.objectStore('ladeFotos').put(foto);
          const taak = { id: 't1', soort: 'vak', fotoId: 'f1', tellingId, vakId: 'vak1', gemaakt: 1, pogingen: 5, status: 'mislukt' };
          tx.objectStore('aiWachtrij').put({ ...taak, context: { nummers: [] }, nrNaarDoos: {} });
          tx.oncomplete = () => (v.result.close(), ok(undefined));
        };
      }),
    tellingId,
  );
  // nieuweKast eindigt al op de ladekast
  await page.reload();
  const melding = page.getByRole('status').filter({ hasText: 'Deze vakfoto’s zijn niet verwerkt. Film deze lades opnieuw.' });
  await expect(melding.getByRole('listitem')).toHaveText(['Lade A-02', 'Lade B-01']);
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('melding.png') });
  // niet bevestigd: na herladen staat hij er nog
  await page.reload();
  await expect(melding).toBeVisible();
  await melding.getByRole('button', { name: 'Begrepen, foto’s verwijderen' }).click();
  await expect(melding).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.lade-front').first()).toBeVisible();
  await expect(melding).toHaveCount(0);
  // de telling zelf is niet aangeraakt
  await page.goto('#/overzicht');
  await expect(page.getByText('2 doosjes').first()).toBeVisible();
});
