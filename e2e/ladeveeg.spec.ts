/** Vegen na het sluiten van een lade: de kast beweegt, de lade blijft dicht. */
import { expect, test, type Page } from '@playwright/test';

test.use({ hasTouch: true });

const lade = (page: Page) => page.getByRole('button', { name: /^Lade A-05,/ });
/** hoe ver de sluitbeweging is (ms) en waar de onderkant van de lade dan staat; zonder lade in beeld -1 */
const stand = (page: Page) =>
  page.evaluate(() => {
    const o = document.querySelector('.lade-obj');
    const r = o?.getBoundingClientRect();
    return { t: Number(o?.getAnimations()[0]?.currentTime ?? -1), onder: r?.height ? r.bottom : -1 };
  });
/** het sluiten zonder vinger, elke 2 ms: de onderkant zakt onderweg even (het front komt rechtop), dus alleen omhoog klopt niet */
const zonderVinger = (page: Page) =>
  page.evaluate(() => {
    const o = document.querySelector('.lade-obj')!;
    const a = o.getAnimations()[0];
    a.pause();
    const baan: number[] = [];
    for (let t = 0; t <= Number(a.effect!.getComputedTiming().duration); t += 2) {
      a.currentTime = t;
      baan.push(o.getBoundingClientRect().bottom);
    }
    a.currentTime = 0;
    a.play();
    return baan;
  });

test('na het sluiten trekt vegen de lade niet meer uit de kast', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'echte aanrakingen kunnen alleen in Chromium');
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await expect(lade(page)).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  const raak = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });

  await page.waitForTimeout(500);
  await lade(page).click();
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-open/);
  await page.getByRole('button', { name: 'Lade terugschuiven' }).click();
  const baan = await zonderVinger(page);
  await expect(page.locator('.lade-laag')).toHaveCount(0);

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
    let vorige = await stand(page);
    await raak('touchStart', 200, 420);
    for (let i = 1; i <= 8; i++) {
      await raak('touchMove', 200 + (dx * i) / 8, 420 + (dy * i) / 8);
      const nu = await stand(page);
      if (nu.onder >= 0) {
        // alleen nog verder dicht, en precies waar hij zonder vinger ook zou staan
        const naam = `veeg ${dx},${dy} na ${wacht} ms`;
        expect(vorige.onder, `${naam}: lade is terug`).toBeGreaterThanOrEqual(0);
        expect(nu.t, naam).toBeGreaterThanOrEqual(vorige.t);
        const i = Math.min(baan.length - 1, Math.floor(nu.t / 2));
        const [a, b] = [baan[i], baan[Math.min(baan.length - 1, i + 1)]];
        expect(nu.onder, naam).toBeGreaterThanOrEqual(Math.min(a, b) - 1);
        expect(nu.onder, naam).toBeLessThanOrEqual(Math.max(a, b) + 1);
      }
      vorige = nu;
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
