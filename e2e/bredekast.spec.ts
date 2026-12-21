/** Een kast met meer dan 8 kolommen: opzij schuiven, en na het openen van een lade op dezelfde plek terugkomen. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { animatiesKlaar } from './hulp';

test('kast met 12 kolommen schuift opzij', async ({ page }, info) => {
  await page.goto('#/kast/nieuw');
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Kolommen (breed): meer' }).click();
  const voorbeeld = page.getByRole('img', { name: 'Voorbeeld: 7 rijen bij 12 kolommen, 84 laden' });
  await expect(voorbeeld.getByText('L-01')).toBeInViewport({ ratio: 0.9 });
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('voorbeeld.png') });
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();

  const eerste = page.getByRole('button', { name: /^Lade A-01,/ });
  const laatste = page.getByRole('button', { name: /^Lade L-03,/ });
  await expect(page.getByText('Veeg opzij voor alle 12 kolommen')).toBeVisible();
  await expect(eerste).toBeInViewport();
  await expect(laatste).not.toBeInViewport();
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('breed-links.png') });
  // alleen de kast schuift, niet de hele pagina; en een lade blijft groot genoeg om op te tikken
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await eerste.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);

  await page.locator('.kast-schuif').evaluate((e) => (e.scrollLeft = e.scrollWidth));
  await expect(laatste).toBeInViewport({ ratio: 0.9 });
  await page.screenshot({ path: info.outputPath('breed-rechts.png') });
  await laatste.click();
  await expect(page).toHaveURL(/lade\/L-03$/);
  await animatiesKlaar(page);
  // het kastoverzicht verdwijnt even en komt op dezelfde plek terug
  await page.goto('#/instellingen');
  await page.goto('#/kast');
  await expect(laatste).toBeInViewport({ ratio: 0.9 });
  // rechtstreeks naar een lade buiten beeld: de kast schuift mee
  await page.goto('#/kast/lade/A-01');
  await expect(page.getByRole('heading', { name: 'Lade A-01' })).toBeVisible();
  await expect.poll(async () => (await page.locator('[data-lade$=":0:0"]').boundingBox())!.x).toBeGreaterThanOrEqual(0);
});
