/**
 * De ronde voor Gewenste voorraad: per artikel rubriek 12, 13 en 14 lezen en, alleen als dat nodig is, wijzigen. Staat los
 * van de voorraadronde (runner.ts) en komt nooit in dezelfde opdracht.
 *
 * De stappen in Pharmacom staan in stamronde.ts; die deelt hij met de ronde voor uitlopende artikelen (uitlopend.ts).
 */
import type { HuidigeInstelling } from '../../lib/wensartikel';
import { instellingTekst, zelfdeInstelling, type Instelling } from '../wens';
import { Stop, type Machine } from './bediening';
import type { Einde } from './logboek';
import type { Profiel } from './profiel';
import { zelfdeArtikel } from './schermen';
import { stamBediening, stamronde } from './stamronde';
import { leesStam, waardenVan, type StamScherm } from './stamscherm';

export type ParameterModus = 'instellen' | 'controleren';
export interface ParameterRegel {
  regelnummer: string;
  /** id van de wens */
  wens: string;
  internNummer: string;
  naam: string;
  verpakkingTekst?: string;
  verpakking?: number;
  /** ontbreekt alleen bij controleren, als de wens nog niet compleet is */
  doel?: Instelling;
  /** wat het overzicht zei */
  overzicht?: HuidigeInstelling;
}
export interface ParameterOpdracht {
  soort: 'parameters';
  nummer: string;
  gemaakt: number;
  modus: ParameterModus;
  regels: ParameterRegel[];
}
export type ParameterUitslag = 'ingesteld' | 'al_goed' | 'gelezen' | 'handmatig' | 'overgeslagen';
/** Alleen de drie waarden: geen initialen en geen tekst van het scherm. */
export interface ParameterLog {
  id?: number;
  op: number;
  opdracht: string;
  ronde: string;
  modus: ParameterModus;
  soort: 'start' | 'regel' | 'opslaan' | 'einde';
  regelnummer?: string;
  uitslag?: ParameterUitslag;
  einde?: Einde;
  tekst?: string;
  oud?: Instelling;
  nieuw?: Instelling;
  /** alleen als het overzicht iets anders zei dan Pharmacom */
  overzicht?: HuidigeInstelling;
}

/** Waarom deze ronde nu niet mag; leeg = het mag. */
export function parameterBezwaren(i: {
  modus: ParameterModus;
  regels: Pick<ParameterRegel, 'internNummer'>[];
  opiaten: { bekend: boolean; intnrs: Set<string> };
  parameters: Profiel['parameters'];
}): string[] {
  const uit: string[] = [];
  const p = i.parameters;
  if (!p?.bekend) uit.push('Ladescan mag Stamgegevens nog niet bedienen: de stappen in Pharmacom zijn nog niet bevestigd.');
  if (!i.opiaten.bekend) uit.push('Geef eerst bij Instellingen aan welke artikelen opiaten zijn.');
  if (i.regels.some((r) => i.opiaten.intnrs.has(r.internNummer))) uit.push('Er staat een opiaat bij. Dat doe je zelf in Pharmacom.');
  const nummers = i.regels.map((r) => r.internNummer);
  const dubbel = nummers.find((nr, n) => nummers.indexOf(nr) !== n);
  if (i.modus === 'instellen' && dubbel) uit.push(`Er zijn twee wensen voor hetzelfde artikel (${dubbel}). Vink er één van aan.`);
  if (i.modus === 'instellen' && p?.maxRegels !== undefined && i.regels.length > p.maxRegels)
    uit.push(
      `Instellen kan nu met hooguit ${p.maxRegels} ${p.maxRegels === 1 ? 'artikel' : 'artikelen'} tegelijk. Vink ${p.maxRegels === 1 ? 'er één' : 'er minder'} aan.`,
    );
  return uit;
}

export interface ParameterRonde {
  opdracht: ParameterOpdracht;
  profiel: Profiel;
  machine: Machine;
  /** moet echt bewaard zijn als hij klaar is */
  schrijf(l: ParameterLog, r?: ParameterRegel): Promise<void>;
  /** is deze regel nog precies zo goedgekeurd? */
  geldig(r: ParameterRegel): Promise<boolean>;
  verzoek(): 'stop' | 'pauze' | undefined;
  bezig?(n: number, van: number): void;
  nu?(): number;
}

export async function voerParametersUit(i: ParameterRonde): Promise<{ einde: Einde; tekst?: string }> {
  const { opdracht, profiel: p, machine } = i;
  const { modus } = opdracht;
  const s = p.parameters;
  if (!s?.bekend) throw new Error('Stamgegevens bedienen kan nog niet.');
  if (modus === 'instellen' && opdracht.regels.length > (s.maxRegels ?? Infinity)) throw new Error('Te veel artikelen om in te stellen.');
  const nu = i.nu ?? Date.now;
  const ronde = `${modus}-${nu()}`;
  /** er is opgeslagen, maar nog niet teruggelezen */
  let opgeslagen = false;
  const log = (l: Omit<ParameterLog, 'op' | 'opdracht' | 'ronde' | 'modus'>, r?: ParameterRegel) =>
    i.schrijf({ op: nu(), opdracht: opdracht.nummer, ronde, modus, ...l }, r);

  const stam = stamBediening(machine, p, i.verzoek, (x, r) => leesStam(x, r.verpakking!));
  const { toets, artikel, open, dicht, wachtStam, lees, openWijzigen } = stam;

  /** Past alleen aan wat afwijkt. Er is dan nog niets opgeslagen. */
  async function vulIn(r: ParameterRegel, was: StamScherm, doel: Instelling) {
    let stand = waardenVan(was);
    /** Alles behalve het veld waar de cursor in staat moet precies zijn wat we verwachten. */
    const past = (x: StamScherm, rubriek: string) =>
      x.rubriek === rubriek &&
      x.rest === was.rest &&
      x.wijze === stand.wijze &&
      (rubriek === '12' || x.minimum === stand.minimum) &&
      (rubriek === '14' || x.hoeveelheid === stand.hoeveelheid);
    const wacht = (wat: string, rubriek: string, invoer?: (t: string) => boolean, keer: 1 | 3 = 1) =>
      wachtStam(r, wat, s!.wijzigen, (x) => past(x, rubriek) && (!invoer || invoer(x.invoer ?? '')), keer);
    const getal = (n: number) => String(n).padStart(4, '0');

    for (const veld of ['minimum', 'wijze', 'hoeveelheid'] as const) {
      if (stand[veld] === doel[veld]) continue;
      const nr = s!.rubrieken[veld];
      const oud = stand[veld];
      await toets(nr);
      await wacht(`rubriek ${nr}`, nr, veld === 'wijze' ? undefined : (t) => Number(t) === oud);
      if (veld === 'wijze') {
        await toets(doel.wijze);
        stand = { ...stand, wijze: doel.wijze };
        // de cursor staat nu bij Gefixeerd; die blijft zoals hij is
        await wacht('de nieuwe bestelwijze', nr);
        await toets(s!.toetsen.bevestig);
      } else {
        const tekst = getal(doel[veld]);
        await toets(tekst);
        // het veld van rubriek 12 is na vier cijfers vol en springt zelf terug
        if (veld === 'hoeveelheid') {
          await wacht(`de invoer van rubriek ${nr}`, nr, (t) => t === tekst);
          await toets(s!.toetsen.bevestig);
        }
        stand = { ...stand, [veld]: doel[veld] };
      }
      await wacht(`rubriek ${nr} na het invullen`, '');
    }
    if (!zelfdeInstelling(stand, doel)) throw new Stop('De waarden kloppen niet met de wens.');
    // het hele scherm nog een keer, vlak voor het opslaan
    await wacht('het ingevulde scherm', '', undefined, 3);
  }

  async function doeRegel(r: ParameterRegel) {
    const klaar = async (l: Omit<ParameterLog, 'op' | 'opdracht' | 'ronde' | 'modus' | 'soort'>) => {
      await dicht();
      await log({ soort: 'regel', regelnummer: r.regelnummer, ...l }, r);
    };
    const { doel } = r;
    if (modus === 'instellen' && !(await i.geldig(r)))
      return log({ soort: 'regel', regelnummer: r.regelnummer, uitslag: 'overgeslagen', tekst: 'De wens is intussen gewijzigd.' }, r);
    const vreemd =
      !r.verpakking || (doel && [doel.minimum, doel.hoeveelheid].some((n) => !Number.isInteger(n) || n < 0 || n > 9999))
        ? 'De verpakking of een aantal is niet te gebruiken. Doe dit zelf.'
        : undefined;
    if (vreemd) return log({ soort: 'regel', regelnummer: r.regelnummer, uitslag: 'handmatig', tekst: vreemd }, r);

    if (!zelfdeArtikel(await open(r), r))
      return klaar({ uitslag: 'handmatig', tekst: 'Naam of verpakking is in Pharmacom anders dan in het overzicht.' });
    // Is er volgens het overzicht iets te wijzigen, dan meteen openen om te wijzigen; de waarden van nu staan daar ook.
    const o = r.overzicht;
    const wijzig = modus === 'instellen' && doel && !(o && zelfdeInstelling({ ...doel, ...(o as Partial<Instelling>) }, doel));
    let was: StamScherm;
    if (wijzig) was = await openWijzigen(r);
    else was = await lees(r);
    const oud = waardenVan(was);
    const anders =
      o && (o.minimum !== oud.minimum || (o.wijze ?? oud.wijze) !== oud.wijze || (o.hoeveelheid ?? oud.hoeveelheid) !== oud.hoeveelheid);
    const gelezen = { oud, ...(anders && { overzicht: o }) };
    if (modus === 'controleren') return klaar({ uitslag: 'gelezen', ...gelezen });
    if (!doel) throw new Stop('Deze wens is niet compleet.');
    if (zelfdeInstelling(oud, doel)) {
      if (wijzig) {
        await toets(p.toetsen.terug); // Esc; er is niets ingevuld
        await artikel(r, 'het artikelscherm');
      }
      return klaar({ uitslag: 'al_goed', ...gelezen });
    }
    if (!wijzig) {
      const nu = await openWijzigen(r);
      if (nu.rest !== was.rest || !zelfdeInstelling(waardenVan(nu), oud))
        throw new Stop(`De waarden van ${r.internNummer} veranderden tussendoor.`);
    }
    await vulIn(r, was, doel);
    if (!(await i.geldig(r))) {
      await toets(p.toetsen.terug); // Esc gaat weg zonder op te slaan
      await artikel(r, 'het artikelscherm');
      return klaar({ uitslag: 'overgeslagen', tekst: 'De wens is intussen gewijzigd.' });
    }
    await log({ soort: 'opslaan', regelnummer: r.regelnummer, nieuw: doel, ...gelezen }, r);
    opgeslagen = true;
    await toets(s!.toetsen.opslaan);
    await artikel(r, 'het artikelscherm na het opslaan');
    // het scherm na opslaan is hetzelfde als na weggaan zonder opslaan: alleen opnieuw openen en lezen bewijst het
    await dicht();
    await open(r);
    const na = await lees(r);
    if (!zelfdeInstelling(waardenVan(na), doel))
      throw new Stop(`Na het opslaan van ${r.internNummer} staat er iets anders in Pharmacom: ${instellingTekst(waardenVan(na))}.`);
    if (na.rest !== was.rest) throw new Stop(`Na het opslaan van ${r.internNummer} is er ook een ander veld veranderd.`);
    // eerst vastleggen, dan pas terug
    await log({ soort: 'regel', regelnummer: r.regelnummer, uitslag: 'ingesteld', nieuw: doel, ...gelezen }, r);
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
    klaar: (u) => log({ soort: 'einde', ...u }),
    doeRegel,
    handmatig: (r, tekst) => log({ soort: 'regel', regelnummer: r.regelnummer, uitslag: 'handmatig', tekst }, r),
  });
}
