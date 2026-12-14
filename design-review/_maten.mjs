// Meet tapdoelen < 48 px per scherm. Gebruik: CHROMIUM_PAD=... node design-review/_maten.mjs
import { chromium } from 'playwright';
import { vul, NEPCAMERA } from './_basis.mjs';

const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PAD });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.goto('http://localhost:5184/#/instellingen'); await page.waitForSelector('.tabbalk');
await vul(page); await page.addInitScript(NEPCAMERA); await page.reload(); await page.waitForSelector('.tabbalk');
for (const h of ['#/scan', '#/overzicht', '#/controleren', '#/instellingen']) {
  await page.goto('http://localhost:5184/' + h); await page.waitForTimeout(1500);
  if (h === '#/overzicht') await page.click('.prod-naam >> text=Ferrofumaraat', { timeout: 5000 }).catch(() => {});
  if (h === '#/scan') await page.click('.paneel-greep', { timeout: 5000 }).catch(() => {});
  const r = await page.evaluate(() => [...document.querySelectorAll('button, a, input, select')]
    .map((e) => { const q = e.getBoundingClientRect(); return { c: String(e.className || e.tagName).split(' ')[0], w: Math.round(q.width), h: Math.round(q.height), t: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 28) }; })
    .filter((x) => x.w > 0 && getComputedStyle(x.el ?? document.body).display !== 'none' && (x.w < 48 || x.h < 48)));
  const uniek = new Map(); for (const x of r) uniek.set(x.c + x.w + x.h, x);
  console.log(h + '\n  ' + [...uniek.values()].map((x) => `${x.c} ${x.w}x${x.h} "${x.t}"`).join('\n  '));
}
await b.close();
