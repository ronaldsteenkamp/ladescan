/**
 * Maakt de schermafbeeldingen voor docs/handleiding.md (390×844, verzonnen producten, nagebootste camera en Worker).
 * Draaien: npm run handleiding:afbeeldingen
 */
import { expect, test, type Page } from '@playwright/test';
import { pharmacomRapport } from '../src/test/fixtures';
import {
  animatiesKlaar,
  beeld,
  filmKolom,
  filmNaar,
  nepCamera,
  nepWorker,
  nieuweKast,
  nogNietsAangewezen,
  pakOp,
  productCsv,
  teller,
  TOKEN,
} from './hulp';

const UIT = 'docs/afbeeldingen';
const foto = (page: Page, naam: string) => page.screenshot({ path: `${UIT}/${naam}.png`, animations: 'disabled' });

test('schermafbeeldingen handleiding', async ({ page }) => {
  test.setTimeout(120_000);
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => ((window as unknown as { __kijk: unknown }).__kijk = { y: 0, naar: 0 }));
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

  // lade A-02: een kolom filmen, één aangebroken doosje later tellen
  await nieuweKast(page);
  await page.goto('#/kast/film/A-02/0');
  await expect(teller(page, 'vol')).toHaveText('2', { timeout: 30_000 });
  await page.waitForTimeout(500);
  await foto(page, '03-kolom-filmen');
  await filmNaar(page, 800);
  await expect(teller(page, 'vol')).toHaveText('3');
  await filmNaar(page, 1640);
  await expect(teller(page, 'vol')).toHaveText('5');
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await nogNietsAangewezen(page);
  const deel = await pakOp(page, 520, 'Testamol 500 mg');
  await deel.getByRole('button', { name: 'Later tellen' }).click();
  await page.getByRole('button', { name: 'Klaar met aangebroken' }).click();
  await page.getByRole('button', { name: 'Opslaan en strips tellen' }).click();
  await page.getByRole('button', { name: 'Ja, gecontroleerd' }).click();
  await page.getByRole('button', { name: 'Later tellen' }).click();
  await expect(page.getByRole('button', { name: '1 doosje nog tellen' })).toBeVisible();
  await animatiesKlaar(page);
  await foto(page, '15-lade-open');

  await page.goto('#/kast');
  await expect(page.locator('.lade-laag')).toHaveCount(0);
  await animatiesKlaar(page);
  await foto(page, '14-ladekast');

  await page.goto('#/overzicht');
  await expect(page.locator('.afmaken-kaart')).toBeVisible();
  await foto(page, '04-telling-nog-afmaken');

  await page.evaluate((u) => {
    const w = window as unknown as { __kijk?: unknown; __zetCamerabeeld: (u: string) => Promise<void> };
    delete w.__kijk;
    return w.__zetCamerabeeld(u);
  }, beeld('strips'));
  await page.goto('#/afmaken');
  const rij = page.locator('.lijst-rij', { hasText: 'Testamol' }).first();
  await expect(rij).toBeVisible();
  await foto(page, '06-nog-afmaken');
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

  // rapport met verzonnen artikelen inlezen, zonder productlijst: de gefilmde doosjes zijn dan onbekend
  await page.goto('#/producten');
  await page.getByLabel('Assortiment kiezen').setInputFiles({
    name: 'assortiment.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(pharmacomRapport(), 'latin1'),
  });
  await expect(page.getByText(/5 artikelen ingelezen/)).toBeVisible();
  await page.getByText(/5 artikelen ingelezen/).scrollIntoViewIfNeeded();
  await foto(page, '11-assortiment-ingelezen');

  await nieuweKast(page);
  await filmKolom(page, 'A-01', 0, 'vak1', 2);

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
