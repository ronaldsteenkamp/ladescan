/**
 * De ladekast: kast aanmaken → lade uitschuiven → lade scannen → Lade klaar, met vakindeling → lade schuift terug →
 * doos-detail → opnieuw scannen met THT-waarschuwing. Daarnaast de manieren om een lade
 * terug te schuiven, de vakindeling bewerken en het raster wijzigen.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animatiesKlaar, beeld, nepCamera, nepWorker, productCsv, scanLadeMetFoto, TOKEN, zetCamerabeeld, opPlek } from './hulp';

/** Ladefront in de kast, bijv. "Lade A-02, Fic–Tes, geteld" */
const front = (page: Page, nummer: string) => page.getByRole('button', { name: new RegExp(`^Lade ${nummer},`) });
/** De uitgeschoven lade */
const lade = (page: Page, nummer: string) => page.getByRole('dialog', { name: new RegExp(`^Lade ${nummer},`) });

/**
 * Een vak toont "1+1 ±7" en heet voor schermlezers "1 vol, 1 aangebroken, ongeveer 7 tabletten". Dat is met opzet
 * duidelijker, maar axe (experimentele regel) wil de zichtbare tekst letterlijk in het label.
 */
const VAK_LABEL = ['label-content-name-mismatch'];

async function verwachtToegankelijk(page: Page, scherm: string, zonderRegels: string[] = []): Promise<void> {
  await animatiesKlaar(page);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).disableRules(zonderRegels).analyze();
  const ernstig = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    ernstig.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    `toegankelijkheid: ${scherm}`,
  ).toEqual([]);
}

/** Nieuwe kast via het scherm: 2 rijen × 3 kolommen (standaard staat op 7 × 4). */
async function maakKast(page: Page): Promise<void> {
  await page.goto('#/kast');
  await page.getByRole('button', { name: 'Nieuwe ladekast' }).click();
  await expect(page.getByRole('heading', { name: 'Nieuwe ladekast' })).toBeVisible();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Rijen (hoog): minder' }).click();
  await page.getByRole('button', { name: 'Kolommen (breed): minder' }).click();
  // deze tests gaan uit van doorgetelde nummers (A-01 t/m A-06); de standaard staat in filmen.spec.ts
  await page.getByRole('radio', { name: 'Rij voor rij' }).click();
  await expect(page.getByRole('img', { name: 'Voorbeeld: 2 rijen bij 3 kolommen, 6 laden' })).toBeVisible();
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await expect(page.getByRole('heading', { name: 'Ladekast A' })).toBeVisible();
  await expect(page.locator('.lade-front')).toHaveCount(6);
}

test('ladekast: van lege kast tot getelde lade met vakindeling', async ({ page }, info) => {
  // de langste test: op een trage CI-machine in WebKit bijna 90 s
  test.setTimeout(180_000);
  const fouten: string[] = [];
  page.on('pageerror', (e) => fouten.push(e.message));
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);
  await page.goto('#/instellingen');
  await page.fill('#token', TOKEN);
  await page.goto('#/producten');
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();

  // 1. Kast aanmaken: alle laden nog niet geteld
  await maakKast(page);
  await expect(page.getByText('0 van 6 lades geteld')).toBeVisible();
  await verwachtToegankelijk(page, 'ladekast');

  // 2. Lade A-02: in de lade alleen filmen; een foto per vak begint in het scanscherm
  await front(page, 'A-02').click();
  await expect(page).toHaveURL(/#\/kast\/lade\/A-02$/);
  await expect(lade(page, 'A-02')).toContainText('nog geen vakindeling');
  await expect(lade(page, 'A-02')).toContainText('Na het filmen maakt de app zelf de vakindeling.');
  await expect(page.getByRole('button', { name: 'Film linkerkolom' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Scan deze lade|opnieuw scannen/ })).toHaveCount(0);
  await scanLadeMetFoto(page, 'A-02');
  const vakNaam = page.locator('.scan-vak-naam');
  await expect(vakNaam).toHaveText('Lade A-02 – vak 1');
  const strook = page.locator('.scan-lade-strook');
  await expect(strook).toContainText('Lade A-02 · 0 dozen');

  // 3. Vak 1: twee doosjes Testamol, waarvan één aangebroken (7 stuks); daarna terug in dezelfde lade
  await page.getByRole('button', { name: 'Foto vak 1' }).click();
  await expect(vakNaam).toHaveText('Lade A-02 – vak 2', { timeout: 30_000 });
  const kaart = page.getByRole('dialog', { name: 'Aangebroken doosje' });
  await expect(kaart).toContainText('Vak 1: aangebroken doosje', { timeout: 30_000 });
  await kaart.getByRole('button', { name: 'Nu tellen' }).click();
  await zetCamerabeeld(page, 'strips');
  await page.getByRole('button', { name: 'Foto maken' }).click();
  await expect(page.locator('#tel-aantal')).toHaveValue('7', { timeout: 30_000 });
  await page.getByRole('button', { name: /Aantal opslaan|Opslaan, volgende/ }).click();
  await expect(page).toHaveURL(/#\/scan$/, { timeout: 30_000 });
  await expect(vakNaam).toHaveText('Lade A-02 – vak 2');
  await expect(strook).toContainText('Lade A-02 · 2 dozen');

  // 4. Vak 2: een verlopen doosje; Lade afronden → overzicht van de analyse → Lade klaar
  await zetCamerabeeld(page, 'vak2', 'foto');
  await page.getByRole('button', { name: 'Foto vak 2' }).click();
  await expect(vakNaam).toHaveText('Lade A-02 – vak 3', { timeout: 30_000 });
  await strook.getByRole('button', { name: 'Lade afronden' }).click();
  const analyse = page.getByRole('dialog', { name: 'Lade analyseren' });
  await expect(analyse).toContainText('Lade A-02 geanalyseerd', { timeout: 60_000 });
  await analyse.getByRole('button', { name: 'Volgende lade' }).click();
  await expect(page).toHaveURL(/#\/kast\/klaar\/A-02$/);
  await expect(page.getByRole('heading', { name: 'Lade A-02 klaar' })).toBeVisible();
  await expect(page.getByText('3 dozen geteld')).toBeVisible();
  // de vakindeling is meteen gemaakt
  await expect(page.getByText('2 van 2 vakken gevuld')).toBeVisible();
  // het verlopen doosje wordt gemeld, Testamol (06-2031) niet
  const tht = page.locator('.klaar-tht');
  await expect(tht).toContainText('1 waarschuwing voor de vervaldatum');
  await expect(tht.getByRole('listitem')).toHaveCount(1);
  await expect(tht.getByRole('listitem')).toContainText(/Fictivastatine 20 mg.*Vervallen 01-25/);
  await expect(tht.getByRole('link', { name: 'Bekijk' })).toHaveAttribute('href', /^#\/kast\/lade\/A-02\/vak\/.+/);
  await expect(page.getByRole('button', { name: 'Volgende lade: A-03' })).toBeVisible();
  await verwachtToegankelijk(page, 'lade klaar');

  // 5. Terug naar de kast: de lade schuift dicht en staat op geteld
  await page.getByRole('button', { name: 'Terug naar de kast' }).click();
  await expect(page).toHaveURL(/#\/kast\?gloei=/);
  await expect(lade(page, 'A-02')).toHaveCount(0);
  await expect(front(page, 'A-02')).toHaveAccessibleName('Lade A-02, Fic–Tes, geteld, vervallen doosje');
  await expect(page.getByText('1 van 6 lades geteld')).toBeVisible();

  // 6. De automatische vakindeling: één vak per middel, alfabetisch over twee kolommen
  await front(page, 'A-02').click();
  await animatiesKlaar(page);
  await expect(page.getByRole('button', { name: 'Vakindeling voorstellen' })).toHaveCount(0);
  const kolommen = page.locator('.lade-kolom');
  const fictiva = kolommen.nth(0).getByRole('button', { name: /^Fictivastatine 20 mg/ });
  const testamol = kolommen.nth(1).getByRole('button', { name: /^Testamol 500 mg/ });
  await expect(fictiva).toHaveAccessibleName(/vervallen: 01-25/);
  await expect(testamol).toHaveAccessibleName(/1 vol, 1 aangebroken, ongeveer 7 tabletten/);
  await verwachtToegankelijk(page, 'open lade', VAK_LABEL);

  // 7. Doos-detail openen en bevestigen; de lade blijft open
  await testamol.click();
  const detail = page.getByRole('dialog', { name: /^Testamol 500 mg/ });
  await expect(detail).toContainText('1 aangebroken');
  await expect(detail).toContainText('±7');
  await expect(detail).toContainText('Vroegste gescande datum:06-2031');
  await verwachtToegankelijk(page, 'doos-detail', VAK_LABEL);
  await detail.getByRole('button', { name: 'Klopt' }).click();
  await expect(detail).toHaveCount(0);
  await expect(page).toHaveURL(/#\/kast\/lade\/A-02$/);
  await expect(lade(page, 'A-02')).toBeVisible();

  // 8. Opnieuw scannen en afronden: Lade klaar kent nu de vakken en waarschuwt voor de THT
  await scanLadeMetFoto(page, 'A-02');
  await expect(strook).toContainText('Lade A-02 · 3 dozen · 2 van 2 vakken');
  await strook.getByRole('button', { name: 'Lade afronden' }).click();
  await expect(page.getByText('2 van 2 vakken gevuld')).toBeVisible();
  await expect(tht).toContainText('1 waarschuwing voor de vervaldatum');
  await expect(tht).toContainText('Fictivastatine');

  // 9. Door naar de volgende lade; alles staat er na herladen nog
  await page.getByRole('button', { name: 'Volgende lade: A-03' }).click();
  await expect(lade(page, 'A-03')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Film linkerkolom' })).toBeVisible();
  await page.goto('#/kast');
  await opPlek(page);
  await page.reload();
  await expect(front(page, 'A-02')).toHaveAccessibleName('Lade A-02, Fic–Tes, geteld, vervallen doosje');
  await expect(page.getByText('1 van 6 lades geteld')).toBeVisible();

  // 10. Aantallen aanpassen in het vak zelf, zonder omweg via Telling
  await front(page, 'A-02').click();
  await animatiesKlaar(page);
  await testamol.click();
  await detail.getByRole('button', { name: 'Aanpassen' }).click();
  await detail.getByRole('button', { name: 'Vol: meer' }).click();
  await detail.getByRole('button', { name: 'Aangebroken: meer' }).click();
  await detail.getByLabel('Tabletten in aangebroken doos 2').fill('5');
  await verwachtToegankelijk(page, 'aantallen aanpassen', VAK_LABEL);
  await page.screenshot({ path: info.outputPath('aanpassen.png') });
  await detail.getByRole('button', { name: 'Opslaan' }).click();
  await expect(detail).toContainText('2 aangebroken');
  await expect(detail).toContainText('±12');
  await detail.getByRole('button', { name: 'Klopt' }).click();
  await expect(testamol).toHaveAccessibleName(/2 vol, 2 aangebroken, ongeveer 12 tabletten/);

  // 11. Vervallen: weggegooid, voorraad 0, het vak blijft
  await fictiva.click();
  const weg = page.getByRole('dialog', { name: /^Fictivastatine 20 mg/ });
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('vervallen.png') });
  await weg.getByRole('button', { name: 'Weggegooid' }).click();
  await verwachtToegankelijk(page, 'weggegooid', VAK_LABEL);
  await weg.getByRole('button', { name: 'Zeker? Voorraad wordt 0' }).click();
  await expect(weg).toHaveCount(0);
  await expect(fictiva).toHaveAccessibleName(/, 0 vol$/);
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('leeg.png') });
  expect(fouten).toEqual([]);
});

for (const beweging of ['no-preference', 'reduce'] as const) {
  test(`lade terugschuiven met knop, browser-terug en vegen (beweging: ${beweging})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: beweging });
    await maakKast(page);
    const open = lade(page, 'A-05');
    const uit = async () => {
      await front(page, 'A-05').click();
      await expect(open).toBeVisible();
      await animatiesKlaar(page);
    };
    const dicht = async () => {
      await expect(open).toHaveCount(0);
      await expect(page).toHaveURL(/#\/kast$/);
      // het front staat weer in de kast
      await expect(front(page, 'A-05')).not.toHaveClass(/lade-is-uit/);
    };

    await uit();
    await page.getByRole('button', { name: 'Lade terugschuiven' }).click();
    await dicht();

    await uit();
    await page.goBack();
    await dicht();

    // zonder beweging is er geen tijdlijn om met de vinger te volgen
    if (beweging === 'reduce') return;
    const veeg = async (afstand: number) => {
      const b = (await page.locator('.lade-obj').boundingBox())!;
      const x = b.x + b.width / 2;
      const y = b.y + 40;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + afstand, { steps: 12 });
      return () => page.mouse.up();
    };
    await uit();
    const hoogte = (await page.locator('.lade-obj').boundingBox())!.height;
    const los = await veeg(hoogte * 0.7);
    await expect(page.locator('.lade-laag')).toHaveClass(/lade-sleept/);
    await los();
    await dicht();
  });
}

/** Stand van de lade: verschuiving, schaal en kanteling als matrix */
const matrix = () =>
  new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.lade-obj')!).transform)
    .toFloat64Array()
    .reduce<number[]>((a, x) => [...a, x], []);

test('lade halverwege omkeren: geen sprong, en een andere lade aantikken tijdens het terugschuiven', async ({ page }) => {
  await maakKast(page);
  await front(page, 'A-05').click();
  // de tijd zelf zetten, zodat de test op elke machine op hetzelfde punt omkeert. Eerst pauzeren en twee
  // beeldjes wachten: WebKit geeft na het verzetten van een lopende animatie anders nog de oude stand terug
  const keerOm = (ms: number) =>
    page.evaluate(
      async ([ms, bron]) => {
        const matrix = new Function(`return (${bron})()`) as () => number[];
        const obj = document.querySelector('.lade-obj')!;
        for (const a of document.querySelector('.lade-laag')!.getAnimations({ subtree: true })) {
          a.pause();
          a.currentTime = ms as number;
        }
        for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
        const voor = matrix();
        obj.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
        const na = matrix();
        return Math.max(...voor.map((x, i) => Math.abs(x - na[i])));
      },
      [ms, matrix.toString()] as const,
    );
  // openen → omkeren → nog eens omkeren → toch open
  // lade-beweegt staat er al bij de vinger op het front; de animatie begint pas na de routewissel
  await expect
    .poll(() => page.evaluate(() => document.querySelector('.lade-laag')?.getAnimations({ subtree: true }).length ?? 0))
    .toBeGreaterThan(0);
  expect(await keerOm(110)).toBeLessThan(1);
  expect(await keerOm(60)).toBeLessThan(1);
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-open/);
  await expect(page).toHaveURL(/#\/kast\/lade\/A-05$/);

  // terug in de browser, omkeren: de lade is weer open en het adres klopt
  await page.evaluate(() => history.back());
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-beweegt/);
  await keerOm(60);
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-open/);
  await expect(page).toHaveURL(/#\/kast\/lade\/A-05$/);

  // terugschuiven en meteen een andere lade aantikken: die gaat open zodra de eerste dicht is
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('.lade-terug')!.click();
    for (const a of document.querySelector('.lade-laag')!.getAnimations({ subtree: true })) a.currentTime = 260;
    const r = document.querySelector('[data-lade$=":0:0"]')!.getBoundingClientRect();
    const plek = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    document.querySelector('.lade-scrim')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...plek }));
  });
  await expect(lade(page, 'A-01')).toBeVisible();
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-open/);
  await expect(page).toHaveURL(/#\/kast\/lade\/A-01$/);
  await expect(page.locator('.lade-is-uit')).toHaveCount(1);
  await expect(front(page, 'A-05')).toBeVisible();
});

test('het front blijft ondoorzichtig en past aan begin en eind precies op het front in de kast', async ({ page }) => {
  await maakKast(page);
  /** zet de lopende beweging stil op deel `f` en meet het front van de lade en het front in de kast */
  const meet = (f: number) =>
    page.evaluate(async (f) => {
      const laag = document.querySelector('.lade-laag')!;
      for (const a of laag.getAnimations({ subtree: true })) {
        a.pause();
        a.currentTime = f * Number(a.effect!.getComputedTiming().duration);
      }
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      const groot = document.querySelector<HTMLElement>('.lade-front-groot')!;
      let dekking = 1;
      for (let e: Element | null = groot.firstElementChild; e; e = e.parentElement) dekking *= Number(getComputedStyle(e).opacity);
      const vlak = (e: Element) => {
        const r = e.getBoundingClientRect();
        return [r.left, r.top, r.right, r.bottom];
      };
      const kast = vlak(document.querySelector('.lade-is-uit')!);
      return { dekking, scheef: Math.max(...vlak(groot).map((x, i) => Math.abs(x - kast[i]))) };
    }, f);
  const loopt = () =>
    expect
      .poll(() => page.evaluate(() => document.querySelector('.lade-laag')?.getAnimations({ subtree: true }).length ?? 0))
      .toBeGreaterThan(0);
  const stappen = [0.1, 0.25, 0.5, 0.75, 0.9];

  // een nieuwe kast komt eerst op (front-golf, vanaf schaal 0,96): pas meten als alle fronten stilstaan
  await expect
    .poll(() =>
      page
        .locator('.lade-front')
        .evaluateAll((fronten) => fronten.flatMap((e) => e.getAnimations()).filter((a) => a.playState !== 'finished').length),
    )
    .toBe(0);
  await front(page, 'A-05').click();
  await loopt();
  // WebKit rondt een vlak in 3D af op hele pixels
  expect((await meet(0)).scheef).toBeLessThan(1);
  for (const f of stappen) expect((await meet(f)).dekking, `openen op ${f}`).toBe(1);
  await page.evaluate(() =>
    document
      .querySelector('.lade-laag')!
      .getAnimations({ subtree: true })
      .forEach((a) => a.play()),
  );
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-open/);

  await page.getByRole('button', { name: 'Lade terugschuiven' }).click();
  await loopt();
  for (const f of stappen) expect((await meet(f)).dekking, `sluiten op ${f}`).toBe(1);
  expect((await meet(0.9999)).scheef).toBeLessThan(1);
  await page.evaluate(() =>
    document
      .querySelector('.lade-laag')!
      .getAnimations({ subtree: true })
      .forEach((a) => a.play()),
  );
  await expect(page.locator('.lade-laag')).toHaveCount(0);
});

test('lade slepen: volgt de vinger 1:1, geeft mee voorbij de grens en veert terug', async ({ page }) => {
  await maakKast(page);
  await front(page, 'A-05').click();
  const laag = page.locator('.lade-laag');
  await expect(laag).toHaveClass(/lade-open/);
  const b = (await page.locator('.lade-obj').boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  const zakt = () => page.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.lade-obj')!).transform).f);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 10);
  await page.mouse.move(x, y + 110, { steps: 5 });
  await expect.poll(zakt).toBeCloseTo(100, 0);
  // omhoog voorbij de grens: rubberband
  await page.mouse.move(x, y - 90, { steps: 5 });
  await expect.poll(zakt).toBeLessThan(-20);
  expect(await zakt()).toBeGreaterThan(-90);
  await page.mouse.up();
  await expect(laag).toHaveClass(/lade-open/);
  expect(await zakt()).toBe(0);
  await expect(page).toHaveURL(/#\/kast\/lade\/A-05$/);
});

test('vakindeling bewerken en raster wijzigen: de indeling blijft bij de lade', async ({ page }) => {
  await maakKast(page);
  await front(page, 'A-04').click();
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Vakindeling bewerken' }).click();
  await expect(page.getByRole('heading', { name: 'Vakindeling A-04' })).toBeVisible();
  const kolom2 = page.locator('.indeling-kolom').nth(1);
  await kolom2.getByRole('button', { name: 'Vak toevoegen' }).click();
  await kolom2.getByLabel('Middel').fill('Omeprazol');
  await kolom2.getByLabel('Sterkte').fill('20 mg');
  await kolom2.getByLabel('Merk').fill('Sandoz');
  await verwachtToegankelijk(page, 'vakindeling');
  await page.getByRole('button', { name: 'Indeling bewaren' }).click();
  await expect(page.locator('.lade-kolom').nth(1).getByRole('button', { name: 'Omeprazol 20 mg, Sandoz, nog niet geteld' })).toBeVisible();

  // Kolom voor kolom nummeren: de eerste lade van rij 2 heet dan A-02 in plaats van A-04
  await page.goto('#/instellingen');
  await page.getByRole('button', { name: /Raster aanpassen/ }).click();
  await page.getByRole('radio', { name: 'Kolom voor kolom' }).click();
  await page.getByRole('button', { name: 'Kolommen (breed): meer' }).click();
  await verwachtToegankelijk(page, 'raster aanpassen');
  await page.getByRole('button', { name: 'Raster bewaren' }).click();
  await expect(page.locator('.lade-front')).toHaveCount(8);
  await expect(front(page, 'A-02')).toHaveAccessibleName('Lade A-02, Ome, nog niet geteld');
  await expect(front(page, 'A-04')).toHaveAccessibleName('Lade A-04, nog niet geteld');
});

test('navigatie: drie tabs, tandwiel, en halverwege een lade terug en weer verder', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);
  await page.goto('#/instellingen');
  await page.fill('#token', TOKEN);
  await maakKast(page);
  const menu = page.getByRole('navigation', { name: 'Hoofdmenu' });
  await expect(menu.locator('.tab-label')).toHaveText(['Ladekast', 'Let op', 'Telling']);
  await expect(page.getByRole('button', { name: /^Verder met lade/ })).toHaveCount(0);

  // Instellingen zit achter het tandwiel, en gaat terug naar de kast
  await page.getByRole('link', { name: 'Instellingen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Instellingen', exact: true })).toBeVisible();
  await page.locator('.kop-terug').click();
  await expect(page).toHaveURL(/#\/kast$/);

  // scannen vult het scherm: geen tabbalk, wel een terugknop
  await scanLadeMetFoto(page, 'A-02');
  const vakNaam = page.locator('.scan-vak-naam');
  await expect(vakNaam).toHaveText('Lade A-02 – vak 1');
  await expect(menu).toHaveCount(0);
  await page.getByRole('button', { name: 'Foto vak 1' }).click();
  await expect(vakNaam).toHaveText('Lade A-02 – vak 2', { timeout: 30_000 });
  await page.getByRole('dialog', { name: 'Aangebroken doosje' }).getByRole('button', { name: 'Later' }).click({ timeout: 30_000 });

  // terug naar de kast, en verder bij het vak waar je was
  await page.getByRole('link', { name: 'Terug naar de ladekast' }).click();
  // eerst moet de kast er staan: anders ziet animatiesKlaar nog geen animatie en meet axe de infadende laden
  const verder = page.getByRole('button', { name: 'Verder met lade A-02' });
  await expect(verder).toBeInViewport({ ratio: 1 });
  await verwachtToegankelijk(page, 'ladekast met verder-knop');
  await verder.click();
  await expect(vakNaam).toHaveText('Lade A-02 – vak 2');
  await expect(page.locator('.scan-lade-strook')).toContainText('Lade A-02 · 2 dozen');

  // een los vak scan je vanuit Telling; dat hoort niet bij de lade
  await page.getByRole('link', { name: 'Terug naar de ladekast' }).click();
  await menu.getByRole('link', { name: 'Telling' }).click();
  await page
    .getByRole('radio', { name: 'Per vak' })
    .or(page.getByRole('button', { name: 'Per vak' }))
    .click();
  await page.getByRole('button', { name: 'Ander of nieuw vak scannen' }).click();
  // eerst het naamvoorstel afwachten: komt dat tijdens het invullen binnen, dan staan beide namen achter elkaar
  const nieuwVak = page.getByLabel('Nieuw vak');
  await expect(nieuwVak).toHaveValue('Lade A-02 – vak 3');
  await nieuwVak.fill('Koelkast');
  await page.getByRole('button', { name: 'Beginnen' }).click();
  await expect(vakNaam).toHaveText('Koelkast');
  await expect(page.locator('.scan-lade-strook')).toHaveCount(0);
  await page.getByRole('link', { name: 'Terug naar de telling' }).click();
  await expect(page).toHaveURL(/#\/overzicht$/);
});

test('onbekende GTIN: in de lade het product kiezen, het vak krijgt meteen de naam', async ({ page }, info) => {
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);
  await page.goto('#/instellingen');
  await page.fill('#token', TOKEN);
  await maakKast(page);
  await scanLadeMetFoto(page, 'A-02');
  await page.getByRole('button', { name: 'Foto vak 1' }).click();
  await page.getByRole('dialog', { name: 'Aangebroken doosje' }).getByRole('button', { name: 'Later' }).click({ timeout: 30_000 });
  await page.getByRole('link', { name: 'Terug naar de ladekast' }).click();
  await front(page, 'A-02').click();
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Vakindeling voorstellen' }).click();
  await page.locator('.vak').filter({ hasText: 'Onbekend (GTIN' }).first().click();
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('onbekend.png') });
  await page.getByRole('button', { name: 'Product kiezen' }).click();
  await page.getByPlaceholder('bijv. Ferrofumaraat Auro 200 mg').fill('Verzinnol 10 mg tabletten');
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('kiezen.png') });
  await page.getByRole('button', { name: 'Product opslaan' }).click();
  const detail = page.getByRole('dialog', { name: /^Verzinnol 10 mg/ });
  await expect(detail).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Product kiezen' })).toHaveCount(0);
  await detail.getByRole('button', { name: 'Klopt' }).click();
  await expect(page.locator('.vak').filter({ hasText: 'Verzinnol' })).toBeVisible();
});

test('nieuwe telling: na Zelf kiezen komt het labelscherm niet nog een keer terug', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);
  // een trage telefoon: vanaf de tweede keer duurt het lezen van de vakken anderhalve seconde
  await page.addInitScript(() => {
    const echt = IDBIndex.prototype.getAll;
    let keer = 0;
    IDBIndex.prototype.getAll = function (this: IDBIndex, ...a: Parameters<typeof echt>) {
      const r = echt.apply(this, a);
      if (this.objectStore.name !== 'vakken' || ++keer < 2) return r;
      const luister = r.addEventListener.bind(r) as (s: string, f: (e: Event) => void) => void;
      r.addEventListener = ((s: string, f: (e: Event) => void) =>
        luister(s, s === 'success' ? (e) => void setTimeout(() => f(e), 1500) : f)) as typeof r.addEventListener;
      return r;
    };
  });
  await page.goto('#/scan');
  const zelf = page.getByRole('button', { name: 'Zelf kiezen' });
  await zelf.click();
  await expect(page.getByRole('dialog', { name: 'Vak kiezen' })).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(zelf).toHaveCount(0);
});

for (const lukt of [true, false])
  test(`foto van de kast: groothoekcamera${lukt ? '' : ' start niet, dan de gewone'}`, async ({ page }) => {
    await nepCamera(page, beeld('vak1'));
    await page.addInitScript((lukt) => {
      const w = window as unknown as { __gevraagd: unknown[]; __gestopt: number };
      w.__gevraagd = [];
      w.__gestopt = 0;
      const md = navigator.mediaDevices;
      const echt = md.getUserMedia.bind(md);
      const stop = MediaStreamTrack.prototype.stop;
      MediaStreamTrack.prototype.stop = function (this: MediaStreamTrack) {
        w.__gestopt++;
        stop.call(this);
      };
      const zet = (naam: string, value: unknown) => Object.defineProperty(md, naam, { value, configurable: true });
      zet('getUserMedia', async (c: { video: { deviceId?: { exact: string } } }) => {
        const id = c.video.deviceId?.exact ?? 'automatisch';
        w.__gevraagd.push(`${id} na ${w.__gestopt} gestopt`);
        if (id === 'wijd' && !lukt) throw new DOMException('bezet', 'NotReadableError');
        return echt(c as MediaStreamConstraints);
      });
      zet('enumerateDevices', async () =>
        [
          ['gewoon', 'Back Camera'],
          ['wijd', 'Back Ultra Wide Camera'],
        ].map(([deviceId, label]) => ({ kind: 'videoinput', deviceId, label })),
      );
    }, lukt);
    await page.goto('#/kast/nieuw');
    await page.getByRole('radio', { name: 'Foto of video' }).click();
    const gevraagd = ['automatisch na 0 gestopt', 'wijd na 1 gestopt', ...(lukt ? [] : ['automatisch na 1 gestopt'])];
    await expect.poll(() => page.evaluate(() => (window as unknown as { __gevraagd: string[] }).__gevraagd)).toEqual(gevraagd);
    await expect
      .poll(() => page.locator('.kast-camera-video').evaluate((v: HTMLVideoElement) => !v.paused && v.videoWidth))
      .toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Foto maken' }).click();
    await expect(page.getByText('Sleep de vier hoeken')).toBeVisible();
  });
