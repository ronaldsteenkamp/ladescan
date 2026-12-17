/**
 * Minimale lezer voor .xlsx-bestanden (Office Open XML): leest het eerste werkblad als tabel met tekstcellen.
 *
 * Geen afhankelijkheid: een .xlsx is een zip-archief met XML. De zip-inhoud wordt uitgepakt met de
 * ingebouwde DecompressionStream ('deflate-raw'), de XML met eenvoudige reguliere expressies gelezen.
 * Bedoeld voor exports met platte tabellen (zoals het lokaal assortiment van Brocacef), niet voor
 * formules, opmaak of meerdere werkbladen.
 */

const EOCD = 0x06054b50;
const CENTRAAL = 0x02014b50;
const LOKAAL = 0x04034b50;

/** Begint de inhoud met een zip-handtekening ("PK\x03\x04")? */
export function isZip(begin: Uint8Array): boolean {
  return begin.length >= 4 && begin[0] === 0x50 && begin[1] === 0x4b && begin[2] === 0x03 && begin[3] === 0x04;
}

interface ZipItem {
  methode: number;
  gecomprimeerd: number;
  offset: number;
}

/** Leest de centrale map van een zip-archief: naam → plaats en compressie van elk bestand. */
function leesZipMap(buf: Uint8Array): Map<string, ZipItem> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  // het einde-record staat in de laatste 22 bytes plus een eventueel commentaar (max. 64 KiB)
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (dv.getUint32(i, true) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Dit is geen geldig Excel-bestand (.xlsx).');
  const aantal = dv.getUint16(eocd + 10, true);
  let pos = dv.getUint32(eocd + 16, true);
  const items = new Map<string, ZipItem>();
  const tekst = new TextDecoder();
  for (let n = 0; n < aantal; n++) {
    if (pos + 46 > buf.length || dv.getUint32(pos, true) !== CENTRAAL) throw new Error('Het Excel-bestand is beschadigd.');
    const methode = dv.getUint16(pos + 10, true);
    const gecomprimeerd = dv.getUint32(pos + 20, true);
    const naamLengte = dv.getUint16(pos + 28, true);
    const extraLengte = dv.getUint16(pos + 30, true);
    const commentaarLengte = dv.getUint16(pos + 32, true);
    const offset = dv.getUint32(pos + 42, true);
    const naam = tekst.decode(buf.subarray(pos + 46, pos + 46 + naamLengte));
    items.set(naam, { methode, gecomprimeerd, offset });
    pos += 46 + naamLengte + extraLengte + commentaarLengte;
  }
  return items;
}

async function pakUit(buf: Uint8Array, item: ZipItem): Promise<string> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(item.offset, true) !== LOKAAL) throw new Error('Het Excel-bestand is beschadigd.');
  const start = item.offset + 30 + dv.getUint16(item.offset + 26, true) + dv.getUint16(item.offset + 28, true);
  const data = buf.slice(start, start + item.gecomprimeerd);
  if (item.methode === 0) return new TextDecoder().decode(data);
  if (item.methode !== 8) throw new Error(`Onbekende compressie (${item.methode}) in het Excel-bestand.`);
  const stroom = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stroom).text();
}

const ENTITEITEN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function ontsnap(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ENTITEITEN[e] ?? m;
  });
}

/** Alle <t>-teksten binnen een stuk XML aan elkaar (gedeelde tekst met opmaak bestaat uit meerdere <r><t>). */
function teksten(xml: string): string {
  let uit = '';
  for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) uit += m[1];
  return ontsnap(uit);
}

function kolomIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0] ?? '';
  let n = 0;
  for (const c of letters) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/** Zoekt het pad van het eerste werkblad via workbook.xml en de relaties. */
function eersteWerkblad(items: Map<string, ZipItem>, workbook?: string, rels?: string): string {
  const rid = workbook && /<sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
  if (rid && rels) {
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      if (m[0].includes(`Id="${rid}"`)) {
        const doel = /Target="([^"]+)"/.exec(m[0])?.[1];
        if (doel) {
          const pad = doel.startsWith('/') ? doel.slice(1) : `xl/${doel}`;
          if (items.has(pad)) return pad;
        }
      }
    }
  }
  const bladen = [...items.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort();
  if (!bladen.length) throw new Error('Geen werkblad gevonden in het Excel-bestand.');
  return bladen[0];
}

/**
 * Leest het eerste werkblad van een .xlsx als rijen met tekstcellen. Lege cellen zijn ''.
 * Getallen komen terug zoals Excel ze opslaat (bijv. een datum als serienummer "46373.59").
 */
export async function leesXlsx(bestand: Blob): Promise<string[][]> {
  const buf = new Uint8Array(await bestand.arrayBuffer());
  if (!isZip(buf)) throw new Error('Dit is geen Excel-bestand (.xlsx).');
  const items = leesZipMap(buf);
  const lees = async (pad: string) => {
    const item = items.get(pad);
    return item ? pakUit(buf, item) : undefined;
  };

  const [workbook, rels, gedeeld] = await Promise.all([
    lees('xl/workbook.xml'),
    lees('xl/_rels/workbook.xml.rels'),
    lees('xl/sharedStrings.xml'),
  ]);
  const tekstLijst = gedeeld ? [...gedeeld.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => teksten(m[1])) : [];
  const blad = await lees(eersteWerkblad(items, workbook, rels));
  if (!blad) throw new Error('Geen werkblad gevonden in het Excel-bestand.');

  const rijen: string[][] = [];
  for (const rij of blad.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
    const attr = rij[1] ?? rij[3] ?? '';
    const nummer = Number(/\br="(\d+)"/.exec(attr)?.[1] ?? rijen.length + 1);
    while (rijen.length < nummer - 1) rijen.push([]);
    const cellen: string[] = [];
    for (const c of (rij[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+\d+)"/.exec(c[1])?.[1];
      const type = /\bt="([^"]+)"/.exec(c[1])?.[1];
      const inhoud = c[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(inhoud)?.[1];
      let waarde = '';
      if (type === 's') waarde = tekstLijst[Number(v)] ?? '';
      else if (type === 'inlineStr') waarde = teksten(inhoud);
      else if (v !== undefined) waarde = ontsnap(v);
      const k = ref ? kolomIndex(ref) : cellen.length;
      while (cellen.length < k) cellen.push('');
      cellen[k] = waarde;
    }
    rijen.push(cellen);
  }
  return rijen;
}

/** Excel-serienummer (dagen sinds 30-12-1899) → "DD-MM-JJJJ UU:MM". */
export function excelDatum(serie: string | number): string | undefined {
  const n = Number(serie);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const d = new Date(Math.round((n - 25569) * 86400) * 1000);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getUTCDate())}-${p(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
