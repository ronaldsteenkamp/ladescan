/**
 * De autorunner. Voert één opdracht uit, regel voor regel, en gaat alleen verder als het scherm precies is wat er hoort
 * te staan. Bij elke twijfel stopt hij en drukt hij niets meer in; ook geen Esc om "op te ruimen".
 *
 * Kent geen vensters: het lezen en intoetsen zit in de Machine (pc/Runner.ahk of het nagemaakte Pharmacom in de tests).
 */
import type { Boeking, Opdracht, OpdrachtRegel } from '../controle';
import { geslaagdeProef, regelStand, type Einde, type Hoeveelheid, type LogRegel, type Modus } from './logboek';
import { herken, zelfdeArtikel, type Scherm, type BestelStap } from './schermen';
import type { Profiel } from './profiel';
import { classic, Stop, type Machine } from './bediening';

export { Stop, type Machine } from './bediening';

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
type Soort<S extends Scherm['soort']> = Extract<Scherm, { soort: S }>;

/** zo lang blijft hij na het opslaan nog kijken of er een bestelvraag komt */
const BESTELVRAAG = 400;
const gelijk = (a: number, b: number) => Math.abs(a - b) < 0.005;
const letterlijk = (s: string) => s.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function voerUit(i: Ronde): Promise<{ einde: Einde; tekst?: string }> {
  const { opdracht, modus, profiel: p, machine } = i;
  const nu = i.nu ?? Date.now;
  const ronde = `${modus}-${nu()}`;
  const log = (r: Omit<LogRegel, 'op' | 'opdracht' | 'ronde' | 'modus'>) =>
    i.schrijf({ op: nu(), opdracht: opdracht.nummer, ronde, modus, ...r });

  const { toets, wachtOp, logIn, naarZoeken: naarZoekscherm, sluitAf } = classic(machine, p, i.verzoek);
  const wachtSoort = <S extends Scherm['soort']>(soort: S, wat: string, keer: 1 | 2 = 2) =>
    wachtOp(
      wat,
      (r) => {
        const s = herken(r);
        return s.soort === soort ? (s as Soort<S>) : undefined;
      },
      undefined,
      keer,
    );
  const eigen = (s: { internNummer: string }, r: OpdrachtRegel) => {
    if (s.internNummer !== r.internNummer)
      throw new Stop(`Er staat een ander artikel open: ${s.internNummer} in plaats van ${r.internNummer}.`);
  };

  /** Opent het boekingsscherm; daar staat ook de voorraad van nu. Er is dan nog niets ingevuld. */
  async function openMuteren(r: OpdrachtRegel) {
    await toets(p.toetsen.muteren);
    const s = await wachtOp(
      'het boekingsscherm',
      (regels) => {
        const x = herken(regels);
        return x.soort === 'muteren' && !x.vraag && !x.extra && x.charge === undefined && !x.herkomst ? x : undefined;
      },
      undefined,
      3,
    );
    eigen(s, r);
    return s;
  }
  async function naarZoeken() {
    await toets(p.toetsen.terug);
    await wachtSoort('zoeken', 'het zoekscherm', 1);
  }

  /** Vult het geopende boekingsscherm in en slaat op. True: Pharmacom wilde daarna bestellen, en dat is geweigerd. */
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
    // Tussenstappen één keer lezen: vlak voor het opslaan wordt alles wat is ingevuld nog drie keer nagekeken.
    /** Precies de verwachte velden, en de vraag om op te slaan alleen waar `hoort` die goedkeurt; al het andere is onverwacht. */
    const opMuteren = (wat: string, patronen: string[], hoort: (akkoord: boolean, herkomst: boolean) => boolean, keer: 1 | 3) =>
      wachtOp(
        wat,
        (regels) => {
          const s = herken(regels);
          const tekst = regels.join('\n');
          if (s.soort !== 'muteren' || !patronen.every((x) => new RegExp(vul(x)).test(tekst))) return undefined;
          // een J bij "Afboeken per charge" betekent iets heel anders dan opslaan
          if (s.extra || (s.charge !== undefined && (b.soort !== 'VV' || s.charge !== 'N'))) return undefined;
          const akkoord = vraag.test(s.vraag);
          return (akkoord || !s.vraag) && hoort(akkoord, !!s.herkomst) ? s : undefined;
        },
        undefined,
        keer,
      );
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
        ? await opMuteren('de vraag om op te slaan', [s.wacht, ...klaar], (ja, h) => ja !== h && (!h || herkomst.length > 0), 3)
        : await opMuteren(`boeking ${b.soort}, stap ${k + 1}`, [s.wacht], (ja, h) => !ja && !h, 1);
      controleer(m);
      velden = !!m.herkomst;
    }
    for (const [k, s] of (velden ? herkomst : []).entries()) {
      await toets(vul(s.toets));
      const laatste = k === herkomst.length - 1;
      const wat = laatste ? 'de vraag om op te slaan' : `boeking ${b.soort}, leeg veld ${k + 1}`;
      controleer(await opMuteren(wat, [s.wacht, ...klaar], (ja, h) => h && ja === laatste, laatste ? 3 : 1));
    }
    await log({ soort: 'opslaan', regelnummer: r.regelnummer, boeking: n, voor });
    await toets(dialoog.opslaan);
    const naOpslaan = (regels: string[]) => {
      const s = herken(regels);
      return s.soort === 'artikel' || s.soort === 'bestelling' ? s : undefined;
    };
    let na = await wachtOp('het artikelscherm na het opslaan', naOpslaan, undefined, 3);
    if (na.soort === 'artikel') {
      // de bestelvraag kan iets later komen dan het artikelscherm; dan mag er nog geen Esc uit
      await machine.scherm(BESTELVRAAG);
      na = await wachtOp('het artikelscherm na het opslaan', naOpslaan);
    }
    eigen(na, r);
    if (na.soort === 'artikel') return false;
    if (na.stap !== 'vraag') throw new Stop(`De bestelvraag bij ${r.internNummer} ziet er anders uit dan verwacht.`);
    // Bestellen doet de apotheek zelf, dus altijd weigeren: aantal op 0 (zo gedaan en bekeken op 29-12-2026). De J aan het eind
    // sluit het venster en mag alleen als Pharmacom zelf "NIET bestellen!!" zegt en het aantal 0 is.
    const bestel = async (t: string, stap: BestelStap, aantal: number) => {
      await toets(t);
      const s = await wachtOp(
        'het weigeren van de bestelling',
        (regels) => {
          const x = herken(regels);
          return x.soort === 'bestelling' && x.stap === stap && x.aantal === aantal ? x : undefined;
        },
        undefined,
        stap === 'akkoord' ? 3 : 2,
      );
      eigen(s, r);
    };
    await bestel('N', 'rubriek', na.aantal);
    await bestel('3', 'gekozen', na.aantal);
    await toets('{ENTER}');
    // het aantal schuift naar links zodra de cursor in het veld staat; pas dan mag de 0
    await wachtOp('het aantal van de bestelling', (regels) => {
      const x = herken(regels);
      return x.soort === 'bestelling' && x.stap === 'gekozen' && regels[17].includes(`03.Aantal: ${na.aantal}`) ? x : undefined;
    });
    await bestel('0', 'gekozen', 0);
    await bestel('{ENTER}', 'geweigerd', 0);
    await bestel('{ENTER}', 'akkoord', 0);
    await toets('J');
    eigen(await wachtSoort('artikel', 'het artikelscherm na de bestelvraag'), r);
    await log({
      soort: 'bestelling',
      regelnummer: r.regelnummer,
      boeking: n,
      tekst: `${na.aantal} verp.${na.groothandel ? ` bij ${na.groothandel}` : ''}`,
    });
    return true;
  }

  async function doeRegel(r: OpdrachtRegel) {
    await wachtSoort('zoeken', 'het zoekscherm', 1);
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
      eigen(await wachtSoort('artikel', 'het artikelscherm', 1), r);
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
      const gevraagd = await boek(r, b, n, stand, a.verpakking);
      if (gevraagd && n === boekingen.length - 1) {
        // alleen de bestelling is geweigerd, niet de correctie: één keer nakijken
        const nu = await openMuteren(r);
        if (nu.verp !== standen[n].verp || !gelijk(nu.totaal, totaal(standen[n])))
          throw new Stop(`Na de bestelvraag bij ${r.internNummer} klopt de voorraad in Pharmacom niet.`);
        await toets(p.toetsen.terug);
        eigen(await wachtSoort('artikel', 'het artikelscherm', 1), r);
      }
    }
    // eerst vastleggen, dan pas terug: anders lijkt een geslaagde boeking onzeker
    await log({ soort: 'regel', regelnummer: r.regelnummer, uitslag: 'verwerkt', voor, na: standen.at(-1) });
    await naarZoeken();
  }

  if (modus === 'echt' && !p.boeken.bekend) throw new Error('Echt boeken kan nog niet.');
  if (modus === 'echt' && opdracht.regels.length > (p.boeken.maxRegels ?? Infinity)) throw new Error('Te veel regels om echt te boeken.');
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
    if (gestart) {
      await logIn();
      await naarZoekscherm();
    }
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
