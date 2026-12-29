/**
 * Hele werkdag in één test: productbestand importeren → kolom filmen → verlopen doosje geeft waarschuwing →
 * aangebroken doosje later tellen bij Nog afmaken → overzicht → CSV-export → back-up en terugzetten.
 */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { beeld, filmNaar, nepCamera, nepWorker, nieuweKast, nogNietsAangewezen, pakOp, productCsv, teller, TOKEN } from './hulp';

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
    if (m.type() === 'error' || m.type() === 'warning' || /analyse/i.test(m.text()))
      console.log(`[${info.project.name}] ${m.type()}: ${m.text()}`);
  });
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => ((window as unknown as { __kijk: unknown }).__kijk = { y: 0, naar: 0 }));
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

  // 2. Een kolom filmen: vijf doosjes met code, waarvan één verlopen; de telling begint vanzelf
  await nieuweKast(page);
  await page.goto('#/kast/film/A-01/0');
  await expect(teller(page, 'vol')).toHaveText('2', { timeout: 30_000 });
  await filmNaar(page, 800);
  await expect(teller(page, 'vol')).toHaveText('3');
  await filmNaar(page, 1640);
  await expect(teller(page, 'vol')).toHaveText('5');
  await expect(page.locator('.film-tht-verlopen')).toHaveText(/^Vervallen Fictivastatine 20 mg/);

  // 3. Eén aangebroken doosje aanwijzen en later tellen
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await nogNietsAangewezen(page);
  const deel = await pakOp(page, 520, 'Testamol 500 mg');
  await deel.getByRole('button', { name: 'Later tellen' }).click();
  await page.getByRole('button', { name: 'Klaar met aangebroken' }).click();
  await page.getByRole('button', { name: 'Opslaan en strips tellen' }).click();
  await page.getByRole('button', { name: 'Ja, gecontroleerd' }).click();
  await expect(page.getByRole('heading', { name: 'Strips tellen' })).toBeVisible();

  // 4. Telling zegt wat er nog openstaat
  await page.goto('#/overzicht');
  await page.getByRole('link', { name: /Nog afmaken.*1 te tellen/ }).click();

  // 5. Aangebroken doosje tellen (stripfoto → AI telt 7)
  await page.evaluate(() => delete (window as unknown as { __kijk?: unknown }).__kijk);
  await page.evaluate(
    (u) => (window as unknown as { __zetCamerabeeld: (u: string) => Promise<void> }).__zetCamerabeeld(u),
    beeld('strips'),
  );
  await page.locator('.lijst-rij', { hasText: 'Testamol' }).first().click();
  await page.getByRole('button', { name: /Foto maken/ }).click();
  await expect(page.locator('#tel-aantal')).toHaveValue('7', { timeout: 30_000 });
  await page.getByRole('button', { name: /Aantal opslaan|Opslaan, volgende/ }).click();

  expect(verzoeken).toContain('strips');

  // 6. Overzicht per product: Testamol 2 vol + 7 los
  await page.goto('#/overzicht');
  const testamol = page.locator('.prod', { hasText: 'Testamol' }).first();
  await expect(testamol).toContainText('90000011');
  await expect(testamol.getByRole('button', { name: /2 volle verpakkingen/ })).toBeVisible();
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
  await expect(page.locator('.terugzetten')).toContainText('5 doosjes');
  await page.getByRole('button', { name: 'Overschrijven' }).click();
  await expect(page.getByText(/teruggezet/)).toBeVisible();

  await page.goto('#/overzicht');
  await expect(page.getByRole('button', { name: /7 losse stuks/ })).toBeVisible();
  expect(fouten).toEqual([]);
});
