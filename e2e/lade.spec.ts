/**
 * Werkwijze per lade: eerst een foto van de ladevoorkant (de letters worden de ladenaam), dan per vak scannen
 * met een verplichte vakfoto; "Vak klaar" gaat naar het volgende vak in dezelfde lade, "Lade klaar" naar de volgende lade.
 */
import { expect, test } from '@playwright/test';
import { beeld, nepCamera, nepWorker, productCsv, TOKEN, WORKER, zetCamerabeeld } from './hulp';

test('lade fotograferen en vak voor vak tellen', async ({ page }) => {
  await nepCamera(page, beeld('lade'));
  const verzoeken = await nepWorker(page);

  await page.goto('#/instellingen');
  await page.fill('#worker', WORKER);
  await page.fill('#token', TOKEN);
  await page.goto('#/producten');
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();

  // 1. Nieuwe telling: eerst de voorkant van de lade
  await page.goto('#/scan');
  await expect(page.locator('.label-modus')).toContainText('Fotografeer de voorkant van de lade');
  await page.getByRole('button', { name: 'Voorkant fotograferen' }).click();
  const vakNaam = page.locator('.scan-vak-naam');
  await expect(vakNaam).toHaveText('Lade A–C – vak 1', { timeout: 30_000 });
  await expect(page.locator('.scan-onder')).toContainText('Lade A–C: nieuw vak');
  expect(verzoeken).toContain('label');

  // 2. Vak 1 scannen; de vakfoto gaat vanzelf als het beeld stilstaat
  await zetCamerabeeld(page, 'vak1');
  const teller = page.locator('.scan-teller');
  await expect(teller).toContainText('2 doosjes', { timeout: 30_000 });
  await expect(teller).toContainText('1 aangebr', { timeout: 30_000 });

  // 3. Vak klaar → volgend vak in dezelfde lade, zonder keuzescherm. De camera hangt nog boven vak 1:
  //    die doosjes geven geen vraag "Al gescand in ander vak".
  await page.getByRole('button', { name: /Vak klaar/ }).click();
  await expect(vakNaam).toHaveText('Lade A–C – vak 2');
  await expect(page.locator('.scan-onder')).toContainText('Verder met Lade A–C – vak 2');
  await page.waitForTimeout(1500);
  await expect(page.getByRole('dialog', { name: 'Al gescand in ander vak' })).toHaveCount(0);
  await expect(page.locator('.scan-teller')).toContainText('0 doosjes');
  // telefoon naar vak 2 (andere inhoud: geen codes)
  await zetCamerabeeld(page, 'lade');

  // 4. Vak klaar zonder vakfoto: eerst de foto, dan pas door naar vak 3
  const vakfotosVoor = verzoeken.filter((v) => v === 'vak').length;
  await page.getByRole('button', { name: /Vak klaar|Foto maken…/ }).click();
  await expect(vakNaam).toHaveText('Lade A–C – vak 3', { timeout: 30_000 });
  expect(verzoeken.filter((v) => v === 'vak').length).toBeGreaterThan(vakfotosVoor);

  // 5. Lade klaar → foto van de volgende lade (annuleren kan, want er is een vak)
  await page.getByRole('button', { name: /Vak klaar|Foto maken…/ }).waitFor();
  await expect(page.getByRole('button', { name: 'Lade klaar' })).toBeEnabled({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Lade klaar' }).click();
  await expect(page.locator('.label-modus')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('.label-modus')).toHaveCount(0);
  await expect(vakNaam).toHaveText('Lade A–C – vak 3');
});
