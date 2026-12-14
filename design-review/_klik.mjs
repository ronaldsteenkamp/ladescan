// node design-review/_klik.mjs <naam> <selector>... : start op #/scan, klikt de selectors na elkaar, maakt een screenshot (BREEDTE, VOL=1 voor hele pagina)
import { chromium } from 'playwright';
import { maakCamerabeeld, vul, NEPCAMERA } from './_basis.mjs';
const [naam, ...kliks] = process.argv.slice(2);
await maakCamerabeeld();
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PAD });
const ctx = await b.newContext({ viewport: { width: Number(process.env.BREEDTE ?? 390), height: 844 }, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
const page = await ctx.newPage();
const fouten = [];
page.on('pageerror', (e) => fouten.push(e.message));
page.on('console', (m) => m.type() === 'error' && fouten.push(m.text()));
await page.goto('http://localhost:5184/#/instellingen'); await page.waitForSelector('.tabbalk');
await vul(page); await page.addInitScript(NEPCAMERA); await page.reload(); await page.waitForSelector('.tabbalk');
await page.waitForTimeout(Number(process.env.WACHT ?? 1500));
for (const k of kliks) { if (/^\d+$/.test(k)) await page.waitForTimeout(Number(k)); else { await page.click(k); await page.waitForTimeout(500); } }
await page.screenshot({ path: `design-review/_${naam}.png`, fullPage: !!process.env.VOL });
console.log('fouten:', fouten);
await b.close();
