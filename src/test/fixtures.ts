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
