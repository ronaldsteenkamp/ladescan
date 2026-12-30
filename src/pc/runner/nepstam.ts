/** Het nagemaakte scherm Stamgegevens (ASSORTIMENT), zoals bekeken op 28-12-2026. Alles is verzonnen. */
export interface NepStam {
  minimum: number;
  wijze: 'A' | 'H';
  hoeveelheid: number;
  gefixeerd: 'J' | 'N';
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
    r[22] = `Keuze : ${s.modus} N,W,R,V,P,[F7]:Info`;
    r[23] = s.leeg ? "Niet in assortiment. Toets 'RETURN'" : '';
  } else if (s.modus === 'R') {
    r[22] = 'Keuze : R N,W,R,V,P,[F7]:Info';
    r[23] = `${' '.repeat(59)}Toets 'RETURN'`;
  } else {
    r[22] = `${'Keuze : W N,W,R,V,P,[F7]:Info'.padEnd(49)}Rubriek   ${s.rubriek.padEnd(2, '_')}`;
    r[23] = '';
  }
}
