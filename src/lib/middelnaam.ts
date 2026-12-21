/**
 * Productnaam (G-Standaard-stijl, bijv. "OMEPRAZOL SANDOZ CAPSULE MSR 20MG") splitsen in middel, sterkte en merk.
 * Zuiver en heuristisch: voor de vakindeling van een lade, niet voor de telling zelf.
 */

export interface MiddelDelen {
  middel: string;
  sterkte: string;
  merk: string;
}

/** Bekende merken/fabrikanten van generieke middelen; afkortingen naar de volledige naam. */
const MERKEN: Record<string, string> = {
  SANDOZ: 'Sandoz',
  SDZ: 'Sandoz',
  TEVA: 'Teva',
  PCH: 'Pharmachemie',
  PHARMACHEMIE: 'Pharmachemie',
  AUROBINDO: 'Aurobindo',
  AURO: 'Aurobindo',
  ACCORD: 'Accord',
  APOTEX: 'Apotex',
  ACTAVIS: 'Actavis',
  MYLAN: 'Mylan',
  VIATRIS: 'Viatris',
  KRKA: 'Krka',
  ZENTIVA: 'Zentiva',
  XIROMED: 'Xiromed',
  DISPHAR: 'Disphar',
  HEALTHYPHARM: 'Healthypharm',
  FOCUS: 'Focus',
  SUN: 'Sun',
  GLENMARK: 'Glenmark',
  ARISTO: 'Aristo',
  BLUEFISH: 'Bluefish',
  ZYDUS: 'Zydus',
  POLPHARMA: 'Polpharma',
  EG: 'EG',
  RATIOPHARM: 'Ratiopharm',
  RP: 'Ratiopharm',
  CENTRAFARM: 'Centrafarm',
  CF: 'Centrafarm',
  STADA: 'Stada',
  HEXAL: 'Hexal',
  ALMUS: 'Almus',
  ORION: 'Orion',
  TORRENT: 'Torrent',
  CIPLA: 'Cipla',
  DEVATIS: 'Devatis',
  EUGIA: 'Eugia',
  JUBILANT: 'Jubilant',
  LEON: 'Leon',
  SPIRIG: 'Spirig',
  MEDREG: 'Medreg',
  NOVARTIS: 'Novartis',
  PFIZER: 'Pfizer',
  ASTRAZENECA: 'AstraZeneca',
};

/** Woorden die de toedieningsvorm of een vormkenmerk aangeven: daar houdt de naam op. */
const VORMEN = new Set(
  [
    'TABLET',
    'TABLETTEN',
    'TABL',
    'TAB',
    'CAPSULE',
    'CAPSULES',
    'CAPS',
    'CAP',
    'DRAGEE',
    'BRUISTABLET',
    'SMELTTABLET',
    'KAUWTABLET',
    'ZUIGTABLET',
    'DISPERGEERBARE',
    'ZETPIL',
    'DRANK',
    'SIROOP',
    'SUSPENSIE',
    'POEDER',
    'GRANULAAT',
    'CREME',
    'ZALF',
    'GEL',
    'OOGDRUPPELS',
    'OORDRUPPELS',
    'DRUPPELS',
    'NEUSSPRAY',
    'SPRAY',
    'INHALATIEPOEDER',
    'INHALATOR',
    'AEROSOL',
    'PLEISTER',
    'INJVLST',
    'INJECTIEVLOEISTOF',
    'OPLOSSING',
    'FILMOMHULD',
    'OMHULD',
    'MSR',
    'MGA',
    'RETARD',
  ].map((w) => w.toUpperCase()),
);

const GETAL = String.raw`\d+(?:[.,]\d+)*`;
const STERKTE = new RegExp(
  String.raw`(${GETAL}(?:\/${GETAL})*)\s*(MCG|UG|MG|G|ML|%|IE|E|MMOL)(?:\s*\/\s*(\d+(?:[.,]\d+)?)?\s*(ML|G|DOSIS|ST|UUR|DO))?(?![A-Z0-9])`,
  'i',
);

/** Uitgeschreven eenheden afkorten ("25 microgram" → "25 mcg") en "20 mg/12,5 mg" samenvoegen tot "20/12,5 mg". */
function eenheden(s: string): string {
  return s
    .replace(/[µμ]g(?![a-z])|microgram(?:men)?|microgr?(?![a-z])/gi, 'mcg')
    .replace(/milligram(?:men)?/gi, 'mg')
    .replace(/(\d)\s*gram(?:men)?(?![a-z])/gi, '$1 g')
    .replace(new RegExp(String.raw`(${GETAL})\s*(mg|mcg)\s*[/+]\s*(?=${GETAL}\s*\2(?![a-z]))`, 'gi'), '$1/');
}

function titel(woord: string): string {
  if (woord.length <= 2) return woord.toUpperCase();
  return woord
    .toLowerCase()
    .split(/([-\s])/)
    .map((d) => (d.length ? d[0].toUpperCase() + d.slice(1) : d))
    .join('');
}

/** "20MG" → "20 mg", "47,5MG" → "47,5 mg", "100MCG/DO" → "100 mcg/do", "25 microgram" → "25 mcg" */
export function normSterkte(s: string): string {
  const m = eenheden(s).match(STERKTE);
  if (!m) return s.trim().toLowerCase();
  const e = m[2].toUpperCase();
  const eenheid = e === 'UG' ? 'mcg' : e === 'IE' ? 'IE' : e.toLowerCase();
  const per = m[4] ? `/${m[3] ?? ''}${m[3] ? ' ' : ''}${m[4].toLowerCase()}` : '';
  return `${m[1]} ${eenheid}${per}`;
}

/** Sterkte uit een productnaam ("… TABLET 25MCG" → "25 mcg"); leeg als die er niet in staat. */
export function sterkteUit(naam: string): string {
  const m = eenheden(naam).match(STERKTE);
  return m ? normSterkte(m[0]) : '';
}

/** Splits een productnaam. Onbekende delen blijven leeg. */
export function splitsProductnaam(naam: string, extra?: { sterkte?: string }): MiddelDelen {
  const schoon = eenheden(naam).replace(/\s+/g, ' ').trim();
  const sterkte = extra?.sterkte?.trim() ? normSterkte(extra.sterkte) : sterkteUit(schoon);
  const woorden = schoon
    .replace(STERKTE, ' ')
    .split(' ')
    .map((w) => w.replace(/[.,;]+$/, ''))
    .filter((w) => /[\p{L}\d]/u.test(w));
  const isVorm = (w: string) => VORMEN.has(w.toUpperCase()) || /^\d/.test(w);
  const vormIndex = woorden.findIndex(isVorm);
  const voorVorm = vormIndex < 0 ? woorden : woorden.slice(0, vormIndex);
  // merk: het eerste bekende merkwoord
  const merkIndex = voorVorm.findIndex((w) => MERKEN[w.toUpperCase()]);
  if (merkIndex > 0) {
    return { middel: titel(voorVorm.slice(0, merkIndex).join(' ')), sterkte, merk: MERKEN[voorVorm[merkIndex].toUpperCase()] };
  }
  // Brocacef zet het merk achteraan: "Levothyroxinenat tab 25mcg teva/a"
  const merkNa = woorden
    .slice(voorVorm.length)
    .map((w) => MERKEN[w.toUpperCase().split('/')[0]])
    .find(Boolean);
  if (merkNa && voorVorm.length) return { middel: titel(voorVorm.join(' ')), sterkte, merk: merkNa };
  if (voorVorm.length >= 2) {
    // onbekend merk: het laatste woord voor de vorm
    return { middel: titel(voorVorm.slice(0, -1).join(' ')), sterkte, merk: titel(voorVorm[voorVorm.length - 1]) };
  }
  if (voorVorm.length === 1) {
    // specialité ("NEXIUM TABLET MSR 20MG"): middel en merk zijn de handelsnaam
    return { middel: titel(voorVorm[0]), sterkte, merk: titel(voorVorm[0]) };
  }
  return { middel: titel(schoon), sterkte, merk: '' };
}

/* ---------------- Sterktes vergelijken ---------------- */

function getal(s: string): number {
  // "1.000" is duizend, "0.125" en "2.5" zijn een decimaal
  if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ''));
  return Number(s.replace(',', '.'));
}

interface Sterkte {
  /** getallen zoals geschreven */
  ruw: number[];
  /** getallen in de basiseenheid (gewicht: microgram) */
  basis: number[];
  soort: string;
  per: string;
}

const NAAR_MCG: Record<string, number> = { mcg: 1, mg: 1000, g: 1_000_000 };

function ontleed(s: string): Sterkte | undefined {
  const tekst = normSterkte(s);
  const m = tekst.match(STERKTE);
  if (!m) {
    // met de hand ingevuld zonder eenheid ("25")
    if (!new RegExp(`^${GETAL}(/${GETAL})*$`).test(tekst)) return undefined;
    const ruw = tekst.split('/').map(getal);
    return { ruw, basis: ruw, soort: '', per: '' };
  }
  const ruw = m[1].split('/').map(getal);
  const eenheid = m[2].toLowerCase();
  const factor = NAAR_MCG[eenheid];
  const per = m[4] ? `${m[3] ? getal(m[3]) : ''}${m[4].toLowerCase().replace('dosis', 'do')}` : '';
  return { ruw, basis: factor ? ruw.map((n) => Number((n * factor).toPrecision(10))) : ruw, soort: factor ? 'mcg' : eenheid, per };
}

/** Zelfde sterkte, zelfde sleutel: "0,025 mg", "25 MCG" en "25 microgram" zijn gelijk. */
export function sterkteSleutel(s: string): string {
  const o = ontleed(s);
  return o ? `${o.basis.join('/')}${o.soort}${o.per ? `/${o.per}` : ''}` : s.trim().toLowerCase();
}

/** Zijn dit zeker twee verschillende sterktes? Ontbreekt er één, dan is dat niet te zeggen (false). */
export function sterkteBotst(a?: string, b?: string): boolean {
  const x = a ? ontleed(a) : undefined;
  const y = b ? ontleed(b) : undefined;
  if (!x || !y) return false;
  if (!x.soort || !y.soort) return x.ruw.join('/') !== y.ruw.join('/');
  if (x.per && y.per && x.per !== y.per) return true;
  return x.soort !== y.soort || x.basis.join('/') !== y.basis.join('/');
}

/** Om op sterkte te sorteren (gewicht in microgram). */
export function sterkteWaarde(s: string): number {
  return ontleed(s)?.basis[0] ?? 0;
}

/** "Levothyroxinenatrium", "Levothyroxinenat" en "Levothyroxine -Na" zijn dezelfde stof. */
function stofSleutel(middel: string): string {
  const s = middel.toLowerCase().replace(/\s+/g, ' ').trim();
  const kort = s.replace(/(?:\s*-\s*na|\s+na|\s*natrium|nat)$/, '');
  return kort.length >= 4 ? kort : s;
}

/** Sleutel voor "zelfde middel + sterkte + merk" (ongeacht hoofdletters en schrijfwijze van de sterkte). */
export function middelSleutel(d: MiddelDelen): string {
  const stof = stofSleutel(d.middel);
  // specialité: het merk is de naam zelf
  const merk = stofSleutel(d.merk) === stof ? stof : d.merk.toLowerCase().replace(/\s+/g, ' ').trim();
  return [stof, sterkteSleutel(d.sterkte), merk].join('|');
}
