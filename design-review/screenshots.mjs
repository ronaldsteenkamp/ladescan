// Design-review: alle schermen en states op 390×844 (iPhone) en 360×800 (Android).
// Gebruik: dev-server op 5184 draaien, dan
//   CHROMIUM_PAD=<chromium exe> node design-review/screenshots.mjs voor|na [http://localhost:5184]
// Uitvoer: design-review/<voor|na>/<nr>-<state>-<breedte>[-donker].png
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { maakCamerabeeld, vul, NEPCAMERA, P, gtin14 } from './_basis.mjs';

const FASE = process.argv[2] ?? 'voor';
const BASIS = process.argv[3] ?? 'http://localhost:5184';
const UIT = `design-review/${FASE}`;
mkdirSync(UIT, { recursive: true });

const MATEN = [
  { naam: '390', viewport: { width: 390, height: 844 } },
  { naam: '360', viewport: { width: 360, height: 800 } },
];

const LANG = [
  { gtin: gtin14('0871463299001'), naam: 'Amoxicilline/Clavulaanzuur Aurobindo 500/125 mg, filmomhulde tabletten', zi: '16012345', rvg: '108765', verpakking: 21 },
  { gtin: gtin14('0871463299002'), naam: 'Paracetamol/Codeïnefosfaat Sandoz 500/20 mg tabletten, doordrukstrip', zi: '16023456', rvg: '55443', verpakking: 50 },
  { gtin: gtin14('0871463299003'), naam: 'Salbutamol Teva 100 µg/dosis aërosol suspensie met dosisteller', zi: '16034567', rvg: '33221', verpakking: 1 },
];

/** Extra: lange namen en een vak met 44 doosjes (Lade G – vak 1). */
async function vulGroot(page) {
  await page.evaluate(async ({ LANG, P }) => {
    const c = await import('/src/lib/counting.ts');
    const pr = await import('/src/lib/products.ts');
    const g = await import('/src/lib/gs1.ts');
    const s = await import('/src/lib/settings.ts');
    const { dataChanged } = await import('/src/lib/db.ts');
    await pr.importeerProducten(LANG, false);
    const tid = s.getInstellingen().actieveTellingId;
    const v = await c.nieuwVak(tid, 'Lade G – vak 1');
    const lijst = [...LANG, P.omep, P.euthy, P.meto];
    const exps = ['290300', '270100', '261231', '280800', '270400'];
    for (let i = 0; i < 44; i++) {
      const p = lijst[i % lijst.length];
      const r = g.parseCode(`(01)${p.gtin}(21)G${1000 + i}(10)LT${i % 7}(17)${exps[i % exps.length]}`);
      const u = await c.registreerScan(r.data, tid, v.id, 'vol');
      if (i % 6 === 0) await c.updateDoos(u.doos.id, { status: 'aangebroken', telStatus: i % 12 === 0 ? 'wachtrij' : 'geteld', aantal: i % 12 === 0 ? undefined : 7 });
    }
    s.setInstellingen({ grootVakId: v.id });
    dataChanged();
  }, { LANG, P });
}

async function main() {
  await maakCamerabeeld();
  const pad = process.env.CHROMIUM_PAD;
  const browser = await chromium.launch(pad ? { executablePath: pad } : {});
  const fouten = [];

  for (const maat of MATEN) {
    for (const donker of maat.naam === '390' ? [false, true] : [false]) {
      const achter = `${maat.naam}${donker ? '-donker' : ''}`;
      const nieuweCtx = () => browser.newContext({
        viewport: maat.viewport, deviceScaleFactor: 2, colorScheme: donker ? 'dark' : 'light', hasTouch: true, isMobile: true,
        permissions: ['clipboard-read', 'clipboard-write'], serviceWorkers: 'block', locale: 'nl-NL',
      });
      const maakFoto = (page) => async (naam, opties = {}) => {
        await page.waitForTimeout(350);
        await page.screenshot({ path: `${UIT}/${naam}-${achter}.png`, ...opties });
        console.log(`${naam}-${achter}`);
      };

      // ---------- 1. Lege app (nieuw toestel) ----------
      {
        const ctx = await nieuweCtx();
        const page = await ctx.newPage();
        page.on('pageerror', (e) => fouten.push(`leeg: ${e.message}`));
        // camera blijft hangen = laadstate
        await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => new Promise(() => {}); });
        const foto = maakFoto(page);
        await page.goto(`${BASIS}/#/overzicht`); await page.waitForSelector('.tabbalk'); await page.waitForTimeout(500);
        await foto('01-leeg-overzicht');
        await page.goto(`${BASIS}/#/controleren`); await page.waitForSelector('.tabbalk'); await page.waitForTimeout(400);
        await foto('02-leeg-controleren');
        await page.goto(`${BASIS}/#/scan`); await page.waitForSelector('.tabbalk'); await page.waitForTimeout(900);
        await foto('03-leeg-scan-vakkiezer');
        await page.keyboard.press('Escape');
        await foto('04-laden-camera');
        await ctx.close();
      }

      // ---------- 2. Camera geweigerd ----------
      {
        const ctx = await nieuweCtx();
        const page = await ctx.newPage();
        await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('nee', 'NotAllowedError')); });
        await page.goto(`${BASIS}/#/scan`); await page.waitForSelector('.tabbalk'); await page.waitForTimeout(900);
        await page.keyboard.press('Escape');
        await maakFoto(page)('05-fout-camera');
        await ctx.close();
      }

      // ---------- 3. Gevulde telling ----------
      const ctx = await nieuweCtx();
      const page = await ctx.newPage();
      page.on('pageerror', (e) => fouten.push(`vol: ${e.message}`));
      page.on('console', (m) => m.type() === 'error' && fouten.push(`console: ${m.text()}`));
      const foto = maakFoto(page);
      const ga = async (hash) => { await page.goto(`${BASIS}/${hash}`); await page.waitForSelector('.tabbalk'); await page.waitForTimeout(500); };
      await page.goto(`${BASIS}/#/instellingen`);
      await page.waitForSelector('.tabbalk');
      await vul(page);
      await vulGroot(page);
      // vul() zette vak 3 actief; dat blijft zo voor het camerabeeld
      await page.addInitScript(NEPCAMERA);
      await page.reload();
      await page.waitForSelector('.tabbalk');

      // Scannen: succes + waarschuwing (Flecaïnide 11-2026 is verlopen)
      await ga('#/scan');
      await page.waitForSelector('.teller-hoofd .flits, .scan-teller.flits', { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(150);
      await foto('06-scan-succes');
      await page.waitForSelector('.kaart-verlopen, .balk-verlopen', { timeout: 15000 }).catch(() => console.warn('geen verlopen-melding'));
      await page.waitForTimeout(300);
      await foto('07-scan-waarschuwing');
      await page.click('.strip-knop, .paneel-greep');
      await foto('08-scan-laatst-gescand');

      // 40+ doosjes in het actieve vak
      const grootId = await page.evaluate(() => JSON.parse(localStorage.getItem('ladescan.instellingen')).grootVakId);
      await page.evaluate(async (id) => (await import('/src/lib/settings.ts')).setInstellingen({ actiefVakId: id }), grootId);
      await page.waitForTimeout(800);
      await foto('09-scan-44-doosjes');

      // Offline scannen
      await ctx.setOffline(true);
      await page.evaluate(async (id) => { (await import('/src/lib/settings.ts')).setInstellingen({ workerUrl: 'https://nep.invalid', token: 'x' }); }, grootId);
      await page.waitForTimeout(500);
      await foto('10-scan-offline');
      await ctx.setOffline(false);

      // Overzicht
      await ga('#/overzicht');
      await foto('11-overzicht-per-product');
      await page.screenshot({ path: `${UIT}/11b-overzicht-per-product-hele-pagina-${achter}.png`, fullPage: true });
      await page.click('.prod-naam >> text=Ferrofumaraat');
      await foto('12-overzicht-product-open');
      await page.click('.prod-codes .kopieer');
      await page.waitForTimeout(100);
      await foto('13-overzicht-gekopieerd');
      await page.reload(); await page.waitForSelector('.tabbalk');
      await page.click('.segment button >> text=Per vak');
      await foto('14-overzicht-per-vak');
      await page.click('.vak-rij >> text=Lade G');
      await page.screenshot({ path: `${UIT}/15-overzicht-vak-44-hele-pagina-${achter}.png`, fullPage: true });
      await page.reload(); await page.waitForSelector('.tabbalk');
      await page.click('.actiebalk .knop');
      await foto('16-exporteren');

      // Controleren
      await ga('#/controleren');
      await foto('17-controleren');
      await page.click('.actiebalk .knop');
      await page.waitForTimeout(800);
      await foto('18-tellen-sheet');

      // Instellingen
      await ga('#/instellingen');
      await foto('19-instellingen');
      await page.screenshot({ path: `${UIT}/19b-instellingen-hele-pagina-${achter}.png`, fullPage: true });

      // Tekst 200%
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await ga('#/overzicht');
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await foto('20-overzicht-tekst-200');
      const breed = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      if (breed) fouten.push(`${achter}: horizontaal scrollen bij 200% tekst (overzicht)`);
      await ga('#/scan');
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await page.waitForTimeout(600);
      await foto('21-scan-tekst-200');
      await ctx.close();
    }
  }
  await browser.close();
  console.log('\nFouten/meldingen:', fouten.length ? '\n' + [...new Set(fouten)].join('\n') : 'geen');
}

main().catch((e) => { console.error(e); process.exit(1); });
