/**
 * Onbekend doosje koppelen via het Pharmacom-assortiment (rapport zonder GTIN):
 * rapport inlezen → doosjes scannen zonder productlijst → zoeken op naam → koppeling GTIN → ZI onthouden.
 * Met axe op het productscherm en op het formulier met zoekresultaten.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { pharmacomRapport } from '../src/test/fixtures';
import { animatiesKlaar, beeld, nepCamera, nepWorker, fotografeerVakEnLadeKlaar } from './hulp';

async function geenErnstigeAxeFouten(page: Page) {
  // eerst animaties (sheet die infadet) laten uitlopen, anders meet axe halfdoorzichtige tekst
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
}

test('onbekend doosje koppelen aan het assortiment', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);

  // 1. Pharmacom-rapport inlezen (via de gewone bestandskiezer: wordt herkend)
  await page.goto('#/producten');
  await page.getByLabel('Assortiment kiezen').setInputFiles({
    name: 'assortiment.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(pharmacomRapport(), 'latin1'),
  });
  await expect(page.getByText(/5 artikelen ingelezen/)).toBeVisible();
  await expect(page.getByText('1 zonder ZI-nummer overgeslagen', { exact: false })).toBeVisible();
  await geenErnstigeAxeFouten(page);

  // Delen kan ook later nog: na herladen staat de knop er, en gaat de bewaarde lijst naar de Worker
  let gedeeld: { bestand?: string; artikelen?: unknown[] } = {};
  await page.route('**/assortiment/pharmacom', async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    gedeeld = route.request().postDataJSON();
    await route.fulfill({ json: { ok: true, versie: 'pharmacom-1', aantal: 5 }, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.reload();
  await page.getByRole('button', { name: 'Delen', exact: true }).click();
  await page.getByLabel('Wachtwoord om het assortiment te delen').fill('e2e-wachtwoord');
  await page.locator('.wachtwoord-formulier').getByRole('button', { name: 'Delen' }).click();
  await expect(page.getByText(/^Gedeeld: “assortiment.txt”/)).toBeVisible();
  expect(gedeeld.bestand).toBe('assortiment.txt');
  expect(gedeeld.artikelen).toHaveLength(5);

  // 2. Scannen zonder productlijst: de doosjes zijn onbekend
  await page.goto('#/scan');
  await page.getByRole('button', { name: 'Zelf kiezen' }).click();
  await page.getByRole('button', { name: 'Beginnen' }).click();
  await fotografeerVakEnLadeKlaar(page);
  await expect(page.locator('.scan-teller')).toContainText('2 doosjes', { timeout: 30_000 });

  // 3. Aanvullen via zoeken in het assortiment
  await page.goto('#/producten');
  const onbekend = page.locator('.sectie', { hasText: 'Onbekend in deze telling' });
  await expect(onbekend).toBeVisible();
  await onbekend.getByText('Aanvullen').first().click();
  await page.getByLabel('Zoek in het assortiment').fill('testam');
  const treffer = page.getByRole('button', { name: /TESTAMOL TABLET 500MG/ });
  await expect(treffer).toBeVisible();
  await geenErnstigeAxeFouten(page);
  await treffer.click();
  await expect(page.getByLabel('Naam', { exact: true })).toHaveValue('TESTAMOL TABLET 500MG');
  await expect(page.getByLabel('ZI-nummer', { exact: true })).toHaveValue('90000011');
  await expect(page.getByLabel('Verpakkingsgrootte', { exact: true })).toHaveValue('50');
  await page.getByRole('button', { name: 'Product opslaan' }).click();

  // 4. De koppeling is onthouden: het product heeft nu naam en ZI
  await page.getByLabel('Zoeken op naam, ZI, RVG of GTIN').fill('90000011');
  await expect(page.locator('.rij', { hasText: 'TESTAMOL TABLET 500MG' }).first()).toBeVisible();
});
