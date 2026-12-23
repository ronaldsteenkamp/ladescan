/**
 * Ladescan voor pc en de telefoon echt aan elkaar gekoppeld (WebRTC tussen twee browsers op deze computer).
 * Het scherm voor de pc komt uit pc/dist; het doorgeefpunt draait hier met dezelfde code als de Worker.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { INVENTARISARTIKELEN, inventarisatieRapport, pharmacomRapport } from '../src/test/fixtures';
import { Kamer, leesKoppelPad, PC_HERKOMST, verwerkKamer } from '../worker/src/koppel';
import { beeld, fotografeerVakEnLadeKlaar, nepCamera, productCsv, WORKER } from './hulp';

const SOORT: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};

test.skip(({ browserName }) => browserName !== 'chromium', 'headless WebKit heeft geen WebRTC');

function doorgeefpunt() {
  const kamers = new Map<string, Kamer>();
  const pakketten: string[] = [];
  const sluitAan = (c: BrowserContext) =>
    c.route(`${WORKER}/**`, async (route) => {
      const req = route.request();
      const p = leesKoppelPad(new URL(req.url()).pathname);
      if (!p) return route.fulfill({ status: 404 });
      if (!kamers.has(p.kamer)) kamers.set(p.kamer, new Kamer(Date.now, 2000));
      if (req.postData()) pakketten.push(req.postData()!);
      const r = await verwerkKamer(kamers.get(p.kamer)!, req.method(), p.rol, req.postData());
      await route
        .fulfill({
          status: r.status,
          body: await r.text(),
          headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain' },
        })
        .catch(() => {}); // pagina intussen gesloten
    });
  return { sluitAan, pakketten };
}

/** De QR-code van de pc voor de (nagebootste) camera van de telefoon houden. */
async function scanQr(pc: Page, telefoon: Page): Promise<void> {
  const src = await pc.getByAltText('QR-code om te koppelen').getAttribute('src');
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1280" height="960">' +
    `<rect width="1280" height="960" fill="#fff"/><image x="280" y="120" width="720" height="720" href="data:image/svg+xml;base64,${Buffer.from(
      decodeURIComponent(src!.slice(src!.indexOf(',') + 1)),
    ).toString('base64')}"/></svg>`;
  await telefoon.goto('#/koppel');
  await telefoon.evaluate(
    (u) => (window as unknown as { __zetCamerabeeld(u: string): Promise<void> }).__zetCamerabeeld(u),
    `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
  );
  await telefoon.getByRole('button', { name: 'QR-code op de pc scannen' }).click();
  await expect(telefoon.getByText('Gekoppeld. Wat je telt')).toBeVisible({ timeout: 30_000 });
  await expect(pc.getByText('Gekoppeld met de telefoon.')).toBeVisible();
}

test('koppelen, live tellen, verbinding kwijt en herstellen zonder dubbele aantallen', async ({ page: telefoon, context, browser }) => {
  const punt = doorgeefpunt();
  const pcContext = await browser.newContext({ locale: 'nl-NL', viewport: { width: 1280, height: 900 } });
  const naarBuiten: string[] = [];
  pcContext.on('request', (r) => {
    if (!r.url().startsWith(`${PC_HERKOMST}/`) && /^(https?|wss?):/.test(r.url())) naarBuiten.push(`${r.method()} ${r.url()}`);
  });
  await pcContext.route(`${PC_HERKOMST}/**`, (route) => {
    const pad = new URL(route.request().url()).pathname;
    const bestand = `pc/dist${pad === '/' ? '/index.html' : pad}`;
    return existsSync(bestand)
      ? route.fulfill({ body: readFileSync(bestand), contentType: SOORT[extname(bestand)] ?? 'application/octet-stream' })
      : route.fulfill({ status: 404 });
  });
  await Promise.all([punt.sluitAan(context), punt.sluitAan(pcContext)]);

  // pc: rapport en assortiment inlezen
  const pc = await pcContext.newPage();
  await pc.goto(`${PC_HERKOMST}/`);
  await pc.getByLabel('Inventarisatie-overzicht kiezen').setInputFiles({
    name: 'LOG123',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(
      inventarisatieRapport(
        INVENTARISARTIKELEN.map((a) => (a.intnr === 'T0001' ? { ...a, verpakking: '30ST', vol: 1, los: 0, opRecept: 30 } : a)),
      ),
      'latin1',
    ),
  });
  await expect(pc.getByText(/7 artikelen op 3 lokaties/)).toBeVisible();
  await pc
    .getByLabel('Assortiment kiezen')
    .setInputFiles({ name: 'assortiment.txt', mimeType: 'text/plain', buffer: Buffer.from(pharmacomRapport(), 'latin1') });
  await expect(pc.getByText(/assortiment: \d+ interne nummers/)).toBeVisible();

  // telefoon: productbestand en een vak scannen, nog zonder koppeling
  await nepCamera(telefoon, beeld('vak1'));
  await telefoon.goto('#/producten');
  await telefoon.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await telefoon.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(telefoon.getByText('Import klaar')).toBeVisible();
  await telefoon.goto('#/scan');
  await telefoon.getByRole('button', { name: 'Zelf kiezen' }).click();
  await telefoon.getByRole('button', { name: 'Beginnen' }).click();
  await fotografeerVakEnLadeKlaar(telefoon);
  await expect(telefoon.locator('.scan-teller')).toContainText('2 doosjes', { timeout: 30_000 });

  // koppelen: de telling staat op de pc, met het verschil
  await pc.getByRole('button', { name: 'Telefoon koppelen' }).click();
  await scanQr(pc, telefoon);
  await expect(pc.getByRole('heading', { name: /2 doosjes/ })).toBeVisible();
  const rij = pc.getByRole('row', { name: /Testamol/ });
  await expect(rij).toContainText('2 verp.');
  await expect(rij).toContainText('gelijk');

  // verbinding weg, opnieuw koppelen: vervangen, niet optellen
  await telefoon.getByRole('button', { name: 'Ontkoppelen' }).click();
  await expect(pc.getByText('De verbinding is weg.')).toBeVisible({ timeout: 30_000 });
  await pc.getByRole('button', { name: 'Telefoon koppelen' }).click();
  await scanQr(pc, telefoon);
  await expect(pc.getByRole('heading', { name: /2 doosjes/ })).toBeVisible();
  await expect(rij).toHaveCount(1);
  await expect(rij).toContainText('2 verp.');

  // er is alleen versleuteld verkeer met het doorgeefpunt geweest
  expect(naarBuiten.length).toBeGreaterThan(0);
  for (const r of naarBuiten)
    expect(r).toMatch(/^(PUT|GET) https:\/\/ladescan\.ladescan-worker\.workers\.dev\/koppel\/[\w-]{22}\/(aanbod|antwoord)$/);
  expect(punt.pakketten).toHaveLength(4);
  for (const p of punt.pakketten) expect(p).toMatch(/^[\w-]{16}\.[\w-]+$/);
  await pcContext.close();
});
