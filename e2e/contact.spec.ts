/** Hulp en contact bij Instellingen, op de telefoon en op de pc. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PC_HERKOMST } from '../worker/src/koppel';
import { animatiesKlaar } from './hulp';
import { zetNepHost } from './nephost';
import { openPcContext } from './pc';

const blok = (page: Page) => page.locator('.sectie').filter({ has: page.getByRole('heading', { name: 'Hulp en contact' }) });

async function toegankelijk(page: Page) {
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
}

test('telefoon: contactpersoon, en een e-mail met het versienummer', async ({ page }, info) => {
  await page.goto('#/instellingen');
  await expect(blok(page)).toContainText('Ronald Steenkamp');
  await expect(blok(page).getByRole('button', { name: /rsteenkamp@benu\.nl/ })).toBeVisible();
  const mail = blok(page).getByRole('link', { name: /E-mail opstellen/ });
  await expect(mail).toHaveAttribute('href', /^mailto:rsteenkamp@benu\.nl\?subject=Ladescan%20\d+\.\d+\.\d+/);
  // de badge van de maker opent dezelfde e-mail
  const badge = blok(page).getByRole('link', { name: /Gemaakt door Ronald Steenkamp/ });
  await expect(badge).toHaveAttribute('href', (await mail.getAttribute('href'))!);
  await badge.scrollIntoViewIfNeeded();
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('telefoon.png') });
  await toegankelijk(page);
});

test('pc: contactpersoon met het e-mailadres om te kopiëren', async ({ browser }, info) => {
  const { pcContext, naarBuiten } = await openPcContext(browser);
  const pc = await pcContext.newPage();
  await zetNepHost(pc, []);
  await pc.goto(`${PC_HERKOMST}/`);
  await pc.getByText('Instellingen', { exact: true }).click();
  await expect(blok(pc)).toContainText('Ronald Steenkamp');
  // het pc-programma laat geen andere adressen toe: dus geen mailknop die niets doet
  await expect(blok(pc).getByRole('link')).toHaveCount(0);
  const badge = blok(pc).getByRole('img', { name: /Gemaakt door Ronald Steenkamp/ });
  await expect.poll(() => badge.evaluate((x: HTMLImageElement) => x.naturalWidth)).toBeGreaterThan(0);
  const adres = blok(pc).getByRole('button', { name: /rsteenkamp@benu\.nl/ });
  await adres.click();
  await expect(pc.getByText(/^Gekopieerd: e-mailadres|^Kopiëren lukt niet/)).toBeVisible();
  await blok(pc).scrollIntoViewIfNeeded();
  await pc.screenshot({ path: info.outputPath('pc.png') });
  await toegankelijk(pc);
  expect(naarBuiten).toEqual([]);
  await pcContext.close();
});
