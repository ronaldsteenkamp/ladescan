// Controle lange namen en 200% tekst
import { chromium } from 'playwright';
import { vul, NEPCAMERA, gtin14 } from './_basis.mjs';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PAD });
const ctx = await b.newContext({ viewport: { width: 360, height: 800 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const fouten = []; page.on('pageerror', (e) => fouten.push(e.message));
await page.goto('http://localhost:5184/#/instellingen'); await page.waitForSelector('.tabbalk');
await vul(page);
await page.evaluate(async (g) => {
  const pr = await import('/src/lib/products.ts'); const c = await import('/src/lib/counting.ts'); const gs = await import('/src/lib/gs1.ts'); const s = await import('/src/lib/settings.ts');
  await pr.importeerProducten([{ gtin: g, naam: 'Amoxicilline/Clavulaanzuur Aurobindo 500/125 mg, filmomhulde tabletten in doordrukstrip', zi: '16012345', verpakking: 21 }], false);
  const st = s.getInstellingen();
  for (const sn of ['A1', 'A2']) { const r = gs.parseCode(`(01)${g}(21)${sn}(10)X1(17)270100`); const u = await c.registreerScan(r.data, st.actieveTellingId, st.actiefVakId, 'vol'); if (sn === 'A1') await c.updateDoos(u.doos.id, { status: 'aangebroken', telStatus: 'wachtrij' }); }
}, gtin14('0871463299001'));
await page.addInitScript(NEPCAMERA);
for (const [n, h, k] of [['overzicht', '#/overzicht'], ['controleren', '#/controleren'], ['scanlijst', '#/scan', '.strip-knop']]) {
  await page.goto('http://localhost:5184/' + h); await page.waitForTimeout(1800);
  if (k) await page.click(k);
  await page.screenshot({ path: `design-review/_lang-${n}.png` });
}
await page.addStyleTag({ content: 'html{font-size:200%!important}' });
await page.goto('http://localhost:5184/#/scan'); await page.addStyleTag({ content: 'html{font-size:200%!important}' }); await page.waitForTimeout(2500);
await page.screenshot({ path: 'design-review/_lang-scan200.png' });
console.log('breed:', await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), fouten);
await b.close();
