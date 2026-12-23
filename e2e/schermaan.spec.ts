/** Het scherm blijft aan in de hele app, ook zonder camera en na terugkomen uit de achtergrond. */
import { expect, test } from '@playwright/test';

test('scherm blijft aan, ook als de browser de vergrendeling loslaat', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __sloten: { released: boolean }[] };
    w.__sloten = [];
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          const slot = { released: false };
          w.__sloten.push(slot);
          return slot;
        },
      },
    });
  });
  await page.goto('#/instellingen');
  const sloten = () => page.evaluate(() => (window as unknown as { __sloten: { released: boolean }[] }).__sloten.map((s) => s.released));
  await expect.poll(sloten).toEqual([false]);
  await page.evaluate(() => {
    (window as unknown as { __sloten: { released: boolean }[] }).__sloten[0].released = true;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(sloten).toEqual([true, false]);
});
