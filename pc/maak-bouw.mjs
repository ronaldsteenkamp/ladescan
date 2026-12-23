/**
 * Zet het gebouwde scherm (pc/dist) klaar voor de .exe: AutoHotkey neemt alleen bestanden mee die letterlijk in een
 * FileInstall-regel staan, en de bestandsnamen van het scherm wisselen per versie.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const map = import.meta.dirname;
const bestanden = readdirSync(join(map, 'dist'), { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile() && !d.name.endsWith('.woff')) // WebView2 gebruikt de .woff2-letters
  .map((d) =>
    join(d.parentPath, d.name)
      .slice(join(map, 'dist').length + 1)
      .replaceAll('/', '\\'),
  );
if (!bestanden.includes('index.html')) throw new Error('pc/dist is leeg: draai eerst npm run build:pc');

const mappen = [...new Set(bestanden.map((b) => dirname(b.replaceAll('\\', '/'))).filter((m) => m !== '.'))];
const { version } = JSON.parse(readFileSync(join(map, '../package.json'), 'utf8'));
const regels = [
  '; Gemaakt door pc/maak-bouw.mjs; niet zelf aanpassen',
  `global AppVersie := "${version}"`,
  `;@Ahk2Exe-SetVersion ${version}`,
  'PlaatsScherm(Map_) {',
  ...mappen.map((m) => `    DirCreate Map_ "\\${m.replaceAll('/', '\\')}"`),
  ...bestanden.map((b) => `    FileInstall "dist\\${b}", Map_ "\\${b}", 1`),
  '}',
  '',
];
mkdirSync(join(map, 'bouw'), { recursive: true });
writeFileSync(join(map, 'bouw/scherm.ahk'), '\ufeff' + regels.join('\r\n'));
console.log(`${bestanden.length} bestanden klaargezet voor versie ${version}`);
