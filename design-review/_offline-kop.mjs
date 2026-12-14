// scanscherm offline (zonder service worker): toont het offline-label in de kop
import { chromium } from 'playwright';
import { maakCamerabeeld, vul, NEPCAMERA } from './_basis.mjs';
await maakCamerabeeld();
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PAD });
const ctx = await b.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.goto('http://localhost:5184/#/instellingen'); await page.waitForSelector('.tabbalk');
await vul(page); await page.addInitScript(NEPCAMERA); await page.reload(); await page.waitForSelector('.tabbalk');
await page.goto('http://localhost:5184/#/scan'); await page.waitForTimeout(2500);
await ctx.setOffline(true); await page.waitForTimeout(800);
await page.screenshot({ path: 'design-review/_offline-kop.png' });
await b.close();
