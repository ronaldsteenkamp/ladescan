/** Ladekast verwijderen bij Instellingen: eerst bevestigen, en meerdere kasten blijven mogelijk. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { animatiesKlaar } from './hulp';

test('ladekast verwijderen, met bevestiging', async ({ page }, info) => {
  for (const n of [1, 2]) {
    await page.goto('#/kast/nieuw');
    await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
    await expect(page.getByRole('heading', { name: `Ladekast ${n}` })).toBeVisible();
  }
  await page.goto('#/instellingen');
  const rijen = page.getByRole('button', { name: /Ladekast verwijderen/ });
  await expect(rijen).toHaveCount(2);
  await rijen.nth(1).click();
  const vraag = page.getByRole('dialog', { name: 'Ladekast 2 verwijderen?' });
  await expect(vraag).toContainText('Je tellingen blijven bewaard.');
  await animatiesKlaar(page);
  const r = await new AxeBuilder({ page }).include('.sheet').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: info.outputPath('verwijderen.png') });
  await vraag.getByRole('button', { name: 'Annuleren' }).click();
  await expect(rijen).toHaveCount(2);
  await rijen.nth(1).click();
  await vraag.getByRole('button', { name: 'Verwijderen', exact: true }).click();
  await expect(rijen).toHaveCount(1);
  await page.goto('#/kast');
  await expect(page.getByRole('heading', { name: 'Ladekast 1' })).toBeVisible();
  await page.goto('#/instellingen');
  await rijen.first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Verwijderen', exact: true }).click();
  await expect(rijen).toHaveCount(0);
  await page.goto('#/kast');
  await expect(page.getByRole('heading', { name: 'Nog geen ladekast' })).toBeVisible();
});
