/**
 * Haalt het Inventarisatie-overzicht op: Pharmacom Classic maakt het (8, B, 3, Enter tot Akkoord, J), en in Pharmacom Nieuw
 * wordt het gedownload (Print- en filemanager, Printfiles, D, J). Er verandert niets aan de voorraad.
 *
 * Neemt nooit een ouder overzicht: in de bestandsnaam zit de tijd waarop het is gemaakt, en een compleet rapport eindigt met
 * een paginascheiding. Klopt een van de twee niet, dan is het nog niet klaar en kijkt hij later nog eens.
 */
import { classic, past, Stop, venster, type Machine } from './bediening';
import type { Profiel } from './profiel';

export interface Bestand {
  naam: string;
  inhoud: Uint8Array<ArrayBuffer>;
}
export interface Nieuw {
  /** onthoudt welke overzichten er al staan */
  begin(): Promise<void>;
  /** opent de Print- en filemanager */
  open(): Promise<void>;
  scherm(): Promise<string[]>;
  toets(t: string): Promise<void>;
  wacht(ms: number): Promise<void>;
  /** wacht tot de Print- en filemanager dicht is */
  dicht(): Promise<void>;
  /** het overzicht dat sinds `begin` of het vorige bestand binnenkwam */
  bestand(): Promise<Bestand | undefined>;
}
export interface Ophalen {
  profiel: Profiel;
  machine: Machine;
  nieuw: Nieuw;
  verzoek(): 'stop' | 'pauze' | undefined;
  meld?(tekst: string): void;
  nu?(): number;
}
/** de klokken van de pc en Pharmacom lopen niet precies gelijk */
const SPELING = 2 * 60_000;
const POGINGEN = 6;
/** vaker kijken dan de autorunner: hier wordt niets geboekt */
const PEILING = 20;

/** LOG020 + jaar + dag van het jaar + 100000000 min de tijd (UUMMSSHH) + volgnummer: zo staat het nieuwste vooraan. */
export function gemaaktOp(naam: string): number | undefined {
  const m = /^LOG020(\d\d)(\d{3})(\d{8})\d{3}$/.exec(naam);
  if (!m) return undefined;
  if (!Number(m[3])) return undefined;
  const [u, min, s] = [
    ...String(1e8 - Number(m[3]))
      .padStart(8, '0')
      .matchAll(/\d\d/g),
  ].map(Number);
  if (u > 23 || min > 59 || s > 59) return undefined;
  return new Date(2000 + Number(m[1]), 0, Number(m[2]), u, min, s).getTime();
}
/** Het rapport eindigt met een paginascheiding; staat die er niet, dan was Pharmacom nog bezig met schrijven. */
export const compleet = (b: Uint8Array) => /\f[\r\n ]*$/.test(new TextDecoder('latin1').decode(b.slice(-200)));

const REGEL = /^[ \d]\d([> ]) (\d{8}) (\S{6}) (.*)$/;
const OVERZICHT = /^Inventarisatie-overzicht +FILE\b/;
/** De regels van de lijst Printfiles, met de datum van vandaag zoals Pharmacom die zelf in de kop zet. */
export function leesLijst(r: string[]) {
  const vandaag = /(\d\d)-(\d\d)-(\d{4})/.exec(r[0])?.slice(1).join('');
  const regels = r.flatMap((x) => {
    const m = REGEL.exec(x);
    return m
      ? [
          {
            gekozen: m[1] === '>',
            vandaag: m[2] === vandaag,
            overzicht: m[3] === 'LOG020' && OVERZICHT.test(m[4]),
            tekst: x.slice(4).trimEnd(),
          },
        ]
      : [];
  });
  return { regels, gekozen: regels.findIndex((x) => x.gekozen), teksten: regels.map((x) => x.tekst).join('\n') };
}

export async function haalOverzicht(i: Ophalen): Promise<Bestand & { tekst?: string }> {
  const { machine, nieuw } = i;
  const p = { ...i.profiel, peiling: Math.min(i.profiel.peiling, PEILING) };
  const nu = i.nu ?? Date.now;
  const meld = i.meld ?? (() => {});
  const c = classic(machine, p, i.verzoek);
  const o = p.overzicht;

  /** Geeft terug vanaf wanneer een overzicht het nieuwe kan zijn. */
  async function maak(gestart: boolean): Promise<number> {
    let zoeken = false;
    if (gestart) await c.logIn();
    else {
      const begin = await c.wachtOp('een scherm waar Ladescan verder mee kan (zet Pharmacom Classic op het hoofdmenu)', (r) =>
        c.zoeken(r)
          ? 'zoeken'
          : past(p.starten.inlog)(r)
            ? 'inlog'
            : [p.starten.menu, ...p.afsluiten.menus].some((x) => past(x)(r))
              ? 'menu'
              : undefined,
      );
      if (begin === 'inlog') await c.logIn();
      else await c.naarHoofdmenu();
      zoeken = begin === 'zoeken';
    }
    await c.loop(o.stappen, 'het Inventarisatie overzicht', 1);
    // alles wat is ingevuld nog een keer, met onderin de vraag
    await c.wachtOp('de vraag Akkoord', (r) => [...o.klaar, o.vraag].every((x) => past(x)(r)) || undefined);
    const sinds = nu();
    await c.toets(o.akkoord);
    await c.wachtOp('het menu na Akkoord', past(o.na));
    // Stond Pharmacom al open, dan staat het straks weer waar het stond
    if (!gestart) await c.naarHoofdmenu();
    if (zoeken) await c.naarZoeken();
    return sinds;
  }

  /** Zoekt het nieuwste overzicht van vandaag in de lijst en downloadt het. False: het staat er nog niet. */
  async function download(): Promise<boolean> {
    const v = venster(nieuw, p, i.verzoek, 'De Print- en filemanager van Pharmacom Nieuw is niet te lezen.');
    const { toetsen, soorten, lijst, vraag } = o.nieuw;
    const opLijst = <T>(wat: string, f: (l: ReturnType<typeof leesLijst>) => T | undefined, tijd?: number, keer?: 1 | 2) =>
      v.wachtOp(wat, (r) => (past(lijst)(r) && !past(vraag)(r) ? f(leesLijst(r)) : undefined), tijd, keer);
    await v.wachtOp('de keuze Printfiles', past(soorten), 15_000, 1);
    await v.toets(toetsen.kies);
    let vorige = '';
    let doel = -1;
    let bladzij = await opLijst('de lijst Printfiles', (l) => (l.gekozen === 0 ? l : undefined));
    for (let n = 0; ; n++) {
      doel = bladzij.regels.findIndex((x) => x.vandaag && x.overzicht);
      if (doel >= 0) break;
      // de lijst loopt van nieuw naar oud: voorbij vandaag staat het er niet
      if (n > 20 || bladzij.regels.some((x) => !x.vandaag)) return false;
      vorige = bladzij.teksten;
      await v.toets(toetsen.blader);
      bladzij = await opLijst('de volgende bladzijde', (l) => (l.gekozen >= 0 && l.teksten !== vorige ? l : undefined));
    }
    if (bladzij.gekozen > doel) throw new Stop('Het overzicht is in de lijst niet aan te wijzen.');
    const { teksten } = bladzij;
    for (let k = bladzij.gekozen + 1; k <= doel; k++) {
      await v.toets(toetsen.omlaag);
      await opLijst('de volgende regel in de lijst', (l) => (l.gekozen === k && l.teksten === teksten) || undefined, undefined, 1);
    }
    await v.toets(toetsen.download);
    await v.wachtOp(
      'de vraag Downloaden van bestand',
      (r) => (past(vraag)(r) && leesLijst(r).teksten === teksten) || undefined,
      undefined,
      1,
    );
    await v.toets(toetsen.ja);
    await opLijst('het einde van het downloaden', (l) => (l.gekozen === doel && l.teksten === teksten) || undefined, 60_000);
    return true;
  }

  /** Sluit na een fout wat Ladescan in Pharmacom Nieuw heeft geopend; dat venster houdt anders heel Pharmacom Nieuw tegen. */
  async function sluitNieuw(): Promise<boolean> {
    try {
      const r = await nieuw.scherm();
      const { soorten, lijst, vraag, toetsen } = o.nieuw;
      if (!(past(soorten)(r) || past(lijst)(r)) || past(vraag)(r)) return false;
      await nieuw.toets(toetsen.sluit);
      await nieuw.dicht();
      return true;
    } catch {
      return false;
    }
  }

  let tekst: string | undefined;
  /** Classic is door Ladescan gestart en staat op een bekend scherm: dan sluit Ladescan het ook weer, wat er verder ook gebeurt */
  let classicSluiten = false;
  let nieuwOpen = false;
  const sluitClassic = async () => {
    if (!classicSluiten) return;
    classicSluiten = false;
    // ook na de knop Stop: afsluiten is dan juist de bedoeling
    await classic(machine, p, () => undefined)
      .sluitAf()
      .catch((e: unknown) => {
        tekst = `Pharmacom Classic is niet vanzelf afgesloten (${(e as Error).message}) Sluit het zelf af.`;
      });
  };
  try {
    await nieuw.begin();
    meld('Pharmacom Classic maakt het overzicht.');
    const gestart = await machine.begin();
    const sinds = await maak(gestart);
    classicSluiten = gestart;
    let gevonden: Bestand | undefined;
    for (let n = 0; n < POGINGEN && !gevonden; n++) {
      meld(n ? 'Het overzicht is nog niet klaar. Ladescan kijkt zo nog eens.' : 'Ladescan downloadt het overzicht in Pharmacom Nieuw.');
      for (let t = 0; n && t < 5000; t += 500) {
        c.stopt();
        await nieuw.wacht(500);
      }
      c.stopt();
      await nieuw.open();
      nieuwOpen = true;
      const binnen = await download();
      await nieuw.toets(o.nieuw.toetsen.sluit);
      await nieuw.dicht();
      nieuwOpen = false;
      if (!binnen) continue;
      const b = await nieuw.bestand();
      if (!b) throw new Stop('Pharmacom Nieuw heeft het overzicht gedownload, maar het staat niet in C:\\PPCOMM.');
      if ((gemaaktOp(b.naam) ?? 0) >= sinds - SPELING && compleet(b.inhoud)) gevonden = b;
    }
    if (!gevonden) throw new Stop('Het nieuwe overzicht kwam niet in de lijst Printfiles.');
    await sluitClassic();
    return { ...gevonden, tekst };
  } catch (e) {
    let fout = (e as Error).message;
    if (nieuwOpen && !(await sluitNieuw()) && !fout.includes('F8')) fout += ' Sluit de Print- en filemanager in Pharmacom Nieuw met F8.';
    await sluitClassic();
    throw new Stop(tekst ? `${fout} ${tekst}` : fout);
  } finally {
    await machine.einde().catch(() => {});
  }
}
