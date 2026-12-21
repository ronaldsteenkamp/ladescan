/** Kolom live filmen: vinkjes tijdens het bewegen, nakijken, opslaan, opnieuw filmen zonder dubbel tellen, voorste doosje optillen. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animatiesKlaar, beeld, filmNaar, nepCamera, nepWorker, productCsv, zetCamerabeeld } from './hulp';

const teller = (page: Page, soort: string) => page.locator(`.film-teller-${soort} .rol-getal`);

async function toegankelijk(page: Page, scherm: string): Promise<void> {
  await animatiesKlaar(page);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(
    r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0].target}`),
    scherm,
  ).toEqual([]);
}

test('kolom filmen: vinkjes, elastiekjes, opslaan en opnieuw filmen', async ({ page }, info) => {
  test.setTimeout(180_000);
  const fouten: string[] = [];
  page.on('pageerror', (e) => fouten.push(e.message));
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => ((window as unknown as { __kijk: unknown }).__kijk = { y: 0, naar: 0 }));
  const verzoeken = await nepWorker(page);
  await page.goto('#/producten');
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  // elke kolom een letter, cijfers van boven naar beneden
  const fronten = page.locator('.kast-raster button .front-nummer');
  await expect(fronten).toHaveCount(28);
  const nummers = await fronten.allTextContents();
  expect(nummers.slice(0, 5)).toEqual(['A-01', 'B-01', 'C-01', 'D-01', 'A-02']);
  await page.getByRole('button', { name: /^Lade A-02,/ }).click();
  await animatiesKlaar(page);

  // 1. Langs de kolom: vijf doosjes met code, twee met een elastiekje
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(page.getByRole('heading', { name: 'Lade A-02 linkerkolom' })).toBeVisible();
  await expect(teller(page, 'vol')).toHaveText('1', { timeout: 15_000 });
  await expect(teller(page, 'aangebroken')).toHaveText('1');
  await page.screenshot({ path: info.outputPath('filmen.png') });
  await filmNaar(page, 800);
  await expect(teller(page, 'vol')).toHaveText('2');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath('zonder-code.png') });
  await filmNaar(page, 1640);
  await expect(teller(page, 'vol')).toHaveText('3');
  await expect(teller(page, 'aangebroken')).toHaveText('2');
  await expect(teller(page, 'twijfel')).toHaveText('0');
  // terugbewegen telt niets dubbel
  await filmNaar(page, 0);
  await page.waitForTimeout(800);
  await expect(teller(page, 'vol')).toHaveText('3');
  await expect(teller(page, 'aangebroken')).toHaveText('2');
  await toegankelijk(page, 'filmen');

  // 2. Nakijken: aantallen, vroegste gescande datum, en een doosje erbij
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  const testamol = page.getByRole('region', { name: 'Testamol 500 mg' });
  await expect(testamol).toContainText('2 vol · 1 aangebroken');
  await expect(testamol).toContainText('Vroegste gescande datum: 03-2030');
  await expect(page.getByRole('region', { name: 'Fictivastatine 20 mg' })).toContainText('Verlopen');
  await page.getByRole('button', { name: 'Testamol 500 mg: doosje erbij' }).click();
  await expect(testamol).toContainText('3 vol · 1 aangebroken');
  await toegankelijk(page, 'nakijken');
  await page.screenshot({ path: info.outputPath('nakijken.png'), fullPage: true });
  await page.getByRole('button', { name: 'Kolom opslaan' }).click();
  await expect(page).toHaveURL(/#\/kast\/lade\/A-02$/);
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Vakindeling voorstellen' }).click();
  await expect(page.locator('.vak').filter({ hasText: 'Testamol' })).toHaveAccessibleName(/3 vol, 1 aangebroken/);
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('lade.png') });

  // 3. Opnieuw filmen, maar alleen het bovenste deel: Fictivastatine is niet gezien, dus voorste doosje optillen
  await page.evaluate(() => ((window as unknown as { __kijk: unknown }).__kijk = { y: 0, naar: 0 }));
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(teller(page, 'aangebroken')).toHaveText('1', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await expect(page.getByText('Til het voorste doosje op en houd de code voor de camera.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Fictivastatine 20 mg' })).toBeVisible();
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('optillen.png') });
  await toegankelijk(page, 'optillen');
  // eerst het nieuwe beeld, dan pas het kijkpunt weg: andersom is de hele kolom even in beeld en geldt een ander doosje als opgetild
  await zetCamerabeeld(page, 'vak2');
  await page.evaluate(() => delete (window as unknown as { __kijk?: unknown }).__kijk);
  await expect(page.getByText('Code gelezen')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Lade A-02 nakijken' })).toBeVisible();
  await page.getByRole('button', { name: 'Kolom opslaan' }).click();
  await animatiesKlaar(page);
  // Testamol: 3 met code blijven staan, het toegevoegde doosje is nu niet gezien. Fictivastatine: 2 + het opgetilde.
  await expect(page.locator('.vak').filter({ hasText: 'Testamol' })).toHaveAccessibleName(/2 vol, 1 aangebroken/);
  await expect(page.locator('.vak').filter({ hasText: 'Fictivastatine' })).toHaveAccessibleName(/2 vol, 1 aangebroken/);

  // er is geen enkel beeld verstuurd
  expect(verzoeken).toEqual([]);
  expect(fouten).toEqual([]);
});

test('onbekend doosje: product kiezen bij het nakijken', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await page.getByRole('button', { name: /^Lade A-01,/ }).click();
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Film rechterkolom' }).click();
  await expect
    .poll(async () => (await page.locator('.film-teller .rol-getal').allTextContents()).reduce((t, n) => t + Number(n), 0))
    .toBe(2);
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await page.getByRole('button', { name: 'Product kiezen' }).click();
  await page.getByLabel('Naam', { exact: true }).fill('Testamol 500 mg tabletten');
  await page.getByRole('button', { name: 'Product opslaan' }).click();
  await expect(page.getByRole('region', { name: 'Testamol 500 mg' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Product kiezen' })).toHaveCount(0);
});

test('snel bewegen: ook als de app de beweging kwijtraakt, blijft het elastiekje bij het goede doosje', async ({ page }) => {
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => ((window as unknown as { __kijk: unknown }).__kijk = { y: 0, naar: 0 }));
  await nepWorker(page);
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await page.getByRole('button', { name: /^Lade A-01,/ }).click();
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(teller(page, 'aangebroken')).toHaveText('1');
  // sprongen die groter zijn dan de bewegingsmeting aankan: de plekken in de kolom kloppen daarna niet meer
  for (const y of [800, 1640, 0]) {
    await page.evaluate((y) => ((window as unknown as { __kijk: unknown }).__kijk = { y, naar: y }), y);
    await page.waitForTimeout(2500);
  }
  await expect(teller(page, 'vol')).toHaveText('3');
  await expect(teller(page, 'aangebroken')).toHaveText('2');
  await expect(teller(page, 'twijfel')).toHaveText('0');
});
