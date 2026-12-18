/**
 * Werkwijze per lade: eerst een foto van de ladevoorkant (de letters worden de ladenaam), dan per vak één foto
 * (de app gaat vanzelf door naar het volgende vak). Elke vakfoto wordt meteen geanalyseerd; ziet de AI een elastiekje,
 * dan tel je dat aangebroken doosje direct live met de camera. "Lade klaar" geeft het overzicht van de hele lade.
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

  // 2. Per vak één foto; de app gaat daarna vanzelf naar het volgende vak (geen "Vak klaar", geen live scannen)
  await zetCamerabeeld(page, 'vak1');
  await page.waitForTimeout(500); // de nepcamera toont het nieuwe beeld pas na een paar frames
  await page.getByRole('button', { name: 'Foto vak 1' }).click();
  await expect(vakNaam).toHaveText('Lade A–C – vak 2', { timeout: 30_000 });
  await expect(page.locator('.scan-onder')).toContainText('Foto van vak 1 gemaakt. Nu vak 2.');
  await expect(page.locator('.scan-teller')).toContainText('0 doosjes');

  // 3. De foto wordt meteen geanalyseerd: er zit een elastiekje om een doosje → direct het losse aantal tellen
  const kaart = page.getByRole('dialog', { name: 'Aangebroken doosje' });
  await expect(kaart).toContainText('Vak 1: aangebroken doosje', { timeout: 30_000 });
  expect(verzoeken.filter((v) => v === 'vak')).toHaveLength(1);
  await expect(page.getByRole('dialog', { name: 'Al gescand in ander vak' })).toHaveCount(0);
  await kaart.getByRole('button', { name: 'Nu tellen' }).click();
  await expect(page).toHaveURL(/#\/controleren\?tellen=.*terug=scan/);
  await zetCamerabeeld(page, 'strips');
  await expect(page.locator('.live-teller')).toContainText('7', { timeout: 30_000 });
  await expect(page.locator('#tel-aantal')).toHaveValue('7');
  await page.getByRole('button', { name: /Aantal opslaan|Opslaan, volgende/ }).click();

  // 4. Alles geteld → vanzelf terug naar dezelfde lade, verder met vak 2
  await expect(page).toHaveURL(/#\/scan$/, { timeout: 30_000 });
  await expect(vakNaam).toHaveText('Lade A–C – vak 2', { timeout: 30_000 });
  await zetCamerabeeld(page, 'lade');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Foto vak 2' }).click();
  await expect(vakNaam).toHaveText('Lade A–C – vak 3', { timeout: 30_000 });
  // ook als de achtergrondanalyse van vak 2 al klaar is (zoals in WebKit), ruimt Lade klaar het lege vak 3 op
  await expect.poll(() => verzoeken.filter((v) => v === 'vak').length, { timeout: 30_000 }).toBe(2);
  await page.waitForTimeout(500);

  // 5. Lade klaar → overzicht van de hele lade; het lege vak 3 verdwijnt weer, niets meer te tellen
  await page.getByRole('button', { name: /^Lade klaar/ }).click();
  const analyse = page.getByRole('dialog', { name: 'Lade analyseren' });
  await expect(analyse).toContainText('Lade A–C geanalyseerd', { timeout: 60_000 });
  await expect(analyse.locator('.lade-regel').first()).toContainText('Vak 1');
  await expect(analyse.locator('.lade-regel').first()).toContainText('2 doosjes');
  await expect(analyse.locator('.lade-regel')).toHaveCount(2);
  await expect(analyse).not.toContainText('nog tellen');
  await expect(vakNaam).toHaveText('Lade A–C – vak 2');

  // 6. Volgende lade → de foto van de voorkant (annuleren kan, want er is een vak)
  await analyse.getByRole('button', { name: 'Volgende lade' }).click();
  await expect(page.locator('.label-modus')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Annuleren' }).click();
  await expect(page.locator('.label-modus')).toHaveCount(0);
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
  // ook na het sluiten van de app is de vakfoto er nog
  await page.goto('#/scan');
  await page.reload();
  await expect(page.getByRole('button', { name: /^Lade klaar/ })).toContainText('1', { timeout: 30_000 });
  await expect(page.locator('.scan-onder')).toContainText('1 vakfoto wacht nog op Lade klaar.');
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
