// Screenshots van alle schermen op 390×844, licht en donker, met voorbeelddata.
// Gebruik: start de dev-server (npm run dev) en draai `node scripts/screenshots.mjs [http://localhost:5184]`.
// Uitvoer: ontwerp/screenshots/<scherm>-<licht|donker>.png
import { chromium } from 'playwright';
import { writeBarcode } from 'zxing-wasm/writer';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASIS = process.argv[2] ?? 'http://localhost:5184';
const UIT = 'ontwerp/screenshots';
mkdirSync(UIT, { recursive: true });

// ---- GTIN's met geldig controlecijfer -------------------------------------------
function gtin14(body13) {
  const d = body13.split('').map(Number);
  const som = d.reduce((s, x, i) => s + x * (i % 2 === 0 ? 3 : 1), 0);
  return body13 + ((10 - (som % 10)) % 10);
}
const P = {
  ferro: { gtin: gtin14('0871463207153'), naam: 'Ferrofumaraat Auro 200 mg', zi: '15800563', rvg: '119240', verpakking: 90 },
  fleca: { gtin: gtin14('0871247530981'), naam: 'Flecaïnide Sandoz 50 mg', zi: '14868458', rvg: '109830', verpakking: 60 },
  fexo: { gtin: gtin14('0871221805422'), naam: 'Fexofenadine Teva 180 mg', zi: '15519082', rvg: '33316', verpakking: 30 },
  euthy: { gtin: gtin14('0400965602137'), naam: 'Euthyrox 100 µg', zi: '14588951', rvg: '19940', verpakking: 100 },
  meto: { gtin: gtin14('0871247530264'), naam: 'Metoprolol succinaat Sandoz retard 50 mg', zi: '14398915', rvg: '30456', verpakking: 90 },
  omep: { gtin: gtin14('0871221800318'), naam: 'Omeprazol Teva 20 mg', zi: '13940682', rvg: '20354', verpakking: 28 },
};
const code = (p, sn, lot, exp) => `(01)${p.gtin}(21)${sn}(10)${lot}(17)${exp}`;

// ---- Camerabeeld: bovenaanzicht van een vak met doosjes (staand, klep met code naar boven) ----
async function maakCamerabeeld() {
  const dozen = [
    { p: P.ferro, sn: 'FR7G2K91', lot: '3801417', exp: '310600' },
    { p: P.ferro, sn: 'FR8HD3X0', lot: '3801417', exp: '310600' },
    { p: P.fleca, sn: 'FL55N2Q8', lot: 'L2401', exp: '261100' },
    { p: P.ferro, sn: 'FR5RT8N4', lot: '3801417', exp: '310600' },
    { p: P.fexo, sn: 'FX0K3M71', lot: 'T23A08', exp: '270200' },
    { p: P.ferro, sn: 'FR2LQ6W3', lot: '3801422', exp: '310700' },
    { p: null },
    { p: P.ferro, sn: 'FR9VB1C5', lot: '3801422', exp: '310700' },
  ];
  const delen = [];
  for (const [i, d] of dozen.entries()) {
    const kol = i % 2,
      rij = Math.floor(i / 2);
    const x = 70 + kol * 490 + (rij % 2) * 18,
      y = 120 + rij * 430;
    const hoek = [-3, 2, 1, -2, 3, -1, -2, 2][i];
    let inhoud;
    if (d.p) {
      const r = await writeBarcode(code(d.p, d.sn, d.lot, d.exp), { format: 'DataMatrix', scale: 8, options: 'gs1,forceSquare' });
      if (r.error) throw new Error(r.error);
      const svg = r.svg
        .replace(/<\?xml[^>]*>/, '')
        .replace(/<!DOCTYPE[^>]*>/, '')
        .replace(/<svg width="(\d+)" height="(\d+)"/, (_, a, b) => `<svg x="40" y="70" width="190" height="190" viewBox="0 0 ${a} ${b}"`);
      inhoud =
        `${svg}<text x="260" y="110" font-size="30" font-family="Arial" font-weight="bold" fill="#222">${d.p.naam.split(' ')[0]}</text>` +
        `<text x="260" y="150" font-size="24" font-family="Arial" fill="#444">${d.p.naam.split(' ').slice(1).join(' ')}</text>` +
        `<text x="260" y="230" font-size="20" font-family="Arial" fill="#555">EXP ${d.exp.slice(2, 4)}/20${d.exp.slice(0, 2)}</text>` +
        `<text x="260" y="256" font-size="20" font-family="Arial" fill="#555">LOT ${d.lot}</text>`;
    } else {
      // doosje dat verkeerd om ligt: geen code zichtbaar
      inhoud =
        `<text x="40" y="120" font-size="34" font-family="Arial" font-weight="bold" fill="#222">Ferrofumaraat</text>` +
        `<text x="40" y="165" font-size="26" font-family="Arial" fill="#444">Auro 200 mg · 90 tabletten</text>` +
        `<rect x="40" y="210" width="300" height="10" fill="#c43"/>`;
    }
    delen.push(
      `<g transform="translate(${x},${y}) rotate(${hoek} 210 170)"><rect width="430" height="340" rx="6" fill="#f4f2ec" stroke="#b9b3a5" stroke-width="3"/>` +
        `<rect width="430" height="44" fill="#e3ded2"/>${inhoud}</g>`,
    );
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">` +
    `<rect width="1080" height="1920" fill="#5b564d"/><rect x="30" y="60" width="1020" height="1800" fill="#6d675d"/>${delen.join('')}</svg>`;
  writeFileSync('testbeelden/scan-vak.svg', svg);
}

// ---- Voorbeelddata in IndexedDB (via de modules van de app zelf) ----
async function vul(page) {
  await page.evaluate(
    async ({ P }) => {
      const c = await import('/src/lib/counting.ts');
      const pr = await import('/src/lib/products.ts');
      const g = await import('/src/lib/gs1.ts');
      const s = await import('/src/lib/settings.ts');
      const { getDb, uid, dataChanged } = await import('/src/lib/db.ts');
      await pr.importeerProducten(Object.values(P), true);
      const oud = await c.nieuweTelling('Telling 12-11-2026');
      const db = await getDb();
      await db.put('tellingen', { ...oud, gemaakt: new Date('2026-11-12T09:30:00').getTime() });
      const t = await c.nieuweTelling('Telling 10-12-2026');
      const v1 = await c.nieuwVak(t.id, 'Lade F – vak 1');
      const v2 = await c.nieuwVak(t.id, 'Lade F – vak 2');
      const v3 = await c.nieuwVak(t.id, 'Lade F – vak 3');
      let n = 0;
      const scan = async (p, sn, lot, exp, vak, patch = {}) => {
        const r = g.parseCode(`(01)${p.gtin}(21)${sn}(10)${lot}(17)${exp}`);
        const u = await c.registreerScan(r.data, t.id, vak.id, 'vol');
        await c.updateDoos(u.doos.id, { gescand: Date.now() - 600000 + n++ * 9000, ...patch });
      };
      // vak 1
      for (const sn of ['EU01', 'EU02', 'EU03']) await scan(P.euthy, sn, 'M8731', '280300', v1);
      for (const sn of ['MT11', 'MT12']) await scan(P.meto, sn, 'KL0937', '290100', v1);
      await scan(P.omep, 'OM21', '2Q4410', '271000', v1);
      await scan(P.omep, 'OM22', '2Q4410', '271000', v1, { status: 'aangebroken', telStatus: 'geteld', aantal: 9, aantalHandmatig: true });
      // vak 2
      await scan(P.fexo, 'FX11', 'T23A08', '280600', v2);
      await scan(P.fexo, 'FX12', 'T23A08', '280600', v2);
      await scan(P.fexo, 'FX13', 'T22K19', '270200', v2);
      await scan(P.fexo, 'FX14', 'T23A08', '280600', v2, { status: 'aangebroken', telStatus: 'wachtrij' });
      await scan(P.fleca, 'FL11', 'L2401', '261100', v2);
      await scan(P.fleca, 'FL12', 'L2507', '280900', v2, { status: 'twijfel', statusZekerheid: 0.55, telStatus: 'niet_nodig' });
      await scan(P.fleca, 'FL13', 'L2507', '280900', v2);
      // vak 3 (actief): dezelfde Ferrofumaraat-doosjes als op het camerabeeld
      await scan(P.ferro, 'FR7G2K91', '3801417', '310600', v3);
      await scan(P.ferro, 'FR8HD3X0', '3801417', '310600', v3);
      await scan(P.ferro, 'FR5RT8N4', '3801417', '310600', v3, { status: 'aangebroken', telStatus: 'wachtrij' });
      await scan(P.ferro, 'FR2LQ6W3', '3801422', '310700', v3);
      await scan(P.ferro, 'FR9VB1C5', '3801422', '310700', v3, {
        status: 'aangebroken',
        telStatus: 'geteld',
        aantal: 12,
        aantalHandmatig: true,
      });
      await db.put('dozen', {
        id: uid(),
        tellingId: t.id,
        vakId: v3.id,
        soort: 'zonder_code',
        status: 'onbekend',
        telStatus: 'niet_nodig',
        gtin: P.ferro.gtin,
        gescand: Date.now() - 1000,
        gelezen: { naam: 'Ferrofumaraat Auro 200 mg', rvg: '119240' },
        box: [8, 66, 38, 16],
      });
      await c.zetVerwerkt(t.id, 'zi:14588951', { op: Date.now(), vol: 3, stuks: 0 });
      s.setInstellingen({ actieveTellingId: t.id, actiefVakId: v3.id, fotosBewaren: false, termijnWaarde: 3, termijnEenheid: 'maanden' });
      dataChanged();
    },
    { P },
  );
}

// Nepcamera: canvas met het camerabeeld als MediaStream
const NEPCAMERA = `
  (() => {
    const img = new Image();
    img.src = '/testbeelden/scan-vak.svg';
    navigator.mediaDevices.getUserMedia = async () => {
      await img.decode().catch(() => {});
      const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
      const ctx = c.getContext('2d');
      const teken = () => { ctx.drawImage(img, 0, 0, 1080, 1920); requestAnimationFrame(teken); };
      teken();
      return c.captureStream(24);
    };
  })();
`;

async function main() {
  await maakCamerabeeld();
  // Gebruik een al geïnstalleerde Chromium als de versie van Playwright er (nog) niet is
  const pad = process.env.CHROMIUM_PAD;
  const browser = await chromium.launch(pad ? { executablePath: pad } : {});
  for (const thema of ['licht', 'donker']) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      colorScheme: thema === 'licht' ? 'light' : 'dark',
      permissions: ['clipboard-read', 'clipboard-write'],
      serviceWorkers: 'block',
      locale: 'nl-NL',
    });
    // alsof het welkomstscherm al geweest is
    await ctx.addInitScript(() => {
      if (!localStorage.getItem('ladescan.instellingen')) localStorage.setItem('ladescan.instellingen', '{"welkomKlaar":true}');
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error('pagina:', e.message));
    await page.goto(`${BASIS}/#/instellingen`);
    await page.waitForSelector('.app');
    await vul(page);
    await page.addInitScript(NEPCAMERA);
    await page.reload(); // init-script geldt pas na een echte laadbeurt
    await page.waitForSelector('.app');
    const foto = async (naam, opties = {}) => {
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${UIT}/${naam}-${thema}.png`, ...opties });
      console.log(`${naam}-${thema}`);
    };
    const ga = async (hash) => {
      await page.goto(`${BASIS}/${hash}`);
      await page.waitForSelector('.app');
      await page.waitForTimeout(500);
    };

    // Scannen
    await ga('#/scan');
    await page.waitForSelector('.balk-verlopen', { timeout: 15000 }).catch(() => console.warn('geen verlopen-melding'));
    await page.waitForTimeout(700);
    await foto('01-scannen');
    await page.click('.paneel-greep');
    await foto('02-scannen-paneel');

    // Overzicht
    await ga('#/overzicht');
    await foto('03-overzicht');
    await page.click('.prod-naam >> text=Ferrofumaraat');
    await page.click('.prod-codes .kopieer');
    await foto('04-overzicht-uitgeklapt');
    await page.reload();
    await page.waitForSelector('.app');
    await page.click('.segment button >> text=Per vak');
    await page.click('.vak-rij >> text=vak 2');
    await foto('05-overzicht-per-vak');
    await page.reload();
    await page.waitForSelector('.app');
    await page.click('.actiebalk .knop');
    await foto('06-exporteren');

    // Controleren
    await ga('#/controleren');
    await foto('07-controleren');
    await page.click('.actiebalk .knop');
    await page.waitForTimeout(800);
    await foto('08-tellen');

    // Instellingen en productbestand
    await ga('#/instellingen');
    await foto('09-instellingen');
    await ga('#/producten');
    await page.fill('input[type=search]', 'fe');
    await foto('10-productbestand');

    // Stijlgids (hele pagina)
    await ga('#/stijlgids');
    await page.addStyleTag({ content: '.app > .tabbalk { display: none }' });
    await foto('11-stijlgids', { fullPage: true });
    await ctx.close();
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
