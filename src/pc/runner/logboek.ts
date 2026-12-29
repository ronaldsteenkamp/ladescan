/**
 * Het logboek van de autorunner: er komen alleen regels bij. Wat er met een opdrachtregel mag, volgt altijd hieruit.
 * Vlak voor het opslaan in Pharmacom komt er 'opslaan' in. Staat daar geen 'verwerkt' achter, dan is niet zeker of de
 * boeking is gedaan (bijvoorbeeld na een stroomstoring) en wordt de regel nooit meer automatisch uitgevoerd.
 */
import type { Opdracht } from '../controle';

export interface Hoeveelheid {
  verp: number;
  los: number;
}
export type Modus = 'proef' | 'echt';
export type Uitslag = 'klopt' | 'verwerkt' | 'veranderd' | 'handmatig';
export type Einde = 'klaar' | 'gepauzeerd' | 'gestopt';
export interface LogRegel {
  id?: number;
  op: number;
  opdracht: string;
  ronde: string;
  modus: Modus;
  soort: 'start' | 'regel' | 'opslaan' | 'bestelling' | 'bevestigd' | 'einde';
  regelnummer?: string;
  /** volgnummer van de boeking binnen de regel */
  boeking?: number;
  uitslag?: Uitslag;
  einde?: Einde;
  tekst?: string;
  voor?: Hoeveelheid;
  na?: Hoeveelheid;
}

export type RegelStaat = 'open' | 'verwerkt' | 'veranderd' | 'handmatig' | 'onzeker';
export interface RegelStand {
  staat: RegelStaat;
  /** wat Pharmacom bij deze regel wilde bestellen; de autorunner weigert dat altijd */
  nietBesteld?: string;
  op?: number;
  tekst?: string;
  voor?: Hoeveelheid;
  na?: Hoeveelheid;
}
export function regelStand(log: LogRegel[], regelnummer: string): RegelStand {
  const l = log.filter((x) => x.regelnummer === regelnummer && x.modus === 'echt');
  const vraag = l.filter((x) => x.soort === 'bestelling').at(-1)?.tekst;
  const bestel = vraag ? { nietBesteld: vraag } : {};
  const klaar = l.find((x) => x.uitslag === 'verwerkt');
  if (klaar) return { staat: 'verwerkt', ...bestel, op: klaar.op, voor: klaar.voor, na: klaar.na };
  const begonnen = l.filter((x) => x.soort === 'opslaan').at(-1);
  if (begonnen)
    return {
      staat: 'onzeker',
      ...bestel,
      op: begonnen.op,
      voor: begonnen.voor,
      tekst: 'Niet zeker of dit is geboekt. Kijk het na in Pharmacom.',
    };
  const laatste = l.filter((x) => x.soort === 'regel').at(-1);
  if (laatste?.uitslag === 'veranderd' || laatste?.uitslag === 'handmatig')
    return { staat: laatste.uitslag, op: laatste.op, tekst: laatste.tekst, voor: laatste.voor };
  return { staat: 'open' };
}

/**
 * Artikelen (nummer|lokatie) die niet in een nieuwe opdracht mogen, met de opdracht waar ze in staan. Wat is geboekt, of
 * misschien is geboekt, komt pas vrij met een nieuwe telling én een overzicht van na de boeking; intrekken helpt dan niet.
 */
export function bezetteArtikelen(
  opdrachten: Opdracht[],
  log: LogRegel[],
  tellingId: string,
  rapportTijd: number | undefined,
): Map<string, string> {
  const uit = new Map<string, string>();
  for (const o of opdrachten)
    for (const r of o.regels) {
      const s = regelStand(log, r.regelnummer);
      const vrij =
        s.staat === 'verwerkt' || s.staat === 'onzeker'
          ? o.tellingId !== tellingId && rapportTijd !== undefined && rapportTijd > s.op!
          : !!o.ingetrokken;
      if (!vrij) uit.set(`${r.internNummer}|${r.lokatie}`, o.nummer);
    }
  return uit;
}

/** Regels die in de laatste, geslaagde proefronde klopten. Undefined = geen geldige proefronde. */
export function geslaagdeProef(log: LogRegel[], opdracht: string): Set<string> | undefined {
  const l = log.filter((x) => x.opdracht === opdracht);
  const start = l.filter((x) => x.soort === 'start' && x.modus === 'proef').at(-1);
  if (!start) return undefined;
  const einde = l.find((x) => x.soort === 'einde' && x.ronde === start.ronde);
  const goed = new Set(l.filter((x) => x.ronde === start.ronde && x.uitslag === 'klopt').map((x) => x.regelnummer!));
  if (einde?.einde !== 'klaar' || !goed.size) return undefined;
  // na een ronde die echt is gestopt of afgebroken, eerst weer een proefronde
  const later = l.slice(l.indexOf(start)).filter((x) => x.soort === 'start' && x.modus === 'echt');
  const mis = later.some((s) => {
    const e = l.find((x) => x.soort === 'einde' && x.ronde === s.ronde);
    return !e || e.einde === 'gestopt';
  });
  return mis ? undefined : goed;
}

/** Waarom deze ronde nu niet mag; leeg = het mag. */
export function bezwaren(i: {
  opdracht: Opdracht;
  log: LogRegel[];
  modus: Modus;
  nu: number;
  uren: number;
  opiaten: { bekend: boolean; intnrs: Set<string> };
  boeken: { bekend: boolean; maxRegels?: number };
}): string[] {
  const { opdracht: o, log } = i;
  const uit: string[] = [];
  if (o.ingetrokken) uit.push('De opdracht is ingetrokken.');
  if (o.regels.some((r) => !r.boekingen?.length || !r.verpakkingTekst))
    uit.push('Deze opdracht is van een oudere versie. Maak hem opnieuw.');
  if (i.nu - o.gemaakt > i.uren * 3_600_000)
    uit.push(`De opdracht is ouder dan ${String(i.uren).replace('.', ',')} uur. Maak een nieuw overzicht en een nieuwe opdracht.`);
  if (i.nu < o.gemaakt - 60_000) uit.push('De opdracht ligt in de toekomst. Controleer de klok van deze pc.');
  if (!i.opiaten.bekend) uit.push('Geef eerst bij Instellingen aan welke artikelen opiaten zijn.');
  if (o.regels.some((r) => i.opiaten.intnrs.has(r.internNummer)))
    uit.push('Er staat een opiaat in deze opdracht. Dat doe je zelf in Pharmacom.');
  if (o.regels.every((r) => regelStand(log, r.regelnummer).staat !== 'open')) uit.push('Er zijn geen regels meer om uit te voeren.');
  if (i.modus === 'echt') {
    const { bekend, maxRegels: max } = i.boeken;
    if (!bekend) uit.push('Echt boeken staat uit.');
    else if (max !== undefined && o.regels.length > max)
      uit.push(`Echt boeken kan nu met hooguit ${max} ${max === 1 ? 'regel' : 'regels'} per opdracht. Een proefronde kan wel.`);
    if (!geslaagdeProef(log, o.nummer)) uit.push('Doe eerst een geslaagde proefronde van deze opdracht.');
  }
  return uit;
}
