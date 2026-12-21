/** Productlijst importeren en weer als CSV downloaden. */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { productCsv } from './hulp';

test('productlijst exporteren als CSV', async ({ page }) => {
  await page.goto('#/producten');
  await expect(page.getByText('Productlijst als CSV')).toHaveCount(0);
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();
  const [bestand] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Productlijst als CSV/ }).click()]);
  expect(bestand.suggestedFilename()).toMatch(/^ladescan-producten-\d{4}-\d{2}-\d{2}\.csv$/);
  const regels = readFileSync(await bestand.path(), 'utf8')
    .trim()
    .split('\r\n');
  expect(regels[0]).toContain('GTIN / EAN;Productnaam;ZI-nummer');
  expect(regels).toHaveLength(productCsv().toString().trim().split(/\r?\n/).length);
  expect(regels.join()).toContain('Testamol');
});
