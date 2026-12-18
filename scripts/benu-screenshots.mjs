/* global document, requestAnimationFrame, PointerEvent -- deze stukken draaien in de pagina (page.evaluate) */
/**
 * Screenshots van de ladekast-schermen (BENU-ontwerp) + schermopname van uitschuiven en terugschuiven.
 * Gebruik: start de dev-server (npm run dev -- --port 5186) en draai
 *   node scripts/benu-screenshots.mjs [http://localhost:5186]
 * Uitvoer: docs/screenshots/*.png en docs/screenshots/lade-uit-en-in.webm
 */
import { chromium } from 'playwright';
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const BASIS = process.argv[2] ?? 'http://localhost:5186';
/** --fps: alleen de framerate meten tijdens uitschuiven, terugvegen en terugschuiven */
const ALLEEN_FPS = process.argv.includes('--fps');
const UIT = 'docs/screenshots';
mkdirSync(UIT, { recursive: true });

const TOESTELLEN = [
  { naam: 'se', viewport: { width: 375, height: 667 } },
  { naam: 'groot', viewport: { width: 430, height: 932 } },
];

/** Testdata: Ladekast A (7×4), lade A-14 met indeling en telling, een paar andere laden geteld. */
async function vulTestdata(page, veel = false) {
  await page.evaluate(async (veel) => {
    const kast = await import('/src/lib/kast.ts');
    const c = await import('/src/lib/counting.ts');
    const { getDb } = await import('/src/lib/db.ts');
    const S = await import('/src/lib/settings.ts');
    const k = await kast.maakKast({ rijen: 7, kolommen: 4, nummering: 'rij' });
    const t = await c.nieuweTelling('Telling 18 dec');
    S.setInstellingen({ actieveKastId: k.id, actieveTellingId: t.id });
    const db = await getDb();
    const prod = [
      'OMEPRAZOL SANDOZ CAPSULE MSR 20MG',
      'OMEPRAZOL TEVA CAPSULE MSR 20MG',
      'OMEPRAZOL AUROBINDO CAPSULE MSR 20MG',
      'MELOXICAM AUROBINDO TABLET 15MG',
      'MELOXICAM SANDOZ TABLET 7,5MG',
      'METFORMINE ACCORD TABLET 500MG',
      'METOPROLOLSUCCINAAT TEVA TABLET MGA 47,5MG',
      'MIRTAZAPINE AUROBINDO TABLET 15MG',
      'NAPROXEN CF TABLET 500MG',
      'OLANZAPINE SANDOZ TABLET 5MG',
      'METOCLOPRAMIDE CF TABLET 10MG',
      'METHYLFENIDAAT SANDOZ TABLET 10MG',
      'MOMETASON TEVA NEUSSPRAY 50MCG/DO',
      'MONTELUKAST ACCORD TABLET 10MG',
      'MORFINE SANDOZ TABLET MGA 10MG',
      'MOXONIDINE TEVA TABLET 0,2MG',
      'MYCOFENOLAATMOFETIL ACCORD TABLET 500MG',
      'NADROPARINE AUROBINDO INJVLST 9500IE/ML',
      'NAPROXEN SANDOZ TABLET 250MG',
      'NEBIVOLOL ACCORD TABLET 5MG',
      'NIFEDIPINE TEVA TABLET MGA 30MG',
      'NITROFURANTOINE SANDOZ CAPSULE 100MG',
    ];
    const gtin = (i) => String(8710000000000 + i).padStart(14, '0');
    for (let i = 0; i < prod.length; i++) await db.put('productEdits', { gtin: gtin(i), naam: prod[i], bijgewerkt: Date.now() });
    let n = 0;
    async function vul(nummer, lijst) {
      const v = await c.nieuwVak(t.id, `Lade ${nummer} – vak 1`);
      for (const [i, status, aantal, exp] of lijst)
        await db.put('dozen', {
          id: crypto.randomUUID(),
          tellingId: t.id,
          vakId: v.id,
          soort: 'gs1',
          gtin: gtin(i),
          status,
          aantal,
          expiry: exp ?? '2029-01-31',
          telStatus: 'niet_nodig',
          gescand: Date.now() + n++,
        });
      return v;
    }
    const a14 = veel
      ? prod.map((_, i) => [i, i % 5 === 0 ? 'aangebroken' : 'vol', i % 5 === 0 ? 10 + i : undefined, i === 7 ? '2027-02-28' : undefined])
      : [
          [0, 'vol'],
          [0, 'vol'],
          [0, 'vol'],
          [0, 'aangebroken', 12],
          [1, 'vol'],
          [1, 'vol'],
          [2, 'vol'],
          [3, 'vol'],
          [3, 'aangebroken', 18],
          [4, 'vol', undefined, '2027-02-28'],
          [5, 'vol'],
          [5, 'vol'],
          [6, 'vol'],
          [7, 'vol'],
        ];
    const v14 = await vul('A-14', a14);
    for (const nr of ['A-01', 'A-02', 'A-03', 'A-05', 'A-06', 'A-07', 'A-09'])
      await vul(nr, [
        [8, 'vol'],
        [9, 'vol'],
      ]);
    await vul('A-10', [[9, 'vol', undefined, '2027-01-31']]);
    const laden = await kast.ladenVan(k.id);
    const l14 = laden.find((l) => l.nummer === 'A-14');
    const dz = (await c.dozenInTelling(t.id)).filter((d) => d.vakId === v14.id);
    const namen = new Map(prod.map((p, i) => [gtin(i), { naam: p }]));
    let indeling = kast.voorstelIndeling(dz, (d) => namen.get(d.gtin));
    if (veel) {
      // 8 + 14 vakken
      const alle = [...indeling[0].vakken, ...indeling[1].vakken];
      indeling = [{ vakken: alle.slice(0, 8) }, { vakken: alle.slice(8) }];
    }
    await kast.bewaarLade({ ...l14, kolommen: indeling });
  }, veel);
  await page.reload();
  await page.waitForTimeout(600);
}

async function opname(browser, toestel) {
  const map = join(UIT, '_video');
  rmSync(map, { recursive: true, force: true });
  const ctx = await browser.newContext({
    viewport: toestel.viewport,
    deviceScaleFactor: 2,
    recordVideo: { dir: map, size: toestel.viewport },
  });
  const page = await ctx.newPage();
  await page.goto(`${BASIS}/#/kast`);
  await vulTestdata(page);
  await page.goto(`${BASIS}/#/kast`);
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /^Lade A-14/ }).click();
  await page.waitForTimeout(1800);
  // terugvegen met de vinger
  await page.mouse.move(190, 300);
  await page.mouse.down();
  for (let y = 300; y <= 620; y += 8) {
    await page.mouse.move(190, y);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(1400);
  await page.getByRole('button', { name: /^Lade A-26/ }).click();
  await page.waitForTimeout(1800);
  await page.getByRole('button', { name: 'Lade terugschuiven' }).click();
  await page.waitForTimeout(1500);
  await ctx.close();
  const bestand = readdirSync(map).find((f) => f.endsWith('.webm'));
  if (bestand) renameSync(join(map, bestand), join(UIT, 'lade-uit-en-in.webm'));
  rmSync(map, { recursive: true, force: true });
}

async function meetFps(browser) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${BASIS}/#/kast`);
  await vulTestdata(page);
  await page.goto(`${BASIS}/#/kast`);
  await page.waitForTimeout(1200);
  const meet = (naam, stap) =>
    page.evaluate(
      async ([naam, stap]) => {
        const t = [];
        let aan = true;
        const tel = (x) => {
          t.push(x);
          if (aan) requestAnimationFrame(tel);
        };
        requestAnimationFrame(tel);
        if (stap === 'open') document.querySelector('[aria-label^="Lade A-14"]').click();
        if (stap === 'dicht') document.querySelector('.lade-terug').click();
        if (stap === 'veeg') {
          const sc = document.querySelector('.lade-scene');
          const o = (y) => ({ pointerId: 9, clientX: 180, clientY: y, bubbles: true });
          sc.dispatchEvent(new PointerEvent('pointerdown', o(300)));
          for (let y = 300; y <= 600; y += 6) {
            sc.dispatchEvent(new PointerEvent('pointermove', o(y)));
            await new Promise((r) => requestAnimationFrame(r));
          }
          sc.dispatchEvent(new PointerEvent('pointerup', o(600)));
        }
        await new Promise((r) => setTimeout(r, 1100));
        aan = false;
        const d = t.slice(1).map((x, i) => x - t[i]);
        const gem = d.reduce((a, x) => a + x, 0) / d.length;
        return `${naam}: ${d.length} frames, gemiddeld ${gem.toFixed(1)} ms (${(1000 / gem).toFixed(0)} fps), langste ${Math.max(...d).toFixed(1)} ms, frames > 25 ms: ${d.filter((x) => x > 25).length}`;
      },
      [naam, stap],
    );
  console.log(await meet('uitschuiven', 'open'));
  console.log(await meet('terugvegen', 'veeg'));
  console.log(await meet('opnieuw uit', 'open'));
  console.log(await meet('terugschuiven', 'dicht'));
  await ctx.close();
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PAD || undefined,
});
if (ALLEEN_FPS) {
  await meetFps(browser);
  await browser.close();
  process.exit(0);
}
for (const t of TOESTELLEN) {
  const ctx = await browser.newContext({ viewport: t.viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const foto = async (naam) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(UIT, `${t.naam}-${naam}.png`) });
  };
  await page.goto(`${BASIS}/#/kast`);
  await page.waitForTimeout(800);
  await foto('00-leeg');
  await page.goto(`${BASIS}/#/kast/nieuw`);
  await foto('G0-nieuwe-ladekast');
  await page.getByRole('radio', { name: 'Foto of video' }).click();
  await foto('G0-foto-of-video');
  await vulTestdata(page);
  await page.goto(`${BASIS}/#/kast`);
  await page.waitForTimeout(1000);
  await foto('G1-ladekast');
  // G2: stilstaand moment halverwege het uitschuiven
  await page.getByRole('button', { name: /^Lade A-14/ }).click();
  await page.waitForTimeout(40);
  await page.evaluate(() =>
    document
      .querySelector('.lade-laag')
      .getAnimations({ subtree: true })
      .forEach((a) => (a.pause(), (a.currentTime = 400))),
  );
  await page.screenshot({ path: join(UIT, `${t.naam}-G2-lade-schuift-uit.png`) });
  await page.evaluate(() =>
    document
      .querySelector('.lade-laag')
      .getAnimations({ subtree: true })
      .forEach((a) => (a.currentTime = 950)),
  );
  await foto('G3-lade-bovenaanzicht');
  await page.locator('.vak', { hasText: 'Sandoz' }).filter({ hasText: 'Omeprazol' }).click();
  await page.waitForTimeout(800);
  await foto('doos-detail');
  await page.goto(`${BASIS}/#/kast/lade/A-13`);
  await page.waitForTimeout(600);
  await foto('lade-niet-geteld');
  await page.goto(`${BASIS}/#/kast/klaar/A-14`);
  await page.waitForTimeout(1300);
  await foto('lade-klaar');
  await page.goto(`${BASIS}/#/kast/indeling/A-14`);
  await foto('vakindeling');
  await page.goto(`${BASIS}/#/instellingen`);
  await foto('instellingen');
  await page.goto(`${BASIS}/#/kast/lade/A-14`);
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: /Lade opnieuw scannen/ }).click();
  await page.waitForTimeout(1500);
  await foto('scan');
  await ctx.close();

  // veel vakken: 8 + 14
  const ctx2 = await browser.newContext({ viewport: t.viewport, deviceScaleFactor: 2 });
  const p2 = await ctx2.newPage();
  await p2.goto(`${BASIS}/#/kast`);
  await vulTestdata(p2, true);
  await p2.goto(`${BASIS}/#/kast/lade/A-14`);
  await p2.waitForTimeout(900);
  await p2.screenshot({ path: join(UIT, `${t.naam}-G3-veel-vakken.png`) });
  await ctx2.close();
}
await opname(browser, TOESTELLEN[0]);
await browser.close();
console.log(`Klaar: ${UIT}`);
