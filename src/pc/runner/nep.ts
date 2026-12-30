/** Nagemaakt Pharmacom voor de tests: dezelfde schermen en vragen als het echte (bekeken op 24-12-2026), verzonnen artikelen, en storingen op afroep. */
import type { Machine } from './bediening';
import { nepStam, stamRegels, stamToets, type NepStam, type NepStamStand } from './nepstam';
import type { Bestand, Nieuw } from './overzicht';

export interface NepArtikel {
  nr: string;
  naam: string;
  verpakking: number;
  /** ontbreekt = ST; Pharmacom geeft de eenheid twee plaatsen, dus na één letter (G) staat er een spatie extra */
  eenheid?: string;
  verp: number;
  los: number;
  /** gaat de voorraad omlaag, dan stelt Pharmacom een bestelling voor */
  bestelt?: boolean;
  /** rubrieken van Stamgegevens; ontbreekt = de gewone, null = er zijn er geen */
  stam?: NepStam | null;
}
const LEEG = () => Array.from({ length: 11 }, () => '');
const VRAAG = 7;
export class NepPharmacom implements Machine {
  artikelen: Map<string, NepArtikel>;
  open?: NepArtikel;
  soort: 'zoeken' | 'artikel' | 'muteren' | 'bestelling' | 'funktie' | 'stam' | 'website' = 'zoeken';
  stam?: NepStamStand;
  /** het lege formulier is al eens weggehaald: dan komt de vraag wel */
  weggehaald = false;
  /** elke keer dat Stamgegevens met F8 is opgeslagen */
  opgeslagen: string[] = [];
  veld = 0;
  waarde = LEEG();
  /** het echte zet zelf N klaar bij "Afboeken per charge" */
  charge = 'N';
  omhoog = false;
  toetsen: string[] = [];
  /** elke keer dat er echt is opgeslagen */
  geboekt: string[] = [];
  /** bestellingen die met J zijn geplaatst; hoort altijd leeg te blijven */
  besteld: string[] = [];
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
  sessie?: 'inlog' | 'hoofd' | 'logistiek' | 'bevestig' | 'memo' | 'intern' | 'vraag' | 'management' | 'bevestig2' | 'overzicht';
  /** ingevulde velden van het Inventarisatie overzicht; bij 11 komt de vraag */
  velden = 0;
  /** wat er bij J gebeurt: Pharmacom maakt het overzicht */
  maakOverzicht: () => void = () => {};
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
        logistiek: { '3': 'bevestig', B: 'management', '{F8}': 'hoofd' },
        management: { '3': 'bevestig2', '{F8}': 'logistiek' },
        bevestig2: { '{ENTER}': 'overzicht' },
        overzicht: this.velden === 11 ? { J: 'management' } : { '{ENTER}': 'overzicht' },
        bevestig: { '{ENTER}': 'memo' },
        memo: { '{ENTER}': 'intern' },
        intern: { '+{F2}': undefined },
        vraag: {},
      }[this.sessie] as Record<string, NepPharmacom['sessie']>;
      if (!(t in naar)) this.melding = `Toets ${t} hoort hier niet`;
      else {
        this.velden = this.sessie === 'overzicht' ? this.velden + 1 : 0;
        if (this.sessie === 'overzicht' && t === 'J') this.maakOverzicht();
        this.sessie = naar[t];
      }
    } else if (this.soort === 'zoeken' && t === '{F8}') this.sessie = 'logistiek';
    else if (this.soort === 'zoeken') {
      this.open = this.artikelen.get(t);
      if (this.open) this.soort = 'artikel';
      else this.melding = 'Artikel onbekend';
    } else if (this.soort === 'artikel') {
      if (t === '{ESC}') this.soort = 'zoeken';
      else if (t === 'M') [this.soort, this.veld, this.waarde] = ['muteren', 0, LEEG()];
      else if (t === '{F10}' && this.open!.stam === null && !this.weggehaald)
        [this.soort, this.stam] = ['stam', { modus: 'N', veld: '10', getypt: '', rubriek: '', w: nepStam() }];
      else if (t === '{F10}') this.soort = 'funktie';
      else if (t === 'W' || t === '{W}') this.soort = 'website';
    } else if (this.soort === 'funktie') {
      if (t === '{ENTER}' || t === '{W}') {
        const leeg = this.open!.stam === null;
        if (leeg && t === '{W}') throw new Error('W zonder gegevens is nooit bekeken');
        const w = leeg ? nepStam() : { ...(this.open!.stam ??= nepStam()) };
        [this.soort, this.stam] = ['stam', { modus: t === '{W}' ? 'W' : 'R', leeg, veld: '', getypt: '', rubriek: '', w }];
      } else if (t === '{ESC}' || t === '{F8}') this.soort = 'artikel';
    } else if (this.soort === 'bestelling') {
      const b = this.bestel;
      if (t === 'J' && (b.stap === 'vraag' || b.stap === 'akkoord')) {
        if (b.stap === 'vraag' || b.aantal !== '0') this.besteld.push(this.open!.nr);
        this.soort = 'artikel';
      } else if (t === 'N' && b.stap === 'vraag') b.stap = 'rubriek';
      else if (t === '3' && b.stap === 'rubriek') b.stap = 'gekozen';
      else if (t === '{ENTER}' && b.stap === 'gekozen') b.stap = 'aantal';
      else if (/^\d$/.test(t) && b.stap === 'aantal') b.aantal = t;
      else if (t === '{ENTER}' && b.stap === 'aantal') b.stap = 'geweigerd';
      else if (t === '{ENTER}' && b.stap === 'geweigerd') b.stap = 'akkoord';
      else throw new Error(`Toets ${t} hoort niet bij de bestelvraag (${b.stap})`);
    } else if (this.soort === 'stam') this.stamgegevens(t);
    else if (t === '{ESC}') this.soort = 'artikel';
    else this.boeking(t);
  }
  private stamgegevens(t: string) {
    const s = this.stam!;
    if (t === '{ESC}' || (s.modus === 'R' && t === '{ENTER}')) this.soort = 'artikel';
    else if (s.modus === 'N') {
      if (t === 'U' && s.enters === undefined) [s.w.indikatie, s.enters] = [t, 0];
      else if (t === '{ENTER}' && s.enters !== undefined && s.enters < 32) s.enters++;
      else if (t === 'J' && s.enters === 32) {
        this.open!.stam = nepStam({ indikatie: 'U', minimum: 0, wijze: 'H', hoeveelheid: 0, lokaties: '000' });
        this.opgeslagen.push(`${this.open!.nr} nieuw U`);
        this.soort = 'artikel';
      } else throw new Error(`Toets ${t} hoort niet in het nieuwe formulier`);
    } else if (s.modus === 'W' && t === '{F8}') {
      const a = this.open!;
      // een uitlopend artikel zonder voorraad raakt zijn gegevens kwijt
      a.stam = s.w.indikatie === 'U' && !a.verp && !a.los ? null : s.w;
      this.opgeslagen.push(`${a.nr} ${s.w.minimum} ${s.w.wijze} ${s.w.hoeveelheid}${s.w.indikatie === 'J' ? '' : ` ${s.w.indikatie}`}`);
      this.soort = 'artikel';
    } else if (s.modus === 'W') for (const c of t.startsWith('{') ? [t] : t) stamToets(s, c);
  }
  // velden: reden, rapportcode, verpakkingen, los, Bij/Af/Her, per charge, groothandel; daarna de vraag
  // 8, 9 en 10: charge-nummer, verval-datum en groothandel, alleen als HI de voorraad verhoogt
  private boeking(t: string) {
    if (this.veld === VRAAG) {
      if (t === 'J') this.opslaan();
      return;
    }
    if (t === 'J') throw new Error('J ingetoetst terwijl er niet om akkoord wordt gevraagd');
    if (t !== '{ENTER}') this.waarde[this.veld] = (this.veld === 5 ? '' : this.waarde[this.veld]) + t;
    if (this.veld === 0 || this.veld === 4 || t === '{ENTER}') this.veld++;
    if (this.veld === 4 && this.waarde[0] === 'HI') {
      const a = this.open!;
      this.omhoog = Number(this.waarde[2]) * a.verpakking + Number(this.waarde[3]) > a.verp * a.verpakking + a.los;
      [this.waarde[4], this.veld] = ['H', this.omhoog ? 8 : VRAAG];
    }
    if (this.veld === 11) this.veld = VRAAG;
    if (this.veld === 5 && t === 'A') this.waarde[5] = this.charge;
  }
  private opslaan() {
    const a = this.open!;
    const [reden, , verp, los] = this.waarde;
    const eerst = [a.verp, a.los];
    if (reden === 'HI') [a.verp, a.los] = [Number(verp), Number(los)];
    else {
      const rest = a.verp * a.verpakking + a.los - Number(verp) * a.verpakking - Number(los);
      [a.verp, a.los] = [Math.floor(rest / a.verpakking), rest % a.verpakking];
    }
    this.geboekt.push(`${a.nr} ${reden} ${verp}+${los}`);
    const minder = a.verp * a.verpakking + a.los < eerst[0] * a.verpakking + eerst[1];
    this.eerst = eerst;
    this.bestel = { stap: 'vraag', aantal: '1' };
    this.soort = a.bestelt && minder ? 'bestelling' : 'artikel';
  }
  /** de bestelvraag laat bovenin nog de voorraad van vóór de correctie zien */
  private eerst = [0, 0];
  private bestel = { stap: 'vraag', aantal: '1' };

  private menu(r: string[]) {
    const s = this.sessie!;
    r.fill('');
    const kop = (titel: string, rechts: string) => (r[0] = `${'Pharmacom CE'.padEnd(20)}${titel.padEnd(42)}23-12-2026${rechts}`);
    if (s === 'memo' || s === 'intern') {
      kop('Voorraad per geneesmiddel', '    P XX');
      r[4] = s === 'memo' ? '  Memocode/sterkte:     _____' : '  Intern nummer   :     _____';
      return;
    }
    if (s === 'overzicht') {
      const n = this.velden;
      const jn = (k: number, w = 'N') => (n >= k ? w : '');
      kop('Inventarisatie overzicht', '    P-XX');
      r[2] = `Memokode van ${n ? 'Begin' : '_____'} t/m  ${n > 1 ? 'Einde' : n ? '_____' : ''}`;
      r[9] = `Alleen eigen geneesmiddelen (J/N)     ${jn(2)}`;
      r[11] = `Welke groep      (Return = Alle)      ${n === 3 ? '__' : ''}`;
      r[12] = `Lokaties (Max. 6, Return = Alle)      ${n === 4 ? '___' : ''}`;
      r[13] = 'Alleen test op eerste lokatiekode';
      r[14] = `Dubbele regelafstand            (J/N) ${jn(5)}`;
      r[15] = `Afdrukken voorraad-waarde       (J/N) ${jn(6)}${n === 6 ? '     J=Artikelen afdrukken met vermel-' : ''}`;
      r[16] = 'Welke groothandel (Return = Alle)';
      r[17] = `Alleen aangebroken verpakkingen (J/N) ${jn(8)}`;
      r[18] = `Alleen voorraad afdrukken       (J/N) ${jn(9)}`;
      r[19] = `Verkort overzicht               (J/N) ${jn(10, 'J')}`;
      if (n === 11) r[23] = `${' '.repeat(65)}Akkoord J/N: _`;
      return;
    }
    if (s === 'management' || s === 'bevestig2') {
      kop('Management informatie', s === 'bevestig2' ? ' XX P-XX' : '    P-XX');
      r[5] = `             3${s === 'bevestig2' ? '>' : ' '} Inventarisatie overzicht`;
      return;
    }
    kop(
      s === 'logistiek' || s === 'bevestig' ? 'Logistiek en voorraadbeheer' : 'H O O F D M E N U',
      { inlog: '    _-', vraag: '    P-', bevestig: ' XX P-XX' }[s as string] ?? '    P-XX',
    );
    if (s === 'hoofd')
      [r[3], r[10]] = ['             1> Balieverwerking', '             8  Logistiek en voorraadbeheer                     >>'];
    if (s === 'logistiek' || s === 'bevestig') r[5] = `             3${s === 'bevestig' ? '>' : ' '} R/M voorraad per geneesmiddel`;
    if (s === 'logistiek' || s === 'bevestig') r[13] = '             B  Management informatie                           >>';
    if (s === 'vraag') r[2] = `${' '.repeat(42)}Afsluiten Pharmacom (J/N)`;
  }

  async scherm(): Promise<string[]> {
    const r = Array.from({ length: 24 }, () => '');
    r[0] = `${'Pharmacom CE'.padEnd(20)}${'Voorraad per geneesmiddel'.padEnd(42)}23-12-2026    P XX`;
    const a = this.open;
    if (this.soort === 'zoeken') r[4] = '  Intern nummer   :*    _____';
    else if (a) {
      r[2] = `Intern nr.  ${a.nr} ${a.naam.padEnd(50)}${`${a.verpakking}${a.eenheid ?? 'ST'}`.padStart(9)}`;
      r[22] = 'Keuze :   M:Muteren, R:Recente historie, W:Website,  F8:Einde';
    }
    if ((this.soort === 'muteren' || this.soort === 'bestelling') && a) {
      const w = this.waarde;
      const [verp, los] = this.soort === 'bestelling' ? this.eerst : [a.verp, a.los];
      const naam = { HI: 'Herinventarisatie', VV: 'Vervaldatum overschreden' }[w[0]] ?? '';
      r[3] = `${' '.repeat(49)}Voorraad:    ${verp} (    ${(verp * a.verpakking + los).toFixed(2)})`;
      // tijdens het typen links met streepjes erachter, na Enter rechts; een 0 wordt leeg
      const veld = (n: number, breed: number) =>
        this.veld < n ? '' : this.veld === n ? w[n].padEnd(breed, '_') : (Number(w[n]) ? w[n] : '').padStart(breed);
      r[4] = `Mutatie-reden                : ${`${w[0]} ${naam}`.padEnd(35)}${this.veld ? `Rapp.code:${w[1].padEnd(3, '_')}` : ''}`;
      r[5] = `Mutatie aantal hele verpakk. : ${veld(2, 4).padEnd(16)}${this.veld > 1 ? `${a.verpakking}${a.eenheid ?? 'ST'}` : ''}`;
      r[6] = `Mutatie-hoeveelheid aangebr. : ${veld(3, 12).padEnd(18)}${(this.veld > 2 ? (a.eenheid ?? 'ST') : '').padEnd(2)} Bij/Af/Her  ${w[4]}`;
      if (w[4] === 'A') {
        r[7] = `Afboeken per charge (J/N)    : ${w[5]}`;
        r[8] = 'Ontvangstdatum/tijd          :';
        r[9] = `Groothandel (Bij retouren)   : ${w[6]}`;
      }
      if (w[4] === 'H' && this.omhoog) {
        r[7] = `Charge-nummer                : ${w[8]}`;
        r[8] = `Verval-datum                 : ${this.veld === 9 ? w[9].padEnd(8, '_') : w[9]}`;
        r[9] = `Groothandel                  : ${w[10]}`;
      }
      if (this.soort === 'bestelling') {
        const { stap, aantal } = this.bestel;
        const streep = '\uFFFD'.repeat(21);
        r[15] = `${streep} Bestel: ${a.nr} ${a.naam.slice(0, 22)} `.padEnd(80, '\uFFFD');
        r[16] = '*** BESTELLING ***  Lst.aflev.: 04-12-2026 Ontv.: 08-12-2026 Tot.recept :';
        r[17] = `${'01.Groothandel: XXX'.padEnd(41)}02.Datum: 23-12-2026 03.Aantal: ${['vraag', 'rubriek', 'gekozen'].includes(stap) ? '   1' : aantal}`;
        r[18] = `${'04.Besteltekst:'.padEnd(38)}${a.naam.slice(0, 22).padEnd(26)}${a.verpakking}ST  (       1)`;
        r[19] = '05.Ind. CITO  :';
        const niet = stap === 'geweigerd' || stap === 'akkoord';
        r[20] = `Bestelling akkoord (J/N) ${stap === 'vraag' || stap === 'akkoord' ? '_' : 'N'}   ${niet ? 'NIET bestellen!!' : ''}`;
        if (stap !== 'vraag') r[20] = `${r[20].padEnd(59)}Rubriek ${stap === 'gekozen' || stap === 'aantal' ? '3_' : '__'}`;
        r[22] = '\uFFFD'.repeat(80);
      } else if (this.veld === VRAAG) r[22] = 'Akkoord (J/N) _';
    }
    // de rest van het scherm is dan nog gelijk aan het artikelscherm
    if (this.soort === 'funktie') r[22] = 'Keuze : _ M:Muteren, R:RecentFunktie (R/W/V)  R      F8:Einde';
    if (this.soort === 'stam' && a) stamRegels(r, this.stam!, a.verpakking);
    if (this.soort === 'website') r[22] = 'WEBSITE';
    if (this.sessie) this.menu(r);
    if (this.melding) r[12] = this.melding;
    return r.map((x) => x.padEnd(80));
  }
}

export interface NepLijstRegel {
  /** DDMMJJJJ */
  datum: string;
  lijst: string;
  naam: string;
  printer: string;
  bestand?: Bestand;
}
/** De Print- en filemanager van Pharmacom Nieuw, zoals bekeken op 28-12-2026. */
export class NepNieuw implements Nieuw {
  regels: NepLijstRegel[] = [];
  stand: 'dicht' | 'soort' | 'lijst' | 'vraag' = 'dicht';
  /** regel bovenaan, en de gekozen regel op het scherm */
  boven = 0;
  gekozen = 0;
  toetsen: string[] = [];
  geopend = 0;
  binnen: Bestand[] = [];
  bijOpen: (nep: NepNieuw) => void = () => {};
  fout?: Error;
  constructor(readonly vandaag = '28-12-2026') {}
  begin = async () => void (this.binnen = []);
  open = async () => {
    if (this.fout) throw this.fout;
    this.geopend++;
    this.bijOpen(this);
    [this.stand, this.boven, this.gekozen] = ['soort', 0, 0];
  };
  wacht = async () => {};
  dicht = async () => {
    if (this.stand !== 'dicht') throw new Error('Het venster bleef open');
  };
  bestand = async () => this.binnen.pop();
  async toets(t: string) {
    this.toetsen.push(t);
    const gekozen = this.regels[this.boven + this.gekozen];
    if (this.stand === 'soort' && t === '{ENTER}') this.stand = 'lijst';
    else if (this.stand === 'soort' && t === '{F8}') this.stand = 'dicht';
    else if (this.stand === 'vraag' && t === 'J') {
      this.stand = 'lijst';
      if (gekozen.bestand) this.binnen.push(gekozen.bestand);
    } else if (this.stand !== 'lijst') throw new Error(`Toets ${t} hoort hier niet`);
    else if (t === '{F8}') this.stand = 'dicht';
    else if (t === 'D') this.stand = 'vraag';
    else if (t === '{DOWN}') this.gekozen++;
    else if (t === '{F1}' && this.boven + 16 < this.regels.length) this.boven += 13;
  }
  async scherm(): Promise<string[]> {
    const r = Array.from({ length: 25 }, () => '');
    if (this.stand === 'dicht') return r;
    r[0] = `${'Pharmacom CE'.padEnd(20)}${'Printmanager'.padEnd(42)}${this.vandaag}    P-XX`;
    r[1] = `${' '.repeat(30)} File/Printmanager `;
    if (this.stand === 'soort') {
      const soorten = ['Soort bestanden', '', '', 'Printfiles', 'Ext.Integratie', 'Wijzig download dir.(C:\\PPCOMM)'];
      soorten.forEach((x, n) => (r[6 + n] = `${' '.repeat(43)}${x}`));
      return r.map((x) => x.padEnd(80));
    }
    r[2] = '    Datum    Lijst  Omschrijving                 Printer Status        Verwijder';
    this.regels.slice(this.boven, this.boven + 16).forEach((x, n) => {
      const pijl = n === this.gekozen && this.stand === 'lijst' ? '>' : ' ';
      r[4 + n] = `${String(n + 1).padStart(2)}${pijl} ${x.datum} ${x.lijst} ${x.naam.padEnd(28)} ${x.printer.padEnd(21)} 27012027`;
    });
    r[21] = 'F1:Verder  ESC:Afbreken  F8:Einde';
    r[22] = `${' '.repeat(67)} Printfiles `;
    if (this.stand === 'vraag') r[23] = `${' '.repeat(48)}Downloaden van bestand (J/N)? _`;
    return r.map((x) => x.padEnd(80));
  }
}
