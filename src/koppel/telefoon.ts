/** Koppeling aan de kant van de telefoon: één voor de hele app, ook als je van scherm wisselt of de app opnieuw opent. */
import { dozenInTelling, tellingen, vakken } from '../lib/counting';
import { onDataChanged } from '../lib/db';
import { logRegel } from '../lib/fouten';
import { alleProducten } from '../lib/products';
import { getInstellingen, STANDAARD_WORKER } from '../lib/settings';
import type { Telling } from '../lib/types';
import { alleWensen } from '../lib/wensen';
import { HALLO, maakBericht, maakStand, volgendNummer, type Stand, type Telbestand } from './bericht';
import { nieuwToken, versleutel, type Koppelcode } from './kluis';
import { doorgeefpunt, KoppelFout } from './punt';

export type KoppelStaat = { s: 'los' } | { s: 'bezig' } | { s: 'open'; verstuurd: number } | { s: 'wacht' } | { s: 'fout'; tekst: string };
interface Sessie {
  code: Koppelcode;
  token: string;
}

const SLEUTEL = 'ladescan.koppeling';
/** niet vaker sturen dan dit; bij het scannen verandert er veel achter elkaar */
const TEMPO_MS = 2500;
const OPNIEUW_MS = 10_000;
const punt = doorgeefpunt(STANDAARD_WORKER);

let staat: KoppelStaat = { s: 'los' };
let sessie: Sessie | undefined;
let volgnr = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let timerOp = 0;
let bezig: Promise<void> | undefined;
/** er is iets veranderd sinds de laatste keer versturen */
let vuil = false;
const luisteraars = new Set<() => void>();

export const koppelStaat = () => staat;
export function opKoppelStaat(f: () => void): () => void {
  luisteraars.add(f);
  return () => luisteraars.delete(f);
}
function zet(s: KoppelStaat): void {
  staat = s;
  for (const f of luisteraars) f();
}
function zetSessie(s: Sessie | undefined): void {
  sessie = s;
  if (s) localStorage.setItem(SLEUTEL, JSON.stringify(s));
  else localStorage.removeItem(SLEUTEL);
}

async function standVan(telling: Telling): Promise<Stand> {
  const [vk, dozen, producten] = await Promise.all([vakken(telling.id), dozenInTelling(telling.id), alleProducten()]);
  volgnr = volgendNummer(volgnr);
  return maakStand(telling, vk, dozen, producten, volgnr);
}
const actieveTelling = async () => (await tellingen()).find((t) => t.id === getInstellingen().actieveTellingId);

/** Voor het telbestand: de telling waar je mee bezig bent, anders de nieuwste. */
export async function standVoorBestand(): Promise<Telbestand | undefined> {
  const t = (await actieveTelling()) ?? (await tellingen())[0];
  return t && { stand: await standVan(t), wensen: await alleWensen() };
}

function plan(ms: number): void {
  const op = Date.now() + ms;
  if (!sessie || (timer !== undefined && timerOp <= op)) return;
  clearTimeout(timer);
  timerOp = op;
  timer = setTimeout(() => {
    timer = undefined;
    void verstuur();
  }, ms);
}

/** Stuurt de hele stand, één verzoek tegelijk. Zonder internet telt de telefoon gewoon door en komt dit later vanzelf. */
function verstuur(): Promise<void> {
  if (bezig) return bezig;
  const mijn = sessie;
  if (!mijn || !vuil) return Promise.resolve();
  bezig = (async () => {
    vuil = false;
    let opnieuw = 0;
    try {
      const t = await actieveTelling();
      const bericht = maakBericht(t ? await standVan(t) : HALLO, getInstellingen().token, await alleWensen());
      await punt.stuur(mijn.code.kamer, mijn.token, await versleutel(mijn.code, JSON.stringify(bericht)));
      if (sessie === mijn) zet({ s: 'open', verstuurd: Date.now() });
    } catch (e) {
      if (sessie !== mijn) return;
      vuil = true;
      const code = e instanceof KoppelFout ? e.code : undefined;
      if (code === 'geen_internet' || code === 'druk') {
        opnieuw = code === 'druk' ? 30_000 : OPNIEUW_MS;
        zet({ s: 'wacht' });
      } else {
        // alleen het soort fout in het logboek, nooit de inhoud
        logRegel('waarschuwing', `Koppeling gestopt: ${code ?? (e instanceof Error ? e.name : 'onbekend')}`);
        zetSessie(undefined);
        zet({
          s: 'fout',
          tekst:
            code === 'te_groot'
              ? (e as KoppelFout).message
              : 'De koppeling met de pc is gestopt. Je telling staat nog op de telefoon. Koppel opnieuw om de pc bij te werken.',
        });
      }
    } finally {
      bezig = undefined;
      if (vuil) plan(opnieuw || TEMPO_MS);
    }
  })();
  return bezig;
}

function veranderd(): void {
  vuil = true;
  plan(staat.s === 'wacht' ? OPNIEUW_MS : TEMPO_MS);
}

export async function koppel(code: Koppelcode): Promise<void> {
  zetSessie(undefined);
  await bezig;
  zet({ s: 'bezig' });
  const nieuw = { code, token: nieuwToken() };
  try {
    await punt.neemIn(code.kamer, nieuw.token);
    zetSessie(nieuw);
    vuil = true;
    await verstuur();
  } catch (e) {
    const k = e instanceof KoppelFout ? e : undefined;
    logRegel('waarschuwing', `Koppelen mislukt: ${k?.code ?? (e instanceof Error ? e.name : 'onbekend')}`);
    zet({
      s: 'fout',
      tekst:
        k?.code === 'geen_internet'
          ? 'Koppelen lukt niet zonder internet. Zet wifi of mobiele data aan en scan de code opnieuw, of gebruik een telbestand.'
          : (k?.message ?? 'Koppelen is niet gelukt. Maak op de pc een nieuwe koppelcode en probeer het opnieuw.'),
    });
  }
}

export async function ontkoppel(): Promise<void> {
  const mijn = sessie;
  if (vuil) await verstuur(); // de laatste stand nog meegeven
  if (sessie === mijn) zetSessie(undefined);
  zet({ s: 'los' });
  if (mijn) await punt.stop(mijn.code.kamer, mijn.token).catch(() => {}); // anders ruimt het doorgeefpunt zelf op
}

/** Verder met de koppeling van voor het sluiten van de app. */
export function hervatKoppeling(): void {
  onDataChanged(veranderd);
  addEventListener('online', () => vuil && plan(500));
  document.addEventListener('visibilitychange', () => !document.hidden && vuil && plan(500));
  try {
    const s = JSON.parse(localStorage.getItem(SLEUTEL) ?? 'null') as Sessie | null;
    if (!s?.code?.kamer || !s.token) return;
    sessie = s;
  } catch {
    return;
  }
  zet({ s: 'wacht' });
  vuil = true;
  plan(500);
}
