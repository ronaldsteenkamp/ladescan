/** Lang vasthouden of dubbeltikken selecteert geen tekst, behalve in invoervelden. */
import { expect, test } from '@playwright/test';

test('tekst is niet te selecteren, invoer wel', async ({ page }) => {
  const selectie = () => page.evaluate(() => getSelection()!.toString());
  await page.goto('#/kast');
  await page.getByText('Maak eerst de ladekast aan').dblclick();
  expect(await selectie()).toBe('');
  await page.getByRole('heading', { name: 'Nog geen ladekast' }).dblclick();
  expect(await selectie()).toBe('');
  await page.goto('#/instellingen');
  const veld = page.locator('#token');
  await expect(veld).toHaveCSS('user-select', 'text');
  await veld.fill('proef');
  await veld.dblclick();
  expect(await veld.evaluate((e: HTMLInputElement) => e.selectionEnd! - e.selectionStart!)).toBe(5);
});
