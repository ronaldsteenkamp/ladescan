/**
 * Wat de rondes in Stamgegevens delen (parameters.ts en uitlopend.ts): een artikel openen, Stamgegevens lezen of openen om te
 * wijzigen, en de ronde zelf. Wat er wordt ingevuld, staat bij de ronde.
 *
 * De toets voor wijzigen (W) gaat alleen uit als de vraag na F10 zeker op het scherm staat: op het artikelscherm zelf
 * betekent W iets anders.
 */
import { classic, Stop, type Machine } from './bediening';
import type { Einde } from './logboek';
import type { Profiel } from './profiel';
import { herken, type Artikel } from './schermen';
import { leesStam, type StamScherm } from './stamscherm';

export interface StamArtikel {
  internNummer: string;
  verpakking?: number;
}

export function stamBediening(machine: Machine, p: Profiel, verzoek: () => 'stop' | 'pauze' | undefined) {
  const s = p.parameters;
  const { toets, wachtOp, logIn, naarZoeken, sluitAf } = classic(machine, p, verzoek);
  const zoekscherm = () => wachtOp('het zoekscherm', (r) => herken(r).soort === 'zoeken' || undefined, undefined, 1);
  const eigen = (nr: string, r: StamArtikel) => {
    if (nr !== r.internNummer) throw new Stop(`Er staat een ander artikel open: ${nr} in plaats van ${r.internNummer}.`);
  };
  async function artikel(r: StamArtikel, wat: string, keer: 1 | 2 = 1): Promise<Artikel> {
    const a = await wachtOp(
      wat,
      (x) => {
        const h = herken(x);
        return h.soort === 'artikel' ? h : undefined;
      },
      undefined,
      keer,
    );
    eigen(a.internNummer, r);
    return a;
  }
  async function open(r: StamArtikel): Promise<Artikel> {
    await zoekscherm();
    await toets(r.internNummer);
    // naam en verpakking worden hierna vergeleken
    return artikel(r, `artikel ${r.internNummer}`, 2);
  }
  async function dicht() {
    await toets(p.toetsen.terug);
    await zoekscherm();
  }
  /** De vraag lezen of wijzigen; staat die er niet zeker, dan gaat er geen toets meer uit. */
  async function vraagStam(r: StamArtikel) {
    await toets(s!.toetsen.stam);
    const funktie = new RegExp(s!.funktie);
    const nr = await wachtOp('de vraag na F10', (x) => {
      const m = /^Intern nr\. {2}([0-9A-Z]{5}) /.exec(x[2]);
      const leeg = x.slice(3, 19).every((y) => !y.trim()) && !x[23].trim();
      return m && leeg && funktie.test(x[22]) ? m[1] : undefined;
    });
    eigen(nr, r);
  }
  async function wachtStam(r: StamArtikel, wat: string, onder: string, klopt: (x: StamScherm) => boolean, keer: 1 | 3) {
    const re = new RegExp(onder);
    const uit = await wachtOp(
      wat,
      (x) => {
        if (!re.test(`${x[22]}\n${x[23]}`)) return undefined;
        const b = leesStam(x, r.verpakking!);
        return b && klopt(b) ? b : undefined;
      },
      undefined,
      keer,
    );
    eigen(uit.internNummer, r);
    return uit;
  }
  /** Alleen lezen, en terug naar het artikelscherm. */
  async function lees(r: StamArtikel): Promise<StamScherm> {
    await vraagStam(r);
    await toets(s!.toetsen.lezen);
    const b = await wachtStam(r, 'Stamgegevens', s!.lezen, (x) => !x.rubriek, 3);
    await toets(s!.toetsen.sluit);
    await artikel(r, 'het artikelscherm na Stamgegevens');
    return b;
  }

  /** Opent Stamgegevens om te wijzigen; er is dan nog niets ingevuld. */
  async function openWijzigen(r: StamArtikel): Promise<StamScherm> {
    await vraagStam(r);
    await toets(s!.toetsen.wijzig);
    return wachtStam(r, 'Stamgegevens om te wijzigen', s!.wijzigen, (x) => !x.rubriek, 3);
  }

  return { toets, artikel, open, dicht, wachtStam, lees, openWijzigen, logIn, naarZoeken, sluitAf };
}

/** Alle regels na elkaar. Bij iets onverwachts stopt de hele ronde. */
export async function stamronde<R>(i: {
  machine: Machine;
  stam: ReturnType<typeof stamBediening>;
  regels: R[];
  verzoek(): 'stop' | 'pauze' | undefined;
  bezig?(n: number, van: number): void;
  /** er is opgeslagen, maar nog niet teruggelezen */
  onzeker(): boolean;
  start(): Promise<void>;
  klaar(u: { einde: Einde; tekst?: string }): Promise<void>;
  doeRegel(r: R): Promise<void>;
}): Promise<{ einde: Einde; tekst?: string }> {
  const { machine, stam } = i;
  await i.start();
  let uitslag: { einde: Einde; tekst?: string } = { einde: 'klaar' };
  try {
    const gestart = await machine.begin();
    if (gestart) {
      await stam.logIn();
      await stam.naarZoeken();
    }
    for (const [n, r] of i.regels.entries()) {
      const v = i.verzoek();
      if (v) throw new Stop(v === 'pauze' ? 'Gepauzeerd.' : 'Gestopt met de knop Stop.', v === 'pauze');
      i.bezig?.(n + 1, i.regels.length);
      await i.doeRegel(r);
    }
    if (gestart)
      await stam.sluitAf().catch((e: unknown) => {
        uitslag.tekst = `Pharmacom is niet vanzelf afgesloten (${(e as Error).message}) Sluit het zelf af.`;
      });
  } catch (e) {
    const pauze = e instanceof Stop && e.pauze && !i.onzeker();
    uitslag = { einde: pauze ? 'gepauzeerd' : 'gestopt', tekst: (e as Error).message };
  }
  await machine.einde().catch(() => {});
  await i.klaar(uitslag);
  return uitslag;
}
