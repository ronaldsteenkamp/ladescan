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

const STERKTE =
  /(\d+(?:[.,]\d+)?(?:\/\d+(?:[.,]\d+)?)*)\s*(MCG|µG|UG|MG|G|ML|%|IE|E|MMOL)(?:\s*\/\s*(\d+(?:[.,]\d+)?)?\s*(ML|G|DOSIS|ST|UUR|DO))?\b/i;

function titel(woord: string): string {
  if (woord.length <= 2) return woord.toUpperCase();
  return woord
    .toLowerCase()
    .split(/([-\s])/)
    .map((d) => (d.length ? d[0].toUpperCase() + d.slice(1) : d))
    .join('');
}

/** "20MG" → "20 mg", "47,5MG" → "47,5 mg", "100MCG/DO" → "100 mcg/do" */
export function normSterkte(s: string): string {
  const m = s.match(STERKTE);
  if (!m) return s.trim().toLowerCase();
  const eenheid = m[2].toUpperCase() === 'UG' || m[2] === 'µG' ? 'mcg' : m[2].toUpperCase() === 'IE' ? 'IE' : m[2].toLowerCase();
  const per = m[4] ? `/${m[3] ?? ''}${m[3] ? ' ' : ''}${m[4].toLowerCase()}` : '';
  return `${m[1]} ${eenheid}${per}`;
}

/** Splits een productnaam. Onbekende delen blijven leeg. */
export function splitsProductnaam(naam: string, extra?: { sterkte?: string }): MiddelDelen {
  const schoon = naam.replace(/\s+/g, ' ').trim();
  const sterkteMatch = schoon.match(STERKTE);
  const sterkte = extra?.sterkte ? normSterkte(extra.sterkte) : sterkteMatch ? normSterkte(sterkteMatch[0]) : '';
  const woorden = schoon.replace(STERKTE, ' ').split(' ').filter(Boolean);
  const voorVorm: string[] = [];
  for (const w of woorden) {
    const k = w.toUpperCase().replace(/[.,]$/, '');
    if (VORMEN.has(k) || /^\d/.test(k)) break;
    voorVorm.push(w);
  }
  // merk: het eerste bekende merkwoord
  const merkIndex = voorVorm.findIndex((w) => MERKEN[w.toUpperCase()]);
  if (merkIndex > 0) {
    return { middel: titel(voorVorm.slice(0, merkIndex).join(' ')), sterkte, merk: MERKEN[voorVorm[merkIndex].toUpperCase()] };
  }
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

/** Sleutel voor "zelfde middel + sterkte + merk" (hoofdletterongevoelig). */
export function middelSleutel(d: MiddelDelen): string {
  return [d.middel, d.sterkte, d.merk].map((s) => s.toLowerCase().replace(/\s+/g, ' ').trim()).join('|');
}
