// Controle: raakt een tik 20 px naast het zichtbare element nog dat element? (pseudo-tapvlakken)
import { chromium } from 'playwright';
import { vul } from './_basis.mjs';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PAD });
const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] })).newPage();
await page.goto('http://localhost:5184/#/instellingen'); await page.waitForSelector('.tabbalk'); await vul(page);
await page.goto('http://localhost:5184/#/overzicht'); await page.reload(); await page.waitForTimeout(1200);
const r = await page.evaluate(() => {
  const test = (sel) => { const e = document.querySelector(sel); const q = e.getBoundingClientRect(); const y = q.top + q.height / 2;
    const boven = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2 - 23); return `${sel}: ${Math.round(q.height)} hoog, 23px boven midden raakt ${boven === e || e.contains(boven) ? 'JA' : 'nee (' + boven?.className + ')'}`; };
  return ['.prod-vink', '.prod-codes .kopieer', '.prod-naam', '.kop-link'].map(test);
});
console.log(r.join('\n'));
await page.click('.prod-codes .kopieer'); await page.waitForTimeout(200);
await page.screenshot({ path: 'design-review/_toast.png' });
await page.goto('http://localhost:5184/#/instellingen'); await page.waitForTimeout(800);
console.log(await page.evaluate(() => { const e = document.querySelector('.schakelaar'); const q = e.getBoundingClientRect(); const t = document.elementFromPoint(q.left - 2, q.top - 6); return 'schakelaar-vlak raakt: ' + (t?.className); }));
await b.close();
