/**
 * Kolom live filmen: vinkjes tijdens het bewegen, aangebroken doosjes aanwijzen met hun code, nakijken, opslaan, opnieuw filmen
 * zonder dubbel tellen, voorste doosje optillen.
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animatiesKlaar, beeld, cameraStand, filmNaar, nepCamera, nepWorker, productCsv, TOKEN, zetCamerabeeld } from './hulp';

const teller = (page: Page, soort: string) => page.locator(`.film-teller-${soort} .rol-getal`);

test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) throw new Error('Stand bij de fout:\n' + (await cameraStand(page)));
});

/**
 * Eén doosje uit het testbeeld van de kolom voor de camera, alsof het opgepakt is (`y`: bovenkant in de kolom).
 * `dichtbij`: zoveel keer groter dan bij het filmen.
 */
async function opgepakt(page: Page, y: number, dichtbij = 1): Promise<void> {
  const b = 1280 * dichtbij,
    h = 340 * dichtbij;
  const kolom = readFileSync('testbeelden/e2e/kolom.svg', 'utf8').replace(
    'width="1280" height="2600" viewBox="0 0 1280 2600"',
    `x="${640 - 905 * dichtbij}" y="${480 - h / 2}" width="${b}" height="${h}" viewBox="0 ${y} 1280 340"`,
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="960"><rect width="1280" height="960" fill="#6d6a63"/>${kolom}</svg>`;
  await page.evaluate(
    async (u) => {
      const w = window as unknown as { __kijk?: unknown; __zetCamerabeeld: (u: string) => Promise<void> };
      await w.__zetCamerabeeld(u);
      delete w.__kijk;
    },
    `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
  );
}

/** De camera weer boven de kolom, op hoogte `y`; ook als de camera uit staat (dan valt er niets te controleren). */
async function bovenKolom(page: Page, y: number): Promise<void> {
  await page.evaluate(
    async ([u, y]) => {
      const w = window as unknown as { __kijk?: unknown; __zetCamerabeeld: (u: string) => Promise<void> };
      w.__kijk = { y, naar: y };
      await w.__zetCamerabeeld(u as string);
    },
    [beeld('kolom'), y] as const,
  );
}

/** Een aangebroken doosje oppakken en de code laten zien (`y`: bovenkant in de kolom): het telvenster voor de tabletten opent. */
async function pakOp(page: Page, y: number, naam: string) {
  await opgepakt(page, y, 1.6);
  const deel = page.getByRole('region', { name: `Tabletten tellen: ${naam}` });
  await expect(deel).toBeVisible({ timeout: 15_000 });
  return deel;
}

/** Na het filmen: de lade in beeld, wat daar ligt is niet opgepakt. */
async function nogNietsAangewezen(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Aangebroken doosjes' })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(teller(page, 'aangebroken')).toHaveText('0');
}

async function toegankelijk(page: Page, scherm: string): Promise<void> {
  await animatiesKlaar(page);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(
    r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0].target}`),
    scherm,
  ).toEqual([]);
}

test('kolom filmen: vinkjes, aangebroken aanwijzen, opslaan en opnieuw filmen', async ({ page }, info) => {
  test.setTimeout(180_000);
  const fouten: string[] = [];
  page.on('pageerror', (e) => fouten.push(e.message));
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => ((window as unknown as { __kijk: unknown }).__kijk = { y: 0, naar: 0 }));
  const verzoeken = await nepWorker(page);
  await page.goto('#/producten');
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  // elke kolom een letter, cijfers van boven naar beneden
  const fronten = page.locator('.kast-raster button .front-nummer');
  await expect(fronten).toHaveCount(28);
  const nummers = await fronten.allTextContents();
  expect(nummers.slice(0, 5)).toEqual(['A-01', 'B-01', 'C-01', 'D-01', 'A-02']);
  await page.getByRole('button', { name: /^Lade A-02,/ }).click();
  await animatiesKlaar(page);

  // 1. Langs de kolom: vijf doosjes met code tellen als vol; dat zonder code telt pas na een tik
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(page.getByRole('heading', { name: 'Lade A-02 linkerkolom' })).toBeVisible();
  await expect(teller(page, 'vol')).toHaveText('2', { timeout: 15_000 });
  await expect(teller(page, 'aangebroken')).toHaveText('0');
  await page.screenshot({ path: info.outputPath('filmen.png') });
  await filmNaar(page, 800);
  await expect(teller(page, 'vol')).toHaveText('3');
  await expect(page.getByText('Draai doosjes zonder code om, of tik ze aan.')).toBeVisible();
  await page.screenshot({ path: info.outputPath('zonder-code.png') });
  await filmNaar(page, 1640);
  await expect(teller(page, 'vol')).toHaveText('5');
  // het verlopen doosje wordt meteen gemeld, in rood
  await expect(page.locator('.film-tht-verlopen')).toHaveText(/^Vervallen Fictivastatine 20 mg.* · vervaldatum 01-2025$/);
  await page.screenshot({ path: info.outputPath('verlopen.png') });
  // terugbewegen telt niets dubbel
  await filmNaar(page, 0);
  await page.waitForTimeout(800);
  await expect(teller(page, 'vol')).toHaveText('5');
  await toegankelijk(page, 'filmen');

  // 2. Aangebroken doosjes oppakken en de code laten zien; een vergissing is terug te draaien
  // zonder AI-hulp: geen foto, het aantal tabletten vul je zelf in
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await nogNietsAangewezen(page);
  let deel = await pakOp(page, 520, 'Testamol 500 mg');
  await expect(deel.getByRole('button', { name: 'Foto maken' })).toHaveCount(0);
  await toegankelijk(page, 'tabletten');
  await page.screenshot({ path: info.outputPath('tabletten.png') });
  await deel.getByLabel('Losse tabletten').fill('7');
  await deel.getByRole('button', { name: 'Aantal opslaan' }).click();
  await expect(page.getByText(/^Testamol 500 mg.* is aangebroken: 7 tabletten\.$/)).toBeVisible();
  deel = await pakOp(page, 2020, 'Fictivastatine 20 mg');
  await deel.getByLabel('Losse tabletten').fill('12');
  await deel.getByRole('button', { name: 'Eén tablet meer' }).click();
  await deel.getByRole('button', { name: 'Aantal opslaan' }).click();
  await expect(page.getByText(/^Fictivastatine 20 mg.* is aangebroken: 13 tabletten\.$/)).toBeVisible();
  await expect(teller(page, 'aangebroken')).toHaveText('2');
  await expect(teller(page, 'vol')).toHaveText('3');
  // een vergissing: dit doosje is toch vol
  deel = await pakOp(page, 200, 'Testamol 500 mg');
  await deel.getByRole('button', { name: 'Toch vol' }).click();
  await expect(teller(page, 'aangebroken')).toHaveText('2');
  await expect(teller(page, 'vol')).toHaveText('3');
  await zetCamerabeeld(page, 'strips');
  await toegankelijk(page, 'aangebroken');
  await page.screenshot({ path: info.outputPath('aangebroken.png') });
  await page.getByRole('button', { name: 'Klaar met aangebroken' }).click();

  // 3. Nakijken: aantallen, vroegste gescande datum, en een doosje erbij
  const testamol = page.getByRole('region', { name: 'Testamol 500 mg' });
  await expect(testamol).toContainText('2 vol · 1 aangebroken');
  await expect(testamol).toContainText('1 aangebroken (7 tabletten)');
  await expect(testamol.getByRole('button', { name: /aangebroken, 7 tabletten/ })).toBeVisible();
  await expect(testamol).toContainText('Vroegste gescande datum: 03-2030');
  await expect(page.getByRole('region', { name: 'Fictivastatine 20 mg' })).toContainText('Vervallen');
  await page.getByRole('button', { name: 'Testamol 500 mg: doosje erbij' }).click();
  await expect(testamol).toContainText('3 vol · 1 aangebroken');
  await toegankelijk(page, 'nakijken');
  // wat achterin en voorin ligt, en omdraaien voor wie aan de andere kant staat
  const richting = page.getByRole('region', { name: 'Volgorde in de lade' });
  await expect(richting).toContainText(/Achterin\s*Testamol 500 mg\s*Voorin\s*Fictivastatine 20 mg/);
  await richting.getByRole('button', { name: 'Omdraaien' }).click();
  await expect(richting).toContainText(/Achterin\s*Fictivastatine 20 mg\s*Voorin\s*Testamol 500 mg/);
  await richting.getByRole('button', { name: 'Omdraaien' }).click();
  await page.screenshot({ path: info.outputPath('nakijken.png'), fullPage: true });
  await page.getByRole('button', { name: 'Kolom opslaan' }).click();
  await expect(page).toHaveURL(/#\/kast\/lade\/A-02$/);
  await animatiesKlaar(page);
  // de vakindeling is er meteen na het opslaan, in de kolom die gefilmd is
  await expect(page.locator('.lade-kolom').nth(0).locator('.vak').filter({ hasText: 'Testamol' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Vakindeling voorstellen' })).toHaveCount(0);
  // in de volgorde van de lade, niet op alfabet
  await expect(page.locator('.lade-kolom').nth(0).locator('.vak-middel')).toHaveText(['Testamol', 'Fictivastatine']);
  await expect(page.locator('.vak').filter({ hasText: 'Testamol' })).toHaveAccessibleName(/3 vol, 1 aangebroken/);
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('lade.png') });

  // 4. Opnieuw filmen, maar alleen het bovenste deel: Fictivastatine is niet gezien, dus voorste doosje optillen
  await bovenKolom(page, 0);
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(teller(page, 'vol')).toHaveText('2', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await expect(page.getByText('Til het voorste doosje op en houd de code voor de camera.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Fictivastatine 20 mg' })).toBeVisible();
  await animatiesKlaar(page);
  await page.screenshot({ path: info.outputPath('optillen.png') });
  await toegankelijk(page, 'optillen');
  // eerst het nieuwe beeld, dan pas het kijkpunt weg: andersom is de hele kolom even in beeld en geldt een ander doosje als opgetild
  await zetCamerabeeld(page, 'vak2');
  await page.evaluate(() => delete (window as unknown as { __kijk?: unknown }).__kijk);
  await expect(page.getByText('Code gelezen')).toBeVisible({ timeout: 15_000 });
  // geen nieuwe aangebroken doosjes: wat eerder aangewezen is, blijft aangebroken
  await page.getByRole('button', { name: 'Geen aangebroken doosjes' }).click();
  await expect(page.getByRole('heading', { name: 'Lade A-02 nakijken' })).toBeVisible();
  await page.getByRole('button', { name: 'Kolom opslaan' }).click();
  await animatiesKlaar(page);
  // Testamol: 3 met code blijven staan, het toegevoegde doosje is nu niet gezien. Fictivastatine: 2 + het opgetilde.
  await expect(page.locator('.vak').filter({ hasText: 'Testamol' })).toHaveAccessibleName(/2 vol, 1 aangebroken/);
  await expect(page.locator('.vak').filter({ hasText: 'Fictivastatine' })).toHaveAccessibleName(/2 vol, 1 aangebroken/);

  // er is geen enkel beeld verstuurd
  expect(verzoeken).toEqual([]);
  expect(fouten).toEqual([]);
});

test('onbekend doosje: product kiezen bij het nakijken', async ({ page }) => {
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await page.getByRole('button', { name: /^Lade A-01,/ }).click();
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Film rechterkolom' }).click();
  await expect
    .poll(async () => (await page.locator('.film-teller .rol-getal').allTextContents()).reduce((t, n) => t + Number(n), 0))
    .toBe(2);
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await page.getByRole('button', { name: 'Geen aangebroken doosjes' }).click();
  await page.getByRole('button', { name: 'Product kiezen' }).click();
  await page.getByLabel('Naam', { exact: true }).fill('Testamol 500 mg tabletten');
  await page.getByRole('button', { name: 'Product opslaan' }).click();
  await expect(page.getByRole('region', { name: 'Testamol 500 mg' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Product kiezen' })).toHaveCount(0);
});

test('snel bewegen: ook als de app de beweging kwijtraakt, telt hij niets dubbel', async ({ page }) => {
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => ((window as unknown as { __kijk: unknown }).__kijk = { y: 0, naar: 0 }));
  await nepWorker(page);
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await page.getByRole('button', { name: /^Lade A-01,/ }).click();
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(teller(page, 'vol')).toHaveText('2');
  // sprongen die groter zijn dan de bewegingsmeting aankan: de plekken in de kolom kloppen daarna niet meer
  for (const y of [800, 1640, 0]) {
    await page.evaluate((y) => ((window as unknown as { __kijk: unknown }).__kijk = { y, naar: y }), y);
    await page.waitForTimeout(2500);
  }
  await expect(teller(page, 'vol')).toHaveText('5');
});

test('tabletten tellen: meteen na het aanwijzen met een foto, of later in Strips tellen', async ({ page }, info) => {
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => ((window as unknown as { __kijk: unknown }).__kijk = { y: 0, naar: 0 }));
  const verzoeken = await nepWorker(page);
  // de AI-hulp staat aan: ook dan gaat er zonder tik op Foto maken geen beeld naar buiten
  await page.goto('#/instellingen');
  await page.fill('#token', TOKEN);
  await page.goto('#/producten');
  await page.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await page.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(page.getByText('Import klaar')).toBeVisible();
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await page.getByRole('button', { name: /^Lade A-01,/ }).click();
  await animatiesKlaar(page);
  await expect(page.getByRole('radio', { name: /telling/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(teller(page, 'vol')).toHaveText('2');
  await filmNaar(page, 800);
  await expect(teller(page, 'vol')).toHaveText('3');
  await filmNaar(page, 1640);
  await expect(teller(page, 'vol')).toHaveText('5');
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await nogNietsAangewezen(page);
  // Testamol: de strips onder de camera en één foto; de AI telt 7, er komt er met de hand één bij
  let deel = await pakOp(page, 520, 'Testamol 500 mg');
  // zelf invullen of de AI; wie van keuze wisselt, ziet de foto weer
  await deel.getByRole('radio', { name: 'Zelf invullen' }).click();
  await expect(deel.getByRole('button', { name: 'Foto maken' })).toHaveCount(0);
  await expect(deel.getByLabel('Losse tabletten')).toBeVisible();
  await toegankelijk(page, 'zelf invullen');
  await page.screenshot({ path: info.outputPath('zelf.png') });
  await deel.getByRole('radio', { name: 'Tellen met AI' }).click();
  await zetCamerabeeld(page, 'strips');
  expect(verzoeken).toEqual([]);
  await deel.getByRole('button', { name: 'Foto maken' }).click();
  await expect(deel.getByLabel('Losse tabletten')).toHaveValue('7', { timeout: 15_000 });
  expect(verzoeken).toEqual(['strips']);
  await deel.getByRole('button', { name: 'Eén tablet meer' }).click();
  await page.screenshot({ path: info.outputPath('stripsfoto.png') });
  await deel.getByRole('button', { name: 'Aantal opslaan' }).click();
  await expect(page.getByText(/^Testamol 500 mg.* is aangebroken: 8 tabletten\.$/)).toBeVisible();
  // per ongeluk terug: de opname met de stripfoto erbij is bewaard, ook in Safari
  await page.goBack();
  await expect(page.getByText(/bewaard, maar nog niet opgeslagen in de telling/)).toBeVisible();
  await expect(page.getByText(/Er ging iets mis/)).toHaveCount(0);
  await page.goto('#/kast/film/A-01/0');
  await page.getByRole('button', { name: 'Verder gaan' }).click();
  await expect(teller(page, 'aangebroken')).toHaveText('1');
  // Fictivastatine later tellen
  deel = await pakOp(page, 2020, 'Fictivastatine 20 mg');
  await deel.getByRole('button', { name: 'Later tellen' }).click();
  await expect(teller(page, 'aangebroken')).toHaveText('2');
  await zetCamerabeeld(page, 'strips');
  await page.getByRole('button', { name: 'Klaar met aangebroken' }).click();
  await page.getByRole('button', { name: 'Opslaan en strips tellen' }).click();

  await expect(page.getByRole('heading', { name: 'Strips tellen' })).toBeVisible();
  await expect(page.getByText('1 van 2 geteld')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Testamol 500 mg' })).toContainText('8');
  // het aangewezen Fictivastatine-doosje is het onderste, niet dat erboven (01-2025)
  await expect(page.getByRole('region', { name: 'Fictivastatine 20 mg' })).toContainText('lot LOT2 · 01-2031');
  await toegankelijk(page, 'strips');
  await page.screenshot({ path: info.outputPath('strips.png') });
  // het doosje dat al geteld is, opgepakt: niet nog eens tellen
  await bovenKolom(page, 1640);
  await page.getByRole('button', { name: 'Volgend doosje' }).click();
  await expect(page.getByText('Houd één doosje tegelijk voor de camera.')).toBeVisible();
  await opgepakt(page, 520);
  await expect(page.getByText('Van dit doosje zijn de tabletten al geteld. Pak een ander doosje.')).toBeVisible();
  await opgepakt(page, 2020);
  const venster = page.getByRole('dialog', { name: 'Fictivastatine 20 mg' });
  await expect(venster.getByText('Juiste doosje. Vervalt 01-2031.')).toBeVisible();
  // alleen met een foto: geen live tellen meer
  await expect(page.getByRole('checkbox', { name: 'Live tellen' })).toHaveCount(0);
  await expect(venster.getByRole('button', { name: 'Foto maken' })).toBeVisible();
  await toegankelijk(page, 'telvenster');
  await venster.getByRole('radio', { name: 'Zelf invullen' }).click();
  await expect(venster.getByRole('button', { name: 'Foto maken' })).toHaveCount(0);
  await expect(venster.getByText('Juiste doosje. Vervalt 01-2031.')).toBeVisible();
  await page.getByLabel('Resterend aantal').fill('12');
  await page.getByRole('button', { name: 'Eén meer' }).click();
  await page.screenshot({ path: info.outputPath('tellen.png') });
  await page.getByRole('button', { name: 'Aantal opslaan' }).click();
  await expect(page.getByText('2 van 2 geteld')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Fictivastatine 20 mg' })).toContainText('13');
  await expect(page.getByRole('region', { name: 'Testamol 500 mg' })).toContainText('8');
  await page.screenshot({ path: info.outputPath('geteld.png') });
  await page.getByRole('button', { name: 'Klaar', exact: true }).click();
  await expect(page).toHaveURL(/#\/kast\/lade\/A-01$/);
  expect(verzoeken).toEqual(['strips']);
});

test('wazig videobeeld: de app leest uit de scherpe foto zodra de telefoon stil is', async ({ page }) => {
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => {
    const w = window as unknown as { __kijk: { y: number; naar: number }; __img: HTMLImageElement; ImageCapture: unknown; __fotos: number };
    w.__kijk = { y: 0, naar: 0 };
    w.__fotos = 0;
    // de video is te grof voor de codes: eerst heel klein tekenen en dan weer groot
    const klein = document.createElement('canvas');
    klein.width = 200;
    klein.height = 150;
    const teken = CanvasRenderingContext2D.prototype.drawImage as (...a: unknown[]) => void;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
      if (a[0] !== w.__img || this.canvas.dataset.foto) return teken.apply(this, a);
      const k = klein.getContext('2d')!;
      teken.call(k, w.__img, 0, w.__kijk.y, 1280, 960, 0, 0, 200, 150);
      teken.call(this, klein, 0, 0, 1280, 960);
    } as never;
    // de losse foto is twee keer zo groot als de video
    w.ImageCapture = class {
      takePhoto(): Promise<Blob> {
        w.__fotos++;
        const c = document.createElement('canvas');
        c.dataset.foto = '1';
        c.width = 2560;
        c.height = 1920;
        c.getContext('2d')!.drawImage(w.__img, 0, w.__kijk.y, 1280, 960, 0, 0, 2560, 1920);
        return new Promise((ok) => c.toBlob((b) => ok(b!), 'image/png'));
      }
    };
  });
  const verzoeken = await nepWorker(page);
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await page.getByRole('button', { name: /^Lade A-01,/ }).click();
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  await expect(teller(page, 'vol')).toHaveText('2');
  await expect(page.getByText('Gelukt. Schuif door naar het volgende stuk.')).toBeVisible();
  await filmNaar(page, 800);
  await expect(teller(page, 'vol')).toHaveText('3');
  await filmNaar(page, 1640);
  await expect(teller(page, 'vol')).toHaveText('5');
  const fotos = () => page.evaluate(() => (window as unknown as { __fotos: number }).__fotos);
  const n = await fotos();
  expect(n).toBeGreaterThanOrEqual(3);
  // stil op dezelfde plek, en alles is duidelijk: geen nieuwe foto's
  await page.waitForTimeout(2500);
  expect(await fotos()).toBeLessThanOrEqual(n + 1);
  expect(verzoeken).toEqual([]);
});

test('trage telefoon: ook als de app het doorschuiven niet ziet, maakt hij een foto van het nieuwe stuk', async ({ page }) => {
  await nepCamera(page, beeld('kolom'));
  await page.addInitScript(() => {
    const w = window as unknown as { __kijk: unknown; __traag: boolean };
    w.__kijk = { y: 0, naar: 0 };
    // `__traag`: de app krijgt geen beeldverversing en geen leesresultaten; zo mist hij de hele beweging
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      const probeer = (t: number) => (w.__traag ? setTimeout(() => raf(probeer), 50) : cb(t));
      return raf(probeer);
    };
    const post = Worker.prototype.postMessage as (...a: unknown[]) => void;
    Worker.prototype.postMessage = function (this: Worker, ...a: unknown[]) {
      const stuur = () => (w.__traag ? void setTimeout(stuur, 50) : post.apply(this, a));
      stuur();
    } as never;
  });
  await nepWorker(page);
  await page.goto('#/kast/nieuw');
  await page.getByRole('button', { name: 'Ladekast aanmaken' }).click();
  await page.getByRole('button', { name: /^Lade A-01,/ }).click();
  await animatiesKlaar(page);
  await page.getByRole('button', { name: 'Film linkerkolom' }).click();
  const gelukt = page.getByText('Gelukt. Schuif door naar het volgende stuk.');
  await expect(gelukt).toBeVisible();
  // elke stand die het scherm aanneemt; de app kan snel weer bij "klaar" zijn
  await page.evaluate(() => {
    const w = window as unknown as { __standen: string[] };
    w.__standen = [];
    const film = document.querySelector('.film')!;
    new MutationObserver(() => w.__standen.push(film.getAttribute('data-stand') ?? '')).observe(film, {
      attributes: true,
      attributeFilter: ['data-stand'],
    });
  });
  for (const y of [800, 1640]) {
    await page.evaluate((y) => {
      const w = window as unknown as { __kijk: unknown; __traag: boolean; __standen: string[] };
      w.__standen.length = 0;
      w.__traag = true;
      setTimeout(() => (w.__kijk = { y, naar: y }), 300);
      setTimeout(() => (w.__traag = false), 1500);
    }, y);
    await page.waitForTimeout(1500);
    // de app moet het nieuwe stuk uit zichzelf opnieuw bekijken
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __standen: string[] }).__standen.some((s) => s !== 'klaar')), {
        timeout: 3000,
      })
      .toBe(true);
    await expect(gelukt).toBeVisible();
    await expect(teller(page, 'vol')).toHaveText(y === 800 ? '3' : '5');
  }
  await expect(teller(page, 'vol')).toHaveText('5');
});
