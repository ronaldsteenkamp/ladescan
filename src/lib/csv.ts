/**
 * Flexibele CSV-lezer voor productlijsten uit de G-Standaard/Z-Index of Pharmacom.
 * - herkent het scheidingsteken (; , tab |)
 * - ondersteunt aanhalingstekens en regeleindes binnen velden
 * - raadt welke kolom wat is aan de hand van de kolomnaam
 */
import { isValidGtin, toGtin14 } from './gs1';
import type { Eenheid, Product } from './types';

export type Veld = 'gtin' | 'naam' | 'zi' | 'rvg' | 'hpk' | 'prk' | 'verpakking' | 'eenheid' | 'uitHandel';
export const VELDEN: { veld: Veld; label: string; verplicht: boolean }[] = [
  { veld: 'gtin', label: 'GTIN / EAN', verplicht: true },
  { veld: 'naam', label: 'Productnaam', verplicht: true },
  { veld: 'zi', label: 'ZI-nummer', verplicht: false },
  { veld: 'rvg', label: 'RVG/EU-registratienummer', verplicht: false },
  { veld: 'hpk', label: 'HPK', verplicht: false },
  { veld: 'prk', label: 'PRK', verplicht: false },
  { veld: 'verpakking', label: 'Verpakkingsgrootte', verplicht: false },
  { veld: 'eenheid', label: 'Eenheid (stuks, ml, g)', verplicht: false },
  { veld: 'uitHandel', label: 'Datum uit de handel', verplicht: false },
];

export type Koppeling = Partial<Record<Veld, number>>;

const SYNONIEMEN: Record<Veld, string[]> = {
  gtin: ['gtin', 'gtin14', 'gtincode', 'ean', 'ean13', 'eancode', 'barcode', 'streepjescode', 'artikelean', 'eannummer', 'gtinnummer'],
  naam: [
    'naam',
    'productnaam',
    'omschrijving',
    'artikelnaam',
    'artikelomschrijving',
    'naamartikel',
    'etiketnaam',
    'handelsproduct',
    'handelsproductnaam',
    'hpknaam',
    'productomschrijving',
    'description',
    'name',
    'nmnaam',
    'atnaam',
    'volledigenaam',
  ],
  zi: ['zi', 'zinummer', 'zinr', 'zicode', 'zindex', 'zindexnummer', 'atkode', 'artikelcode', 'zinummerartikel'],
  rvg: [
    'rvg',
    'rvgnummer',
    'rvgnr',
    'rvgeu',
    'rvgeunummer',
    'registratienummer',
    'regnr',
    'registratie',
    'eunummer',
    'eu',
    'rvgeuregistratienummer',
    'rvgofeu',
  ],
  hpk: ['hpk', 'hpkode', 'hpkcode', 'hpknummer', 'handelsproductcode', 'hpknr'],
  prk: ['prk', 'prkode', 'prkcode', 'prknummer', 'prknr', 'voorschrijfproductcode'],
  verpakking: [
    // G-Standaard: totale inhoud van het artikel, bijv. "100 ST"
    'inkoophoeveelheid',
    'verpakking',
    'verpakkingsgrootte',
    'aantal',
    'aantalstuks',
    'inhoud',
    'hoeveelheid',
    'stuks',
    'verpakkingshoeveelheid',
    'hoeveelheidperverpakking',
    'aantalperverpakking',
    'verpakkingsinhoud',
    'packsize',
    'grootte',
  ],
  eenheid: ['eenheid', 'basiseenheid', 'eenheidverpakking', 'verpakkingseenheid', 'hpkeenheid', 'inkoopeenheid', 'unit', 'eh'],
  uitHandel: ['datumuitdehandel', 'uitdehandel', 'datumuithandel', 'uithandel', 'uithandeldatum', 'vervaldatumartikel'],
};

/**
 * G-Standaard-kolommen die op een synoniem beginnen maar iets anders betekenen
 * ("Aantal deelverpakkingen", "Hoeveelheid per deelverpakking", "Aantal DDD's per verpakking"):
 * nooit op het begin van de naam koppelen, wel als de gebruiker ze zelf kiest.
 */
const NIET_OP_BEGIN = /^(aantaldeelverpakking|aantalddd|hoeveelheidperdeelverpakking)/;

export function normHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]/g, '');
}

/** Leest bytes als UTF-8 en valt terug op Windows-1252 (veel Windows-exports). */
export function decodeer(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

export function raadScheidingsteken(text: string): string {
  const regels = text
    .split(/\r?\n/)
    .filter((r) => r.trim())
    .slice(0, 20);
  let beste = ';';
  let besteScore = -1;
  for (const sep of [';', ',', '\t', '|']) {
    const tellingen = regels.map((r) => splitRegel(r, sep).length);
    if (tellingen.length === 0) continue;
    const eerste = tellingen[0];
    if (eerste < 2) continue;
    const gelijk = tellingen.filter((n) => n === eerste).length;
    const score = gelijk * 100 + eerste;
    if (score > besteScore) {
      besteScore = score;
      beste = sep;
    }
  }
  return beste;
}

function splitRegel(regel: string, sep: string): string[] {
  return parseCsv(regel, sep)[0] ?? [];
}

/** RFC 4180-achtige parser. */
export function parseCsv(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let veld = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          veld += '"';
          i++;
        } else inQuotes = false;
      } else veld += c;
    } else if (c === '"' && veld === '') {
      inQuotes = true;
    } else if (c === sep) {
      row.push(veld);
      veld = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(veld);
      veld = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else veld += c;
  }
  row.push(veld);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows;
}

export function raadKoppeling(headers: string[]): Koppeling {
  const norm = headers.map(normHeader);
  const k: Koppeling = {};
  const gebruikt = new Set<number>();
  for (const { veld } of VELDEN) {
    // eerst exacte match, dan "begint met"
    let idx = norm.findIndex((h, i) => !gebruikt.has(i) && SYNONIEMEN[veld].includes(h));
    if (idx === -1)
      idx = norm.findIndex(
        (h, i) =>
          !gebruikt.has(i) && h.length > 1 && !NIET_OP_BEGIN.test(h) && SYNONIEMEN[veld].some((s) => s.length > 2 && h.startsWith(s)),
      );
    if (idx !== -1) {
      k[veld] = idx;
      gebruikt.add(idx);
    }
  }
  return k;
}

/** Herkent een kopregel: geen cel is een geldige GTIN. */
export function heeftKopregel(eerste: string[]): boolean {
  return !eerste.some((c) => {
    const d = c.replace(/\D/g, '');
    return d.length >= 8 && isValidGtin(d);
  });
}

export interface CsvAnalyse {
  scheiding: string;
  kop: string[];
  regels: string[][];
  koppeling: Koppeling;
  heeftKop: boolean;
}

export function analyseer(text: string): CsvAnalyse {
  const scheiding = raadScheidingsteken(text);
  const alle = parseCsv(text, scheiding);
  const heeftKop = alle.length > 0 && heeftKopregel(alle[0]);
  const kop = heeftKop ? alle[0].map((h) => h.trim()) : (alle[0] ?? []).map((_, i) => `Kolom ${i + 1}`);
  const regels = heeftKop ? alle.slice(1) : alle;
  return { scheiding, kop, regels, koppeling: heeftKop ? raadKoppeling(kop) : {}, heeftKop };
}

const EENHEDEN =
  'tabletten|tablet|tabl|tbl|tabs|capsules|capsule|caps|stuks|stuk|st|ovules|ovule|ovula|zetpillen|zetpil|supp|dragees|dragee|sachets|sachet|zakjes|zakje|pleisters|pleister|ampullen|ampul|flacons|inhalaties|doses|dosis|kauwtabletten|smelttabletten|bruistabletten|zuigtabletten|pastilles|wegwerpspuiten|spuiten|pennen';
const PAKRE = new RegExp(`(\\d+)\\s*(?:x\\s*(\\d+)\\s*)?(?:${EENHEDEN})\\b`, 'gi');

/** Haalt de verpakkingsgrootte uit een productnaam, bijv. "90 tabletten" → 90, "2x14 caps" → 28. */
export function verpakkingUitNaam(naam: string): number | undefined {
  let laatste: number | undefined;
  for (const m of naam.matchAll(PAKRE)) {
    const n = m[2] ? Number(m[1]) * Number(m[2]) : Number(m[1]);
    if (n > 0 && n < 10000) laatste = n;
  }
  return laatste;
}

function getal(s: string | undefined): number | undefined {
  if (!s) return undefined;
  const n = Number(s.trim().replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.round(n);
}

/**
 * Hoeveelheid met eventueel de eenheid in dezelfde cel, zoals de G-Standaard die toont ("100 ST", "2,5 ML").
 * Een kale waarde ("30") geeft alleen het getal.
 */
export function hoeveelheid(s: string | undefined): { n?: number; eenheid?: Eenheid } {
  const m = /^\s*(\d[\d.]*(?:,\d+)?)\s*([A-Za-z]*)\.?\s*$/.exec(s ?? '');
  if (!m) return {};
  return { n: getal(m[1]), eenheid: m[2] ? normEenheid(m[2]) : undefined };
}

/** Datum als JJJJ-MM-DD uit "31-12-2026", "31/12/2026", "2026-12-31" of "20261231" (vaste-breedte-exports). */
export function normDatum(s: string | undefined): string | undefined {
  const t = (s ?? '').trim();
  const nl = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  const iso8601 = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t) ?? /^(\d{4})(\d{2})(\d{2})$/.exec(t);
  const delen = nl ? [nl[3], nl[2], nl[1]] : iso8601 ? [iso8601[1], iso8601[2], iso8601[3]] : undefined;
  if (!delen) return undefined;
  const [j, m, d] = delen;
  if (/^0+$/.test(j + m + d)) return undefined; // lege datum in vaste breedte
  const iso = `${j}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso ? undefined : iso;
}

/** Is het artikel op `vandaag` (JJJJ-MM-DD) uit de handel? */
export function isUitHandel(p: { uitHandel?: string }, vandaag = new Date().toISOString().slice(0, 10)): boolean {
  return !!p.uitHandel && p.uitHandel <= vandaag;
}

export function normZi(s: string | undefined): string | undefined {
  const d = (s ?? '').replace(/\D/g, '');
  if (!d || /^0+$/.test(d)) return undefined;
  return d.padStart(8, '0');
}

export function normRvg(s: string | undefined): string | undefined {
  const t = (s ?? '')
    .trim()
    .toUpperCase()
    .replace(/^RVG\s*/, '');
  return t || undefined;
}

/** Herkent stuks, ml of g uit een eenheidscel ("ST", "stuk", "ML", "milliliter", "GR", "gram"). */
export function normEenheid(s: string | undefined): Eenheid | undefined {
  const t = (s ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (!t) return undefined;
  if (['ml', 'milliliter', 'mlr'].includes(t)) return 'ml';
  if (['g', 'gr', 'gram'].includes(t)) return 'g';
  if (['st', 'stk', 'stuk', 'stuks', 'stks', 'pce', 'pcs', 'tabl', 'caps'].includes(t)) return 'stuks';
  return undefined;
}

export type OvergeslagenSoort = 'gtin_ongeldig' | 'excel' | 'geen_naam' | 'dubbel';

export interface ImportResultaat {
  producten: Product[];
  overgeslagen: { regel: number; reden: string; soort?: OvergeslagenSoort }[];
}

/**
 * Zet regels om in producten. Ongeldige GTIN's (controlecijfer) en dubbele GTIN's worden overgeslagen
 * en apart geteld; bij een dubbele GTIN telt de laatste regel (zoals voorheen: die overschreef de eerdere).
 */
export function maakProducten(a: Pick<CsvAnalyse, 'regels' | 'heeftKop'>, k: Koppeling): ImportResultaat {
  const producten: Product[] = [];
  const overgeslagen: ImportResultaat['overgeslagen'] = [];
  const gezien = new Map<string, { regel: number; idx: number }>();
  const offset = a.heeftKop ? 2 : 1;
  a.regels.forEach((r, i) => {
    const regel = i + offset;
    const cel = (v: Veld) => (k[v] !== undefined ? (r[k[v]] ?? '').trim() : undefined);
    const rawGtin = cel('gtin') ?? '';
    if (/e\+/i.test(rawGtin)) {
      overgeslagen.push({ regel, reden: 'GTIN in wetenschappelijke notatie (Excel)', soort: 'excel' });
      return;
    }
    const g = rawGtin.replace(/\D/g, '');
    if (!g || !isValidGtin(g)) {
      overgeslagen.push({ regel, reden: `Ongeldige GTIN "${rawGtin}"`, soort: 'gtin_ongeldig' });
      return;
    }
    const naam = cel('naam');
    if (!naam) {
      overgeslagen.push({ regel, reden: 'Geen naam', soort: 'geen_naam' });
      return;
    }
    const gtin = toGtin14(g);
    const eerder = gezien.get(gtin);
    const p: Product = { gtin, naam };
    const zi = normZi(cel('zi'));
    if (zi) p.zi = zi;
    const rvg = normRvg(cel('rvg'));
    if (rvg) p.rvg = rvg;
    const hpk = cel('hpk');
    if (hpk) p.hpk = hpk.replace(/\D/g, '') || hpk;
    const prk = cel('prk');
    if (prk) p.prk = prk.replace(/\D/g, '') || prk;
    const hv = hoeveelheid(cel('verpakking'));
    const vp = hv.n ?? verpakkingUitNaam(naam);
    if (vp) p.verpakking = vp;
    // eigen eenheidskolom gaat vóór de eenheid in de hoeveelheidscel
    const eh = normEenheid(cel('eenheid')) ?? hv.eenheid;
    if (eh) p.eenheid = eh;
    const uit = normDatum(cel('uitHandel'));
    if (uit) p.uitHandel = uit;
    if (eerder) {
      overgeslagen.push({ regel: eerder.regel, reden: `GTIN ${gtin} staat later nog eens (regel ${regel}); die telt`, soort: 'dubbel' });
      producten[eerder.idx] = p;
      gezien.set(gtin, { regel, idx: eerder.idx });
      return;
    }
    gezien.set(gtin, { regel, idx: producten.length });
    producten.push(p);
  });
  return { producten, overgeslagen };
}
