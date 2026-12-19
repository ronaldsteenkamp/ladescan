/**
 * GTIN's koppelen met foto's: assortiment inlezen (zonder productlijst, dus alle GTIN's onbekend) → foto's kiezen →
 * de (nagebootste) AI leest de opdruk → RVG + verpakking kloppen → vanzelf gekoppeld. Ongedaan maken geeft een
 * voorstel, dat met één tik wordt bevestigd. Alleen verzonnen producten.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { pharmacomRapport } from '../src/test/fixtures';
import { animatiesKlaar, beeld, nepWorker, TOKEN, WORKER } from './hulp';

/** Het testbeeld als PNG (zoals een foto uit de galerij), gerasterd in de browser. */
async function alsPng(page: Page, naam: string): Promise<Buffer> {
  const b64 = await page.evaluate(async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d')!.drawImage(img, 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  }, beeld(naam));
  return Buffer.from(b64, 'base64');
}

test('onbekende GTIN koppelen aan de hand van de opdruk', async ({ page }) => {
  const verzoeken = await nepWorker(page, {
    naam: 'Testamol',
    sterkte: '500 mg',
    verpakking: '50 tabletten',
    rvg: 'RVG 99001',
    product_zekerheid: 0.9,
  });
  await page.goto('#/instellingen');
  await page.fill('#worker', WORKER);
  await page.fill('#token', TOKEN);

  await page.goto('#/producten');
  await page.getByLabel('Assortiment kiezen').setInputFiles({
    name: 'assortiment.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(pharmacomRapport(), 'latin1'),
  });
  await expect(page.getByText(/artikelen ingelezen/)).toBeVisible();

  // twee foto's: één met twee doosjes van de onbekende GTIN, één zonder codes
  await page.getByLabel("Foto's kiezen om te koppelen").setInputFiles([
    { name: 'foto1.png', mimeType: 'image/png', buffer: await alsPng(page, 'vak1') },
    { name: 'foto2.png', mimeType: 'image/png', buffer: await alsPng(page, 'lade') },
  ]);
  const voortgang = page.locator('.koppel-voortgang');
  await expect(voortgang).toContainText('Klaar', { timeout: 30_000 });
  await expect(voortgang).toContainText('2 / 2');
  await expect(voortgang).toContainText('1 gekoppeld');
  expect(verzoeken.filter((v) => v === 'vak')).toHaveLength(1); // foto zonder onbekende codes gaat niet naar de AI

  const auto = page.locator('section', { has: page.getByRole('heading', { name: /Automatisch gekoppeld/ }) });
  await expect(auto).toContainText('TESTAMOL TABLET 500MG');
  await expect(auto).toContainText('ZI 90000011');

  await animatiesKlaar(page);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);

  // klopt niet → ongedaan: weer een voorstel; bevestigen met één tik
  await auto.getByRole('button', { name: 'Ongedaan' }).click();
  await expect(page.getByRole('heading', { name: /Automatisch gekoppeld/ })).toHaveCount(0);
  const voorstel = page.locator('.koppel-voorstel');
  await expect(voorstel).toContainText('Testamol · 500 mg · 50 tabletten · RVG 99001');
  await expect(voorstel.getByRole('radio', { name: /TESTAMOL TABLET 500MG/ })).toBeChecked();
  await voorstel.getByRole('button', { name: 'Koppelen' }).click();
  await expect(voorstel).toHaveCount(0);

  // het product is nu bekend
  await page.getByLabel('Zoeken op naam, ZI, RVG of GTIN').fill('testamol');
  await expect(page.getByText('TESTAMOL TABLET 500MG')).toBeVisible();
});
