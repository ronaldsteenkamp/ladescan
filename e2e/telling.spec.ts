/**
 * Hele werkdag in één test: productbestand importeren → telling → vak scannen → dubbele scan genegeerd →
 * verlopen doosje geeft waarschuwing → aangebroken doosje tellen → overzicht → CSV-export → back-up en terugzetten.
 */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { beeld, nepCamera, nepWorker, productCsv, TOKEN, zetCamerabeeld, fotografeerVakEnLadeKlaar } from './hulp';

// Bij een mislukte test: stand van camera en scanner in de uitvoer (diagnose in CI)
test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus) return;
  const stand = await page
    .evaluate(() => {
      const v = document.querySelector('video');
      const w = window as unknown as { __nepStream?: MediaStream; __playFout?: string; __gumAangeroepen?: number };
      const t = w.__nepStream?.getVideoTracks()[0];
      return {
        video: v
          ? {
              breedte: v.videoWidth,
              hoogte: v.videoHeight,
              readyState: v.readyState,
              gepauzeerd: v.paused,
              tijd: v.currentTime,
              bron: !!v.srcObject,
            }
          : 'geen video',
        spoor: t ? { staat: t.readyState, muted: t.muted, enabled: t.enabled, instellingen: t.getSettings() } : 'geen stream',
        playFout: w.__playFout ?? null,
        nepGetUserMedia: w.__gumAangeroepen ?? 0,
        cameraFout: document.querySelector('.camera-fout')?.textContent ?? null,
        mediaDevices: typeof navigator.mediaDevices,
        veiligeContext: window.isSecureContext,
        log: (JSON.parse(localStorage.getItem('ladescan.log') ?? '[]') as { niveau: string; tekst: string }[])
          .slice(-15)
          .map((r) => `${r.niveau}: ${r.tekst}`),
      };
    })
    .catch((e: unknown) => String(e));
  console.log(`[${info.project.name}] stand bij fout: ${JSON.stringify(stand)}`);
});

test('van productimport tot back-up', async ({ page }, info) => {
  const fouten: string[] = [];
  page.on('pageerror', (e) => fouten.push(e.message));
  page.on('console', (m) => {
    if (/Content.Security.Policy/i.test(m.text())) fouten.push(`CSP: ${m.text()}`);
    // waarschuwingen en fouten van de pagina in de testuitvoer, voor diagnose in CI
    if (m.type() === 'error' || m.type() === 'warning' || /vakfoto|analyse|wachtrij/i.test(m.text()))
      console.log(`[${info.project.name}] ${m.type()}: ${m.text()}`);
  });
  await nepCamera(page, beeld('vak1'));
  const verzoeken = await nepWorker(page);

  // Worker instellen
  await page.goto('#/instellingen');
  await page.fill('#token', TOKEN);
  await page.getByRole('button', { name: /Verbinding testen/ }).click();
  await expect(page.getByText('Verbonden. Model: nepmodel.')).toBeVisible();

  // 1. Productbestand importeren
  await page.goto('#/producten');
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();
  await expect(page.locator('.import-rapport')).toContainText('3 producten ingelezen');

  // 2. Telling starten en vak 1 scannen
  await page.goto('#/scan');
  await page.getByRole('button', { name: 'Zelf kiezen' }).click();
  await page.getByRole('button', { name: 'Beginnen' }).click();
  await fotografeerVakEnLadeKlaar(page);
  const teller = page.locator('.scan-teller');
  await expect(teller).toContainText('2 doosjes', { timeout: 30_000 });
  // vakfoto → AI: nummer 1 heeft een elastiekje
  await expect(teller).toContainText('1 aangebr', { timeout: 30_000 });
  expect(verzoeken).toContain('vak');

  // 3. Hetzelfde vak nog eens gefotografeerd: telt niet dubbel
  await fotografeerVakEnLadeKlaar(page);
  await expect(teller).toContainText('2 doosjes');

  // 4. Nieuw vak met een verlopen doosje
  await page.locator('.scan-vak').click();
  await page.getByRole('button', { name: 'Beginnen' }).click();
  await zetCamerabeeld(page, 'vak2', 'foto');
  await page.getByRole('button', { name: 'Foto vak 2' }).click();
  await page.getByRole('button', { name: /^Lade klaar/ }).click();
  const analyse = page.getByRole('dialog', { name: 'Lade analyseren' });
  await expect(analyse).toContainText('1 vervallen', { timeout: 60_000 });
  await analyse.getByRole('button', { name: 'Sluiten' }).click();
  await expect(teller).toContainText('1 doosje');

  // 5. Aangebroken doosje tellen (stripfoto → AI telt 7)
  await zetCamerabeeld(page, 'strips', 'foto'); // de foto volgt op het telscherm
  await page.goto('#/controleren');
  await page.locator('.lijst-rij', { hasText: 'Testamol' }).first().click();
  await page.getByRole('button', { name: /Foto maken/ }).click();
  await expect(page.locator('#tel-aantal')).toHaveValue('7', { timeout: 30_000 });
  await page.getByRole('button', { name: /Aantal opslaan|Opslaan, volgende/ }).click();

  // 6. Overzicht per product: Testamol 1 vol + 7 los
  await page.goto('#/overzicht');
  const testamol = page.locator('.prod', { hasText: 'Testamol' }).first();
  await expect(testamol).toContainText('90000011');
  await expect(testamol.getByRole('button', { name: /1 volle verpakkingen/ })).toBeVisible();
  await expect(testamol.getByRole('button', { name: /7 losse stuks/ })).toBeVisible();

  // 7. CSV-export
  await page.getByRole('button', { name: 'Exporteren' }).click();
  // kolommen kies je in het exportvenster zelf
  await page.getByText('Kolommen kiezen').click();
  const kolom = page.getByRole('switch', { name: 'RVG', exact: true });
  await expect(kolom).toBeChecked();
  await kolom.click();
  await expect(kolom).not.toBeChecked();
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /CSV downloaden/ }).click()]);
  const csvPad = info.outputPath('overzicht.csv');
  await csv.saveAs(csvPad);
  const inhoud = readFileSync(csvPad, 'utf8');
  expect(inhoud.charCodeAt(0)).toBe(0xfeff);
  expect(inhoud.split('\n')[0]).not.toContain('RVG');
  expect(inhoud).toContain('90000011');
  expect(inhoud).toContain('Fictivastatine');
  await page.keyboard.press('Escape');

  // 8. Back-up maken, telling wissen, back-up terugzetten
  await page.goto('#/gegevens');
  const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Back-up maken/ }).click()]);
  const backupPad = info.outputPath('backup.json');
  await backup.saveAs(backupPad);
  expect(readFileSync(backupPad, 'utf8')).not.toContain(TOKEN);

  await page.goto('#/overzicht');
  const wis = page.locator('.telling-rij').first().getByRole('button', { name: 'Wissen' });
  await wis.click();
  await page.getByRole('button', { name: 'Hele telling wissen' }).click();
  await expect(page.locator('.telling-rij')).toHaveCount(0);

  await page.goto('#/gegevens');
  await page.getByLabel('Back-upbestand kiezen').setInputFiles(backupPad);
  await expect(page.getByText('Terugzetten?')).toBeVisible();
  await expect(page.locator('.terugzetten')).toContainText('3 doosjes');
  await page.getByRole('button', { name: 'Overschrijven' }).click();
  await expect(page.getByText(/teruggezet/)).toBeVisible();

  await page.goto('#/overzicht');
  await expect(page.getByRole('button', { name: /7 losse stuks/ })).toBeVisible();
  expect(fouten).toEqual([]);
});
