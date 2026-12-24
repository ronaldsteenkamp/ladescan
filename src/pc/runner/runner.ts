/**
 * De autorunner. Voert één opdracht uit, regel voor regel, en gaat alleen verder als het scherm precies is wat er hoort
 * te staan. Bij elke twijfel stopt hij en drukt hij niets meer in; ook geen Esc om "op te ruimen".
 *
 * Kent geen vensters: het lezen en intoetsen zit in de Machine (pc/Runner.ahk of het nagemaakte Pharmacom in de tests).
 */
import type { Boeking, Opdracht, OpdrachtRegel } from '../controle';
import { geslaagdeProef, regelStand, type Einde, type Hoeveelheid, type LogRegel, type Modus } from './logboek';
import { herken, zelfdeArtikel, type Scherm } from './schermen';
import type { Profiel } from './profiel';

export interface Machine {
  /** true: Pharmacom stond dicht en is nu gestart; het inlogscherm komt eraan */
  begin(): Promise<boolean>;
  /** toetst de bewaarde code in; de code zelf komt hier nooit */
  inlog(): Promise<void>;
  /** J op de afsluitvraag, en wachten tot het venster weg is */
  sluit(): Promise<void>;
  einde(): Promise<void>;
  scherm(): Promise<string[]>;
  toets(t: string): Promise<void>;
  wacht(ms: number): Promise<void>;
}
/** Niet verder: `pauze` als er niets mis is, alleen iemand die de pc aanraakt of op Pauze drukt. */
export class Stop extends Error {
  constructor(
    tekst: string,
    readonly pauze = false,
  ) {
    super(tekst);
  }
}

export interface Ronde {
  opdracht: Opdracht;
  modus: Modus;
  log: LogRegel[];
  profiel: Profiel;
  machine: Machine;
  /** moet echt bewaard zijn als hij klaar is */
  schrijf(r: LogRegel): Promise<void>;
  /** stop: meteen; pauze: na deze regel */
  verzoek(): 'stop' | 'pauze' | undefined;
  bezig?(regelnummer: string, n: number, van: number): void;
  nu?(): number;
}
/** Pharmacom starten en verbinding maken duurt langer dan een gewoon scherm */
const STARTTIJD = 30_000;
type Soort<S extends Scherm['soort']> = Extract<Scherm, { soort: S }>;

const gelijk = (a: number, b: number) => Math.abs(a - b) < 0.005;
const letterlijk = (s: string) => s.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function voerUit(i: Ronde): Promise<{ einde: Einde; tekst?: string }> {
  const { opdracht, modus, profiel: p, machine } = i;
  const nu = i.nu ?? Date.now;
  const ronde = `${modus}-${nu()}`;
  const log = (r: Omit<LogRegel, 'op' | 'opdracht' | 'ronde' | 'modus'>) =>
    i.schrijf({ op: nu(), opdracht: opdracht.nummer, ronde, modus, ...r });

  async function toets(t: string) {
    if (i.verzoek() === 'stop') throw new Stop('Gestopt met de knop Stop.');
    await machine.toets(t);
  }
  /** Wacht tot het scherm twee keer achter elkaar goed is; anders is het een onverwacht scherm. */
  async function wachtOp<T>(wat: string, f: (r: string[]) => T | undefined, uiterlijk = p.uiterlijk): Promise<T> {
    let vorige: string | undefined;
    let leeg = false;
    for (let t = 0; t <= uiterlijk; t += p.peiling) {
      if (i.verzoek() === 'stop') throw new Stop('Gestopt met de knop Stop.');
      const regels = await machine.scherm();
      leeg = !regels.length;
      const v = leeg ? undefined : f(regels);
      const s = v === undefined ? undefined : JSON.stringify(v);
      if (v !== undefined && s === vorige) return v;
      vorige = s;
      await machine.wacht(p.peiling);
    }
    if (leeg) throw new Stop('Het tekstvlak van Pharmacom is niet te vinden. Maak het venster zo groot mogelijk.');
    throw new Stop(`Onverwacht scherm: ${wat} verscheen niet.`);
  }
  const past = (patroon: string) => {
    const re = new RegExp(patroon);
    return (r: string[]) => re.test(r.join('\n')) || undefined;
  };
  const wachtSoort = <S extends Scherm['soort']>(soort: S, wat: string) =>
    wachtOp(wat, (r) => {
      const s = herken(r);
      return s.soort === soort ? (s as Soort<S>) : undefined;
    });
  const eigen = (s: { internNummer: string }, r: OpdrachtRegel) => {
    if (s.internNummer !== r.internNummer)
      throw new Stop(`Er staat een ander artikel open: ${s.internNummer} in plaats van ${r.internNummer}.`);
  };

  /** Opent het boekingsscherm; daar staat ook de voorraad van nu. Er is dan nog niets ingevuld. */
  async function openMuteren(r: OpdrachtRegel) {
    await toets(p.toetsen.muteren);
    const s = await wachtOp('het boekingsscherm', (regels) => {
      const x = herken(regels);
      return x.soort === 'muteren' && !x.vraag && !x.extra && x.charge === undefined && !x.herkomst ? x : undefined;
    });
    eigen(s, r);
    return s;
  }
  async function naarZoeken() {
    await toets(p.toetsen.terug);
    await wachtSoort('zoeken', 'het zoekscherm');
  }

  /** Van het inlogscherm naar het zoekscherm. */
  async function logIn() {
    const { inlog, menu, stappen } = p.starten;
    await wachtOp('het inlogscherm', past(inlog), Math.max(p.uiterlijk, STARTTIJD));
    if (i.verzoek() === 'stop') throw new Stop('Gestopt met de knop Stop.');
    await machine.inlog();
    await wachtOp('het hoofdmenu na het inloggen', past(menu));
    for (const [n, s] of stappen.entries()) {
      await toets(s.toets);
      await wachtOp(`het openen van Voorraad per geneesmiddel, stap ${n + 1}`, past(s.wacht));
    }
  }
  /** Stap voor stap terug tot de vraag om af te sluiten; op elk ander scherm drukt hij niets in. */
  async function sluitAf() {
    const { toets: terug, menus, vraag } = p.afsluiten;
    const bekend = [
      past(vraag),
      (r: string[]) => herken(r).soort === 'zoeken' || undefined,
      ...[p.starten.menu, p.starten.inlog, ...menus].map(past),
    ];
    let vorige = -1;
    for (let n = 0; n < 8; n++) {
      vorige = await wachtOp('het volgende scherm bij het afsluiten', (r) => {
        const k = bekend.findIndex((f) => f(r));
        return k < 0 || k === vorige ? undefined : k;
      });
      if (vorige === 0) return machine.sluit();
      await toets(terug);
    }
    throw new Stop('De vraag om af te sluiten kwam niet.');
  }

  /** Vult het geopende boekingsscherm in en slaat op. */
  async function boek(r: OpdrachtRegel, b: Boeking, n: number, voor: Hoeveelheid, verpakking: string) {
    const aantal = b.soort === 'HI' ? b.stand : b.aantal;
    const na0 = (x: number) => (x ? `${x}(?:\\.0+)?` : '0?');
    const vul = (s: string) =>
      s
        .replaceAll('<verp>', String(aantal.verp))
        .replaceAll('<los>', String(aantal.los))
        .replaceAll('<verpna>', na0(aantal.verp))
        .replaceAll('<losna>', na0(aantal.los))
        .replaceAll('<verpakking>', letterlijk(verpakking));
    const dialoog = p.boeken[b.soort];
    const totaal = voor.verp * r.verpakking + voor.los;
    const vraag = new RegExp(`^(?:${vul(dialoog.vraag)})$`);
    /** Precies de verwachte velden, en de vraag om op te slaan alleen waar `hoort` die goedkeurt; al het andere is onverwacht. */
    const opMuteren = (wat: string, patronen: string[], hoort: (akkoord: boolean, herkomst: boolean) => boolean) =>
      wachtOp(wat, (regels) => {
        const s = herken(regels);
        const tekst = regels.join('\n');
        if (s.soort !== 'muteren' || !patronen.every((x) => new RegExp(vul(x)).test(tekst))) return undefined;
        // een J bij "Afboeken per charge" betekent iets heel anders dan opslaan
        if (s.extra || (s.charge !== undefined && (b.soort !== 'VV' || s.charge !== 'N'))) return undefined;
        const akkoord = vraag.test(s.vraag);
        return (akkoord || !s.vraag) && hoort(akkoord, !!s.herkomst) ? s : undefined;
      });
    const controleer = (s: Soort<'muteren'>) => {
      eigen(s, r);
      if (s.verp !== voor.verp || !gelijk(s.totaal, totaal))
        throw new Stop(`De voorraad van ${r.internNummer} veranderde tijdens het boeken.`);
    };
    const { stappen, herkomst = [], klaar } = dialoog;
    let velden = false;
    for (const [k, s] of stappen.entries()) {
      await toets(vul(s.toets));
      const laatste = k === stappen.length - 1;
      // na de laatste stap: alles wat is ingevuld nog een keer, met onderin de vraag om op te slaan of eerst de velden voor de herkomst
      const m = laatste
        ? await opMuteren('de vraag om op te slaan', [s.wacht, ...klaar], (ja, h) => ja !== h && (!h || herkomst.length > 0))
        : await opMuteren(`boeking ${b.soort}, stap ${k + 1}`, [s.wacht], (ja, h) => !ja && !h);
      controleer(m);
      velden = !!m.herkomst;
    }
    for (const [k, s] of (velden ? herkomst : []).entries()) {
      await toets(vul(s.toets));
      const laatste = k === herkomst.length - 1;
      const wat = laatste ? 'de vraag om op te slaan' : `boeking ${b.soort}, leeg veld ${k + 1}`;
      controleer(await opMuteren(wat, [s.wacht, ...klaar], (ja, h) => h && ja === laatste));
    }
    await log({ soort: 'opslaan', regelnummer: r.regelnummer, boeking: n, voor });
    await toets(dialoog.opslaan);
    eigen(await wachtSoort('artikel', 'het artikelscherm na het opslaan'), r);
  }

  async function doeRegel(r: OpdrachtRegel) {
    await wachtSoort('zoeken', 'het zoekscherm');
    await toets(r.internNummer);
    const a = await wachtSoort('artikel', `artikel ${r.internNummer}`);
    eigen(a, r);
    const klaar = async (uitslag: 'klopt' | 'veranderd' | 'handmatig', tekst?: string, voor?: Hoeveelheid) => {
      await naarZoeken();
      await log({ soort: 'regel', regelnummer: r.regelnummer, uitslag, tekst, voor });
    };
    if (!zelfdeArtikel(a, r)) return klaar('handmatig', 'Naam of verpakking is in Pharmacom anders dan in het overzicht.');
    const boekingen = r.boekingen!;
    // het veld voor hele verpakkingen heeft vier plaatsen; wat een vol veld doet is niet bekeken
    if (boekingen.some((b) => Object.values(b.soort === 'HI' ? b.stand : b.aantal).some((x) => !Number.isInteger(x) || x < 0 || x >= 1000)))
      return klaar('handmatig', 'Halve stuks of een vreemd aantal: boek dit zelf.');
    const totaal = (h: Hoeveelheid) => h.verp * r.verpakking + h.los;
    /** de stand na elke boeking */
    const standen: Hoeveelheid[] = [];
    for (const b of boekingen) {
      const rest = totaal(standen.at(-1) ?? r.verwacht) - (b.soort === 'VV' ? totaal(b.aantal) : 0);
      standen.push(b.soort === 'HI' ? { ...b.stand } : { verp: Math.floor(rest / r.verpakking), los: rest % r.verpakking });
    }
    if (!gelijk(totaal(standen.at(-1)!), totaal(r.doelstand))) throw new Stop(`${r.internNummer} komt niet uit op de doelstand.`);

    const s = await openMuteren(r);
    const voor = { verp: s.verp, los: s.totaal - s.verp * r.verpakking };
    const veranderd = voor.verp !== r.verwacht.verp || !gelijk(voor.los, r.verwacht.los);
    if (veranderd || modus === 'proef') {
      // er is niets ingevuld, dus Esc laat alles zoals het was
      await toets(p.toetsen.terug);
      eigen(await wachtSoort('artikel', 'het artikelscherm'), r);
      return veranderd ? klaar('veranderd', 'Tussendoor veranderd, opnieuw tellen.', voor) : klaar('klopt', undefined, voor);
    }

    for (const [n, b] of boekingen.entries()) {
      const stand = n ? standen[n - 1] : voor;
      if (n) {
        // het boekingsscherm laat zien of de vorige boeking goed is aangekomen
        const nu = await openMuteren(r);
        if (nu.verp !== stand.verp || !gelijk(nu.totaal, totaal(stand)))
          throw new Stop(`Na het boeken van ${r.internNummer} klopt de voorraad in Pharmacom niet.`);
        await log({ soort: 'bevestigd', regelnummer: r.regelnummer, boeking: n - 1, na: stand });
      }
      await boek(r, b, n, stand, a.verpakking);
    }
    // eerst vastleggen, dan pas terug: anders lijkt een geslaagde boeking onzeker
    await log({ soort: 'regel', regelnummer: r.regelnummer, uitslag: 'verwerkt', voor, na: standen.at(-1) });
    await naarZoeken();
  }

  if (modus === 'echt' && !p.boeken.bekend) throw new Error('Echt boeken kan nog niet.');
  if (modus === 'echt' && opdracht.regels.length > p.boeken.maxRegels) throw new Error('Te veel regels om echt te boeken.');
  const proef = modus === 'echt' ? geslaagdeProef(i.log, opdracht.nummer) : undefined;
  if (modus === 'echt' && !proef) throw new Error('Er is geen geslaagde proefronde.');
  const regels = opdracht.regels.filter((r) => regelStand(i.log, r.regelnummer).staat === 'open' && (!proef || proef.has(r.regelnummer)));

  await log({ soort: 'start' });
  let uitslag: { einde: Einde; tekst?: string } = { einde: 'klaar' };
  let opgeslagen = false;
  const schrijf = i.schrijf;
  i = {
    ...i,
    schrijf: async (r) => {
      if (r.soort === 'opslaan') opgeslagen = true;
      await schrijf(r);
      if (r.uitslag === 'verwerkt') opgeslagen = false;
    },
  };
  try {
    const gestart = await machine.begin();
    if (gestart) await logIn();
    for (const [n, r] of regels.entries()) {
      if (i.verzoek()) throw new Stop(i.verzoek() === 'pauze' ? 'Gepauzeerd.' : 'Gestopt met de knop Stop.', i.verzoek() === 'pauze');
      i.bezig?.(r.regelnummer, n + 1, regels.length);
      await doeRegel(r);
    }
    // alleen wat hij zelf heeft geopend; het werk is dan al klaar en vastgelegd
    if (gestart)
      await sluitAf().catch((e: unknown) => {
        uitslag.tekst = `Pharmacom is niet vanzelf afgesloten (${(e as Error).message}) Sluit het zelf af.`;
      });
  } catch (e) {
    // na het opslaan is een onderbreking nooit zomaar een pauze
    const pauze = e instanceof Stop && e.pauze && !opgeslagen;
    uitslag = { einde: pauze ? 'gepauzeerd' : 'gestopt', tekst: (e as Error).message };
  }
  await machine.einde().catch(() => {});
  await log({ soort: 'einde', ...uitslag });
  return uitslag;
}
