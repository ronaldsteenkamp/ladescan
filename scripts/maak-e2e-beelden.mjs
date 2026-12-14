// Maakt de vooraf opgenomen camerabeelden voor de e2e-tests (testbeelden/e2e/*.svg).
// Alleen verzonnen producten (dezelfde GTIN's als src/test/fixtures.ts), geen echte taxe-gegevens.
// Gebruik: node scripts/maak-e2e-beelden.mjs
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// WASM uit node_modules laden in plaats van van een CDN
const require = createRequire(import.meta.url);
const wasm = readFileSync(require.resolve('zxing-wasm/writer/zxing_writer.wasm'));
prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) } });

function gtin14(body13) {
  const d = body13.split('').map(Number);
  const som = d.reduce((s, x, i) => s + x * (i % 2 === 0 ? 3 : 1), 0);
  return body13 + ((10 - (som % 10)) % 10);
}
const TESTAMOL = gtin14('0871000000001');
const FICTIVASTATINE = gtin14('0871000000002');

function schoon(svg, w, h) {
  return svg
    .replace(/<\?xml[^>]*>/, '')
    .replace(/<!DOCTYPE[^>]*>/, '')
    .replace(/<svg width="(\d+)" height="(\d+)"/, (_, a, b) => `<svg width="${w}" height="${h}" viewBox="0 0 ${a} ${b}"`);
}

async function doos(tekst, x, y, label) {
  const r = await writeBarcode(tekst, { format: 'DataMatrix', scale: 8, options: 'gs1,forceSquare' });
  if (r.error) throw new Error(r.error);
  return (
    `<g transform="translate(${x},${y})"><rect x="-30" y="-30" width="340" height="320" fill="#f1efe8" stroke="#aaa"/>` +
    `${schoon(r.svg, 220, 220)}<text x="0" y="270" font-size="24" font-family="sans-serif">${label}</text></g>`
  );
}

const vak = (delen) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="960" viewBox="0 0 1280 960"><rect width="1280" height="960" fill="#d9d4c7"/>${delen.join('')}</svg>\n`;

mkdirSync('testbeelden/e2e', { recursive: true });
// vak 1: twee doosjes Testamol, vervaldatum 06-2031
writeFileSync(
  'testbeelden/e2e/vak1.svg',
  vak([
    await doos(`(01)${TESTAMOL}(21)E2E0001(10)LOT1(17)310600`, 120, 200, 'Testamol SN E2E0001'),
    await doos(`(01)${TESTAMOL}(21)E2E0002(10)LOT1(17)310600`, 760, 200, 'Testamol SN E2E0002'),
  ]),
);
// vak 2: één verlopen doosje Fictivastatine (01-2025)
writeFileSync(
  'testbeelden/e2e/vak2.svg',
  vak([await doos(`(01)${FICTIVASTATINE}(21)E2E0003(10)OUD1(17)250100`, 480, 260, 'Fictivastatine verlopen')]),
);
// stripfoto: neutraal beeld (de AI wordt in de test nagebootst)
writeFileSync(
  'testbeelden/e2e/strips.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="960"><rect width="1280" height="960" fill="#ccc"/>` +
    Array.from({ length: 10 }, (_, i) => `<circle cx="${200 + i * 90}" cy="480" r="30" fill="${i < 7 ? '#fff' : '#888'}"/>`).join('') +
    `</svg>\n`,
);
console.log('testbeelden/e2e geschreven');
