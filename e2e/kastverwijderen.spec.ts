/** Ladekast een eigen naam geven en verwijderen bij Instellingen; meerdere kasten blijven mogelijk. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { animatiesKlaar, opPlek } from './hulp';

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

test('naam van de ladekast aanpassen', async ({ page }, info) => {
  for (const n of [1, 2]) {
    await page.goto('#/kast/nieuw');
    await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
    await expect(page.getByRole('heading', { name: `Ladekast ${n}` })).toBeVisible();
  }
  await page.goto('#/instellingen');
  await page
    .getByRole('button', { name: /Naam aanpassen/ })
    .nth(1)
    .click();
  const venster = page.getByRole('dialog', { name: 'Naam aanpassen' });
  const veld = venster.getByLabel('Naam van de ladekast');
  await expect(veld).toHaveValue('Ladekast 2');
  // een naam die al bestaat
  await veld.fill('ladekast 1');
  await venster.getByRole('button', { name: 'Bewaren' }).click();
  await expect(venster.getByRole('alert')).toHaveText('Er is al een ladekast met de naam “ladekast 1”.');
  await animatiesKlaar(page);
  const r = await new AxeBuilder({ page }).include('.sheet').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({ path: info.outputPath('naam.png') });
  await veld.fill('Balie links');
  await veld.press('Enter');
  await expect(venster).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Balie links' })).toBeVisible();
  await page.goto('#/kast');
  await expect(page.getByRole('radio', { name: 'Balie links' })).toBeVisible();
  await opPlek(page);
  await page.reload();
  await page.getByRole('radio', { name: 'Balie links' }).click();
  await expect(page.getByRole('heading', { name: 'Balie links' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('kast.png') });
});
