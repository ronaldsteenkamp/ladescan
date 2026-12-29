/** Wat de autorunner en het ophalen van het overzicht gemeen hebben: toetsen, wachten op het juiste scherm, inloggen en afsluiten. */
import type { Profiel } from './profiel';
import { herken } from './schermen';

export interface Machine {
  /** true: Pharmacom stond dicht en is nu gestart; het inlogscherm komt eraan */
  begin(): Promise<boolean>;
  /** toetst de bewaarde code in; de code zelf komt hier nooit */
  inlog(): Promise<void>;
  /** J op de afsluitvraag, en wachten tot het venster weg is */
  sluit(): Promise<void>;
  einde(): Promise<void>;
  /** `ms`: wacht zo lang tot er iets op het scherm verandert; zonder verandering komt hetzelfde scherm terug */
  scherm(ms?: number): Promise<string[]>;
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
/** Pharmacom starten en verbinding maken duurt langer dan een gewoon scherm */
const STARTTIJD = 30_000;
/** zo lang wacht het Windows-programma per keer op een verandering; daartussen kan de gebruiker stoppen */
const VERANDERING = 100;

export const past = (patroon: string) => {
  const re = new RegExp(patroon);
  return (r: string[]) => re.test(r.join('\n')) || undefined;
};

/** Toetsen en wachten in één venster. */
export function venster(
  m: Pick<Machine, 'scherm' | 'toets' | 'wacht'>,
  p: Profiel,
  verzoek: () => 'stop' | 'pauze' | undefined,
  onleesbaar = 'Het tekstvlak van Pharmacom is niet te vinden. Maak het venster zo groot mogelijk.',
) {
  let getoetst = false;
  const stopt = () => {
    if (verzoek() === 'stop') throw new Stop('Gestopt met de knop Stop.');
  };
  return {
    stopt,
    async toets(t: string) {
      stopt();
      await m.toets(t);
      getoetst = true;
    },
    /**
     * Wacht tot het scherm `keer` keer achter elkaar goed is, met `peiling` ertussen; anders is het een onverwacht scherm.
     * 1 mag als een half getekend scherm geen kwaad kan: er wordt niets geboekt en later wordt alles nog eens nagekeken.
     * 3 is voor waar het op aankomt: aantallen lezen, vlak voor het opslaan en vlak erna.
     */
    async wachtOp<T>(wat: string, f: (r: string[]) => T | undefined, uiterlijk = p.uiterlijk, keer: 1 | 2 | 3 = 2): Promise<T> {
      let vorige: string | undefined;
      let gelijk = 0;
      // na een toets meteen wachten tot er iets verandert
      let ms = getoetst ? VERANDERING : 0;
      getoetst = false;
      let leeg = false;
      const begin = Date.now();
      // het lezen van een scherm kost zelf ook tijd: daarom ook op de klok letten
      for (let t = 0; t <= uiterlijk && Date.now() - begin < uiterlijk * 1.5;) {
        stopt();
        const regels = await m.scherm(ms);
        leeg = !regels.length;
        const v = leeg ? undefined : f(regels);
        if (v === undefined) {
          vorige = undefined;
          gelijk = 0;
          t += ms = VERANDERING;
          continue;
        }
        const s = JSON.stringify(v);
        gelijk = s === vorige ? gelijk + 1 : 1;
        if (gelijk >= keer) return v;
        vorige = s;
        ms = 0;
        t += p.peiling;
        await m.wacht(p.peiling);
      }
      if (leeg) throw new Stop(onleesbaar);
      throw new Stop(`Onverwacht scherm: ${wat} verscheen niet.`);
    },
  };
}

/** Pharmacom Classic: inloggen, door de menu's lopen en afsluiten. */
export function classic(machine: Machine, p: Profiel, verzoek: () => 'stop' | 'pauze' | undefined) {
  const v = venster(machine, p, verzoek);
  const { toets, wachtOp, stopt } = v;
  const zoeken = (r: string[]) => herken(r).soort === 'zoeken' || undefined;
  const menus = [p.starten.menu, ...p.afsluiten.menus].map(past);

  /** Van het inlogscherm naar het hoofdmenu. */
  async function logIn() {
    await wachtOp('het inlogscherm', past(p.starten.inlog), Math.max(p.uiterlijk, STARTTIJD));
    stopt();
    await machine.inlog();
    await wachtOp('het hoofdmenu na het inloggen', past(p.starten.menu));
  }
  async function loop(stappen: Profiel['starten']['stappen'], wat: string, keer: 1 | 2 = 2) {
    for (const [n, s] of stappen.entries()) {
      await toets(s.toets);
      await wachtOp(`${wat}, stap ${n + 1}`, past(s.wacht), undefined, keer);
    }
  }
  /** Stap voor stap terug tot een van de `eind`-schermen; op elk scherm dat hij niet kent, drukt hij niets in. */
  async function terug(eind: (r: string[]) => true | undefined, verder: ((r: string[]) => true | undefined)[], wat: string) {
    let vorige = -1;
    for (let n = 0; n < 8; n++) {
      vorige = await wachtOp(wat, (r) => {
        const k = [eind, ...verder].findIndex((f) => f(r));
        return k < 0 || k === vorige ? undefined : k;
      });
      if (vorige === 0) return;
      await toets(p.afsluiten.toets);
    }
    throw new Stop(`${wat} kwam niet.`);
  }
  return {
    ...v,
    zoeken,
    logIn,
    naarZoeken: () => loop(p.starten.stappen, 'het openen van Voorraad per geneesmiddel', 1),
    loop,
    naarHoofdmenu: () => terug(menus[0], [zoeken, ...menus.slice(1)], 'het hoofdmenu'),
    async sluitAf() {
      await terug(past(p.afsluiten.vraag), [zoeken, past(p.starten.inlog), ...menus], 'het volgende scherm bij het afsluiten');
      await machine.sluit();
    },
  };
}
