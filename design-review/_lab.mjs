import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PAD });
for (const scheme of ['light', 'dark']) {
  const p = await b.newPage({ viewport: { width: 1240, height: 900 }, colorScheme: scheme });
  const fouten = []; p.on('console', (m) => m.type() === 'error' && fouten.push(m.text())); p.on('pageerror', (e) => fouten.push(e.message));
  await p.goto('http://localhost:5184/design-lab.html'); await p.waitForTimeout(1500);
  for (const id of ['scan', 'tht', 'om', 'overzicht', 'vakken', 'export', 'inst', 'leeg']) {
    if (scheme === 'dark' && !['overzicht', 'inst'].includes(id)) continue;
    await p.locator('#' + id).screenshot({ path: `design-review/lab-${id}${scheme === 'dark' ? '-donker' : ''}.png` });
  }
  console.log(scheme, 'fouten:', fouten);
}
await b.close();
