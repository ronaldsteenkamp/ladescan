/** Vegen na het sluiten van een lade: de kast beweegt, de lade blijft dicht. */
import { expect, test, type Page } from '@playwright/test';

test.use({ hasTouch: true });

const lade = (page: Page) => page.getByRole('button', { name: /^Lade A-05,/ });
/** onderkant van de lade; zonder lade in beeld -1 */
const onderkant = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('.lade-obj')?.getBoundingClientRect();
    return r?.height ? r.bottom : -1;
  });

test('na het sluiten trekt vegen de lade niet meer uit de kast', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'echte aanrakingen kunnen alleen in Chromium');
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await expect(lade(page)).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  const raak = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });

  for (const [dx, dy, wacht] of [
    [0, 120, 150],
    [0, 120, 450],
    [0, -120, 450],
    [-120, 0, 450],
    [0, 120, 700],
  ]) {
    await page.waitForTimeout(500);
    await lade(page).click();
    await expect(page.locator('.lade-laag')).toHaveClass(/lade-open/);
    await page.getByRole('button', { name: 'Lade terugschuiven' }).click();
    await page.waitForTimeout(wacht);
    let vorige = await onderkant(page);
    await raak('touchStart', 200, 420);
    for (let i = 1; i <= 8; i++) {
      await raak('touchMove', 200 + (dx * i) / 8, 420 + (dy * i) / 8);
      const nu = await onderkant(page);
      // alleen nog verder dicht, nooit met de vinger mee
      if (nu >= 0) expect(nu, `veeg ${dx},${dy} na ${wacht} ms`).toBeLessThanOrEqual(vorige + 1);
      vorige = nu < 0 ? -1 : nu;
    }
    await raak('touchEnd');
    await expect(page.locator('.lade-laag')).toHaveCount(0);
    await expect(page).toHaveURL(/#\/kast$/);
    await expect(page.locator('.lade-is-uit')).toHaveCount(0);
  }

  // en een tik vlak na het sluiten opent dezelfde lade gewoon weer
  await page.waitForTimeout(500);
  await lade(page).click();
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-open/);
  await page.getByRole('button', { name: 'Lade terugschuiven' }).click();
  await page.waitForTimeout(500);
  const f = (await lade(page).boundingBox())!;
  await page.touchscreen.tap(f.x + f.width / 2, f.y + f.height / 2);
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-open/);
  await page.waitForTimeout(600);
  await expect(page).toHaveURL(/#\/kast\/lade\/A-05$/);
});
