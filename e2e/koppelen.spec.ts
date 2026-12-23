/**
 * Ladescan voor pc en de telefoon aan elkaar gekoppeld via het doorgeefpunt.
 * Het scherm voor de pc komt uit pc/dist; het doorgeefpunt draait hier met dezelfde code als de Worker.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { INVENTARISARTIKELEN, inventarisatieRapport, pharmacomRapport } from '../src/test/fixtures';
import { Kamer, leesKoppelPad, PC_HERKOMST, verwerkKamer, type Opslag } from '../worker/src/koppel';
import { beeld, fotografeerVakEnLadeKlaar, nepCamera, productCsv, WORKER, zetCamerabeeld } from './hulp';

const SOORT: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};

/** Het doorgeefpunt met de code van de Worker en opslag in het geheugen. `weg` = geen internet. */
function doorgeefpunt() {
  const kamers = new Map<string, Kamer>();
  const punt = { weg: false, verkeer: [] as string[], sluitAan: (_c: BrowserContext): Promise<unknown> => Promise.resolve() };
  const opslag = (): Opslag => {
    const m = new Map<string, unknown>();
    return {
      get: async <T>(k: string) => m.get(k) as T | undefined,
      put: async (w) => Object.entries(w).forEach(([k, v]) => m.set(k, v)),
      deleteAll: async () => m.clear(),
      setAlarm: async () => {},
    };
  };
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-None-Match',
    'Access-Control-Allow-Methods': 'GET, PUT, DELETE',
    'Access-Control-Expose-Headers': 'ETag',
  };
  punt.sluitAan = (c) =>
    c.route(`${WORKER}/**`, async (route) => {
      const req = route.request();
      if (punt.weg) return route.abort('internetdisconnected');
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const p = leesKoppelPad(new URL(req.url()).pathname);
      if (!p) return route.fulfill({ status: 404, headers: cors });
      const body = req.postData() ?? '';
      punt.verkeer.push(`${req.method()} ${req.url()} ${JSON.stringify(req.headers())} ${body}`);
      if (body) expect(body).toMatch(/^[\w-]{16}\.[\w-]+$/);
      if (!kamers.has(p.kamer)) kamers.set(p.kamer, new Kamer(opslag(), Date.now, 1500));
      const r = await verwerkKamer(kamers.get(p.kamer)!, req.method(), p.onderdeel, new Headers(req.headers()), body);
      await (
        punt.weg
          ? route.abort('internetdisconnected')
          : route.fulfill({ status: r.status, body: await r.text(), headers: { ...cors, ...Object.fromEntries(r.headers) } })
      ).catch(() => {}); // pagina intussen gesloten
    });
  return punt;
}

/** De QR-code van de pc voor de (nagebootste) camera van de telefoon houden. */
async function scanQr(pc: Page, telefoon: Page): Promise<string> {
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
  return telefoon.evaluate(() => (JSON.parse(localStorage.getItem('ladescan.koppeling')!) as { code: { sleutel: string } }).code.sleutel);
}

test('koppelen via internet, live tellen, storing, opnieuw openen en telbestand', async ({ page: telefoon, context, browser }) => {
  const punt = doorgeefpunt();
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
  const sleutel = await scanQr(pc, telefoon);
  const kop = (n: number) => pc.getByRole('heading', { name: new RegExp(`· ${n} doosjes`) });
  await expect(kop(2)).toBeVisible();
  const rij = pc.getByRole('row', { name: /Testamol/ });
  await expect(rij).toContainText('2 verp.');
  await expect(rij).toContainText('gelijk');

  // geen internet: de telefoon telt door, daarna komt alles vanzelf en zonder dubbele aantallen
  punt.weg = true;
  await expect(pc.getByText('Even geen verbinding met internet.')).toBeVisible({ timeout: 30_000 });
  await telefoon.goto('#/scan');
  await telefoon.locator('.scan-vak').click();
  await telefoon.getByRole('button', { name: 'Beginnen' }).click();
  // pas verder als de app echt in het nieuwe vak staat
  await expect(telefoon.locator('.scan-vak-naam')).toHaveText(/vak 2$/);
  await zetCamerabeeld(telefoon, 'vak2', 'foto');
  await fotografeerVakEnLadeKlaar(telefoon);
  await telefoon.goto('#/koppel');
  await expect(telefoon.getByText('Even geen verbinding.')).toBeVisible({ timeout: 30_000 });
  await expect(kop(2)).toBeVisible();
  punt.weg = false;
  await expect(kop(3)).toBeVisible({ timeout: 30_000 });
  await expect(rij).toHaveCount(1);
  await expect(rij).toContainText('2 verp.');

  // beide opnieuw openen: de koppeling en de telling zijn er nog
  await Promise.all([telefoon.reload(), pc.reload()]);
  await expect(telefoon.getByText('Gekoppeld. Wat je telt')).toBeVisible({ timeout: 30_000 });
  await expect(kop(3)).toBeVisible({ timeout: 30_000 });

  // telbestand
  const [d] = await Promise.all([telefoon.waitForEvent('download'), telefoon.getByRole('button', { name: 'Telbestand opslaan' }).click()]);
  const inhoud = readFileSync(await d.path());

  // ontkoppelen op de telefoon stopt ook de pc
  await telefoon.getByRole('button', { name: 'Ontkoppelen' }).click();
  await expect(pc.getByText('De koppeling is gestopt.')).toBeVisible({ timeout: 30_000 });
  await pc.reload();
  await expect(kop(3)).toHaveCount(0);
  const bestand = pc.getByLabel('Telbestand kiezen');
  await bestand.setInputFiles({ name: 'fout.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(pc.getByText('Dit is geen telbestand van Ladescan.')).toBeVisible();
  await bestand.setInputFiles({ name: d.suggestedFilename(), mimeType: 'application/json', buffer: inhoud });
  await expect(kop(3)).toBeVisible();

  // de pc stuurt zelf niets over de telling of de voorraad: alleen lege verzoeken aan het doorgeefpunt
  expect(naarBuiten.length).toBeGreaterThan(0);
  for (const r of naarBuiten)
    expect(r).toMatch(/^(PUT|GET|DELETE|OPTIONS) https:\/\/ladescan\.ladescan-worker\.workers\.dev\/koppel\/[\w-]{22}(\/stand)? $/);
  // en wat de telefoon stuurt, is niet te lezen; de sleutel komt nergens voor
  expect(sleutel).toHaveLength(43);
  for (const v of punt.verkeer) for (const geheim of [sleutel, 'Testamol', '90000011']) expect(v).not.toContain(geheim);
  await pcContext.close();
});
