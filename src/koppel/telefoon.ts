/** Koppeling aan de kant van de telefoon: één verbinding voor de hele app, ook als je van scherm wisselt. */
import { dozenInTelling, tellingen, vakken } from '../lib/counting';
import { onDataChanged } from '../lib/db';
import { logRegel } from '../lib/fouten';
import { alleProducten } from '../lib/products';
import { getInstellingen, STANDAARD_WORKER } from '../lib/settings';
import { maakStand, volgendNummer } from './bericht';
import type { Koppelcode } from './kluis';
import { KoppelFout, workerSignaal } from './signaal';
import { verbindMetPc, type Verbinding } from './verbinding';

export type KoppelStaat = { s: 'los' } | { s: 'bezig' } | { s: 'open'; verstuurd?: number } | { s: 'weg' } | { s: 'fout'; tekst: string };

let staat: KoppelStaat = { s: 'los' };
let verbinding: Verbinding | undefined;
let volgnr = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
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

/** Stuurt de hele stand van de actieve telling. Zonder verbinding telt de telefoon gewoon door. */
async function stuurStand(): Promise<void> {
  const v = verbinding;
  const id = getInstellingen().actieveTellingId;
  if (!v || !id) return;
  const telling = (await tellingen()).find((t) => t.id === id);
  if (!telling) return;
  const [vk, dozen, producten] = await Promise.all([vakken(id), dozenInTelling(id), alleProducten()]);
  volgnr = volgendNummer(volgnr);
  v.stuur(JSON.stringify(maakStand(telling, vk, dozen, producten, volgnr)));
  if (staat.s === 'open') zet({ s: 'open', verstuurd: Date.now() });
}

/** Even wachten: bij het scannen verandert er veel achter elkaar. */
function straks(): void {
  if (!verbinding || timer !== undefined) return;
  timer = setTimeout(() => {
    timer = undefined;
    // alleen het soort fout in het logboek, nooit de inhoud
    void stuurStand().catch((e: unknown) => logRegel('fout', `Koppeling: versturen mislukt (${e instanceof Error ? e.name : 'onbekend'})`));
  }, 400);
}
onDataChanged(straks);

export async function koppel(c: Koppelcode): Promise<void> {
  verbinding?.sluit();
  verbinding = undefined;
  zet({ s: 'bezig' });
  try {
    let eigen: Verbinding | undefined = undefined;
    eigen = await verbindMetPc(c, workerSignaal(STANDAARD_WORKER), {
      opStaat: (s) => {
        // een oude, vervangen verbinding verandert niets meer
        if (eigen && verbinding !== eigen) return;
        if (s === 'dicht') verbinding = undefined;
        zet(s === 'open' ? { s: 'open' } : { s: 'weg' });
        if (s === 'open') straks();
      },
    });
    verbinding = eigen;
    straks();
  } catch (e) {
    logRegel('waarschuwing', `Koppelen mislukt: ${e instanceof KoppelFout ? e.code : e instanceof Error ? e.name : 'onbekend'}`);
    zet({
      s: 'fout',
      tekst: e instanceof KoppelFout ? e.message : 'Koppelen is niet gelukt. Maak op de pc een nieuwe koppelcode en probeer het opnieuw.',
    });
  }
}

export function ontkoppel(): void {
  const v = verbinding;
  verbinding = undefined;
  v?.sluit();
  zet({ s: 'los' });
}
