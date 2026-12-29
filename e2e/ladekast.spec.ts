/**
 * De ladekast: kast aanmaken → lade uitschuiven → twee kolommen filmen, met vakindeling → doos-detail → aantallen aanpassen. Daarnaast de manieren om een lade
 * terug te schuiven, de vakindeling bewerken en het raster wijzigen.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animatiesKlaar, beeld, filmKolom, leesProducten, nepCamera, nepWorker, opPlek, zetInDb } from './hulp';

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
  await leesProducten(page);

  // 1. Kast aanmaken: alle laden nog niet geteld
  await maakKast(page);
  await expect(page.getByText('0 van 6 lades geteld')).toBeVisible();
  await verwachtToegankelijk(page, 'ladekast');

  // 2. Lade A-02: in de lade alleen filmen
  await front(page, 'A-02').click();
  await expect(page).toHaveURL(/#\/kast\/lade\/A-02$/);
  await expect(lade(page, 'A-02')).toContainText('nog geen vakindeling');
  await expect(lade(page, 'A-02')).toContainText('Na het filmen maakt de app zelf de vakindeling.');
  await expect(page.getByRole('button', { name: 'Film linkerkolom' })).toBeVisible();
  await expect(page.getByRole('button', { name: /[Ss]can/ })).toHaveCount(0);

  // 3. Links twee doosjes Testamol, rechts een verlopen doosje
  await filmKolom(page, 'A-02', 0, 'vak1', 2);
  await filmKolom(page, 'A-02', 1, 'vak2', 1);

  // 4. Eén doosje Testamol is aangebroken, met 7 tabletten (het tellen zelf staat in filmen.spec.ts en nogafmaken.spec.ts)
  const testamolDoos = await page.evaluate(
    () =>
      new Promise<object>((ok) => {
        const v = indexedDB.open('ladescan');
        v.onsuccess = () => {
          const r = v.result.transaction('dozen').objectStore('dozen').getAll();
          r.onsuccess = () => (v.result.close(), ok(r.result.find((d: { expiry?: string }) => d.expiry?.startsWith('2031'))));
        };
      }),
  );
  await zetInDb(page, { dozen: [{ ...testamolDoos, status: 'aangebroken', telStatus: 'geteld', aantal: 7 }] });

  // 5. Terug naar de kast: de lade staat op geteld
  await page.goto('#/kast');
  await expect(lade(page, 'A-02')).toHaveCount(0);
  await expect(front(page, 'A-02')).toHaveAccessibleName('Lade A-02, Fic–Tes, geteld, vervallen doosje');
  await expect(page.getByText('1 van 6 lades geteld', { exact: true })).toBeVisible();

  // 6. De automatische vakindeling: één vak per middel, in de kolom waar het gefilmd is
  await front(page, 'A-02').click();
  await animatiesKlaar(page);
  await expect(page.getByRole('button', { name: 'Vakindeling voorstellen' })).toHaveCount(0);
  const kolommen = page.locator('.lade-kolom');
  const fictiva = kolommen.nth(1).getByRole('button', { name: /^Fictivastatine 20 mg/ });
  const testamol = kolommen.nth(0).getByRole('button', { name: /^Testamol 500 mg/ });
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

  // 8. Alles staat er na herladen nog
  await page.goto('#/kast');
  await opPlek(page);
  await page.reload();
  await expect(front(page, 'A-02')).toHaveAccessibleName('Lade A-02, Fic–Tes, geteld, vervallen doosje');
  await expect(page.getByText('1 van 6 lades geteld', { exact: true })).toBeVisible();

  // 9. Aantallen aanpassen in het vak zelf, zonder omweg via Telling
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

  // 10. Vervallen: weggegooid, voorraad 0, het vak blijft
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

/**
 * De tijd van de lade zelf in handen: tussen stil() en los() staat elke nieuwe animatie meteen op pauze en wachten de
 * tijdklokken van de app. Anders loopt de lade op een drukke machine al door voordat de test hem stilzet.
 */
async function eigenTijd(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __stil: boolean; __los: () => void };
    let wachtend: [TimerHandler, number][] = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...a) {
      const anim = animate.apply(this, a);
      if (w.__stil) anim.pause();
      return anim;
    };
    const klok = window.setTimeout.bind(window);
    window.setTimeout = ((f: TimerHandler, ms = 0, ...rest: unknown[]) => {
      if (!w.__stil || ms < 300) return klok(f, ms, ...rest);
      wachtend.push([f, ms]);
      return 0;
    }) as typeof window.setTimeout;
    w.__stil = false;
    w.__los = () => {
      w.__stil = false;
      const laag = document.querySelector('.lade-laag');
      for (const a of laag?.getAnimations({ subtree: true }) ?? []) a.play();
      for (const [f, ms] of wachtend) klok(f, ms);
      wachtend = [];
    };
  });
  return {
    stil: () => page.evaluate(() => void ((window as unknown as { __stil: boolean }).__stil = true)),
    los: () => page.evaluate(() => (window as unknown as { __los: () => void }).__los()),
  };
}

test('lade halverwege omkeren: geen sprong, en een andere lade aantikken tijdens het terugschuiven', async ({ page }) => {
  const tijd = await eigenTijd(page);
  await maakKast(page);
  await tijd.stil();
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
  await tijd.los();
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-open/);
  await expect(page).toHaveURL(/#\/kast\/lade\/A-05$/);

  // terug in de browser, omkeren: de lade is weer open en het adres klopt
  await tijd.stil();
  await page.evaluate(() => history.back());
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-beweegt/);
  await keerOm(60);
  await tijd.los();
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
  const tijd = await eigenTijd(page);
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
  await tijd.stil();
  await front(page, 'A-05').click();
  await loopt();
  // WebKit rondt een vlak in 3D af op hele pixels
  expect((await meet(0)).scheef).toBeLessThan(1);
  for (const f of stappen) expect((await meet(f)).dekking, `openen op ${f}`).toBe(1);
  await tijd.los();
  await expect(page.locator('.lade-laag')).toHaveClass(/lade-open/);

  await tijd.stil();
  await page.getByRole('button', { name: 'Lade terugschuiven' }).click();
  await loopt();
  for (const f of stappen) expect((await meet(f)).dekking, `sluiten op ${f}`).toBe(1);
  expect((await meet(0.9999)).scheef).toBeLessThan(1);
  await tijd.los();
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

test('onbekende GTIN: in de lade het product kiezen, het vak krijgt meteen de naam', async ({ page }, info) => {
  await nepCamera(page, beeld('vak1'));
  await nepWorker(page);
  await maakKast(page);
  await filmKolom(page, 'A-02', 0, 'vak1', 2);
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

test('een half getelde lade telt voor een half, en is pas klaar als beide kolommen geteld zijn', async ({ page }) => {
  test.setTimeout(90_000);
  await nepCamera(page, beeld('vak1'));
  await leesProducten(page);
  await maakKast(page);
  await filmKolom(page, 'A-02', 0, 'vak1', 2);
  const open = lade(page, 'A-02');
  // geen melding over de andere kolom; de knop om hem te filmen staat er wel
  await expect(open).not.toContainText(/nog niet geteld|film hem/i);
  await expect(open.getByRole('button', { name: 'Film rechterkolom' })).toBeVisible();
  await verwachtToegankelijk(page, 'half getelde lade', VAK_LABEL);

  await page.goto('#/kast');
  await expect(open).toHaveCount(0);
  await expect(front(page, 'A-02')).toHaveAccessibleName('Lade A-02, Tes, half geteld');
  await expect(page.getByText('0,5 van 6 lades geteld', { exact: true })).toBeVisible();
  await verwachtToegankelijk(page, 'ladekast met een half getelde lade', VAK_LABEL);

  // vragen of er niets in ligt hoeft niet: de andere kolom gewoon filmen
  await front(page, 'A-02').click();
  await animatiesKlaar(page);
  await expect(open.getByRole('button', { name: /leeg/i })).toHaveCount(0);
  await expect(open).not.toContainText(/leeg/i);
  await page.goto('#/kast');
  await opPlek(page);
  await page.reload();
  await expect(front(page, 'A-02')).toHaveAccessibleName('Lade A-02, Tes, half geteld');
  await expect(page.getByText('0,5 van 6 lades geteld', { exact: true })).toBeVisible();
});

test('niets herkend bij het filmen: niets op te slaan, de kolom blijft nog niet geteld', async ({ page }) => {
  // geen codes in beeld
  const leeg = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="960"><rect width="1280" height="960" fill="#ddd"/></svg>';
  await nepCamera(page, `data:image/svg+xml;base64,${Buffer.from(leeg).toString('base64')}`);
  await maakKast(page);
  await page.goto('#/kast/film/A-03/1');
  await page.getByRole('button', { name: 'Kolom klaar' }).click();
  await page.getByRole('button', { name: 'Geen aangebroken doosjes' }).click();
  await expect(page.getByText('Geen doosjes herkend. Film de kolom nog een keer.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Kolom opslaan' })).toBeDisabled();
  await expect(page.getByRole('button', { name: /leeg/i })).toHaveCount(0);
  await page.goto('#/kast');
  await expect(front(page, 'A-03')).toHaveAccessibleName(/nog niet geteld$/);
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

test('volledige artikelnaam in de lade en bij het vak, ook als die heel lang is op een smalle telefoon', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await maakKast(page);
  const naam = 'FICTICILLINE/VERZONNENZUURTESTAAT SANDOZ TABLET FILMOMHULD 500/125MG';
  const laden = await page.evaluate(
    () =>
      new Promise<{ nummer: string }[]>((ok) => {
        const v = indexedDB.open('ladescan');
        v.onsuccess = () => {
          const r = v.result.transaction('laden').objectStore('laden').getAll();
          r.onsuccess = () => (v.result.close(), ok(r.result));
        };
      }),
  );
  const vak = {
    id: 'v1',
    volgorde: 0,
    middel: 'Ficticilline/verzonnenzuurtestaat',
    sterkte: '500/125 mg',
    merk: 'Sandoz',
    gtins: ['08710000000017'],
  };
  await zetInDb(page, {
    producten: [{ gtin: '08710000000017', naam }],
    laden: [{ ...laden.find((l) => l.nummer === 'A-02')!, kolommen: [{ vakken: [vak] }, { vakken: [] }] }],
  });
  await page.goto('#/kast/lade/A-02');
  await animatiesKlaar(page);
  const past = (l: ReturnType<Page['locator']>) => l.evaluate((e) => e.scrollWidth <= e.clientWidth + 1);
  const tegel = page.getByRole('button', { name: `${naam}, nog niet geteld` });
  await expect(tegel).toContainText(naam);
  expect(await past(tegel.locator('.vak-titel'))).toBe(true);
  await tegel.click();
  const kop = page.getByRole('dialog', { name: naam }).getByRole('heading', { name: naam });
  await expect(kop).toBeVisible();
  expect(await past(kop)).toBe(true);
});
