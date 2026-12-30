/**
 * De ronde voor uitlopende artikelen: per artikel rubriek 10 (Assortiments-indik.) lezen, of van J op U zetten. Een andere letter
 * wordt alleen U als de gebruiker dat voor dit artikel heeft goedgekeurd. Aan de andere
 * rubrieken komt hij niet; verandert er toch iets anders, dan stopt hij zonder op te slaan. Staat er iets anders dan J of U,
 * dan is het voor de gebruiker: wat die letter betekent, raden we niet.
 *
 * Opent Pharmacom een leeg formulier (alleen een J bij rubriek 10), dan zet hij U en loopt met Enter door de rest; Pharmacom vult
 * de andere velden zelf in. Dat formulier komt er bij een artikel zonder assortimentsgegevens, en ook nadat een artikel met
 * voorraad 0 op U is gezet: Pharmacom gooit de gegevens dan weg (gezien op 30-12-2026 bij twee artikelen).
 */
import { leesInkoophoeveelheid } from '../../lib/assortiment';
import type { Eenheid } from '../../lib/types';
import { Stop, type Machine } from './bediening';
import type { Einde } from './logboek';
import type { Profiel } from './profiel';
import { zelfdeArtikel, type Artikel } from './schermen';
import { GeenGegevens, stamBediening, stamronde } from './stamronde';
import { leesbaar, leesIndikatie, NIEUW_ENTERS, nieuwGevuld, nieuwKlopt, nieuwOpgeslagen, type IndikatieScherm } from './stamscherm';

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
  /** er waren bij het lezen geen assortimentsgegevens */
  nieuw?: boolean;
  /** andere letter dan J die de gebruiker heeft goedgekeurd */
  van?: string;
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
  /** rubriek 10 zoals die er stond; leeg = er waren geen assortimentsgegevens */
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
  const stam = stamBediening(machine, p, i.verzoek, leesIndikatie);
  const { toets, artikel, open, dicht, wachtStam, wachtNieuw, vraagStam, wijzig, leesVerder, lees } = stam;

  /** Alles buiten rubriek 10 is precies zoals het was. */
  const restGelijk = (x: IndikatieScherm, was: IndikatieScherm) => x.rest.join('\n') === was.rest.join('\n');

  /** Er is hierna nog niets opgeslagen. */
  async function vulIn(r: UitlopendRegel, was: IndikatieScherm) {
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

  /** Het lege formulier invullen tot en met het laatste veld. Geeft false als er iets anders staat dan verwacht; opgeslagen is er niets. */
  async function vulNieuw(r: UitlopendRegel): Promise<boolean> {
    const { naar } = u!;
    await toets(naar);
    let { regels } = await wachtNieuw(r, 'de nieuwe assortiments-indikatie', (x) => x.indikatie === naar && !x.akkoord, 3);
    for (let n = 1; n <= NIEUW_ENTERS; n++) {
      const vorige = regels;
      await toets(s!.toetsen.bevestig);
      // hetzelfde scherm komt als hetzelfde object terug: ook een cursor die alleen verspringt, telt als verandering
      const x = await wachtNieuw(
        r,
        `veld ${n} van het nieuwe formulier`,
        (y) => y.regels !== vorige && y.indikatie === naar && !y.akkoord && nieuwGevuld(y.regels, n),
      );
      regels = x.regels;
    }
    const vol = await wachtNieuw(r, 'het ingevulde formulier', (x) => x.indikatie === naar && !x.akkoord, 3);
    return nieuwKlopt(vol.regels, r.verpakking);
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
    if (modus === 'uitlopend_kijken') {
      const oud = await lees(r).then(
        (x) => x.indikatie,
        (e: unknown) => {
          if (e instanceof GeenGegevens) return '';
          throw e;
        },
      );
      return klaar({ uitslag: 'gelezen', oud });
    }
    /** Het lege formulier staat open. `eerder`: er is net al een U opgeslagen, maar Pharmacom gooide de gegevens weg. */
    const maakAan = async (oud: string, eerder: boolean) => {
      if (!(await vulNieuw(r)))
        return weg({ uitslag: 'handmatig', oud, tekst: 'Pharmacom stelt in het nieuwe formulier iets anders voor dan verwacht.' });
      // na een eerdere U staat het artikel in de lijst als onzeker; dan is dit hetzelfde verzoek
      if (!eerder && !(await i.geldig(r))) return weg(veranderd);
      await toets(s!.toetsen.bevestig);
      await wachtNieuw(r, 'de vraag om akkoord', (x) => x.akkoord && x.indikatie === u!.naar && nieuwKlopt(x.regels, r.verpakking), 3);
      await log({ soort: 'opslaan', regelnummer: r.regelnummer, oud }, r);
      opgeslagen = true;
      await toets('J');
      if (await heropen(r)) throw new Stop(`Pharmacom bewaart de assortimentsgegevens van ${r.internNummer} niet.`);
      return leesTerug(r, oud, (na) => nieuwOpgeslagen(na, r.verpakking));
    };
    if (await vraagStam(r)) return maakAan('', false);

    const was = await wijzig(r);
    const oud = was.indikatie;
    if (oud === u!.naar) return weg({ uitslag: 'stond_al', oud });
    const van = r.van ?? u!.van;
    if (oud !== van) return weg({ uitslag: 'handmatig', oud, tekst: `Rubriek 10 staat op "${oud.trim()}", niet op ${van}.` });
    if (!leesbaar(was)) return weg({ uitslag: 'handmatig', oud, tekst: 'Niet alles op het scherm Stamgegevens is te lezen.' });
    await vulIn(r, was);
    if (!(await i.geldig(r))) return weg(veranderd);
    await log({ soort: 'opslaan', regelnummer: r.regelnummer, oud }, r);
    opgeslagen = true;
    await toets(s!.toetsen.opslaan);
    if (await heropen(r)) {
      opgeslagen = false; // er staat niets meer; tot het formulier is opgeslagen
      return maakAan(oud, true);
    }
    await leesTerug(r, oud, (na) => restGelijk(na, was));
  }

  /** Na het opslaan: alleen opnieuw openen en lezen bewijst dat het bewaard is. true: er staat een leeg formulier. */
  async function heropen(r: UitlopendRegel): Promise<boolean> {
    await artikel(r, 'het artikelscherm na het opslaan');
    await dicht();
    await open(r);
    return vraagStam(r);
  }
  async function leesTerug(r: UitlopendRegel, oud: string, klopt: (na: IndikatieScherm) => boolean) {
    const na = await leesVerder(r);
    if (na.indikatie !== u!.naar) throw new Stop(`Na het opslaan van ${r.internNummer} staat rubriek 10 niet op ${u!.naar}.`);
    if (!klopt(na)) throw new Stop(`Na het opslaan van ${r.internNummer} is er ook een ander veld veranderd.`);
    await log({ soort: 'regel', regelnummer: r.regelnummer, uitslag: 'gezet', oud }, r);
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
