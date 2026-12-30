/** Het nagemaakte scherm Stamgegevens (ASSORTIMENT), zoals bekeken op 28-12-2026. Alles is verzonnen. */
export interface NepStam {
  minimum: number;
  wijze: 'A' | 'H';
  hoeveelheid: number;
  gefixeerd: 'J' | 'N' | '';
  /** rubriek 10; U is uitlopend */
  indikatie: string;
  /** leeg of een intern nummer */
  samenvoeg: string;
  /** vrije tekst; mag nooit in het logboek komen */
  tekst: string;
  lokaties: string;
}
export const nepStam = (r: Partial<NepStam> = {}): NepStam => ({
  minimum: 1,
  wijze: 'H',
  hoeveelheid: 2,
  gefixeerd: 'N',
  indikatie: 'J',
  samenvoeg: '',
  tekst: 'GEHEIME TEKST',
  lokaties: 'LK',
  ...r,
});
/** waar de cursor staat: bij Rubriek ('') of in een veld; 10b is Samenvoeg, 13b is Gefixeerd */
export type NepVeld = '' | '10' | '10b' | '12' | '13' | '13b' | '14';
export interface NepStamStand {
  /** N is het lege formulier van een artikel zonder gegevens */
  modus: 'R' | 'W' | 'N';
  /** lezen terwijl er geen gegevens zijn */
  leeg?: boolean;
  /** in het lege formulier: hoe vaak er na U op Enter is gedrukt */
  enters?: number;
  veld: NepVeld;
  getypt: string;
  rubriek: string;
  w: NepStam;
}

/** Eén toets in de wijzigstand. Een veld dat vol is springt zelf verder, zoals in het echt. */
export function stamToets(s: NepStamStand, t: string): void {
  const terug = () => ([s.veld, s.getypt, s.rubriek] = ['', '', '']);
  const { w } = s;
  if (s.veld === '') {
    if (!/^\d$/.test(t)) return;
    s.rubriek += t;
    if (s.rubriek.length < 2) return;
    if (['10', '12', '13', '14'].includes(s.rubriek)) [s.veld, s.getypt] = [s.rubriek as NepVeld, ''];
    else throw new Error(`Rubriek ${s.rubriek} mag nooit open`);
  } else if (s.veld === '10') {
    if (t === '{ENTER}') s.veld = '10b';
    else if (/^[JNU]$/.test(t)) [w.indikatie, s.veld] = [t, '10b'];
  } else if (s.veld === '10b') {
    if (t !== '{ENTER}') throw new Error(`Toets ${t} zou Samenvoeg invullen`);
    terug();
  } else if (s.veld === '13') {
    if (t === '{ENTER}') s.veld = '13b';
    else if (t === 'A' || t === 'H') [w.wijze, s.veld] = [t, '13b'];
  } else if (s.veld === '13b') {
    if (t === 'J' || t === 'N') w.gefixeerd = t;
    terug();
  } else {
    const [sleutel, breed] = s.veld === '12' ? (['minimum', 4] as const) : (['hoeveelheid', 5] as const);
    if (/^\d$/.test(t)) s.getypt += t;
    else if (t !== '{ENTER}') return;
    if (t === '{ENTER}' || s.getypt.length === breed) {
      if (s.getypt) w[sleutel] = Number(veldTekst(s, w[sleutel]).trim());
      terug();
    }
  }
}
/** Typen gaat teken voor teken over de oude waarde heen; de rest blijft staan. */
const veldTekst = (s: NepStamStand, oud: number) => s.getypt + String(oud).slice(s.getypt.length);

/**
 * Het lege formulier: na U (de cursor staat dan bij Samenvoeg) laat elke Enter dit zien. Na de laatste komt de vraag om akkoord.
 * Een veld met streepjes heeft de cursor en is daarna weer leeg.
 */
const NUL = '   0  (      0.00)';
const NIEUW: [number, number, string][][] = [
  [[8, 24, 'N']],
  [[8, 38, 'J']],
  [[9, 24, '____']],
  [
    [9, 24, NUL],
    [10, 24, 'H'],
  ],
  [[10, 38, 'N']],
  [[11, 24, '_____']],
  [
    [11, 24, NUL],
    [12, 24, 'J'],
  ],
  [[12, 42, 'J']],
  [[13, 24, '000']],
  [[13, 28, '__']],
  [[14, 24, '000']],
  [
    [14, 28, '__'],
    [14, 45, 'Lokatie'],
  ],
  ...[15, 16, 17, 18, 19, 20].map((y): [number, number, string][] => [[y, 24, '__________']]),
  [[7, 68, 'N']],
  [[8, 68, 'N']],
  [[9, 68, 'N']],
  [[10, 68, '  1']],
  [[10, 68, '  1/  1']],
  [[11, 68, '_']],
  [[12, 68, '.00']],
  [
    [12, 68, '   '],
    [12, 77, '_'],
  ],
  [[13, 68, '.00']],
  [
    [13, 68, '   '],
    [16, 68, 'TESTA'],
  ],
  [[16, 68, 'TESTA 50']],
  [
    [16, 68, '        '],
    [18, 68, 'N'],
  ],
  [[20, 68, '____']],
];
/** `enters`: hoe vaak er Enter is gedrukt; -1 = de cursor staat nog bij rubriek 10 */
export function nieuwRegels(r: string[], indikatie: string, enters: number): void {
  const zet = (y: number, x: number, t: string) => (r[y] = r[y].padEnd(x).slice(0, x) + t + r[y].slice(x + t.length));
  zet(7, 24, indikatie);
  if (enters === 0) zet(7, 38, '_____');
  for (const [n, stap] of NIEUW.slice(0, Math.max(enters, 0)).entries())
    for (const [y, x, t] of stap) zet(y, x, n < enters - 1 ? t.replaceAll('_', ' ') : t);
  if (enters > NIEUW.length) {
    zet(20, 68, '    ');
    zet(22, 51, 'Akkoord (J/N) _');
  }
}

export function stamRegels(r: string[], s: NepStamStand, verpakking: number): void {
  const { w } = s;
  const zet = (y: number, x: number, t: string) => (r[y] = r[y].padEnd(x).slice(0, x) + t + r[y].slice(x + t.length));
  const rij = (y: number, nr: number, label: string, waarde: string) => zet(y, 0, `${nr} ${label.padEnd(19)}: ${waarde}`);
  const rechts = (y: number, nr: number, label: string, waarde: string) => zet(y, 44, `${nr} ${label.padEnd(19)}: ${waarde}`);
  const getal = (nr: string, n: number) =>
    `${s.veld === nr ? veldTekst(s, n).padEnd(5) : `${String(n).padStart(4)} `} (${(n * verpakking).toFixed(2).padStart(10)})`;
  zet(6, 33, 'ASSORTIMENT');
  rij(7, 10, 'Assortiments-indik.', `${w.indikatie}  Samenvoeg: ${s.veld === '10b' ? w.samenvoeg.padEnd(5, '_') : w.samenvoeg}`);
  rij(8, 11, 'Uitvulverpakking', 'N  Aanbreken: J');
  rij(9, 12, 'Minimum voorraad', getal('12', w.minimum));
  rij(10, 13, 'Bestel-wijze', `${w.wijze}  Gefixeerd: ${w.gefixeerd}`);
  rij(11, 14, w.wijze === 'A' ? 'Aanvullen tot' : 'Bestel-hoeveelheid', getal('14', w.hoeveelheid));
  rij(12, 15, 'Bewaking voorraad', 'J  Eerst opmaken: N');
  rij(13, 16, 'Groothandels', 'GH1');
  rij(14, 17, 'Lokatie-kodes', w.lokaties);
  rij(15, 18, 'Artnr. leverancier', '1234567');
  rij(16, 19, 'Kode besteltekst', '');
  rij(17, 20, 'Vaste besteltekst', w.tekst);
  rij(18, 21, 'V.I.', '');
  rij(19, 22, 'Afw. barcode', '');
  rij(20, 23, 'Vrije etikettekst', w.tekst);
  rechts(7, 24, 'Evenredig bestellen', 'N');
  rechts(8, 25, 'Kritische vervaldat', '');
  rechts(9, 26, 'Gedeeltelijk aflev.', 'J');
  rechts(10, 27, 'Aantal labels/per', '1/  1');
  rechts(11, 28, 'Prijs op sticker', 'N');
  zet(21, 52, '[L-mut.: 28-12-2026/XX]');
  if (s.modus === 'N' || s.leeg) {
    for (const y of [9, 11]) zet(y, 24, ' '.repeat(20));
    zet(10, 24, ' ');
    zet(10, 38, ' ');
    zet(21, 52, ' '.repeat(26));
    for (const y of [7, 8, 9, 10, 11]) zet(y, 68, ' '.repeat(10));
    for (const y of [8, 12, 13, 14, 15, 17, 20]) zet(y, 24, ' '.repeat(20));
    zet(7, 24, ' ');
    zet(7, 38, '      ');
    zet(8, 27, 'Aanbreken:');
    zet(12, 27, 'Eerst opmaken:');
    r[22] = `Keuze : ${s.modus} N,W,R,V,P,[F7]:Info`;
    r[23] = s.leeg ? "Niet in assortiment. Toets 'RETURN'" : '';
    if (s.modus === 'N') nieuwRegels(r, w.indikatie, s.enters ?? -1);
  } else if (s.modus === 'R') {
    r[22] = 'Keuze : R N,W,R,V,P,[F7]:Info';
    r[23] = `${' '.repeat(59)}Toets 'RETURN'`;
  } else {
    r[22] = `${'Keuze : W N,W,R,V,P,[F7]:Info'.padEnd(49)}Rubriek   ${s.rubriek.padEnd(2, '_')}`;
    r[23] = '';
  }
}
