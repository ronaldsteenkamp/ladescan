// Maakt testbeelden/vak.svg: een "vak" met DataMatrix-codes (verlopen, binnenkort, ok, ander product) en een EAN-13.
// Gebruik: node scripts/maak-testbeeld.mjs — daarna in dev te openen als /testbeelden/vak.svg
import { writeBarcode } from 'zxing-wasm/writer';
import { writeFileSync } from 'node:fs';

const GS = '\u001d';

/** Zint-SVG schalen naar w×h en de XML-kop weghalen. */
function schoon(svg, w, h) {
  return svg
    .replace(/<\?xml[^>]*>/, '')
    .replace(/<!DOCTYPE[^>]*>/, '')
    .replace(/<svg width="(\d+)" height="(\d+)"/, (_, a, b) => `<svg width="${w}" height="${h}" viewBox="0 0 ${a} ${b}"`);
}

const codes = [
  { tekst: '(01)08712755205976(21)SN0001(10)3801417(17)310600', label: 'ok 06-2031' },
  { tekst: '(01)08712755205976(21)SN0002(10)L2401(17)261100', label: 'verlopen 11-2026' },
  { tekst: '(01)04150123456782(21)XYZ77(10)B55(17)270200', label: 'binnenkort 02-2027' },
  { tekst: '(01)08712755205976(21)SN0003(10)3801417(17)310600', label: 'ok 06-2031 (2)' },
];
const ean = '8712755205976';

const delen = [];
let x = 40;
for (const [i, c] of codes.entries()) {
  const r = await writeBarcode(c.tekst, { format: 'DataMatrix', scale: 8, options: 'gs1,forceSquare' });
  if (r.error) throw new Error(r.error);
  const y = i % 2 ? 300 : 80;
  delen.push(
    `<g transform="translate(${x},${y}) rotate(${i * 7 - 10})"><rect x="-30" y="-30" width="260" height="300" fill="#f1efe8" stroke="#bbb"/>` +
      `${schoon(r.svg, 180, 180)}<text x="0" y="230" font-size="22" font-family="sans-serif">${c.label}</text></g>`,
  );
  x += 300;
}
const e = await writeBarcode(ean, { format: 'EAN13', scale: 4 });
delen.push(`<g transform="translate(560,640)"><rect x="-20" y="-20" width="360" height="200" fill="#fff"/>${schoon(e.svg, 300, 140)}</g>`);

const out = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="860" viewBox="0 0 1280 860"><rect width="1280" height="860" fill="#d9d4c7"/>${delen.join('')}</svg>`;
writeFileSync('testbeelden/vak.svg', out);
console.log('testbeelden/vak.svg geschreven');
