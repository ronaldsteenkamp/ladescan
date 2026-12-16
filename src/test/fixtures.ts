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
