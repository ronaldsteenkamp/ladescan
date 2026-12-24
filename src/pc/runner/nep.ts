/** Nagemaakt Pharmacom voor de tests: dezelfde schermen en vragen als het echte (bekeken op 24-12-2026), verzonnen artikelen, en storingen op afroep. */
import type { Machine } from './runner';

export interface NepArtikel {
  nr: string;
  naam: string;
  verpakking: number;
  verp: number;
  los: number;
  recept?: number;
  lokatie?: string;
}
const LEEG = () => ['', '', '', '', '', '', ''];
const VRAAG = 7;
export class NepPharmacom implements Machine {
  artikelen: Map<string, NepArtikel>;
  open?: NepArtikel;
  soort: 'zoeken' | 'artikel' | 'totalen' | 'muteren' = 'zoeken';
  veld = 0;
  waarde = LEEG();
  /** het echte zet zelf N klaar bij "Afboeken per charge" */
  charge = 'N';
  toetsen: string[] = [];
  /** elke keer dat er echt is opgeslagen */
  geboekt: string[] = [];
  /** vlak voor een toets: hier zit de storing in */
  voorToets: (t: string, nep: NepPharmacom) => void = () => {};
  naToets: (t: string, nep: NepPharmacom) => void = () => {};
  /** ligt over het gewone scherm heen */
  melding?: string;
  constructor(a: NepArtikel[]) {
    this.artikelen = new Map(a.map((x) => [x.nr, x]));
  }
  /** staat Pharmacom dicht, dan start hij het; daarna een van deze schermen in plaats van `soort` */
  dicht = false;
  ingelogd = 0;
  sessie?: 'inlog' | 'hoofd' | 'logistiek' | 'bevestig' | 'memo' | 'intern' | 'vraag';
  begin = async () => {
    if (!this.dicht) return false;
    [this.dicht, this.sessie] = [false, 'inlog'];
    return true;
  };
  inlog = async () => {
    if (this.sessie !== 'inlog') throw new Error('Code ingetoetst op het verkeerde scherm');
    this.ingelogd++;
    this.sessie = 'hoofd';
  };
  sluit = async () => {
    if (this.sessie !== 'vraag') throw new Error('J ingetoetst zonder afsluitvraag');
    [this.dicht, this.sessie] = [true, undefined];
  };
  einde = async () => {};
  wacht = async () => {};

  async toets(t: string): Promise<void> {
    this.voorToets(t, this);
    this.toetsen.push(t);
    if (!this.melding) this.verwerk(t);
    this.naToets(t, this);
  }
  private verwerk(t: string) {
    if (this.sessie) {
      const naar = {
        inlog: { '{F8}': 'vraag' },
        hoofd: { '8': 'logistiek', '{F8}': 'inlog' },
        logistiek: { '3': 'bevestig', '{F8}': 'hoofd' },
        bevestig: { '{ENTER}': 'memo' },
        memo: { '{ENTER}': 'intern' },
        intern: { '+{F2}': undefined },
        vraag: {},
      }[this.sessie] as Record<string, NepPharmacom['sessie']>;
      if (!(t in naar)) this.melding = `Toets ${t} hoort hier niet`;
      else this.sessie = naar[t];
    } else if (this.soort === 'zoeken' && t === '{F8}') this.sessie = 'logistiek';
    else if (this.soort === 'zoeken') {
      this.open = this.artikelen.get(t);
      if (this.open) this.soort = 'artikel';
      else this.melding = 'Artikel onbekend';
    } else if (this.soort === 'artikel') {
      if (t === '+{F1}') this.soort = 'totalen';
      else if (t === '{ESC}') this.soort = 'zoeken';
      else if (t === 'M') [this.soort, this.veld, this.waarde] = ['muteren', 0, LEEG()];
    } else if (this.soort === 'totalen') {
      if (t === '{ENTER}' || t === '{ESC}') this.soort = 'artikel';
    } else if (t === '{ESC}') this.soort = 'artikel';
    else this.boeking(t);
  }
  // velden: reden, rapportcode, verpakkingen, los, Bij/Af/Her, per charge, groothandel; daarna de vraag
  private boeking(t: string) {
    if (this.veld === VRAAG) {
      if (t === 'J') this.opslaan();
      return;
    }
    if (t === 'J') throw new Error('J ingetoetst terwijl er niet om akkoord wordt gevraagd');
    if (t !== '{ENTER}') this.waarde[this.veld] = (this.veld === 5 ? '' : this.waarde[this.veld]) + t;
    if (this.veld === 0 || this.veld === 4 || t === '{ENTER}') this.veld++;
    if (this.veld === 4 && this.waarde[0] === 'HI') [this.waarde[4], this.veld] = ['H', VRAAG];
    if (this.veld === 5 && t === 'A') this.waarde[5] = this.charge;
  }
  private opslaan() {
    const a = this.open!;
    const [reden, , verp, los] = this.waarde;
    if (reden === 'HI') [a.verp, a.los] = [Number(verp), Number(los)];
    else {
      const rest = a.verp * a.verpakking + a.los - Number(verp) * a.verpakking - Number(los);
      [a.verp, a.los] = [Math.floor(rest / a.verpakking), rest % a.verpakking];
    }
    this.geboekt.push(`${a.nr} ${reden} ${verp}+${los}`);
    this.soort = 'artikel';
  }

  private menu(r: string[]) {
    const s = this.sessie!;
    r.fill('');
    const kop = (titel: string, rechts: string) => (r[0] = `${'Pharmacom CE'.padEnd(20)}${titel.padEnd(42)}23-12-2026${rechts}`);
    if (s === 'memo' || s === 'intern') {
      kop('Voorraad per geneesmiddel', '    P XX');
      r[4] = s === 'memo' ? '  Memocode/sterkte:     _____' : '  Intern nummer   :     _____';
      return;
    }
    kop(
      s === 'logistiek' || s === 'bevestig' ? 'Logistiek en voorraadbeheer' : 'H O O F D M E N U',
      { inlog: '    _-', vraag: '    P-', bevestig: ' XX P-XX' }[s as string] ?? '    P-XX',
    );
    if (s === 'hoofd')
      [r[3], r[10]] = ['             1> Balieverwerking', '             8  Logistiek en voorraadbeheer                     >>'];
    if (s === 'logistiek' || s === 'bevestig') r[5] = `             3${s === 'bevestig' ? '>' : ' '} R/M voorraad per geneesmiddel`;
    if (s === 'vraag') r[2] = `${' '.repeat(42)}Afsluiten Pharmacom (J/N)`;
  }

  async scherm(): Promise<string[]> {
    const r = Array.from({ length: 24 }, () => '');
    r[0] = `${'Pharmacom CE'.padEnd(20)}${'Voorraad per geneesmiddel'.padEnd(42)}23-12-2026    P XX`;
    const a = this.open;
    if (this.soort === 'zoeken') r[4] = '  Intern nummer   :*    _____';
    else if (a) {
      r[2] = `Intern nr.  ${a.nr} ${a.naam.padEnd(49)}${`${a.verpakking}ST`.padStart(10)}`;
      r[22] = 'Keuze :   M:Muteren, R:Recente historie, W:Website,  F8:Einde';
    }
    if (this.soort === 'totalen' && a) {
      r[4] = `${'-'.repeat(29)}** Voorraad-status **`;
      r[5] = `Minimum voorraad    1  (   100.0) Voorraad        ${a.verp} (   ${a.verp * a.verpakking}  )   Recept       ${a.recept ?? 0}`;
      r[6] = `Bestel  grootte      1 (   100.0) Aangebroken              ${a.los}`;
      r[7] = `Lokatie-kodes : ${(a.lokatie ?? 'LK').padEnd(18)}Besteld         0 (     0.0) Per.  0 (      0)`;
      r[12] = `${' '.repeat(44)}F6=Alle apotheken of geef 'RETURN'`;
    }
    if (this.soort === 'muteren' && a) {
      const w = this.waarde;
      const naam = { HI: 'Herinventarisatie', VV: 'Vervaldatum overschreden' }[w[0]] ?? '';
      r[3] = `${' '.repeat(49)}Voorraad:    ${a.verp} (    ${(a.verp * a.verpakking + a.los).toFixed(2)})`;
      // tijdens het typen links met streepjes erachter, na Enter rechts; een 0 wordt leeg
      const veld = (n: number, breed: number) =>
        this.veld < n ? '' : this.veld === n ? w[n].padEnd(breed, '_') : (Number(w[n]) ? w[n] : '').padStart(breed);
      r[4] = `Mutatie-reden                : ${`${w[0]} ${naam}`.padEnd(35)}${this.veld ? `Rapp.code:${w[1].padEnd(3, '_')}` : ''}`;
      r[5] = `Mutatie aantal hele verpakk. : ${veld(2, 4).padEnd(16)}${this.veld > 1 ? `${a.verpakking}ST` : ''}`;
      r[6] = `Mutatie-hoeveelheid aangebr. : ${veld(3, 12).padEnd(18)}${this.veld > 2 ? 'ST' : '  '} Bij/Af/Her  ${w[4]}`;
      if (w[4] === 'A') {
        r[7] = `Afboeken per charge (J/N)    : ${w[5]}`;
        r[8] = 'Ontvangstdatum/tijd          :';
        r[9] = `Groothandel (Bij retouren)   : ${w[6]}`;
      }
      if (this.veld === VRAAG) r[22] = 'Akkoord (J/N) _';
    }
    if (this.sessie) this.menu(r);
    if (this.melding) r[12] = this.melding;
    return r.map((x) => x.padEnd(80));
  }
}
