/**
 * Telling vergelijken met de Pharmacom-voorraad: productbestand en assortiment inlezen → vak scannen →
 * inventarisatie-overzicht inlezen → lokaties (voorgesteld) → verschil per product en "In Pharmacom, niet geteld".
 * Met axe op het overzicht met de vergelijking.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { INVENTARISARTIKELEN, inventarisatieRapport, pharmacomRapport } from '../src/test/fixtures';
import { animatiesKlaar, beeld, nepCamera, productCsv, fotografeerVakEnLadeKlaar } from './hulp';

// Testamol met dezelfde verpakking als het productbestand (30 st), en één doosje dat klaarligt voor een recept
const RAPPORT = inventarisatieRapport(
  INVENTARISARTIKELEN.map((a) => (a.intnr === 'T0001' ? { ...a, verpakking: '30ST', vol: 1, los: 0, opRecept: 30 } : a)),
);

test('telling vergelijken met het inventarisatie-overzicht', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));

  // 1. Productbestand en Pharmacom-assortiment (intern nummer → ZI)
  await page.goto('#/producten');
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();
  await page.getByLabel('Assortiment kiezen').setInputFiles({
    name: 'assortiment.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(pharmacomRapport(), 'latin1'),
  });
  await expect(page.getByText(/artikelen ingelezen/)).toBeVisible();

  // 2. Vak scannen (zonder AI: doosjes tellen als vol)
  await page.goto('#/scan');
  await page.getByRole('button', { name: 'Zelf kiezen' }).click();
  await page.getByRole('button', { name: 'Beginnen' }).click();
  await fotografeerVakEnLadeKlaar(page);
  await expect(page.locator('.scan-teller')).toContainText('2 doosjes', { timeout: 30_000 });

  // 3. Inventarisatie-overzicht inlezen bij Lades → Per product
  await page.goto('#/overzicht');
  await page.getByLabel('Pharmacom-inventarisatie-overzicht kiezen').setInputFiles({
    name: 'inventarisatie.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(RAPPORT, 'latin1'),
  });
  await expect(page.getByText(/7 artikelen op 3 lokaties ingelezen/)).toBeVisible();

  // 4. Lokaties voorgesteld: alleen de ladekast (daar liggen de gekoppelde artikelen)
  await expect(page.getByRole('checkbox', { name: /LK ladekast/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /KK koelkast/ })).not.toBeChecked();
  await expect(page.locator('.voorraad-samenvatting')).toHaveText('0 verschillen · 1 handmatig bekijken · 3 niet geteld');

  // 5. Geteld 2 × 30, Pharmacom 1 verp., 1 op recept → gelijk, doelstand 1 (niet 2); zonder AI niet beoordeeld, dus handmatig
  const testamol = page.locator('.prod', { hasText: 'Testamol' });
  await expect(testamol.locator('.prod-pharmacom').first()).toHaveText('Pharmacom 1 verp. · gelijk · 1 verp. ligt klaar voor recept');
  await expect(testamol.locator('.prod-handmatig')).toHaveText('Handmatig bekijken: 2 niet beoordeeld');
  await expect(testamol.locator('.prod-soort')).toHaveText('Doelstand');
  await expect(testamol.locator('.kopieer-groot .aantal-n')).toHaveText('1');
  await testamol.getByRole('button', { name: /Testamol/ }).click();
  await expect(testamol.locator('.prod-detail')).toContainText('T0001 TESTAMOL TABLET 500MG (via intern nummer)');

  await page.getByRole('radio', { name: /Handmatig bekijken/ }).click();
  await expect(testamol).toBeVisible();

  // 6. Filter "Verschil Pharmacom" met de lijst "In Pharmacom, niet geteld"
  await page.getByRole('radio', { name: /Verschil Pharmacom/ }).click();
  const nietGeteld = page.locator('.sectie', { hasText: 'In Pharmacom, niet geteld' });
  await expect(nietGeteld.locator('li')).toHaveCount(3);
  await expect(nietGeteld).toContainText('NERGENSOL TABLET 5MG');
  await expect(nietGeteld).not.toContainText('LEGEDOOS'); // geen voorraad
  await expect(nietGeteld).not.toContainText('KOELIMAB'); // andere lokatie

  // 7. Koelkast erbij aanvinken: KOELIMAB telt nu ook als niet geteld (keuze blijft bij de telling)
  await page.getByRole('checkbox', { name: /KK koelkast/ }).check();
  await expect(nietGeteld.locator('li')).toHaveCount(4);
  await page.reload();
  await page.getByText('Vergelijken met Pharmacom').click();
  await expect(page.getByRole('checkbox', { name: /KK koelkast/ })).toBeChecked();

  // toegankelijkheid
  await animatiesKlaar(page);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(
    axe.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`),
  ).toEqual([]);
});
