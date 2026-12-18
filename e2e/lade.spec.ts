/**
 * Werkwijze per lade: eerst een foto van de ladevoorkant (de letters worden de ladenaam), dan per vak één foto
 * (de app gaat vanzelf door naar het volgende vak). "Lade klaar" analyseert alle vakfoto's van de lade in één keer;
 * daarna tel je de aangebroken doosjes van die lade live met de camera.
 */
import { expect, test } from '@playwright/test';
import { beeld, nepCamera, nepWorker, productCsv, TOKEN, WORKER, zetCamerabeeld } from './hulp';

test('lade fotograferen, per vak één foto, de hele lade analyseren', async ({ page }) => {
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

  // 2. Per vak één foto; de app gaat daarna vanzelf naar het volgende vak (geen "Vak klaar", geen live tellen)
  await zetCamerabeeld(page, 'vak1');
  await page.waitForTimeout(500); // de nepcamera toont het nieuwe beeld pas na een paar frames
  await page.getByRole('button', { name: 'Foto vak 1' }).click();
  await expect(vakNaam).toHaveText('Lade A–C – vak 2', { timeout: 30_000 });
  await expect(page.locator('.scan-onder')).toContainText('Foto van vak 1 gemaakt. Nu vak 2.');
  await expect(page.locator('.scan-teller')).toContainText('0 doosjes');
  expect(verzoeken.filter((v) => v === 'vak')).toHaveLength(0);
  await page.waitForTimeout(1500);
  await expect(page.getByRole('dialog', { name: 'Al gescand in ander vak' })).toHaveCount(0);

  // 3. Vak 2 (andere inhoud: geen codes)
  await zetCamerabeeld(page, 'lade');
  await page.waitForTimeout(500); // de nepcamera toont het nieuwe beeld pas na een paar frames
  await page.getByRole('button', { name: 'Foto vak 2' }).click();
  await expect(vakNaam).toHaveText('Lade A–C – vak 3', { timeout: 30_000 });
  await expect(page.getByRole('button', { name: /^Lade klaar/ })).toContainText('2');

  // App sluiten en weer openen vóór "Lade klaar": de vakfoto's zijn bewaard
  await page.reload();
  await expect(vakNaam).toHaveText('Lade A–C – vak 3', { timeout: 30_000 });
  await expect(page.getByRole('button', { name: /^Lade klaar/ })).toContainText('2');
  await expect(page.locator('.scan-onder')).toContainText('2 vakfoto’s wachten nog op Lade klaar.');

  // 4. Lade klaar → beide foto's worden nu geanalyseerd; het lege vak 3 verdwijnt weer
  await page.getByRole('button', { name: /^Lade klaar/ }).click();
  const analyse = page.getByRole('dialog', { name: 'Lade analyseren' });
  await expect(analyse).toContainText('Lade A–C geanalyseerd', { timeout: 60_000 });
  await expect(analyse.locator('.lade-regel').first()).toContainText('Vak 1');
  await expect(analyse.locator('.lade-regel').first()).toContainText('2 doosjes');
  expect(verzoeken.filter((v) => v === 'vak').length).toBeGreaterThanOrEqual(1);
  await expect(vakNaam).toHaveText('Lade A–C – vak 2');

  // 5. Aangebroken doosjes van deze lade meteen tellen, live: de camera telt zodra het beeld stil is
  await expect(analyse).toContainText('1 aangebroken doosje nog tellen');
  await analyse.getByRole('button', { name: 'Nu tellen' }).click();
  await expect(page).toHaveURL(/#\/controleren\?tellen=/);
  await zetCamerabeeld(page, 'strips');
  await expect(page.locator('.live-teller')).toContainText('7', { timeout: 30_000 });
  await expect(page.locator('#tel-aantal')).toHaveValue('7');
  await page.getByRole('button', { name: /Aantal opslaan|Opslaan, volgende/ }).click();
  await expect(page.locator('.lade-tellen')).toContainText('alle aangebroken doosjes zijn geteld');

  // 6. Volgende lade → terug naar scannen met de foto van de voorkant (annuleren kan, want er is een vak)
  await page.locator('.lade-tellen').getByRole('link', { name: 'Volgende lade' }).click();
  await expect(page.locator('.label-modus')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('.label-modus')).toHaveCount(0);
  await expect(vakNaam).toHaveText('Lade A–C – vak 2');
});

test('lade klaar zonder toegangstoken: eerst de analyse aanzetten, vakfoto blijft bewaard', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await page.goto('#/scan');
  await page.getByRole('button', { name: 'Zelf kiezen' }).click();
  await page.getByRole('button', { name: 'Beginnen' }).click();
  await page.getByRole('button', { name: 'Foto vak 1' }).click();
  await expect(page.locator('.scan-vak-naam')).toHaveText('Lade A – vak 2', { timeout: 30_000 });
  await page.getByRole('button', { name: /^Lade klaar/ }).click();
  const vraag = page.getByRole('dialog', { name: 'Analyse staat uit' });
  await expect(vraag).toContainText('je vakfoto blijft bewaard');
  await vraag.getByRole('button', { name: 'Toegangstoken invullen' }).click();
  await expect(page).toHaveURL(/#\/instellingen/);
  // het Worker-adres van de apotheek staat er al; alleen het token ontbreekt
  await expect(page.locator('#worker')).toHaveValue('https://ladescan.ladescan-worker.workers.dev');
  await expect(page.locator('#token')).toHaveValue('');
  await page.goto('#/scan');
  await expect(page.getByRole('button', { name: /^Lade klaar/ })).toContainText('1');
});

test('analyse mislukt (geen API-sleutel in de Worker): vakfoto blijft bewaard voor opnieuw proberen', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await page.route(`${WORKER}/**`, (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, fout: 'API-sleutel ontbreekt in de Worker', code: 'sleutel' }),
    }),
  );
  await page.goto('#/instellingen');
  await page.fill('#worker', WORKER);
  await page.fill('#token', TOKEN);
  await page.goto('#/scan');
  await page.getByRole('button', { name: 'Zelf kiezen' }).click();
  await page.getByRole('button', { name: 'Beginnen' }).click();
  await page.getByRole('button', { name: 'Foto vak 1' }).click();
  await expect(page.locator('.scan-vak-naam')).toHaveText('Lade A – vak 2', { timeout: 30_000 });
  await page.getByRole('button', { name: /^Lade klaar/ }).click();
  const analyse = page.getByRole('dialog', { name: 'Lade analyseren' });
  await expect(analyse).toContainText('mislukt', { timeout: 60_000 });
  await expect(analyse).toContainText('API-sleutel ontbreekt');
  await expect(analyse.getByRole('button', { name: 'Opnieuw proberen' })).toBeVisible();
  await analyse.getByRole('button', { name: 'Sluiten' }).click();
  await expect(page.getByRole('button', { name: /^Lade klaar/ })).toContainText('1');
});
