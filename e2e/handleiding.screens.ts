/**
 * Maakt de schermafbeeldingen voor docs/handleiding.md (390×844, verzonnen producten, nagebootste camera en Worker).
 * Draaien: npm run handleiding:afbeeldingen
 */
import { expect, test, type Page } from '@playwright/test';
import { pharmacomRapport } from '../src/test/fixtures';
import {
  animatiesKlaar,
  beeld,
  nepCamera,
  nepWorker,
  productCsv,
  scanLadeMetFoto,
  TOKEN,
  zetCamerabeeld,
  fotografeerVakEnLadeKlaar,
} from './hulp';

const UIT = 'docs/afbeeldingen';
const foto = (page: Page, naam: string) => page.screenshot({ path: `${UIT}/${naam}.png`, animations: 'disabled' });

test('schermafbeeldingen handleiding', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);

  await page.goto('#/instellingen');
  await page.fill('#token', TOKEN);
  await page.getByRole('button', { name: /Verbinding testen/ }).click();
  await expect(page.getByText(/Verbonden/)).toBeVisible();
  await page.locator('#token').scrollIntoViewIfNeeded();
  await foto(page, '01-instellingen-worker');

  await page.goto('#/producten');
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();
  await page.locator('.import-rapport').scrollIntoViewIfNeeded();
  await foto(page, '02-productimport-rapport');

  await page.goto('#/scan');
  await expect(page.getByRole('button', { name: 'Voorkant fotograferen' })).toBeVisible();
  await foto(page, '03-scan-start');
  await page.getByRole('button', { name: 'Zelf kiezen' }).click();
  await page.getByRole('button', { name: 'Beginnen' }).click();
  await expect(page.getByRole('button', { name: 'Foto vak 1' })).toBeVisible();
  await page.waitForTimeout(500);
  await foto(page, '04-scan-vak');

  // per vak één foto, daarna Lade klaar: de hele lade wordt in één keer geanalyseerd
  await page.getByRole('button', { name: 'Foto vak 1' }).click();
  await expect(page.locator('.scan-vak-naam')).toHaveText('Lade A – vak 2', { timeout: 30_000 });
  await zetCamerabeeld(page, 'vak2');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Foto vak 2' }).click();
  await expect(page.locator('.scan-vak-naam')).toHaveText('Lade A – vak 3', { timeout: 30_000 });
  await page.getByRole('button', { name: /^Lade klaar/ }).click();
  const analyse = page.getByRole('dialog', { name: 'Lade analyseren' });
  await expect(analyse).toContainText('geanalyseerd', { timeout: 60_000 });
  await foto(page, '05-lade-klaar');
  await analyse.getByRole('button', { name: 'Sluiten' }).click();

  await zetCamerabeeld(page, 'strips');
  await page.goto('#/controleren');
  const rij = page.locator('.lijst-rij', { hasText: 'Testamol' }).first();
  await expect(rij).toBeVisible();
  await foto(page, '06-controleren-lijst');
  await rij.click();
  await page.getByRole('button', { name: /Foto maken/ }).click();
  await expect(page.locator('#tel-aantal')).toHaveValue('7', { timeout: 30_000 });
  await foto(page, '07-strips-tellen');
  await page.getByRole('button', { name: /Aantal opslaan|Opslaan, volgende/ }).click();

  await page.goto('#/overzicht');
  await expect(page.locator('.prod', { hasText: 'Testamol' }).first()).toBeVisible();
  await foto(page, '08-overzicht-per-product');

  await page.goto('#/gegevens');
  await expect(page.getByRole('button', { name: /Back-up maken/ })).toBeVisible();
  await foto(page, '09-gegevens-backup');

  await page.goto('#/diagnose');
  await foto(page, '10-diagnose');
});

test('schermafbeeldingen ladekast', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);
  await page.goto('#/instellingen');
  await page.fill('#token', TOKEN);
  await page.goto('#/producten');
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();
  await page.goto('#/kast');
  await page.getByRole('button', { name: 'Nieuwe ladekast' }).click();
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();

  // lade A-02 tellen: vak 1 met een vol en een aangebroken doosje, vak 2 met een verlopen doosje
  const lade = page.getByRole('button', { name: /^Lade A-02,/ });
  // pas verder als de kast er staat: na het aanmaken gaat de app zelf naar de ladekast
  await expect(lade).toBeVisible();
  await scanLadeMetFoto(page, 'A-02');
  await page.getByRole('button', { name: 'Foto vak 1' }).click();
  await page.getByRole('dialog', { name: 'Aangebroken doosje' }).getByRole('button', { name: 'Later' }).click({ timeout: 30_000 });
  await zetCamerabeeld(page, 'vak2', 'foto');
  await page.getByRole('button', { name: 'Foto vak 2' }).click();
  await expect(page.locator('.scan-lade-strook')).toContainText('3 dozen', { timeout: 30_000 });

  // halverwege terug: de ladekast met "Verder met lade A-02"
  await page.getByRole('link', { name: 'Terug naar de ladekast' }).click();
  await expect(page.getByRole('button', { name: 'Verder met lade A-02' })).toBeVisible();
  await foto(page, '14-ladekast');

  // afronden: de app maakt de vakindeling
  await page.getByRole('button', { name: 'Verder met lade A-02' }).click();
  await page.getByRole('button', { name: 'Lade afronden' }).click();
  const analyse = page.getByRole('dialog', { name: 'Lade analyseren' }).getByRole('button', { name: 'Volgende lade' });
  const klaar = page.getByRole('button', { name: 'Terug naar de kast' });
  await expect(analyse.or(klaar)).toBeVisible({ timeout: 30_000 });
  if (await analyse.isVisible()) await analyse.click();
  await klaar.click();
  await lade.click();
  await animatiesKlaar(page);
  await expect(page.getByRole('button', { name: /^Testamol 500 mg/ })).toBeVisible();
  await animatiesKlaar(page);
  await foto(page, '15-lade-open');
});

test.describe('eerste start', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('schermafbeelding welkom', async ({ page }) => {
    await page.goto('#/kast');
    await page.getByLabel('Wachtwoord').fill('voorbeeld');
    await animatiesKlaar(page);
    await foto(page, '16-welkom');
  });
});

test('schermafbeeldingen assortiment', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);

  // rapport met verzonnen artikelen inlezen, zonder productlijst: de gescande doosjes zijn dan onbekend
  await page.goto('#/producten');
  await page.getByLabel('Assortiment kiezen').setInputFiles({
    name: 'assortiment.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(pharmacomRapport(), 'latin1'),
  });
  await expect(page.getByText(/5 artikelen ingelezen/)).toBeVisible();
  await page.getByText(/5 artikelen ingelezen/).scrollIntoViewIfNeeded();
  await foto(page, '11-assortiment-ingelezen');

  await page.goto('#/scan');
  await page.getByRole('button', { name: 'Zelf kiezen' }).click();
  await page.getByRole('button', { name: 'Beginnen' }).click();
  await fotografeerVakEnLadeKlaar(page);
  await expect(page.locator('.scan-teller')).toContainText('2 doosjes', { timeout: 30_000 });

  await page.goto('#/producten');
  const onbekend = page.locator('.sectie', { hasText: 'Onbekend in deze telling' });
  await expect(onbekend).toBeVisible();
  await onbekend.getByText('Aanvullen').first().click();
  await page.getByLabel('Zoek in het assortiment').fill('testam');
  const treffer = page.getByRole('button', { name: /TESTAMOL TABLET 500MG/ });
  await expect(treffer).toBeVisible();
  await page.waitForTimeout(500); // sheet laten infaden
  await page.getByLabel('Zoek in het assortiment').scrollIntoViewIfNeeded();
  await foto(page, '12-assortiment-zoeken');

  await treffer.click();
  await expect(page.getByLabel('ZI-nummer', { exact: true })).toHaveValue('90000011');
  await page.getByLabel('Naam', { exact: true }).scrollIntoViewIfNeeded();
  await foto(page, '13-assortiment-overgenomen');
});
