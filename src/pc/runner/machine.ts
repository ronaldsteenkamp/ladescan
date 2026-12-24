/** De echte Machine: praat met het Windows-programma (pc/Runner.ahk) en maakt van beelden tekst. */
import { heeftHost, vanHost, vraagHost } from '../host';
import { leesProfiel, STANDAARD_PROFIEL, type Profiel } from './profiel';
import { Stop, type Machine } from './runner';
import { leesLetters, leesScherm, vindRaster, type Beeld, type Letters, type Raster } from './schermlezer';

interface Antwoord {
  runner: number;
  ok: boolean;
  fout?: string;
  profiel?: string;
  breed?: number;
  hoog?: number;
  stap?: number;
  px?: string;
  gestart?: boolean;
  code?: boolean;
}
const FOUTEN: Record<string, string> = {
  geen_venster: 'Pharmacom Classic is niet open. Open het zelf, of bewaar je code bij Instellingen, dan doet Ladescan het.',
  meer_vensters: 'Er is meer dan één Pharmacom Classic open. Laat er één openstaan.',
  geminimaliseerd: 'Pharmacom Classic is geminimaliseerd. Zet het venster open.',
  melding: 'Pharmacom Classic toont een melding. Kijk daar eerst.',
  weg: 'Het venster van Pharmacom is gesloten.',
  aangeraakt: 'Pharmacom Classic is naar voren gehaald.',
  geen_snelkoppeling: 'De snelkoppeling Pharmacom Classic staat niet op het bureaublad. Open Pharmacom zelf.',
  start_niet: 'Pharmacom Classic ging niet open.',
  code: 'Je code voor Pharmacom is niet te lezen. Vul hem opnieuw in bij Instellingen.',
  blijft_open: 'Het venster bleef open.',
  noodstop: 'Gestopt met de noodstop.',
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
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Het Windows-programma levert regels met opvulling tot een veelvoud van vier. */
export function maakBeeld(breed: number, hoog: number, stap: number, ruw: Uint8Array): Beeld {
  if (ruw.length !== stap * hoog || stap < breed) throw new Stop('Het beeld van Pharmacom is niet compleet.');
  const px = new Uint8Array(breed * hoog);
  for (let y = 0; y < hoog; y++) px.set(ruw.subarray(y * stap, y * stap + breed), y * breed);
  return { breed, hoog, px };
}
const beeldVan = (a: Antwoord) => maakBeeld(a.breed!, a.hoog!, a.stap!, bytes(a.px!));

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
  constructor(
    private readonly profiel: Profiel,
    /** alleen voor de proef op het nagemaakte Pharmacom: het beeld waar de tekst uit komt */
    private readonly kijk?: (b: Beeld, r: Raster, l: Letters) => void,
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
  async scherm() {
    const b = beeldVan(await vraag('beeld'));
    const r = vindRaster(b);
    if (!r) return []; // nog niet helemaal getekend, of te klein; de runner wacht even
    if (this.letters?.cb !== r.cb || this.letters.ch !== r.ch)
      this.letters = leesLetters(beeldVan(await vraag(`letters ${r.cb} ${r.ch} ${this.profiel.lettertype}`)));
    this.kijk?.(b, r, this.letters);
    return leesScherm(b, r, this.letters);
  }
}
