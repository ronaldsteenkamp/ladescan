/**
 * Gewenste voorraad op de telefoon: vanuit een vak in de open lade vastleggen, wijzigen en intrekken. De telling verandert er
 * niet van, en een wens blijft bij een nieuwe telling staan.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { INVENTARISARTIKELEN, inventarisatieRapport, pharmacomRapport } from '../src/test/fixtures';
import { animatiesKlaar, beeld, FICTIVASTATINE, leesProducten, nepCamera, nieuweKast, opPlek, TESTAMOL, zetInDb, zetTelling } from './hulp';

const LADE = '#/kast/lade/A-01';
const rapport = inventarisatieRapport(
  INVENTARISARTIKELEN.map((a) => (a.intnr === 'T0001' ? { ...a, verpakking: '30ST', min: 1, wijze: 'H', hoeveelheid: 2 } : a)),
);

async function uitDb<T>(page: Page, store: string): Promise<T[]> {
  return page.evaluate(
    (store) =>
      new Promise<unknown[]>((ok) => {
        const v = indexedDB.open('ladescan');
        v.onsuccess = () => {
          const r = v.result.transaction(store).objectStore(store).getAll();
          r.onsuccess = () => (v.result.close(), ok(r.result));
        };
      }),
    store,
  ) as Promise<T[]>;
}

/** Kast met in lade A-01 een vak met één product, een vak met twee producten en een vak met een onbekend product. */
async function begin(page: Page): Promise<void> {
  await nepCamera(page, beeld('vak1'));
  await leesProducten(page);
  await nieuweKast(page);
  const a01 = (await uitDb<{ nummer: string }>(page, 'laden')).find((l) => l.nummer === 'A-01')!;
  const vak = (id: string, volgorde: number, middel: string, sterkte: string, gtins: string[]) => ({
    id,
    volgorde,
    middel,
    sterkte,
    merk: 'Fictief',
    gtins,
  });
  await zetInDb(page, {
    laden: [
      {
        ...a01,
        kolommen: [
          { vakken: [vak('v1', 0, 'Testamol', '500 mg', [TESTAMOL]), vak('v2', 1, 'Gemengd', '', [TESTAMOL, FICTIVASTATINE])] },
          { vakken: [vak('v3', 0, 'Raadselol', '5 mg', ['08710000000093']), vak('v4', 1, 'Leegol', '1 mg', [])] },
        ],
      },
    ],
  });
  await zetTelling(page, { 'Lade A-01 – vak 1': [{}, {}, { status: 'aangebroken', telStatus: 'geteld', aantal: 7 }] });
}

async function toegankelijk(page: Page, scherm: string): Promise<void> {
  await animatiesKlaar(page);
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .disableRules(['label-content-name-mismatch'])
    .analyze();
  const ernstig = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    ernstig.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    scherm,
  ).toEqual([]);
}

const tegel = (page: Page, naam: string) => page.locator('.lade-kolom').getByRole('button', { name: new RegExp(`^${naam}`) });

/** Eén stap terug met Escape; pas als het vorige venster er echt staat. */
async function sluit(page: Page): Promise<void> {
  const van = page.url();
  await expect(page.locator('.detail-deel')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(van);
  // het adres verandert net iets eerder dan het venster
  if (van.endsWith('/wens')) await expect(page.getByRole('button', { name: 'Aanpassen' })).toBeVisible();
}

test('gewenste voorraad vastleggen, wijzigen en intrekken', async ({ page }, info) => {
  await begin(page);
  // Pharmacom-assortiment en overzicht: dan staat er hoe het nu is
  await page.goto('#/producten');
  await page
    .getByLabel('Assortiment kiezen')
    .setInputFiles({ name: 'assortiment.txt', mimeType: 'text/plain', buffer: Buffer.from(pharmacomRapport(), 'latin1') });
  await expect(page.getByText(/artikelen ingelezen/)).toBeVisible();
  await page.goto('#/overzicht');
  await page
    .getByLabel('Pharmacom-inventarisatie-overzicht kiezen')
    .setInputFiles({ name: 'inventarisatie.txt', mimeType: 'text/plain', buffer: Buffer.from(rapport, 'latin1') });
  await expect(page.getByText(/7 artikelen op 3 lokaties ingelezen/)).toBeVisible();
  const dozen = await uitDb(page, 'dozen');

  await page.goto(LADE);
  await animatiesKlaar(page);
  await tegel(page, 'Testamol').click();
  await page.getByRole('button', { name: 'Gewenste voorraad' }).click();
  const venster = page.getByRole('dialog', { name: /^Gewenste voorraad, Testamol/ });
  await expect(venster).toContainText('2 vol, 1 aangebroken');
  await expect(venster).toContainText('Nu in Pharmacom (16-12-2026)');
  await expect(venster).toContainText('minimum 1, vaste hoeveelheid 2');
  const opslaan = venster.getByRole('button', { name: 'Opslaan' });
  await expect(opslaan).toBeDisabled();

  // minimum 2, aanvullen tot 5
  const minimum = venster.getByRole('textbox', { name: /^Minimum/ });
  const totVeld = venster.getByRole('textbox', { name: /^Aanvullen tot/ });
  await venster.getByRole('button', { name: 'Minimum: meer' }).click();
  await venster.getByRole('button', { name: 'Minimum: meer' }).click();
  await expect(minimum).toHaveValue('2');
  await expect(venster).toContainText('mag leeg blijven');
  await totVeld.fill('1');
  await expect(venster).toContainText('Aanvullen tot kan niet lager zijn dan het minimum.');
  await expect(opslaan).toBeDisabled();
  await totVeld.fill('5');
  await expect(venster).toContainText('Zijn er minder dan 2 doosjes, dan wordt er aangevuld tot 5 doosjes.');
  await toegankelijk(page, 'invoeren');
  await page.screenshot({ path: info.outputPath('invoeren.png') });

  // het venster gaat per ongeluk dicht: wat is ingevuld, staat er nog
  await page.goBack();
  await page.getByRole('button', { name: 'Gewenste voorraad' }).click();
  await expect(venster).toContainText('nog niet opgeslagen');
  await expect(totVeld).toHaveValue('5');
  await opslaan.click();
  await expect(page.getByRole('button', { name: 'Gewenste voorraad' })).toContainText('2–5');
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('vak.png') });
  await sluit(page);
  await expect(tegel(page, 'Testamol')).toContainText('gewenst: 2–5');
  await toegankelijk(page, 'open lade');
  await page.screenshot({ path: info.outputPath('lade.png') });

  // geen naam bij de wens, wel de nummers; en de telling is hetzelfde
  type W = { zi: string; intnr: string; ingetrokken?: number };
  const [w] = await uitDb<W>(page, 'wensen');
  expect(w).toMatchObject({ zi: '90000011', intnr: 'T0001', minimum: 2, wijze: 'A', hoeveelheid: 5 });
  expect(JSON.stringify(w)).not.toMatch(/testamol/i);
  expect(await uitDb(page, 'dozen')).toEqual(dozen);

  // wijzigen: vaste hoeveelheid met een reden; de hoeveelheid vul je dan opnieuw in
  await tegel(page, 'Testamol').click();
  await page.getByRole('button', { name: 'Gewenste voorraad' }).click();
  await venster.getByText('Meer', { exact: true }).click();
  await venster.getByRole('radio', { name: 'Vaste hoeveelheid' }).click();
  const vast = venster.getByRole('textbox', { name: /^Vaste hoeveelheid/ });
  await expect(vast).toHaveValue('');
  await venster.getByRole('button', { name: 'Vaste hoeveelheid: meer' }).click();
  await venster.getByRole('radio', { name: 'Vaak mis' }).click();
  await toegankelijk(page, 'meer');
  await page.screenshot({ path: info.outputPath('meer.png') });
  await opslaan.click();
  await expect(page).toHaveURL(/vak\/v1$/);
  await sluit(page);
  await expect(tegel(page, 'Testamol')).toContainText('gewenst: min. 2, per 1');

  // een nieuwe telling: de wens blijft
  await page.evaluate(() => {
    const k = 'ladescan.instellingen';
    localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), actieveTellingId: undefined }));
  });
  await opPlek(page);
  await page.reload();
  await expect(tegel(page, 'Testamol')).toContainText('gewenst: min. 2, per 1');
  await expect(tegel(page, 'Testamol')).toHaveAccessibleName(/nog niet geteld/);
  await animatiesKlaar(page);

  // intrekken
  await tegel(page, 'Testamol').click();
  await page.getByRole('button', { name: 'Gewenste voorraad' }).click();
  await venster.getByRole('button', { name: 'Intrekken' }).click();
  await venster.getByRole('button', { name: 'Zeker? De wens vervalt' }).click();
  await expect(venster).toHaveCount(0);
  await sluit(page);
  await expect(page.locator('.lade-kolom .wens-label')).toHaveCount(0);
  expect((await uitDb<W>(page, 'wensen')).map((x) => !!x.ingetrokken)).toEqual([true]);
});

test('meer producten in een vak, en een product dat nog niet bekend is', async ({ page }, info) => {
  await begin(page);
  await page.goto(LADE);
  await animatiesKlaar(page);

  await tegel(page, 'Gemengd').click();
  await page.getByRole('button', { name: 'Gewenste voorraad' }).click();
  await expect(page.getByText('Voor welk product?')).toBeVisible();
  await page.getByRole('button', { name: /^Fictivastatine/ }).click();
  await expect(page.getByText('onbekend, er is geen overzicht ingelezen')).toBeVisible();
  await page.getByRole('button', { name: 'Minimum: meer' }).click();
  await page.getByRole('button', { name: 'Opslaan' }).click();
  await page.getByRole('button', { name: 'Gewenste voorraad' }).click();
  await expect(page.getByRole('button', { name: /^Fictivastatine/ })).toContainText('gewenst: min. 1');
  await expect(page.getByRole('button', { name: /^Testamol 500 mg 30/ })).not.toContainText('gewenst');
  await toegankelijk(page, 'kiezen');
  await page.screenshot({ path: info.outputPath('kiezen.png') });
  await sluit(page);
  await sluit(page);
  // per merk: het vak met alleen Testamol heeft geen wens
  await expect(tegel(page, 'Gemengd')).toContainText('gewenst: min. 1');
  await expect(tegel(page, 'Testamol')).not.toContainText('gewenst');

  await tegel(page, 'Raadselol').click();
  await page.getByRole('button', { name: 'Gewenste voorraad' }).click();
  await expect(page.getByText('kies eerst het product')).toBeVisible();
  await toegankelijk(page, 'onbekend');
  await page.screenshot({ path: info.outputPath('onbekend.png') });
  await page.getByRole('button', { name: 'Product kiezen' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(3);
  await page.goto(LADE);
  await animatiesKlaar(page);

  await tegel(page, 'Leegol').click();
  await page.getByRole('button', { name: 'Gewenste voorraad' }).click();
  await expect(page.getByText('film eerst een doosje in dit vak')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Product kiezen' })).toHaveCount(0);
});

test('een volle lade: de labels passen in de vakken', async ({ page }, info) => {
  await begin(page);
  const a01 = (await uitDb<{ nummer: string }>(page, 'laden')).find((l) => l.nummer === 'A-01')!;
  const vakken = Array.from({ length: 10 }, (_, i) => ({
    id: `x${i}`,
    volgorde: i,
    middel: 'Testamol',
    sterkte: '500 mg',
    merk: 'Fictief',
    gtins: [TESTAMOL],
  }));
  await zetInDb(page, {
    laden: [{ ...a01, kolommen: [{ vakken }, { vakken: [] }] }],
    wensen: [{ id: 'w1', gtin: TESTAMOL, minimum: 10, wijze: 'H', hoeveelheid: 12, gemaakt: 1, gewijzigd: 1 }],
  });
  await page.goto(LADE);
  await animatiesKlaar(page);
  await expect(page.locator('.lade-kolom .wens-label')).toHaveCount(10);
  const teKlein = await page
    .locator('.lade-kolom .vak')
    .evaluateAll((l) => l.filter((v) => v.querySelector('.vak-bodem')!.scrollHeight > v.clientHeight + 1).length);
  await page.screenshot({ path: info.outputPath('vol.png') });
  expect(teKlein).toBe(0);
});

test.describe('met de vinger', () => {
  test.use({ hasTouch: true });

  for (const breedte of [390, 320])
    test(`aanpassen op ${breedte} breed: er verspringt niets, en het getal wordt niet geselecteerd`, async ({ page }) => {
      await page.setViewportSize({ width: breedte, height: 844 });
      await begin(page);
      await page.goto(LADE);
      await animatiesKlaar(page);
      await tegel(page, 'Testamol').click();
      await page.getByRole('button', { name: 'Gewenste voorraad' }).click();
      const venster = page.getByRole('dialog', { name: /^Gewenste voorraad, Testamol/ });
      const minimum = venster.getByRole('textbox', { name: /^Minimum/ });
      const tot = venster.getByRole('textbox', { name: /^Aanvullen tot/ });
      await expect(minimum).toBeVisible();
      await expect(venster).toContainText('Nu in Pharmacom');
      await animatiesKlaar(page);
      const plek = () =>
        venster
          .locator('.wens-veld, .wens-uitleg, .wens-meer, .wens-actie')
          .evaluateAll((l) => l.map((x) => [x.className, Math.round(x.getBoundingClientRect().top), Math.round(x.clientHeight)]));
      const eerst = await plek();
      // leeg, half ingevuld, goed, gelijk (waarschuwing), te laag (fout), grote getallen en 0
      for (const [m, t] of [
        ['', ''],
        ['2', ''],
        ['2', '5'],
        ['5', '5'],
        ['5', '1'],
        ['999', '999'],
        ['0', '1'],
        ['', '3'],
      ]) {
        await minimum.fill(m);
        await tot.fill(t);
        expect(await plek(), `${breedte} breed, minimum "${m}", tot "${t}"`).toEqual(eerst);
      }

      await minimum.fill('12');
      await tot.fill('34');
      const cursor = () => minimum.evaluate((x: HTMLInputElement) => [x.selectionStart, x.selectionEnd]);
      await minimum.tap();
      await expect(minimum).toBeFocused();
      await expect.poll(cursor).toEqual([2, 2]);
      // dubbeltikken of vasthouden selecteert op de telefoon het hele getal
      await minimum.evaluate((x: HTMLInputElement) => x.setSelectionRange(0, 2));
      await expect.poll(cursor).toEqual([2, 2]);
      expect(
        await minimum.evaluate((x) => x.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))),
        'geen menu bij vasthouden',
      ).toBe(false);
      await page.keyboard.press('Backspace');
      await page.keyboard.type('5');
      await expect(minimum).toHaveValue('15');
      // helemaal leegmaken: het veld blijft actief, zodat je meteen verder kunt typen
      for (const veld of [minimum, tot]) {
        await veld.tap();
        await page.keyboard.press('Backspace');
        await page.keyboard.press('Backspace');
        await expect(veld).toHaveValue('');
        await expect(veld).toBeFocused();
        await page.keyboard.type('27', { delay: 50 });
        await expect(veld).toHaveValue('27');
        await expect(veld).toBeFocused();
      }
    });
});
