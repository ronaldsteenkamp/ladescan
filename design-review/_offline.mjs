// Offline-controle op de productiebuild: statische server in dit script, service worker aan, dan offline herladen en scannen.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { NEPCAMERA } from './_basis.mjs';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const srv = createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.startsWith('/testbeelden/')) p = '..' + p; else p = p.replace(/^\/ladescan\/?/, '/') ;
  if (p.endsWith('/')) p += 'index.html';
  try { const f = await readFile(join(p.startsWith('..') ? '.' : 'dist', p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(f); }
  catch { res.writeHead(404); res.end(); }
}).listen(5199);
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PAD });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const fouten = []; page.on('pageerror', (e) => fouten.push(e.message)); page.on('console', (m) => m.type() === 'error' && fouten.push(m.text()));
// camerabeeld als data-URL, zodat de nepcamera ook offline een beeld heeft
const svg = (await readFile('testbeelden/scan-vak.svg')).toString('base64');
await ctx.addInitScript(NEPCAMERA.replace("'/testbeelden/scan-vak.svg'", `'data:image/svg+xml;base64,${svg}'`));
await page.goto('http://localhost:5199/ladescan/#/scan');
await page.evaluate(async () => { await navigator.serviceWorker.ready; });
await page.reload(); await page.waitForTimeout(2000);
const voor = await page.evaluate(() => !!navigator.serviceWorker.controller);
await ctx.setOffline(true);
await page.reload(); await page.waitForSelector('.tabbalk', { timeout: 10000 });
await page.click('form.nieuw-vak button[type=submit]', { timeout: 5000 }).catch(() => {});
await page.waitForTimeout(5000);
await page.keyboard.press('Escape');
const n = await page.locator('.teller-hoofd strong').textContent();
await page.screenshot({ path: 'design-review/na/22-offline-scannen-390.png' });
await page.goto('http://localhost:5199/ladescan/#/overzicht'); await page.waitForTimeout(800);
const prod = await page.locator('.prod').count();
console.log({ swActief: voor, doosjesOffline: n, productregels: prod, fouten: fouten.filter((f) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(f)) });
await b.close(); srv.close();
