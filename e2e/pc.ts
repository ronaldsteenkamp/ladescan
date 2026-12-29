/** Het gebouwde scherm van Ladescan voor pc (pc/dist) in een gewone browser, op hetzelfde adres als in het programma. */
import type { Browser, BrowserContext } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { PC_HERKOMST } from '../worker/src/koppel';

const SOORT: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
};

/** `naarBuiten`: elk verzoek dat niet naar het eigen scherm gaat. */
export async function openPcContext(browser: Browser): Promise<{ pcContext: BrowserContext; naarBuiten: string[] }> {
  const pcContext = await browser.newContext({ locale: 'nl-NL', viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const naarBuiten: string[] = [];
  pcContext.on('request', (r) => {
    if (!r.url().startsWith(`${PC_HERKOMST}/`) && /^(https?|wss?):/.test(r.url()))
      naarBuiten.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`);
  });
  await pcContext.route(`${PC_HERKOMST}/**`, (route) => {
    const pad = new URL(route.request().url()).pathname;
    const bestand = `pc/dist${pad === '/' ? '/index.html' : pad}`;
    return existsSync(bestand)
      ? route.fulfill({ body: readFileSync(bestand), contentType: SOORT[extname(bestand)] ?? 'application/octet-stream' })
      : route.fulfill({ status: 404 });
  });
  return { pcContext, naarBuiten };
}
