/** Eerste start met een lege app: wachtwoord → assortiment ophalen → beginnen; daarna komt het scherm niet terug. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animatiesKlaar } from './hulp';

test.use({ storageState: { cookies: [], origins: [] } });

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-None-Match' };
const ARTIKELEN = [
  { zi: '90000013', naam: 'Proefmiddel tab 10mg' },
  { zi: '90000021', naam: 'Ander middel crème' },
];

/** Nep-Worker met één goed wachtwoord; `storing` doet alsof hij onbereikbaar is. */
async function nepAssortiment(page: Page, storing = false) {
  await page.route('https://ladescan.ladescan-worker.workers.dev/**', async (route) => {
    const req = route.request();
    if (storing) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.headers().authorization !== 'Bearer goed-wachtwoord')
      return route.fulfill({ status: 401, json: { ok: false, fout: 'Wachtwoord klopt niet', code: 'token' }, headers: CORS });
    if (req.url().endsWith('/status')) return route.fulfill({ json: { ok: true, model: 'nepmodel', sleutel: true }, headers: CORS });
    const brocacef = { soort: 'brocacef', bestand: 'lijst.xlsx', geplaatst: 1, artikelen: ARTIKELEN };
    return route.fulfill({ json: { ok: true, versie: 'v1', brocacef }, headers: CORS });
  });
}

async function verwachtToegankelijk(page: Page) {
  await animatiesKlaar(page);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
}

test('eerste start: wachtwoord invullen haalt meteen het assortiment op', async ({ page }) => {
  await nepAssortiment(page);
  await page.goto('#/kast');
  const ophalen = page.getByRole('button', { name: 'Assortiment ophalen' });
  await expect(ophalen).toBeDisabled();
  await expect(page.getByRole('navigation')).toHaveCount(0);

  await page.getByLabel('Wachtwoord').fill('verkeerd');
  await ophalen.click();
  await expect(page.getByRole('alert')).toContainText('Dit wachtwoord klopt niet');
  await expect(page.getByRole('button', { name: 'Verder zonder assortiment' })).toHaveCount(0);
  await verwachtToegankelijk(page);

  await page.getByLabel('Wachtwoord').fill('goed-wachtwoord');
  await ophalen.click();
  await expect(page.getByRole('status')).toContainText('2 artikelen staan klaar');
  await expect(page.getByRole('status')).toContainText('analyse van vakfoto’s staat ook aan');
  await verwachtToegankelijk(page);
  await page.getByRole('button', { name: 'Beginnen' }).click();
  await expect(page.getByRole('heading', { name: 'Nog geen ladekast' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Nog geen ladekast' })).toBeVisible();
  await page.goto('#/producten');
  await expect(page.getByText('2 artikelen uit Brocacef')).toBeVisible();
});

test('eerste start zonder verbinding: verder zonder assortiment, de volgende keer opnieuw', async ({ page }) => {
  await nepAssortiment(page, true);
  await page.goto('#/kast');
  await page.getByLabel('Wachtwoord').fill('goed-wachtwoord');
  await page.getByRole('button', { name: 'Assortiment ophalen' }).click();
  await expect(page.getByRole('alert')).toContainText('Ophalen lukt nu niet');
  await page.getByRole('button', { name: 'Verder zonder assortiment' }).click();
  await expect(page.getByRole('heading', { name: 'Nog geen ladekast' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welkom bij Ladescan' })).toBeVisible();
});
