/* global document, window, requestAnimationFrame, Image -- deze stukken draaien in de pagina */
/**
 * De lade-animatie beeld voor beeld: pauzeert de animaties, zet currentTime op vaste momenten en maakt per moment een
 * screenshot. Openen en sluiten komen elk op één overzichtsplaat.
 *
 * Gebruik: start de dev-server (npm run dev -- --port 5186) en draai
 *   node scripts/lade-beelden.mjs [--lade A-01,A-14,A-28] [--variant NU|A|B] [--maat 390x844] [--stap 50] [--uit .tmp/lade]
 *                                 [--veel] [--foto] [--scroll 200] [--basis http://localhost:5186]
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { vulTestdata, zetFoto } from './lade-testdata.mjs';

const optie = (naam, terugval) => {
  const i = process.argv.indexOf(`--${naam}`);
  return i < 0 ? terugval : process.argv[i + 1];
};
const BASIS = optie('basis', 'http://localhost:5186');
const LADES = optie('lade', 'A-14').split(',');
const VARIANT = optie('variant', '');
const [BREED, HOOG] = optie('maat', '390x844').split('x').map(Number);
const STAP = Number(optie('stap', 50));
const UIT = optie('uit', '.tmp/lade');
const SCROLL = Number(optie('scroll', 0));
const VEEL = process.argv.includes('--veel');
const FOTO = process.argv.includes('--foto');
const PAGINA = VARIANT ? `${BASIS}/lade-test.html?kaal&variant=${VARIANT}` : `${BASIS}/`;
mkdirSync(UIT, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PAD || undefined });
async function maakPlaten(LADE) {
  const ctx = await browser.newContext({ viewport: { width: BREED, height: HOOG }, deviceScaleFactor: 2, hasTouch: true });
  await ctx.addInitScript(() => {
    localStorage.setItem(
      'ladescan.instellingen',
      JSON.stringify({ welkomKlaar: true, ...JSON.parse(localStorage.getItem('ladescan.instellingen') ?? '{}') }),
    );
    // de lade ruimt zichzelf op een timer op; tijdens het stilzetten mag dat niet
    const echt = window.setTimeout.bind(window);
    window.setTimeout = (f, ms, ...a) => echt(() => (window.__stil && ms > 90 ? undefined : f(...a)), ms);
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('FOUT in de pagina:', e.message));
  await page.goto(`${PAGINA}#/kast`);
  await page.waitForTimeout(500);
  await vulTestdata(page, VEEL);
  if (FOTO) {
    await page.evaluate(zetFoto);
  }
  await page.goto(`${PAGINA}#/kast`);
  await page.reload();
  await page.waitForTimeout(1300);
  if (SCROLL) await page.evaluate((y) => window.scrollTo(0, y), SCROLL);

  /** Start een beweging, zet hem stil en maak van elk moment een beeld. */
  async function reeks(naam, start) {
    await page.evaluate(() => (window.__stil = true));
    const duur = await page.evaluate(async (start) => {
      document.querySelector(start).click();
      for (let i = 0; i < 20 && !document.querySelector('.lade-laag')?.getAnimations({ subtree: true }).length; i++)
        await new Promise((r) => requestAnimationFrame(r));
      const anims = document
        .querySelector('.lade-laag')
        .getAnimations({ subtree: true })
        .filter((a) => a.constructor.name !== 'CSSAnimation');
      anims.forEach((a) => a.pause());
      window.__anims = anims;
      // de hoofdbeweging zit op de lade zelf; de getallen per vak lopen langer door
      return anims.find((a) => a.effect.target.matches('.lade-obj')).effect.getComputedTiming().duration;
    }, start);
    const beelden = [];
    for (let t = 0; ; t = Math.min(duur, t + STAP)) {
      await page.evaluate(async (t) => {
        window.__anims.forEach((a) => (a.currentTime = t));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, t);
      beelden.push({ t, png: (await page.screenshot()).toString('base64') });
      if (t >= duur) break;
    }
    await page.evaluate(() => {
      window.__stil = false;
      window.__anims.forEach((a) => a.play());
    });
    await page.waitForTimeout(1500);

    const kolommen = Math.min(7, beelden.length);
    const plaat = await ctx.newPage();
    await plaat.setViewportSize({ width: kolommen * 250 + 20, height: 400 });
    await plaat.setContent(
      `<body style="margin:10px;background:#333;color:#fff;font:14px sans-serif"><h3 style="margin:4px">${naam} · ${VARIANT || 'app'} · lade ${LADE} · ${BREED}×${HOOG} · ${Math.round(duur)} ms</h3>` +
        `<div style="display:grid;grid-template-columns:repeat(${kolommen},240px);gap:10px">` +
        beelden
          .map(
            (b) =>
              `<figure style="margin:0"><img style="width:240px;display:block" src="data:image/png;base64,${b.png}"><figcaption>${Math.round(b.t)} ms</figcaption></figure>`,
          )
          .join('') +
        '</div></body>',
    );
    await plaat.evaluate(() => Promise.all([...document.images].map((i) => i.decode?.() ?? new Image())));
    const pad = join(
      UIT,
      `${[VARIANT || 'app', LADE, `${BREED}x${HOOG}`, FOTO && 'foto', VEEL && 'veel', SCROLL && 'scroll', naam].filter(Boolean).join('-')}.png`,
    );
    await plaat.screenshot({ path: pad, fullPage: true });
    await plaat.close();
    console.log(`${pad} (${Math.round(duur)} ms)`);
  }

  const id = await page.evaluate((nr) => document.querySelector(`[aria-label^="Lade ${nr}"]`).dataset.lade, LADE);
  await reeks('openen', `[data-lade="${id}"]`);
  await reeks('sluiten', '.lade-terug');
  await ctx.close();
}

await Promise.all(LADES.map(maakPlaten));
await browser.close();
