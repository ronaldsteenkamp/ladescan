/** Toegankelijkheidscontrole (axe) op elk scherm, met een gevulde telling. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { animatiesKlaar, beeld, nepCamera, nepWorker, fotografeerVakEnLadeKlaar } from './hulp';

const SCHERMEN = ['scan', 'overzicht', 'controleren', 'instellingen', 'producten', 'gegevens', 'diagnose'];

for (const scherm of SCHERMEN) {
  test(`toegankelijk: ${scherm}`, async ({ page }) => {
    await nepCamera(page, beeld('vak1'));
    await nepWorker(page);
    await page.goto(`#/${scherm}`);
    await page.waitForSelector('.tabbalk');
    if (scherm === 'scan') {
      await page.getByRole('button', { name: 'Zelf kiezen' }).click();
      await page.getByRole('button', { name: 'Beginnen' }).click();
      await fotografeerVakEnLadeKlaar(page);
      await expect(page.locator('.scan-teller')).toContainText('2 doosjes', { timeout: 30_000 });
    }
    await animatiesKlaar(page);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const ernstig = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(
      ernstig.map(
        (v) =>
          `${v.id}: ${v.help} (${v.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 3)
            .join(', ')})`,
      ),
    ).toEqual([]);
  });
}
