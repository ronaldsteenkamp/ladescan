/** De echte Machine: praat met het Windows-programma (pc/Runner.ahk) en maakt van beelden tekst. */
import { heeftHost, vanHost, vraagHost } from '../host';
import { leesProfiel, STANDAARD_PROFIEL, type Profiel } from './profiel';
import { Stop, type Machine } from './bediening';
import type { Bestand, Nieuw } from './overzicht';
import { leesLetters, leesScherm, vindRaster, vindRasterNieuw, type Beeld, type Letters, type Raster } from './schermlezer';

interface Antwoord {
  runner: number;
  ok: boolean;
  fout?: string;
  profiel?: string;
  breed?: number;
  hoog?: number;
  stap?: number;
  /** nummer van dit beeld, en welke stroken anders zijn dan in het vorige; alleen die staan in px */
  nr?: number;
  banden?: number[];
  px?: string;
  /** px is in kleur: 4 bytes per beeldpunt */
  kleur?: boolean;
  gestart?: boolean;
  code?: boolean;
  naam?: string;
  inhoud?: string;
}
const FOUTEN: Record<string, string> = {
  geen_venster: 'Pharmacom Classic is niet open. Open het zelf, of bewaar je code bij Instellingen, dan doet Ladescan het.',
  meer_vensters: 'Er is meer dan één Pharmacom Classic open. Laat er één openstaan.',
  geminimaliseerd: 'Pharmacom Classic is geminimaliseerd. Zet het venster open.',
  melding: 'Pharmacom Classic toont een melding. Kijk daar eerst.',
  menu: 'In Pharmacom Classic ging een menu open. Sluit het daar met Esc.',
  weg: 'Het venster van Pharmacom is gesloten.',
  aangeraakt: 'Pharmacom Classic is naar voren gehaald.',
  geen_snelkoppeling: 'De snelkoppeling Pharmacom Classic staat niet op het bureaublad. Open Pharmacom zelf.',
  start_niet: 'Pharmacom Classic ging niet open.',
  code: 'Je code voor Pharmacom is niet te lezen. Vul hem opnieuw in bij Instellingen.',
  blijft_open: 'Het venster bleef open.',
  noodstop: 'Gestopt met de noodstop.',
  nieuw_dicht: 'Pharmacom Nieuw is niet open. Open het, log in en klik opnieuw op Overzicht ophalen.',
  nieuw_meer: 'Er is meer dan één Pharmacom Nieuw open. Laat er één openstaan.',
  nieuw_venster: 'In Pharmacom Nieuw staat nog een venster of melding open. Sluit dat eerst.',
  nieuw_printfile:
    'De Print- en filemanager van Pharmacom Nieuw staat nog open. Sluit dat venster met F8 en klik opnieuw op Overzicht ophalen.',
  nieuw_slot: 'Pharmacom Nieuw is vergrendeld of nog niet ingelogd. Ontgrendel het en klik opnieuw op Overzicht ophalen.',
  nieuw_koppeling:
    'Ladescan kan Pharmacom Nieuw niet bedienen: de Java Access Bridge staat uit op deze pc. Vraag ICT om die aan te zetten.',
  nieuw_open: 'De Print- en filemanager ging niet open. Kijk of Pharmacom Nieuw is ontgrendeld en klik opnieuw op Overzicht ophalen.',
  nieuw_aangeraakt:
    'De Print- en filemanager van Pharmacom Nieuw is aangeklikt. Sluit dat venster met F8 en klik opnieuw op Overzicht ophalen.',
  nieuw_inactief:
    'De Print- en filemanager van Pharmacom Nieuw neemt geen toetsen aan. Sluit dat venster met F8 en klik opnieuw op Overzicht ophalen.',
  nieuw_weg: 'De Print- en filemanager van Pharmacom Nieuw is gesloten.',
  nieuw_blijft_open: 'De Print- en filemanager van Pharmacom Nieuw bleef open. Sluit dat venster met F8.',
  toets: 'Deze toets mag de autorunner niet gebruiken.',
};

let teller = 0;
async function vraag(wat: string, wachttijd = 20_000): Promise<Antwoord> {
  const nr = ++teller;
  const a = await new Promise<Antwoord>((ok, fout) => {
    const klaar = () => {
      weg();
      clearTimeout(t);
    };
    const t = setTimeout(() => {
      klaar();
      fout(new Stop('Het Windows-programma reageert niet.'));
    }, wachttijd);
    const weg = vanHost((tekst) => {
      if (!tekst.startsWith(`{"runner":${nr},`)) return;
      klaar();
      ok(JSON.parse(tekst) as Antwoord);
    });
    vraagHost(`runner ${nr} ${wat}`);
  });
  if (!a.ok) throw new Stop(FOUTEN[a.fout ?? ''] ?? 'Er ging iets mis bij het lezen van Pharmacom.', a.fout === 'aangeraakt');
  return a;
}
function bytes(b64: string) {
  const tekst = atob(b64);
  const uit = new Uint8Array(tekst.length);
  for (let i = 0; i < uit.length; i++) uit[i] = tekst.charCodeAt(i);
  return uit;
}
/** hoogte van een strook in beeldpunten; hetzelfde getal staat in pc/Runner.ahk */
export const BAND = 16;
/** Het vorige beeld met de veranderde stroken erin. `oud` ontbreekt bij het eerste beeld: dan moeten alle stroken er zijn. */
export function werkBij(
  oud: Beeld | undefined,
  a: Pick<Beeld, 'breed' | 'hoog'> & { stap: number; banden: number[]; ruw: Uint8Array },
): Beeld {
  const { breed, hoog, stap, banden, ruw } = a;
  const past = oud?.breed === breed && oud.hoog === hoog;
  const rijen = banden.map((b) => Math.min(BAND, hoog - b * BAND));
  const klopt = rijen.every((r) => r > 0) && stap >= breed && ruw.length === stap * rijen.reduce((x, y) => x + y, 0);
  if (!klopt || (!past && new Set(banden).size !== Math.ceil(hoog / BAND))) throw new Stop('Het beeld van Pharmacom is niet compleet.');
  // een nieuw beeld: het lezen vergelijkt het met het vorige
  const px = past ? oud.px.slice() : new Uint8Array(breed * hoog);
  let k = 0;
  for (const [n, b] of banden.entries())
    for (let y = 0; y < rijen[n]; y++, k += stap) px.set(ruw.subarray(k, k + breed), (b * BAND + y) * breed);
  return { breed, hoog, px };
}

/** Het Windows-programma levert regels met opvulling tot een veelvoud van vier. */
export function maakBeeld(breed: number, hoog: number, stap: number, ruw: Uint8Array): Beeld {
  if (ruw.length !== stap * hoog || stap < breed) throw new Stop('Het beeld van Pharmacom is niet compleet.');
  const px = new Uint8Array(breed * hoog);
  for (let y = 0; y < hoog; y++) px.set(ruw.subarray(y * stap, y * stap + breed), y * breed);
  return { breed, hoog, px };
}
/** Blauw, groen, rood en een ongebruikte byte per beeldpunt, naar helderheid. */
export function naarGrijs(ruw: Uint8Array): Uint8Array {
  const uit = new Uint8Array(ruw.length / 4);
  for (let i = 0, k = 0; i < uit.length; i++, k += 4) uit[i] = (ruw[k] * 11 + ruw[k + 1] * 59 + ruw[k + 2] * 30) / 100;
  return uit;
}
const beeldVan = (a: Antwoord) =>
  a.kleur ? maakBeeld(a.breed!, a.hoog!, a.stap! / 4, naarGrijs(bytes(a.px!))) : maakBeeld(a.breed!, a.hoog!, a.stap!, bytes(a.px!));

export async function haalProfiel(): Promise<Profiel> {
  if (!heeftHost()) return STANDAARD_PROFIEL;
  const { profiel } = await vraag('profiel');
  return profiel ? leesProfiel(new TextDecoder().decode(bytes(profiel))) : STANDAARD_PROFIEL;
}

/** De code blijft in het Windows-programma: hij gaat er één keer in en komt er nooit meer uit. */
export const CODE = /^[0-9A-Za-z]{2}$/;
export const heeftCode = async () => heeftHost() && !!(await vraag('codestaat')).code;
export const bewaarCode = async (code: string) => void (await vraag(`codebewaar ${code}`));
export const wisCode = async () => void (await vraag('codewis'));

export class Pharmacom implements Machine {
  private letters?: Letters;
  private vorig?: { nr: number; beeld: Beeld; tekst: string[] };
  constructor(
    private readonly profiel: Profiel,
    /** alleen voor de proef op het nagemaakte Pharmacom: het beeld waar de tekst uit komt */
    private readonly kijk?: (b: Beeld, r: Raster, l: Letters) => void,
    /** Stamgegevens heeft gekleurde vlakken; Windows' eigen grijs maakt letters daarop onleesbaar (gemeten op 28-12-2026) */
    private readonly inKleur = false,
  ) {}
  async begin() {
    return !!(await vraag('begin', 40_000)).gestart;
  }
  async inlog() {
    await vraag('inlog');
  }
  async sluit() {
    await vraag('sluit', 30_000);
  }
  async einde() {
    await vraag('einde');
  }
  async wacht(ms: number) {
    await vraag(`wacht ${Math.round(ms)}`);
  }
  async toets(t: string) {
    await vraag(`toets ${t}`);
  }
  async scherm(ms = 0) {
    const v = this.vorig;
    const a = await vraag(`${this.inKleur ? 'beeldkleur' : 'beeld'} ${v?.nr ?? 0} ${Math.round(ms)}`);
    if (v && v.nr === a.nr && !a.banden!.length) return v.tekst;
    const ruw = bytes(a.px!);
    const b = werkBij(v?.beeld, {
      breed: a.breed!,
      hoog: a.hoog!,
      stap: a.kleur ? a.stap! / 4 : a.stap!,
      banden: a.banden!,
      ruw: a.kleur ? naarGrijs(ruw) : ruw,
    });
    const tekst = await this.lees(b);
    this.vorig = { nr: a.nr!, beeld: b, tekst };
    return tekst;
  }
  private async lees(b: Beeld): Promise<string[]> {
    const r = vindRaster(b);
    if (!r) return []; // nog niet helemaal getekend, of te klein; de runner wacht even
    if (this.letters?.cb !== r.cb || this.letters.ch !== r.ch)
      this.letters = leesLetters(
        beeldVan(await vraag(`letters${this.inKleur ? 'kleur' : ''} ${r.cb} ${r.ch} ${this.profiel.lettertype}`)),
        r.ch,
      );
    this.kijk?.(b, r, this.letters);
    return leesScherm(b, r, this.letters);
  }
}

/** De Print- en filemanager van Pharmacom Nieuw. */
export class PharmacomNieuw implements Nieuw {
  private letters?: Letters;
  private tekst?: string[];
  /** voor de proef: het laatste beeld */
  beeld?: Beeld;
  constructor(private readonly profiel: Profiel) {}
  async begin() {
    await vraag('overzichtbegin');
  }
  async open() {
    await vraag('nieuwopen', 40_000);
  }
  async dicht() {
    await vraag('nieuwdicht');
  }
  async wacht(ms: number) {
    await vraag(`nieuwwacht ${Math.round(ms)}`);
  }
  async toets(t: string) {
    await vraag(`nieuwtoets ${t}`);
  }
  async scherm(ms = 0) {
    const eind = Date.now() + ms;
    const eerst = this.tekst;
    for (;;) {
      this.tekst = await this.lees();
      if (Date.now() >= eind || this.tekst.join('\n') !== eerst?.join('\n')) return this.tekst;
      await this.wacht(this.profiel.peiling);
    }
  }
  private async lees() {
    const { naam, maat, grondlijn, vakje } = this.profiel.overzicht.nieuw.letter;
    const b = (this.beeld = beeldVan(await vraag('nieuwbeeld')));
    const r = vindRasterNieuw(b, vakje);
    if (!r) return [];
    this.letters ??= leesLetters(beeldVan(await vraag(`nieuwletters ${r.cb} ${r.ch} ${maat} ${grondlijn} ${naam}`)));
    return leesScherm(b, r, this.letters);
  }
  async bestand(): Promise<Bestand | undefined> {
    const a = await vraag('overzichtklaar', 60_000);
    return a.naam ? { naam: a.naam, inhoud: bytes(a.inhoud ?? '') } : undefined;
  }
}
