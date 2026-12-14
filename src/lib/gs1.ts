/**
 * GS1-parser voor de DataMatrix-codes (FMD) op geneesmiddelverpakkingen
 * en voor gewone EAN-13/EAN-8/UPC-A streepjescodes.
 *
 * Ondersteunt:
 * - AI 01 (GTIN-14), 21 (serienummer), 10 (lot), 17 (vervaldatum JJMMDD)
 * - AI 710–714 (NHRN, nationaal nummer)
 * - Scheidingsteken GS (ASCII 29) en de gangbare tekstuele weergaven ervan
 * - Symbologie-prefix ]d2 / ]C1 / ]Q3 en een voorloop-FNC1
 * - AI's in willekeurige volgorde
 * - Leesbare notatie met haakjes: (01)…(21)…
 */

export const GS = '\u001d';

export interface Gs1Data {
  /** 'gs1' = DataMatrix/GS1-128 met AI's, 'ean' = losse EAN/UPC zonder serienummer */
  type: 'gs1' | 'ean';
  /** GTIN-14 (altijd 14 cijfers, aangevuld met voorloopnullen) */
  gtin: string;
  serial?: string;
  lot?: string;
  /** Vervaldatum als ISO-datum JJJJ-MM-DD (dag 00 → laatste dag van de maand) */
  expiry?: string;
  /** Ruwe waarde van AI 17 zoals in de code (JJMMDD) */
  expiryRaw?: string;
  /** Nationaal nummer (NHRN), als aanwezig */
  nhrn?: { ai: string; value: string };
  /** Alle gelezen AI's met hun waarde */
  ais: Record<string, string>;
  /** Waarschuwingen die het lezen niet blokkeren */
  warnings: string[];
  raw: string;
}

export type Gs1Result = { ok: true; data: Gs1Data } | { ok: false; reason: string; raw: string };

interface AiDef {
  /** vaste lengte van de waarde, of undefined bij variabele lengte */
  fixed?: number;
  /** maximale lengte bij variabele lengte */
  max?: number;
  numeric?: boolean;
}

/** Tabel met de AI's die op verpakkingen voorkomen (en een ruime marge eromheen). */
function aiDef(ai: string): AiDef | undefined {
  const two = ai.slice(0, 2);
  switch (two) {
    case '00':
      return { fixed: 18, numeric: true };
    case '01':
    case '02':
    case '03':
      return { fixed: 14, numeric: true };
    case '11':
    case '12':
    case '13':
    case '15':
    case '16':
    case '17':
      return { fixed: 6, numeric: true };
    case '20':
      return { fixed: 2, numeric: true };
    case '10':
    case '21':
    case '22':
      return { max: 20 };
    case '30':
    case '37':
      return { max: 8, numeric: true };
    case '90':
    case '91':
    case '92':
    case '93':
    case '94':
    case '95':
    case '96':
    case '97':
    case '98':
    case '99':
      return { max: 90 };
  }
  return undefined;
}

/** Lengte van de AI-code zelf (2, 3 of 4 cijfers) voor de AI's die we kennen. */
function aiLength(s: string, pos: number): number | undefined {
  const two = s.slice(pos, pos + 2);
  if (aiDef(two)) return 2;
  const three = s.slice(pos, pos + 3);
  if (/^71[0-4]$/.test(three)) return 3; // NHRN
  if (/^24[01]$/.test(three) || three === '250' || three === '251' || three === '253' || three === '254') return 3;
  if (/^3[1-6]\d$/.test(three)) return 4; // maten/gewichten 31nn–36nn
  if (/^703$/.test(three)) return 4;
  return undefined;
}

function defForLongAi(ai: string): AiDef | undefined {
  if (ai.length === 2) return aiDef(ai);
  if (/^71[0-4]$/.test(ai)) return { max: 20 };
  if (ai === '240' || ai === '241' || ai === '250' || ai === '251') return { max: 30 };
  if (ai === '253') return { max: 30 };
  if (ai === '254') return { max: 20 };
  if (/^3[1-6]\d\d$/.test(ai)) return { fixed: 6, numeric: true };
  if (/^703\d$/.test(ai)) return { max: 30 };
  return undefined;
}

/** GS1 modulo-10 controlecijfer voor een reeks cijfers (zonder het controlecijfer). */
export function gs1CheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48;
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

/** Controleert of een GTIN (8, 12, 13 of 14 cijfers) een geldig controlecijfer heeft. */
export function isValidGtin(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  return gs1CheckDigit(code.slice(0, -1)) === Number(code[code.length - 1]);
}

/** Vult een GTIN-8/12/13 aan tot GTIN-14. */
export function toGtin14(code: string): string {
  return code.padStart(14, '0');
}

/**
 * Zet JJMMDD om naar een ISO-datum. Eeuw volgens de GS1-regel (glijdend venster:
 * −49 t/m +50 jaar rond het referentiejaar). Dag 00 = laatste dag van de maand.
 */
export function parseGs1Date(yymmdd: string, reference: Date = new Date()): string | undefined {
  if (!/^\d{6}$/.test(yymmdd)) return undefined;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  let dd = Number(yymmdd.slice(4, 6));
  if (mm < 1 || mm > 12) return undefined;

  const refYear = reference.getFullYear();
  const refCentury = Math.floor(refYear / 100) * 100;
  const diff = yy - (refYear % 100);
  let year = refCentury + yy;
  if (diff >= 51) year -= 100;
  else if (diff <= -50) year += 100;

  const lastDay = new Date(Date.UTC(year, mm, 0)).getUTCDate();
  if (dd === 0) dd = lastDay;
  if (dd < 1 || dd > lastDay) return undefined;
  return `${year}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/** Haalt symbologie-prefixen en voorloop-FNC1 weg en zet tekstuele GS-weergaven om naar ASCII 29. */
export function normalizeRaw(raw: string): string {
  let s = raw.trim();
  // Tekstuele weergaven van het GS-teken door sommige scanners/toetsenbord-wedges
  s = s.replace(/<GS>|\{GS\}|\[GS\]|\\x1[dD]|\\u001[dD]|↔|␝/g, GS);
  // Symbologie-identifier (]d2 = GS1 DataMatrix, ]C1 = GS1-128, ]Q3 = GS1 QR, ]e0 = DataBar)
  s = s.replace(/^\][A-Za-z][0-9]/, '');
  // Voorloop-FNC1 (als GS of als 'è' in sommige keyboard-layouts) of FNC1-teken 232
  // eslint-disable-next-line no-control-regex -- GS (0x1D) is het FNC1-scheidingsteken van GS1
  s = s.replace(/^[\u001dè]+/, '');
  // Afsluitende GS-tekens zijn betekenisloos
  // eslint-disable-next-line no-control-regex -- GS (0x1D) is het FNC1-scheidingsteken van GS1
  s = s.replace(/[\u001d]+$/, '');
  return s;
}

/** Leest een code in haakjesnotatie: (01)08712755205976(17)310600(10)LOT */
function parseBracketed(s: string): Record<string, string> | string {
  const ais: Record<string, string> = {};
  const re = /\((\d{2,4})\)([^(]*)/g;
  let m: RegExpExecArray | null;
  let consumed = 0;
  while ((m = re.exec(s)) !== null) {
    if (m.index !== consumed) return 'Onverwachte tekens in haakjesnotatie';
    // eslint-disable-next-line no-control-regex -- GS (0x1D) is het FNC1-scheidingsteken van GS1
    ais[m[1]] = m[2].replace(/\u001d/g, '');
    consumed = re.lastIndex;
  }
  if (consumed !== s.length) return 'Onvolledige haakjesnotatie';
  return ais;
}

function parseElementString(s: string, warnings: string[]): Record<string, string> | string {
  const ais: Record<string, string> = {};
  let pos = 0;
  while (pos < s.length) {
    if (s[pos] === GS) {
      pos++;
      continue;
    }
    const len = aiLength(s, pos);
    if (!len) return `Onbekende AI bij positie ${pos} ("${s.slice(pos, pos + 4)}")`;
    const ai = s.slice(pos, pos + len);
    const def = defForLongAi(ai);
    if (!def) return `Onbekende AI ${ai}`;
    pos += len;

    let value: string;
    if (def.fixed) {
      value = s.slice(pos, pos + def.fixed);
      if (value.length !== def.fixed || value.includes(GS)) return `AI ${ai} is te kort`;
      pos += def.fixed;
    } else {
      const end = s.indexOf(GS, pos);
      value = end === -1 ? s.slice(pos) : s.slice(pos, end);
      pos = end === -1 ? s.length : end + 1;
      if (def.max && value.length > def.max) {
        // Waarschijnlijk een ontbrekend GS-teken; houd het begin aan en sla de rest van dit veld over
        warnings.push(`AI ${ai} is langer dan ${def.max} tekens; afgekapt`);
        value = value.slice(0, def.max);
      }
    }
    if (def.numeric && !/^\d+$/.test(value)) return `AI ${ai} bevat niet-cijfers`;
    if (value.length === 0) return `AI ${ai} is leeg`;
    if (ais[ai] !== undefined && ais[ai] !== value) return `AI ${ai} komt dubbel voor met verschillende waarden`;
    ais[ai] = value;
  }
  return ais;
}

/**
 * Ontleedt de inhoud van een gescande code.
 * @param raw tekst zoals de scanner die teruggeeft
 * @param reference referentiedatum voor de eeuwbepaling van vervaldatums (voor tests)
 */
export function parseCode(raw: string, reference: Date = new Date()): Gs1Result {
  const s = normalizeRaw(raw);
  if (!s) return { ok: false, reason: 'Lege code', raw };

  // Losse EAN-13 / EAN-8 / UPC-A / GTIN-14 zonder AI's
  if (/^\d{8}$|^\d{12,13}$/.test(s)) {
    if (!isValidGtin(s)) return { ok: false, reason: 'Ongeldig controlecijfer', raw };
    return {
      ok: true,
      data: { type: 'ean', gtin: toGtin14(s), ais: {}, warnings: [], raw },
    };
  }

  const warnings: string[] = [];
  const parsed = s.startsWith('(') ? parseBracketed(s) : parseElementString(s, warnings);
  if (typeof parsed === 'string') return { ok: false, reason: parsed, raw };

  const gtin = parsed['01'] ?? parsed['02'];
  if (!gtin) return { ok: false, reason: 'Geen GTIN (AI 01) gevonden', raw };
  if (!/^\d{14}$/.test(gtin)) return { ok: false, reason: 'GTIN heeft geen 14 cijfers', raw };
  if (!isValidGtin(gtin)) return { ok: false, reason: 'Ongeldig GTIN-controlecijfer', raw };

  const data: Gs1Data = { type: 'gs1', gtin, ais: parsed, warnings, raw };
  if (parsed['21']) data.serial = parsed['21'];
  if (parsed['10']) data.lot = parsed['10'];
  if (parsed['17']) {
    data.expiryRaw = parsed['17'];
    const iso = parseGs1Date(parsed['17'], reference);
    if (iso) data.expiry = iso;
    else warnings.push(`Ongeldige vervaldatum ${parsed['17']}`);
  }
  for (const ai of ['710', '711', '712', '713', '714']) {
    if (parsed[ai]) {
      data.nhrn = { ai, value: parsed[ai] };
      break;
    }
  }
  return { ok: true, data };
}

/** Sleutel van een uniek doosje: GTIN + serienummer (alleen bij codes met serienummer). */
export function boxKey(d: Pick<Gs1Data, 'gtin' | 'serial'>): string | undefined {
  return d.serial ? `${d.gtin}|${d.serial}` : undefined;
}

/** Nederlandse weergave MM-JJJJ (of DD-MM-JJJJ) van een ISO-datum. */
export function formatExpiry(iso: string | undefined, withDay = false): string {
  if (!iso) return 'onbekend';
  const [y, m, d] = iso.split('-');
  return withDay ? `${d}-${m}-${y}` : `${m}-${y}`;
}
