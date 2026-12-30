/**
 * De ronde voor uitlopende artikelen: per artikel rubriek 10 (Assortiments-indik.) lezen, of van J op U zetten. Aan de andere
 * rubrieken komt hij niet; verandert er toch iets anders, dan stopt hij zonder op te slaan. Staat er iets anders dan J of U,
 * dan is het voor de gebruiker: wat die letter betekent, raden we niet.
 */
import { leesInkoophoeveelheid } from '../../lib/assortiment';
import type { Eenheid } from '../../lib/types';
import { zelfdeInstelling } from '../wens';
import { Stop, type Machine } from './bediening';
import type { Einde } from './logboek';
import type { Profiel } from './profiel';
import { zelfdeArtikel, type Artikel } from './schermen';
import { stamBediening, stamronde } from './stamronde';
import { waardenVan, type StamScherm } from './stamscherm';

export type UitlopendModus = 'uitlopend_zetten' | 'uitlopend_kijken';
export interface UitlopendRegel {
  regelnummer: string;
  /** id in de lijst */
  id: string;
  internNummer: string;
  naam: string;
  verpakking: number;
  /** uit het overzicht; ontbreekt als het artikel alleen in het assortiment staat, dan tellen aantal en eenheid */
  verpakkingTekst?: string;
  eenheid?: Eenheid;
}
export interface UitlopendOpdracht {
  soort: 'uitlopend';
  nummer: string;
  gemaakt: number;
  modus: UitlopendModus;
  regels: UitlopendRegel[];
}
export type UitlopendUitslag = 'gezet' | 'stond_al' | 'gelezen' | 'handmatig' | 'overgeslagen';
export interface UitlopendLog {
  id?: number;
  op: number;
  opdracht: string;
  ronde: string;
  modus: UitlopendModus;
  soort: 'start' | 'regel' | 'opslaan' | 'einde';
  regelnummer?: string;
  uitslag?: UitlopendUitslag;
  einde?: Einde;
  tekst?: string;
  /** rubriek 10 zoals die er stond */
  oud?: string;
}

/** Waarom deze ronde nu niet mag; leeg = het mag. */
export function uitlopendBezwaren(i: {
  modus: UitlopendModus;
  regels: Pick<UitlopendRegel, 'internNummer'>[];
  opiaten: { bekend: boolean; intnrs: Set<string> };
  parameters: Profiel['parameters'];
}): string[] {
  const uit: string[] = [];
  if (!i.parameters?.bekend) uit.push('Ladescan mag Stamgegevens nog niet bedienen: de stappen in Pharmacom zijn nog niet bevestigd.');
  else if (i.modus === 'uitlopend_zetten' && !i.parameters.uitlopend?.bekend)
    uit.push('Op uitlopend zetten kan nog niet: de stappen voor rubriek 10 zijn nog niet bekeken in Pharmacom. Controleren kan al wel.');
  if (!i.opiaten.bekend) uit.push('Geef eerst bij Instellingen aan welke artikelen opiaten zijn.');
  const nummers = i.regels.map((r) => r.internNummer);
  if (nummers.some((nr) => i.opiaten.intnrs.has(nr))) uit.push('Er staat een opiaat bij. Dat doe je zelf in Pharmacom.');
  if (new Set(nummers).size !== nummers.length) uit.push('Er staat een artikel twee keer in.');
  return uit;
}

function klopt(a: Artikel, r: UitlopendRegel): boolean {
  if (r.verpakkingTekst) return zelfdeArtikel(a, r);
  const { verpakking, eenheid } = leesInkoophoeveelheid(a.verpakking);
  return zelfdeArtikel(a, { ...r, verpakkingTekst: a.verpakking }) && verpakking === r.verpakking && !!eenheid && eenheid === r.eenheid;
}

export interface UitlopendRonde {
  opdracht: UitlopendOpdracht;
  profiel: Profiel;
  machine: Machine;
  /** moet echt bewaard zijn als hij klaar is */
  schrijf(l: UitlopendLog, r?: UitlopendRegel): Promise<void>;
  /** staat deze regel nog zo in de lijst? */
  geldig(r: UitlopendRegel): Promise<boolean>;
  verzoek(): 'stop' | 'pauze' | undefined;
  bezig?(n: number, van: number): void;
  nu?(): number;
}

export async function voerUitlopendUit(i: UitlopendRonde): Promise<{ einde: Einde; tekst?: string }> {
  const { opdracht, profiel: p, machine } = i;
  const { modus } = opdracht;
  const s = p.parameters;
  const u = s?.uitlopend;
  if (!s?.bekend || (modus === 'uitlopend_zetten' && !u?.bekend)) throw new Error('Rubriek 10 bedienen kan nog niet.');
  const nu = i.nu ?? Date.now;
  const ronde = `${modus}-${nu()}`;
  let opgeslagen = false;
  const log = (l: Omit<UitlopendLog, 'op' | 'opdracht' | 'ronde' | 'modus'>, r?: UitlopendRegel) =>
    i.schrijf({ op: nu(), opdracht: opdracht.nummer, ronde, modus, ...l }, r);
  const stam = stamBediening(machine, p, i.verzoek);
  const { toets, artikel, open, dicht, wachtStam, lees, openWijzigen } = stam;

  /** Alles buiten rubriek 10 is precies zoals het was. */
  const restGelijk = (x: StamScherm, was: StamScherm) =>
    x.restZonder10 === was.restZonder10 && zelfdeInstelling(waardenVan(x), waardenVan(was));

  /** Er is hierna nog niets opgeslagen. */
  async function vulIn(r: UitlopendRegel, was: StamScherm) {
    const { rubriek, naar } = u!;
    const wacht = (wat: string, veld: string, letter: string, keer: 1 | 3 = 1) =>
      wachtStam(r, wat, s!.wijzigen, (x) => x.rubriek === veld && x.indikatie === letter && restGelijk(x, was), keer);
    await toets(rubriek);
    await wacht(`rubriek ${rubriek}`, rubriek, was.indikatie);
    await toets(naar);
    // de cursor staat nu bij Samenvoeg; die blijft zoals hij is
    await wacht('de nieuwe assortiments-indikatie', rubriek, naar);
    await toets(s!.toetsen.bevestig);
    await wacht('het ingevulde scherm', '', naar, 3);
  }

  async function doeRegel(r: UitlopendRegel) {
    const regel = (l: Omit<UitlopendLog, 'op' | 'opdracht' | 'ronde' | 'modus' | 'soort'>) =>
      log({ soort: 'regel', regelnummer: r.regelnummer, ...l }, r);
    const klaar = async (l: Parameters<typeof regel>[0]) => {
      await dicht();
      await regel(l);
    };
    /** Esc gaat weg zonder op te slaan. */
    const weg = async (l: Parameters<typeof regel>[0]) => {
      await toets(p.toetsen.terug);
      await artikel(r, 'het artikelscherm');
      await klaar(l);
    };
    const veranderd = { uitslag: 'overgeslagen', tekst: 'De lijst is intussen veranderd.' } as const;
    if (!(await i.geldig(r))) return regel(veranderd);
    if (!klopt(await open(r), r))
      return klaar({ uitslag: 'handmatig', tekst: 'Naam of verpakking is in Pharmacom anders dan in het overzicht of assortiment.' });
    if (modus === 'uitlopend_kijken') return klaar({ uitslag: 'gelezen', oud: (await lees(r)).indikatie });

    const was = await openWijzigen(r);
    const oud = was.indikatie;
    if (oud === u!.naar) return weg({ uitslag: 'stond_al', oud });
    if (oud !== u!.van) return weg({ uitslag: 'handmatig', oud, tekst: `Rubriek 10 staat op "${oud.trim()}", niet op ${u!.van}.` });
    await vulIn(r, was);
    if (!(await i.geldig(r))) return weg(veranderd);
    await log({ soort: 'opslaan', regelnummer: r.regelnummer, oud }, r);
    opgeslagen = true;
    await toets(s!.toetsen.opslaan);
    await artikel(r, 'het artikelscherm na het opslaan');
    // alleen opnieuw openen en lezen bewijst dat het is opgeslagen
    await dicht();
    await open(r);
    const na = await lees(r);
    if (na.indikatie !== u!.naar) throw new Stop(`Na het opslaan van ${r.internNummer} staat rubriek 10 niet op ${u!.naar}.`);
    if (!restGelijk(na, was)) throw new Stop(`Na het opslaan van ${r.internNummer} is er ook een ander veld veranderd.`);
    await regel({ uitslag: 'gezet', oud });
    opgeslagen = false;
    await dicht();
  }

  return stamronde({
    machine,
    stam,
    regels: opdracht.regels,
    verzoek: i.verzoek,
    bezig: i.bezig,
    onzeker: () => opgeslagen,
    start: () => log({ soort: 'start' }),
    klaar: (x) => log({ soort: 'einde', ...x }),
    doeRegel,
    handmatig: (r, tekst) => log({ soort: 'regel', regelnummer: r.regelnummer, uitslag: 'handmatig', tekst }, r),
  });
}
