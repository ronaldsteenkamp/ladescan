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
}
const FOUTEN: Record<string, string> = {
  geen_venster: 'Pharmacom Classic is niet open.',
  meer_vensters: 'Er is meer dan één Pharmacom Classic open. Laat er één openstaan.',
  geminimaliseerd: 'Pharmacom Classic is geminimaliseerd. Zet het venster open.',
  melding: 'Pharmacom Classic toont een melding. Kijk daar eerst.',
  weg: 'Het venster van Pharmacom is gesloten.',
  aangeraakt: 'Pharmacom Classic is naar voren gehaald.',
  noodstop: 'Gestopt met de noodstop.',
  toets: 'Deze toets mag de autorunner niet gebruiken.',
};

let teller = 0;
async function vraag(wat: string): Promise<Antwoord> {
  const nr = ++teller;
  const a = await new Promise<Antwoord>((ok, fout) => {
    const klaar = () => {
      weg();
      clearTimeout(t);
    };
    const t = setTimeout(() => {
      klaar();
      fout(new Stop('Het Windows-programma reageert niet.'));
    }, 20_000);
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

export class Pharmacom implements Machine {
  private letters?: Letters;
  constructor(
    private readonly profiel: Profiel,
    /** alleen voor de proef op het nagemaakte Pharmacom: het beeld waar de tekst uit komt */
    private readonly kijk?: (b: Beeld, r: Raster, l: Letters) => void,
  ) {}
  async begin() {
    await vraag('begin');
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
    if (!r) throw new Stop('Het tekstvlak van Pharmacom is niet te vinden. Maak het venster zo groot mogelijk.');
    if (this.letters?.cb !== r.cb || this.letters.ch !== r.ch)
      this.letters = leesLetters(beeldVan(await vraag(`letters ${r.cb} ${r.ch} ${this.profiel.lettertype}`)));
    this.kijk?.(b, r, this.letters);
    return leesScherm(b, r, this.letters);
  }
}
