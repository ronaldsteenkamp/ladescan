/**
 * Verzonnen testproducten. Geen echte taxe- of G-Standaard-gegevens (die vallen onder de Z-Index-licentie).
 * GTIN's hebben een geldig controlecijfer, verder zijn namen, ZI- en RVG-nummers fictief.
 */
export function gtin14(body13: string): string {
  const d = body13.split('').map(Number);
  const som = d.reduce((s, x, i) => s + x * (i % 2 === 0 ? 3 : 1), 0);
  return body13 + ((10 - (som % 10)) % 10);
}

export const TESTPRODUCTEN = [
  { gtin: gtin14('0871000000001'), naam: 'Testamol 500 mg 50 tabletten', zi: '90000011', rvg: '99001', hpk: '9100001', verpakking: 50 },
  {
    gtin: gtin14('0871000000002'),
    naam: 'Fictivastatine 20 mg 30 tabletten',
    zi: '90000028',
    rvg: '99002',
    hpk: '9100002',
    verpakking: 30,
  },
  {
    gtin: gtin14('0871000000003'),
    naam: 'Voorbeeldazol 40 mg 2x14 capsules',
    zi: '90000035',
    rvg: 'EU/1/99/003',
    hpk: '9100003',
    verpakking: 28,
  },
  {
    gtin: gtin14('0871000000004'),
    naam: 'Proefsiroop 100 ml',
    zi: '90000042',
    rvg: '99004',
    hpk: '9100004',
    verpakking: 100,
    eenheid: 'ml' as const,
  },
];

/** CSV zoals een Pharmacom-/G-Standaard-export eruit zou kunnen zien (puntkomma, kopregel). */
export function testCsv(aantal = TESTPRODUCTEN.length): string {
  const kop = 'GTIN;Artikelomschrijving;ZI-nummer;RVG-nummer;HPK;Verpakkingsgrootte;Eenheid';
  const regels: string[] = [];
  for (let i = 0; i < aantal; i++) {
    const p = TESTPRODUCTEN[i % TESTPRODUCTEN.length];
    const gtin = i < TESTPRODUCTEN.length ? p.gtin : gtin14(`088${String(1_000_000_000 + i).slice(-10)}`);
    regels.push(
      [gtin, `${p.naam} (${i})`, String(90_000_000 + i), p.rvg, p.hpk, p.verpakking, 'eenheid' in p ? p.eenheid : 'ST'].join(';'),
    );
  }
  return [kop, ...regels].join('\r\n');
}

// ---- Pharmacom-rapport (nagemaakt) ------------------------------------------------------

export interface RapportArtikel {
  intnr: string;
  groep?: string;
  inkoophv?: string;
  etiketnaam: string;
  naam: string;
  zi?: string;
  hpk?: string;
  mks?: string;
  rvg?: string;
  uit?: string;
}

/** Verzonnen artikelen (niet uit de taxe); ZI/HPK passen bij TESTPRODUCTEN waar dat kan. */
export const RAPPORTARTIKELEN: RapportArtikel[] = [
  {
    intnr: 'T0001',
    groep: 'SP',
    inkoophv: '50ST',
    etiketnaam: 'TESTAMOL TABL 500MG',
    naam: 'TESTAMOL TABLET 500MG',
    zi: '90000011',
    hpk: '91000011',
    rvg: '99001',
  },
  {
    intnr: 'T0002',
    groep: 'SP',
    inkoophv: '30ST',
    etiketnaam: 'FICTIVASTATINE TABL 20MG',
    naam: 'FICTIVASTATINE FICTIEF TABLET FILMOMHULD 20MG',
    zi: '90000028',
    hpk: '91000028',
    mks: '9100002',
    rvg: '99002//12345',
  },
  {
    intnr: 'T0003',
    groep: 'SP',
    inkoophv: '100ML',
    etiketnaam: 'PROEFSIROOP 5MG/ML',
    naam: 'PROEFSIROOP DRANK 5MG/ML FLACON 100ML',
    zi: '90000042',
    hpk: '91000042',
    rvg: '99004',
  },
  {
    intnr: 'T0004',
    groep: 'SP',
    inkoophv: '30G',
    etiketnaam: 'VERZINZALF 1%',
    naam: 'VERZINZALF CREME 10MG/G',
    zi: '90000059',
    hpk: '91000059',
  },
  {
    intnr: 'T0005',
    groep: 'SP',
    inkoophv: '20ST',
    etiketnaam: 'OUDOXINE TABL 10MG',
    naam: 'OUDOXINE TABLET 10MG',
    zi: '90000066',
    hpk: '91000066',
    rvg: '99006',
    uit: '31-10-2010',
  },
  { intnr: '55602', groep: 'ZI', etiketnaam: 'MEDICATIEBEOORDELING', naam: 'MEDICATIEBEOORDELING' },
];

function kolom(s: string, breedte: number, rechts = false): string {
  const t = s.slice(0, breedte);
  return rechts ? t.padStart(breedte) : t.padEnd(breedte);
}

/** Nagemaakt Pharmacom-rapport met dezelfde vaste kolommen, kopregels en regeleinden (CRLF) als het echte. */
export function pharmacomRapport(artikelen = RAPPORTARTIKELEN, soort: 'assortiment' | 'taxe' = 'assortiment', perBlad = 3): string {
  const titel = soort === 'assortiment' ? 'Apotheek assortiment ' : 'Overzicht taxebestand';
  const streep = '-'.repeat(127);
  const kop = (blad: number) => [
    `Pharmacom    Testapotheek De Proef          ${titel}                              999/XX 14-12-2026 14:24 BLAD ${String(blad).padStart(3)}`,
    streep,
  ];
  const kolomkop = [
    'Intnr Groep Memo/st  Inkoophv WOG  Etiketnaam                  Naam                                               Datum uit Dsp',
    '          Cod:               HP-nr  PP-nr  BP-nr    ZI-nr      HPK-nr MKS-nr  RVG-nummers    Fabr. Label I Lvh    GPK',
    '          Ver:   Rekenhv W   Ink-pr  Verg-pr    Ref-pr      Decl-pr  Epr-I   Epr-H   Epr-Z   Epr-P B K',
    streep,
  ];
  const regels: string[] = [
    ' ',
    ...kop(1),
    ' ',
    'Selectie Memo               :       t/m zzzzz',
    ' ',
    'Alleen vervallen preparaten : N',
    streep,
    ' ',
  ];
  artikelen.forEach((a, i) => {
    if (i % perBlad === 0) regels.push(...kop(Math.floor(i / perBlad) + 2), ...kolomkop);
    regels.push(
      kolom(a.intnr, 5) +
        ' ' +
        kolom(a.groep ?? '', 6) +
        kolom('', 9) +
        kolom(a.inkoophv ?? '', 8, true) +
        ' ' +
        kolom('R', 5) +
        kolom(a.etiketnaam, 28) +
        kolom(a.naam, 51) +
        (a.uit ? `K/${a.uit}` : ''),
    );
    const cod =
      '          Cod:               123456 012345 023456 M ' +
      (a.zi ? kolom(a.zi, 8) + ' ' + kolom(a.hpk ?? '', 8) : ' '.repeat(17)) +
      ' ' +
      kolom(a.mks ?? '', 7) +
      ' ' +
      kolom(a.rvg ?? '', 15) +
      'TST01 1     00012345';
    regels.push(a.zi ? cod : '          Cod:               953811');
    regels.push('          Ver:      5ST  w    12.34    12.34       .      12.340000');
    regels.push('          Inf: Ga-C: 029;');
    regels.push('  disp');
    regels.push(streep);
  });
  return regels.join('\r\n') + '\r\n';
}

export interface InventarisArtikel {
  lokatie: string;
  intnr: string;
  kontr?: string;
  naam: string;
  verpakking: string;
  vol?: number;
  los?: number;
  opRecept?: number;
  min?: number;
  /** bestelwijze; standaard H als er een minimum is */
  wijze?: string;
  /** bestelhoeveelheid; standaard 1 */
  hoeveelheid?: number;
}

/** Verzonnen voorraad; intnr/RVG passen bij RAPPORTARTIKELEN en TESTPRODUCTEN waar dat kan. */
export const INVENTARISARTIKELEN: InventarisArtikel[] = [
  { lokatie: 'LK', intnr: 'T0001', kontr: '99001', naam: 'TESTAMOL TABLET 500MG', verpakking: '50ST', vol: 3, los: 12 },
  { lokatie: 'LK', intnr: 'T0002', kontr: '99002', naam: 'FICTIVASTATINE FICTIEF TABLET FILMOMHULD 20MG', verpakking: '30ST', vol: 2 },
  {
    lokatie: 'LK',
    intnr: 'T0003',
    kontr: '99004',
    naam: 'PROEFSIROOP DRANK 5MG/ML FLACON 100ML',
    verpakking: '100ML',
    vol: 1,
    opRecept: 100,
  },
  { lokatie: 'LK', intnr: 'T0007', kontr: '99007', naam: 'NERGENSOL TABLET 5MG', verpakking: '20ST', vol: 4, min: 2 },
  { lokatie: 'LK', intnr: 'T0008', kontr: 'T0008', naam: 'LEGEDOOS TABLET 1MG', verpakking: '10ST' },
  { lokatie: 'KK', intnr: 'T0009', kontr: '99009', naam: 'KOELIMAB INJVLST 1MG/ML', verpakking: '1ST', vol: 6 },
  { lokatie: 'HV', intnr: 'T0010', kontr: 'T0010', naam: 'VERZINPLEISTER 10 STUKS', verpakking: '10ST', vol: 9, los: 3 },
];

const LOKATIENAMEN: Record<string, string> = { LK: 'LADEKAST', KK: 'KOELKAST', HV: 'HANDVERKOOP' };

function getalKolom(n: number | undefined, breedte: number): string {
  return (n ? String(n) : '').padStart(breedte);
}

/** Nagemaakt Pharmacom-inventarisatie-overzicht met dezelfde vaste kolommen, kopregels en chargeregels als het echte. */
export function inventarisatieRapport(artikelen = INVENTARISARTIKELEN, perBlad = 4): string {
  const kop = (blad: number) => [
    ` **  INVENTARISATIE - OVERZICHT  **                     Testapotheek De Proef              DD. 16-12-2026  17:11    BLAD: ${String(blad).padStart(3)}`,
    '',
    'LOKATIES    INTERN KONTR.   NAAM                                            VERPAK. AANW ---- HOEVEELHEID ----  MIN.  BEST',
    '            NUMMER NUMMER                                                           VOOR AANGEBROKEN OP RECEPT  VOOR WIJZE',
    '',
  ];
  const regels: string[] = [
    ...kop(1),
    '                   Pharmacom CE        Inventarisatie overzicht',
    '                   ESC:Afbreken',
    ' ',
  ];
  let lokatie = '';
  artikelen.forEach((a, i) => {
    if (i % perBlad === 0) regels.push(...kop(Math.floor(i / perBlad) + 2));
    if (a.lokatie !== lokatie) {
      lokatie = a.lokatie;
      regels.push(' ', `${a.lokatie.padEnd(28)}${LOKATIENAMEN[a.lokatie] ?? 'Onbekend'}`);
    }
    const links = `${a.lokatie.padEnd(12)}${a.intnr.padEnd(5)}  ${(a.kontr ?? a.intnr).padEnd(9)}${a.naam}`;
    const regel =
      links.padEnd(86 - a.verpakking.length) +
      a.verpakking +
      getalKolom(a.vol, 4) +
      getalKolom(a.los, 7) +
      getalKolom(a.opRecept, 10) +
      (a.min || a.wijze ? getalKolom(a.min, 9) + `  ${a.wijze ?? 'H'}${getalKolom(a.hoeveelheid ?? 1, 4)}` : '');
    regels.push(regel.trimEnd());
    if (a.vol || a.los)
      regels.push(`                    Charge X1234      Vervaldatum 31-12-2029 Ontvangst dd. 01-12-2026${getalKolom(a.vol, 5)}`);
  });
  return regels.join('\r\n') + '\r\n';
}

// ---- Excel (.xlsx) ------------------------------------------------------------------------

function crc32(data: Uint8Array): number {
  let c = ~0;
  for (const b of data) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

async function deflateRaw(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stroom = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stroom).arrayBuffer());
}

/** Bouwt een zip-archief zoals Excel het schrijft: lokale koppen, data, centrale map, einde-record. */
async function maakZip(bestanden: { naam: string; inhoud: string; opslaan?: boolean }[]): Promise<Uint8Array<ArrayBuffer>> {
  const enc = new TextEncoder();
  const delen: Uint8Array<ArrayBuffer>[] = [];
  const centraal: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const b of bestanden) {
    const naam = enc.encode(b.naam);
    const ruw = enc.encode(b.inhoud);
    const data = b.opslaan ? ruw : await deflateRaw(ruw);
    const methode = b.opslaan ? 0 : 8;
    const crc = crc32(ruw);
    const lokaal = new DataView(new ArrayBuffer(30));
    lokaal.setUint32(0, 0x04034b50, true);
    lokaal.setUint16(4, 20, true);
    lokaal.setUint16(8, methode, true);
    lokaal.setUint32(14, crc, true);
    lokaal.setUint32(18, data.length, true);
    lokaal.setUint32(22, ruw.length, true);
    lokaal.setUint16(26, naam.length, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(10, methode, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, ruw.length, true);
    c.setUint16(28, naam.length, true);
    c.setUint32(42, offset, true);
    delen.push(new Uint8Array(lokaal.buffer), naam, data);
    centraal.push(new Uint8Array(c.buffer), naam);
    offset += 30 + naam.length + data.length;
  }
  const mapGrootte = centraal.reduce((s, d) => s + d.length, 0);
  const eind = new DataView(new ArrayBuffer(22));
  eind.setUint32(0, 0x06054b50, true);
  eind.setUint16(8, bestanden.length, true);
  eind.setUint16(10, bestanden.length, true);
  eind.setUint32(12, mapGrootte, true);
  eind.setUint32(16, offset, true);
  const alles = [...delen, ...centraal, new Uint8Array(eind.buffer)];
  const uit = new Uint8Array(alles.reduce((s, d) => s + d.length, 0));
  let p = 0;
  for (const d of alles) {
    uit.set(d, p);
    p += d.length;
  }
  return uit;
}

const xmlTekst = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function kolomLetters(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/**
 * Maakt een .xlsx met één werkblad. Tekst gaat via sharedStrings (zoals Excel), getallen als <v>.
 * null = lege cel (wordt weggelaten, zoals Excel doet).
 */
export async function maakXlsx(rijen: (string | number | null)[][]): Promise<Uint8Array<ArrayBuffer>> {
  const gedeeld: string[] = [];
  const index = new Map<string, number>();
  const bladRijen = rijen
    .map((rij, r) => {
      const cellen = rij
        .map((v, k) => {
          if (v === null) return '';
          const ref = `${kolomLetters(k)}${r + 1}`;
          if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
          if (!index.has(v)) {
            index.set(v, gedeeld.length);
            gedeeld.push(v);
          }
          return `<c r="${ref}" t="s"><v>${index.get(v)}</v></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cellen}</row>`;
    })
    .join('');
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  return maakZip([
    { naam: '[Content_Types].xml', inhoud: '<?xml version="1.0"?><Types/>', opslaan: true },
    {
      naam: 'xl/workbook.xml',
      inhoud: `<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Assortiment" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      naam: 'xl/_rels/workbook.xml.rels',
      inhoud:
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    },
    {
      naam: 'xl/sharedStrings.xml',
      inhoud: `<sst ${ns} count="${gedeeld.length}">${gedeeld.map((s) => `<si><t xml:space="preserve">${xmlTekst(s)}</t></si>`).join('')}</sst>`,
    },
    {
      naam: 'xl/worksheets/sheet1.xml',
      inhoud: `<worksheet ${ns}><cols><col min="1" max="2" width="20"/></cols><sheetData>${bladRijen}</sheetData></worksheet>`,
    },
  ]);
}

/**
 * Verzonnen "Lokaal assortiment" van Brocacef, met dezelfde kopregels en kolommen als de echte export.
 * ZI-nummers zijn fictief maar hebben een geldig controlecijfer; 70000017 is een Brocacef-nummer zonder ZI.
 */
export const BROCACEF_RIJEN: (string | number | null)[][] = [
  [],
  ['Lokaal assortiment'],
  ['Aanmaakdatum:', 46373.5921028009],
  ['Lokatie:', 'Testapotheek De Proef, Recept-order'],
  ['Selectie:'],
  ['Inkoopkanaal:', '- Specialite\n- Parallel\n- Generiek\n- Overig'],
  ['Als u dit artikel bestelt: (voorkeurcontrole)', '- Beter renderende artikelen adviseren (Ja)'],
  ['Als u een alternatief artikel bestelt: (voorkeur)', '- Dit artikel altijd adviseren (Ja)'],
  ['Artikelnummer', 'Artikelnaam', 'Inkoop-\nverpakking', 'Voorkeur-\ncontrole', 'Voorkeur', 'Voorkeurreden', 'Assortimentsindeling'],
  [null, null, null, 'Ja', 'Nee', 'Niet leverbaar'],
  ['90000013', 'Testamol tab 500mg              T0001', '50st', 'Ja', 'Standaard', 'Geen voorkeur'],
  ['90000021', 'Probeerpril tab 10mg           12345', '30st eag', 'Merk-gebonden', 'Standaard', 'Geen voorkeur'],
  ['90000021', 'Probeerpril tab 10mg           12345', '30st eag', 'Merk-gebonden', 'Nee', 'Niet leverbaar'],
  ['90000048', 'Verzinzalf creme 10mg/g         nab', '30g tb', 'Nee', 'Standaard', 'Geen voorkeur'],
  ['90000056', 'Oefenpen inj 100e/ml pen      EU/PA', '5x3ml', 'Zelfde inkoopkanaal', 'Ja', 'Parallelvoorkeur'],
  ['90000064', 'Absortest onderleggers 60x90cm 4118', '30st', 'Ja', 'Standaard', 'Geen voorkeur'],
  ['90000072', 'Plaktest zalf 20g', '20g', 'Ja', 'Standaard', 'Geen voorkeur'],
  ['70000017', 'Zelftest covid pakket', '1x25st', 'Ja', 'Standaard', 'Geen voorkeur'],
  ['8712345678906', 'Testpants comfort large      51133', '14st', 'Ja', 'Standaard', 'Geen voorkeur'],
];

/**
 * Verzonnen Pharmacom-lijst met GTIN (zelfde kolommen als de echte export). Inhoud:
 * 90000013 met GTIN · 90000021 met GTIN-8 en dubbele spatie in de naam · 90000048 met fout controlecijfer ·
 * een regel zonder ZI-nummer · 90000013 nog een keer · 90000056 met dezelfde GTIN als de eerste regel.
 */
export const GTINLIJST_RIJEN: string[][] = [
  [
    'LOKATIE',
    'LOKATIENAAM',
    'INTERN NUMMER',
    'KONTR. NUMMER',
    'NAAM',
    'VERPAKKING',
    'AANW VOOR',
    'AANGEBROKEN',
    'OP RECEPT',
    'MIN VOOR',
    'BEST WIJZE',
    'BEST (2e waarde)',
    'GTIN',
    'GTIN status',
    'ZI-nummer',
    'GTIN opmerking',
    'ZI opmerking',
  ],
  [
    'LK',
    'LADEKAST',
    'T0001',
    '99001',
    'TESTAMOL TABLET 500MG',
    '50ST',
    '3',
    '12',
    '',
    '',
    '',
    '',
    '8712345000011',
    'OK',
    '90000013',
    '',
    '',
  ],
  [
    'KK',
    'KOELKAST',
    'T0009',
    'T0009',
    'KOELTEST INJVLST 100E/ML  PEN 3ML',
    '5ST',
    '1',
    '',
    '',
    '',
    '',
    '',
    '12345670',
    'OK',
    '90000021',
    '',
    '',
  ],
  [
    'HV',
    'HANDVERKOOP',
    'T0010',
    'T0010',
    'NIEUWTEST CREME 10MG/G',
    '30G',
    '',
    '',
    '',
    '',
    '',
    '',
    '8712345000020',
    'OK',
    '90000048',
    '',
    '',
  ],
  [
    '000',
    'Lokatie-onbekend',
    'T0011',
    'T0011',
    'ZONDER ZI-NUMMER',
    '1ST',
    '',
    '',
    '',
    '',
    '',
    '',
    '8712345000028',
    'OK',
    '',
    '',
    'ZI-nummer ontbreekt',
  ],
  [
    'LK',
    'LADEKAST',
    'T0001B',
    '99001',
    'TESTAMOL TABLET 500MG',
    '50ST',
    '',
    '',
    '',
    '',
    '',
    '',
    '8712345000011',
    'OK',
    '90000013',
    '',
    'Zelfde ZI-nummer als T0001',
  ],
  [
    'MG',
    'MAGAZIJN',
    'T0012',
    'T0012',
    'DUBBELTEST TABLET 10MG',
    '10ST',
    '',
    '',
    '',
    '',
    '',
    '',
    '8712345000011',
    'OK',
    '90000056',
    'Zelfde GTIN als T0001',
    '',
  ],
];
