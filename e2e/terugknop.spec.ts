/** Per ongeluk terug tijdens een telling: wat al geteld is, blijft bewaard, ook als de app helemaal wegvalt. */
import { expect, test, type Page } from '@playwright/test';
import { animatiesKlaar, beeld, cameraStand, filmNaar, nepCamera, nepWorker, productCsv, nieuweKast } from './hulp';

const vol = (page: Page) => page.locator('.film-teller-vol .rol-getal');

test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) throw new Error('Stand bij de fout:\n' + (await cameraStand(page)));
});

async function begin(page: Page): Promise<void> {
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => ((window as unknown as { __kijk: unknown }).__kijk = { y: 0, naar: 0 }));
  await nepWorker(page);
  await page.goto('#/producten');
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await page.getByRole('button', { name: /^Lade A-02,/ }).click();
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(vol(page)).toHaveText('2', { timeout: 15_000 });
}

test('filmen: terugknop, app opnieuw geopend, verder filmen en opslaan', async ({ page }, info) => {
  test.setTimeout(120_000);
  const fouten: string[] = [];
  page.on('pageerror', (e) => fouten.push(e.message));
  await begin(page);

  // de terugknop van de telefoon: geen vraag, wel bewaard
  await page.goBack();
  await expect(page.getByText(/2 doosjes bewaard, maar nog niet opgeslagen in de telling/)).toBeVisible();
  await expect(page.getByText(/Lade A-02 linkerkolom is nog niet opgeslagen: 2 doosjes/).first()).toBeVisible();
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('terug.png') });
  // niets half in de telling
  await expect(page.locator('.vak').filter({ hasText: 'Testamol' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(page.getByRole('heading', { name: 'Verder met deze kolom?' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('verder.png') });
  await page.getByRole('button', { name: 'Verder gaan' }).click();
  await expect(vol(page)).toHaveText('2');
  await filmNaar(page, 800);
  await expect(vol(page)).toHaveText('3');
  await filmNaar(page, 1640);
  await expect(vol(page)).toHaveText('5');

  // de app valt weg; vanaf het overzicht verder
  await page.waitForTimeout(1000);
  await page.goto('about:blank');
  await page.goto('#/kast');
  await page.getByRole('button', { name: 'Verder met lade A-02 linkerkolom' }).click();
  await page.getByRole('button', { name: 'Verder gaan' }).click();
  await expect(vol(page)).toHaveText('5');
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await page.getByRole('button', { name: 'Geen aangebroken doosjes' }).click();
  await expect(page.getByRole('heading', { name: 'Lade A-02 nakijken' })).toBeVisible();
  await page.getByRole('button', { name: 'Testamol 500 mg 30 tabletten: doosje erbij' }).click();

  // ook bij het nakijken, met wat daar is veranderd
  await page.goBack();
  // eerst echt terug: ga je binnen één beeld heen en weer, dan is het nakijkscherm nooit weg geweest
  await expect(page.getByRole('button', { name: 'Verder met lade A-02 linkerkolom' })).toBeVisible();
  await page.goto('#/kast/film/A-02/0');
  await page.getByRole('button', { name: 'Verder gaan' }).click();
  await expect(page.getByRole('region', { name: 'Testamol 500 mg' })).toContainText('4 vol');
  await page.getByRole('button', { name: 'Kolom opslaan' }).click();
  await page.getByRole('button', { name: 'Ja, gecontroleerd' }).click();
  await expect(page).toHaveURL(/#\/kast\/lade\/A-02$/);
  await animatiesKlaar(page);
  await expect(page.locator('.vak').filter({ hasText: 'Testamol' })).toHaveAccessibleName(/4 vol/);
  await expect(page.locator('.open-opname')).toHaveCount(0);
  // opgeslagen is opgeslagen: een nieuwe opname begint gewoon leeg
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(page.getByRole('heading', { name: 'Lade A-02 linkerkolom' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Verder met deze kolom?' })).toHaveCount(0);
  expect(fouten).toEqual([]);
});

test('ingevulde aantallen blijven staan, en opnieuw beginnen kan ook', async ({ page }) => {
  test.setTimeout(120_000);
  await begin(page);
  await page.getByRole('button', { name: 'Stoppen' }).click();
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await page.getByRole('button', { name: 'Opnieuw beginnen' }).click();
  await page.getByRole('button', { name: 'Zeker? Deze doosjes vervallen' }).click();
  await expect(vol(page)).toHaveText('2');
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await page.getByRole('button', { name: 'Geen aangebroken doosjes' }).click();
  await page
    .getByRole('button', { name: /^Doosje 1:/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Opslaan en strips tellen' }).click();
  await page.getByRole('button', { name: 'Ja, gecontroleerd' }).click();

  // Strips tellen: 12 ingevuld en dan terug
  await page.getByRole('button', { name: 'Tellen starten' }).click();
  await page.getByLabel('Resterend aantal').fill('12');
  await page.goBack();
  await expect(page.getByText(/12 is nog niet opgeslagen/)).toBeVisible();
  await page.goto('#/kast/strips/A-02/0');
  await page.getByRole('button', { name: /12, nog opslaan/ }).click();
  await expect(page.getByLabel('Resterend aantal')).toHaveValue('12');
  await page.getByRole('button', { name: 'Aantal opslaan' }).click();
  await expect(page.getByText('1 van 1 geteld')).toBeVisible();
  await page.getByRole('button', { name: 'Klaar', exact: true }).click();
  await animatiesKlaar(page);

  // een vak aanpassen en per ongeluk terug
  const vak = page.locator('.vak').filter({ hasText: 'Testamol' });
  await vak.click();
  await page.getByRole('button', { name: 'Aanpassen' }).click();
  await page.getByLabel(/Tabletten in aangebroken doos/).fill('9');
  await page.goBack();
  await expect(page.getByText(/Je aanpassing is bewaard/)).toBeVisible();
  await animatiesKlaar(page);
  await vak.click();
  await expect(page.getByLabel(/Tabletten in aangebroken doos/)).toHaveValue('9');
  await page.getByRole('button', { name: 'Opslaan' }).click();
  await expect(page.locator('.detail-groot')).toHaveText('±9');
});

test('de terugknop opent niets opnieuw wat al gesloten is', async ({ page }) => {
  test.setTimeout(120_000);
  await begin(page);
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await page.getByRole('button', { name: 'Geen aangebroken doosjes' }).click();
  await page.getByRole('button', { name: 'Kolom opslaan' }).click();
  await page.getByRole('button', { name: 'Ja, gecontroleerd' }).click();
  await expect(page).toHaveURL(/#\/kast\/lade\/A-02$/);
  await animatiesKlaar(page);

  // twee keer een vak openen en sluiten door erboven te tikken
  const detail = page.getByRole('dialog', { name: /Testamol/ });
  for (let i = 0; i < 2; i++) {
    await page.locator('.vak').filter({ hasText: 'Testamol' }).click();
    await expect(detail).toBeVisible();
    await animatiesKlaar(page);
    await page.locator('.detail-achter').click({ position: { x: 195, y: 12 } });
    await expect(detail).toHaveCount(0);
    await animatiesKlaar(page);
  }
  // terug: meteen naar de kast, niet naar het vak en ook niet naar het filmen
  await page.goBack();
  await expect(page).toHaveURL(/#\/kast(\?.*)?$/);
  await expect(detail).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Lade A-02,/ })).toBeVisible();

  // open is wel terug te sluiten met de terugknop; ook na instellingen en weer dicht
  await animatiesKlaar(page);
  await page.getByRole('button', { name: /^Lade A-02,/ }).click();
  await animatiesKlaar(page);
  await page.locator('.vak').filter({ hasText: 'Testamol' }).click();
  await expect(detail).toBeVisible();
  await page.goBack();
  await expect(detail).toHaveCount(0);
  await expect(page).toHaveURL(/#\/kast\/lade\/A-02$/);
});

test('nog eens op de tab tikken waar je al bent, brengt de terugknop niet in de war', async ({ page }) => {
  await nieuweKast(page);
  const tab = (naam: RegExp) => page.getByRole('navigation', { name: 'Hoofdmenu' }).getByRole('link', { name: naam });
  await tab(/^Instellingen/).click();
  await expect(page).toHaveURL(/#\/instellingen$/);
  await tab(/^Instellingen/).click();
  await page.getByRole('link', { name: /^Diagnose/ }).click();
  await expect(page).toHaveURL(/#\/diagnose$/);
  // één stap terug, niet twee
  await page.goBack();
  await expect(page).toHaveURL(/#\/instellingen$/);
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/#\/instellingen$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/kast$/);
});
