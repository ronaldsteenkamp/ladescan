/** Toegankelijkheidscontrole (axe) op elk scherm, met een gevulde telling. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { animatiesKlaar, beeld, nepCamera, nepWorker, zetTelling } from './hulp';

const SCHERMEN = ['kast', 'overzicht', 'afmaken', 'instellingen', 'producten', 'gegevens', 'diagnose'];

for (const scherm of SCHERMEN) {
  test(`toegankelijk: ${scherm}`, async ({ page }) => {
    await nepCamera(page, beeld('vak1'));
    await nepWorker(page);
    await page.goto('#/instellingen');
    await page.waitForSelector('.app');
    await zetTelling(page, {
      'Lade A-01 – vak 1': [
        {},
        { status: 'aangebroken', telStatus: 'wachtrij' },
        { status: 'aangebroken', telStatus: 'geteld', aantal: 7 },
        { status: 'twijfel' },
        { soort: 'zonder_code', gtin: undefined, status: 'onbekend', gelezen: { naam: 'Testamol' } },
      ],
    });
    await page.goto(`#/${scherm}`);
    if (scherm === 'afmaken') await expect(page.getByText('Zonder leesbare code')).toBeVisible();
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
