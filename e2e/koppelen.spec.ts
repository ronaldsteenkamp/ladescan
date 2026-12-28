/**
 * Ladescan voor pc en de telefoon aan elkaar gekoppeld via het doorgeefpunt.
 * Het scherm voor de pc komt uit pc/dist; het doorgeefpunt draait hier met dezelfde code als de Worker.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { INVENTARISARTIKELEN, inventarisatieRapport } from '../src/test/fixtures';
import { Kamer, leesKoppelPad, PC_HERKOMST, verwerkKamer, type Opslag } from '../worker/src/koppel';
import { openPcContext } from './pc';
import { beeld, filmKolom, nepCamera, nieuweKast, productCsv, WORKER, zetInDb, zetTelling } from './hulp';

const TEAMTOKEN = 'verzonnen-teamtoken';
/** Het gedeelde assortiment (verzonnen), zoals de Worker het teruggeeft. */
const TEAMLIJST = {
  ok: true,
  versie: 'v1',
  pharmacom: {
    soort: 'assortiment',
    bestand: 'lijst.txt',
    geplaatst: 1,
    artikelen: [{ zi: '90000011', naam: 'TESTAMOL TABLET 500MG', intnr: 'T0001' }],
  },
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
      if (new URL(req.url()).pathname === '/assortiment')
        return req.headers().authorization === `Bearer ${TEAMTOKEN}`
          ? route.fulfill({ status: 200, json: TEAMLIJST, headers: { ...cors, ETag: '"v1"' } })
          : route.fulfill({ status: 401, json: { ok: false, fout: 'Wachtwoord klopt niet', code: 'token' }, headers: cors });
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
  const { pcContext, naarBuiten } = await openPcContext(browser);
  await Promise.all([punt.sluitAan(context), punt.sluitAan(pcContext)]);

  // pc: rapport inlezen; een assortiment kies je niet, dat komt met de telefoon mee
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
  await expect(pc.getByText('komt vanzelf mee zodra je de telefoon koppelt')).toBeVisible();

  // telefoon: productbestand en een telling met twee doosjes, nog zonder koppeling
  await nepCamera(telefoon, beeld('vak1'));
  await telefoon.goto('#/producten');
  await telefoon.getByLabel('CSV kiezen').setInputFiles({ name: 'producten.csv', mimeType: 'text/csv', buffer: productCsv() });
  await telefoon.getByRole('button', { name: 'Producten importeren' }).click();
  await expect(telefoon.getByText('Import klaar')).toBeVisible();
  await nieuweKast(telefoon);
  const onbekend = { status: 'onbekend' };
  await zetTelling(telefoon, { 'Lade A-01 – vak 1': [onbekend, onbekend] });

  // koppelen: de telling staat op de pc, met het verschil
  await pc.getByRole('button', { name: 'Telefoon koppelen' }).click();
  const sleutel = await scanQr(pc, telefoon);
  const kop = (n: number) => pc.getByRole('heading', { name: new RegExp(`· ${n} doosjes`) });
  await expect(kop(2)).toBeVisible();
  // er is nog niet beoordeeld of de doosjes vol zijn: dan altijd handmatig bekijken
  await pc.getByRole('tab', { name: /Handmatig bekijken/ }).click();
  const rij = pc.getByRole('row', { name: /Testamol/ });
  await expect(rij).toContainText('2 verp.');
  await expect(rij).toContainText('gelijk');

  // geen internet: de telefoon telt door, daarna komt alles vanzelf en zonder dubbele aantallen
  punt.weg = true;
  await expect(pc.getByText('Even geen verbinding met internet.')).toBeVisible({ timeout: 30_000 });
  await filmKolom(telefoon, 'A-02', 0, 'vak2', 1);
  await telefoon.goto('#/koppel');
  await expect(telefoon.getByText('Even geen verbinding.')).toBeVisible({ timeout: 30_000 });
  await expect(kop(2)).toBeVisible();
  punt.weg = false;
  await expect(kop(3)).toBeVisible({ timeout: 30_000 });
  await expect(rij).toHaveCount(1);
  await expect(rij).toContainText('2 verp.');

  // beide opnieuw openen: de koppeling en de telling zijn er nog
  // de telefoon heeft nu ook het toegangstoken: de pc haalt daarmee zelf het gedeelde assortiment op
  await telefoon.evaluate((token) => {
    const k = 'ladescan.instellingen';
    localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), token }));
  }, TEAMTOKEN);
  await Promise.all([telefoon.reload(), pc.reload()]);
  await expect(telefoon.getByText('Gekoppeld. Wat je telt')).toBeVisible({ timeout: 30_000 });
  await expect(kop(3)).toBeVisible({ timeout: 30_000 });

  await expect(pc.getByText(/Assortiment: 1 interne nummers · gedeelde lijst van/)).toBeVisible({ timeout: 30_000 });

  // telbestand
  const [d] = await Promise.all([telefoon.waitForEvent('download'), telefoon.getByRole('button', { name: 'Telbestand opslaan' }).click()]);
  const inhoud = readFileSync(await d.path());
  expect(inhoud.toString()).not.toContain(TEAMTOKEN);

  // ontkoppelen op de telefoon stopt ook de pc
  await telefoon.getByRole('button', { name: 'Ontkoppelen' }).click();
  await expect(pc.getByText('De koppeling is gestopt.')).toBeVisible({ timeout: 30_000 });
  await pc.reload();
  await expect(kop(3)).toBeVisible(); // bewaard op de pc
  await expect(pc.getByRole('button', { name: 'Telefoon koppelen' })).toBeVisible();
  const bestand = pc.getByLabel('Telbestand kiezen');
  await bestand.setInputFiles({ name: 'fout.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(pc.getByText('Dit is geen telbestand van Ladescan.')).toBeVisible();
  await bestand.setInputFiles({ name: d.suggestedFilename(), mimeType: 'application/json', buffer: inhoud });
  await expect(kop(3)).toBeVisible();
  // nog een keer hetzelfde bestand verandert niets
  await bestand.setInputFiles({ name: d.suggestedFilename(), mimeType: 'application/json', buffer: inhoud });
  await expect(pc.getByText('Er is niets veranderd.')).toBeVisible();

  // de pc stuurt zelf niets over de telling of de voorraad: alleen lege verzoeken aan het doorgeefpunt
  expect(naarBuiten.length).toBeGreaterThan(0);
  for (const r of naarBuiten)
    expect(r).toMatch(
      /^(PUT|GET|DELETE|OPTIONS) https:\/\/ladescan\.ladescan-worker\.workers\.dev\/(koppel\/[\w-]{22}(\/stand)?|assortiment) $/,
    );
  // en wat de telefoon stuurt, is niet te lezen; de sleutel komt nergens voor
  expect(sleutel).toHaveLength(43);
  for (const v of punt.verkeer) for (const geheim of [sleutel, 'Testamol', '90000011', TEAMTOKEN]) expect(v).not.toContain(geheim);
  await pcContext.close();
});

test('een andere telefoon koppelen: de vorige gaat er pas af als de nieuwe er is', async ({ page: eerste, context, browser }) => {
  const punt = doorgeefpunt();
  const { pcContext } = await openPcContext(browser);
  const tweedeContext = await browser.newContext({ baseURL: new URL(test.info().project.use.baseURL!).href, locale: 'nl-NL' });
  await Promise.all([context, pcContext, tweedeContext].map((c) => punt.sluitAan(c)));
  const pc = await pcContext.newPage();
  await pc.goto(`${PC_HERKOMST}/`);
  await nepCamera(eerste, beeld('vak1'));
  // er loopt nog geen telling, maar er is wel een gewenste voorraad: die gaat toch mee
  await eerste.goto('#/kast');
  await eerste.waitForSelector('.app');
  const wens = { id: 'w1', zi: '90000011', minimum: 2, wijze: 'A', hoeveelheid: 5, gemaakt: 1, gewijzigd: 1 };
  await zetInDb(eerste, { wensen: [wens] });
  await pc.getByRole('button', { name: 'Telefoon koppelen' }).click();
  await scanQr(pc, eerste);
  const opPc = () =>
    pc.evaluate(
      () =>
        new Promise<unknown[]>((ok) => {
          const v = indexedDB.open('ladescan-pc');
          v.onsuccess = () => {
            const r = v.result.transaction('wensen').objectStore('wensen').getAll();
            r.onsuccess = () => (v.result.close(), ok(r.result));
          };
        }),
    );
  await expect.poll(opPc).toEqual([{ id: 'w1', wens }]);

  // nieuwe code: de eerste telefoon blijft gekoppeld, ook als de pc intussen opnieuw opent
  await pc.getByRole('button', { name: 'Andere telefoon koppelen' }).click();
  await expect(pc.getByAltText('QR-code om te koppelen')).toBeVisible();
  await expect(pc.getByText('Gekoppeld met de telefoon.')).toBeVisible();
  await pc.reload();
  await expect(pc.getByText('Gekoppeld met de telefoon.')).toBeVisible({ timeout: 30_000 });

  await pc.getByRole('button', { name: 'Andere telefoon koppelen' }).click();
  const tweede = await tweedeContext.newPage();
  await nepCamera(tweede, beeld('vak1'));
  await scanQr(pc, tweede);
  await expect(pc.getByAltText('QR-code om te koppelen')).toHaveCount(0);
  await expect(pc.getByText('Gekoppeld met de telefoon.')).toBeVisible();

  // de eerste merkt het zodra hij weer iets stuurt
  await eerste.reload();
  await expect(eerste.getByText('De koppeling met de pc is gestopt.')).toBeVisible({ timeout: 30_000 });
  await tweede.reload();
  await expect(tweede.getByText('Gekoppeld. Wat je telt')).toBeVisible({ timeout: 30_000 });
  await Promise.all([tweedeContext.close(), pcContext.close()]);
});
