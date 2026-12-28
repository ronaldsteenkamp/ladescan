#!/usr/bin/env node
/**
 * Zoekt naar geheimen (API-sleutels, tokens) en taxe-/Z-Index-gegevens in:
 *   1. de build (dist/ en pc/dist/), als die er is
 *   2. alle bestanden die git volgt (de huidige versie)
 *   3. de hele git-historie (alle commits, alle branches)
 *
 * Het script MELDT alleen wat het vindt. Het herschrijft NOOIT de git-historie.
 * Vind je iets in de historie? Zie docs/beheer.md ("Er staat een geheim in de historie").
 *
 * Gebruik:  node scripts/controleer-geheimen.mjs [--geen-historie]
 * Exitcode 1 als er iets gevonden is.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;

/** Patronen voor geheimen. Bewust specifiek, om valse meldingen te beperken. */
export const GEHEIMEN = [
  { naam: 'Anthropic API-sleutel', re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { naam: 'Cloudflare API-token', re: /\b(?:CLOUDFLARE_API_TOKEN|CF_API_TOKEN)\s*[=:]\s*["']?[A-Za-z0-9_-]{30,}/ },
  { naam: 'GitHub-token', re: /\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}/ },
  { naam: 'AWS-sleutel', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { naam: 'Privésleutel', re: /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/ },
  { naam: 'Bearer-token', re: /Bearer\s+(?!\$\{)(?!<)[A-Za-z0-9._~+/-]{32,}/ },
  {
    naam: 'Toegangstoken als waarde',
    re: /\b(?:TOEGANGSTOKEN(?:_VORIG)?|ANTHROPIC_API_KEY)\s*=\s*["']?(?!\$)[A-Za-z0-9._-]{16,}/,
  },
];

/** Bestandsnamen die op een taxe-/Z-Index-export lijken. */
export const TAXE_NAMEN = [
  /(^|\/)taxe-voorbeeld\//i,
  /(^|\/)taxe[^/]*\.(csv|txt|xlsx?|zip|dat)$/i,
  /\.taxe$/i,
  /(^|\/)z-?index[^/]*\.(csv|txt|xlsx?|zip)$/i,
];

/** Kolomkoppen die typisch zijn voor de G-Standaard/taxe (meerdere tegelijk = verdacht). */
const TAXE_KOPPEN = [/\bZI[-_ ]?(nummer|nr)\b/i, /\bHPK\b/, /\bPRK\b/, /\bATKODE\b/i, /\bTHAMNM\b/i, /\bNMNAAM\b/i, /\bGPK\b/, /\bKNMP\b/i];

/** Bestanden en mappen die niet doorzocht hoeven te worden (testdata met verzonnen waarden, dit script zelf). */
const OVERSLAAN = [
  /^scripts\/controleer-geheimen\.mjs$/,
  /^package-lock\.json$/,
  /^worker\/package-lock\.json$/,
  /\.(png|jpe?g|ico|wasm|woff2?)$/i,
];

export function zoekInTekst(tekst, bron) {
  const vondsten = [];
  const regels = tekst.split('\n');
  regels.forEach((regel, i) => {
    for (const g of GEHEIMEN)
      if (g.re.test(regel)) vondsten.push({ bron, regel: i + 1, soort: g.naam, fragment: verberg(regel.match(g.re)[0]) });
  });
  // taxe-achtig: een databestand waarvan een kopregel drie of meer typische G-Standaard-kolommen heeft
  // (alleen in databestanden; de broncode noemt deze kolomnamen zelf ook, om ze te kunnen inlezen)
  if (/\.(csv|tsv|txt|dat)$/i.test(bron))
    for (let i = 0; i < Math.min(regels.length, 5); i++) {
      const n = TAXE_KOPPEN.filter((re) => re.test(regels[i])).length;
      if (n >= 3) vondsten.push({ bron, regel: i + 1, soort: 'Lijkt op taxe-/G-Standaard-export', fragment: regels[i].slice(0, 60) });
    }
  return vondsten;
}

/** Laat alleen het begin zien, zodat het rapport zelf geen geheim lekt. */
function verberg(s) {
  return s.length <= 12 ? s : `${s.slice(0, 10)}…(${s.length} tekens)`;
}

function git(...args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
}

function overslaan(pad) {
  return OVERSLAAN.some((re) => re.test(pad));
}

function* bestanden(map) {
  for (const naam of readdirSync(map)) {
    const pad = join(map, naam);
    if (statSync(pad).isDirectory()) yield* bestanden(pad);
    else yield pad;
  }
}

function controleerBuild(map) {
  const dist = join(ROOT, map);
  if (!existsSync(dist)) return { vondsten: [], overgeslagen: true };
  const vondsten = [];
  for (const pad of bestanden(dist)) {
    const rel = relative(ROOT, pad);
    if (TAXE_NAMEN.some((re) => re.test(rel))) vondsten.push({ bron: rel, regel: 0, soort: 'Taxe-bestand in build', fragment: '' });
    if (overslaan(rel)) continue;
    vondsten.push(...zoekInTekst(readFileSync(pad, 'utf8'), rel));
  }
  return { vondsten };
}

function controleerRepo() {
  const vondsten = [];
  for (const rel of git('ls-files').split('\n').filter(Boolean)) {
    if (TAXE_NAMEN.some((re) => re.test(rel))) vondsten.push({ bron: rel, regel: 0, soort: 'Taxe-bestand in repo', fragment: '' });
    if (overslaan(rel) || !existsSync(join(ROOT, rel))) continue;
    vondsten.push(...zoekInTekst(readFileSync(join(ROOT, rel), 'utf8'), rel));
  }
  return { vondsten };
}

function controleerHistorie() {
  const vondsten = [];
  // 1. bestandsnamen die ooit in een commit hebben gestaan
  const namen = new Set(git('log', '--all', '--pretty=format:', '--name-only', '--diff-filter=AMR').split('\n').filter(Boolean));
  for (const rel of namen)
    if (TAXE_NAMEN.some((re) => re.test(rel)))
      vondsten.push({ bron: `historie: ${rel}`, regel: 0, soort: 'Taxe-bestand ooit gecommit', fragment: '' });
  // 2. toegevoegde regels in alle commits
  const log = git('log', '--all', '-p', '--no-color', '--unified=0', '--pretty=format:@@commit %h');
  let commit = '';
  let bestand = '';
  for (const regel of log.split('\n')) {
    if (regel.startsWith('@@commit ')) commit = regel.slice(9);
    else if (regel.startsWith('+++ b/')) bestand = regel.slice(6);
    else if (regel.startsWith('+') && !regel.startsWith('+++') && !overslaan(bestand)) {
      for (const g of GEHEIMEN)
        if (g.re.test(regel))
          vondsten.push({ bron: `historie: ${commit} ${bestand}`, regel: 0, soort: g.naam, fragment: verberg(regel.match(g.re)[0]) });
    }
  }
  return { vondsten };
}

function rapport(titel, { vondsten, overgeslagen }) {
  if (overgeslagen) {
    console.log(`– ${titel}: overgeslagen (niet aanwezig)`);
    return 0;
  }
  if (!vondsten.length) {
    console.log(`✓ ${titel}: niets gevonden`);
    return 0;
  }
  console.log(`✗ ${titel}: ${vondsten.length} vondst(en)`);
  for (const v of vondsten) console.log(`    ${v.bron}${v.regel ? `:${v.regel}` : ''}  ${v.soort}  ${v.fragment}`);
  return vondsten.length;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let totaal = 0;
  for (const map of ['dist', 'pc/dist']) totaal += rapport(`Build (${map}/)`, controleerBuild(map));
  totaal += rapport('Repo (huidige bestanden)', controleerRepo());
  if (!process.argv.includes('--geen-historie')) totaal += rapport('Git-historie (alle commits)', controleerHistorie());
  if (totaal) {
    console.log('\nEr is iets gevonden. Dit script past niets aan en herschrijft de historie niet.');
    console.log('Zie docs/beheer.md, "Er staat een geheim in de historie", voor wat je dan moet doen.');
    process.exit(1);
  }
  console.log('\nGeen geheimen of taxe-gegevens gevonden.');
}
