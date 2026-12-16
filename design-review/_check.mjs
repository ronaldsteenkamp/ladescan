// Snelle controle tijdens het bouwen: node design-review/_check.mjs <naam> <hash> [wachtMs] [klik-selector]
import { chromium } from 'playwright';
import { maakCamerabeeld, vul, NEPCAMERA } from './_basis.mjs';
const [naam = 'check', hash = '#/scan', wacht = '2500', klik] = process.argv.slice(2);
await maakCamerabeeld();
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PAD });
const ctx = await b.newContext({ viewport: { width: Number(process.env.BREEDTE ?? 390), height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
const page = await ctx.newPage();
const fouten = [];
page.on('pageerror', (e) => fouten.push(e.message));
page.on('console', (m) => m.type() === 'error' && fouten.push(m.text()));
await page.goto('http://localhost:5184/#/instellingen'); await page.waitForSelector('.tabbalk');
await vul(page); await page.addInitScript(NEPCAMERA); await page.reload(); await page.waitForSelector('.tabbalk');
await page.goto('http://localhost:5184/' + hash); await page.waitForTimeout(Number(wacht));
if (klik) { await page.click(klik); await page.waitForTimeout(400); }
await page.screenshot({ path: `design-review/_${naam}.png` });
console.log('fouten:', fouten);
await b.close();
