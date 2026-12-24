/** Ladescan voor pc: overzicht inlezen, telling van de telefoon ontvangen, controleren en een opdracht maken. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { leesTelbestand } from '../koppel/bericht';
import { koppelLink } from '../koppel/kluis';
import { doorgeefpunt, KoppelFout } from '../koppel/punt';
import { intnrNaarZi } from '../lib/assortiment';
import { meldFout } from '../lib/fouten';
import { alleInventarisRegels, laatsteInventarisatie } from '../lib/inventarisatie';
import { STANDAARD_WORKER } from '../lib/settings';
import { useQuery } from '../ui/common';
import { Bevestiging, Melding } from '../ui/ds';
import { Toasts } from '../ui/Toasts';
import { Assortiment, neemToegangOver } from './Assortiment';
import { Controle } from './ControleScherm';
import { opiaten } from './controle';
import { usePcInstellingen } from './instellingen';
import { InstellingenPc } from './InstellingenPc';
import { geenInternet } from './internet';
import { luister, maakSessie, type PcSessie } from './luister';
import { Opdrachten } from './Opdrachten';
import { OverzichtKiezen } from './OverzichtKiezen';
import { alleOpdrachten, alleOpiaten, alleTellingen, bewaarStand, heelLogboek, ruimOp } from './opslag';
import { qrPlaatje } from './qr';
import { Stap } from './Stap';

const APP = 'https://ronaldsteenkamp.github.io/ladescan/';

const SLEUTEL = 'ladescan.pc.koppeling';
const punt = doorgeefpunt(STANDAARD_WORKER);

type Koppeling =
  { s: 'los' } | { s: 'maken' } | { s: 'qr'; plaatje: string } | { s: 'fout'; tekst: string } | { s: 'open' | 'geen_internet' | 'gestopt' };

/** Verder met de koppeling van voor het sluiten; het doorgeefpunt heeft de laatste stand nog. */
function bewaardeSessie(): PcSessie | undefined {
  try {
    return (JSON.parse(localStorage.getItem(SLEUTEL) ?? 'null') as PcSessie | null) ?? undefined;
  } catch {
    return undefined;
  }
}

export function PcApp() {
  const inst = usePcInstellingen();
  const dicht = geenInternet();
  const [kop, setKop] = useState<Koppeling>({ s: 'los' });
  const [bijgewerkt, setBijgewerkt] = useState<number>();
  const [bestandFout, setBestandFout] = useState<string>();
  const sessie = useRef<PcSessie | undefined>(undefined);
  const stop = useRef<AbortController | undefined>(undefined);
  const meta = useQuery(laatsteInventarisatie, [], undefined);
  // undefined = nog aan het laden; dan nog niets beoordelen, anders vervallen goedkeuringen onterecht
  const gegevens = useQuery(
    async () => {
      const [inventaris, assortiment, tellingen, opdrachten, lijst, log] = await Promise.all([
        alleInventarisRegels(),
        intnrNaarZi(),
        alleTellingen(),
        alleOpdrachten(),
        alleOpiaten(),
        heelLogboek(),
      ]);
      return { inventaris, assortiment, tellingen, opdrachten, lijst, log };
    },
    [],
    undefined,
  );
  const nu = useMinuut();
  const opiaat =
    gegevens &&
    opiaten(
      gegevens.inventaris,
      inst.opiaatLokaties,
      gegevens.lijst.map((o) => o.intnr),
    );
  const { bewaarDagen } = inst;
  useEffect(() => {
    const ruim = () => void ruimOp(bewaarDagen).catch((e: unknown) => meldFout('het opruimen van oude gegevens', e, { bewaard: false }));
    ruim();
    const t = setInterval(ruim, 3_600_000);
    return () => clearInterval(t);
  }, [bewaarDagen]);

  function volg(s: PcSessie, plaatje?: string) {
    const eigen = new AbortController();
    stop.current = eigen;
    sessie.current = s;
    setKop(plaatje ? { s: 'qr', plaatje } : { s: 'geen_internet' });
    void luister(s, punt, eigen.signal, {
      toegang: neemToegangOver,
      stand: (n) => {
        void bewaarStand(n).catch((e: unknown) => meldFout('het bewaren van de telling', e, { bewaard: false }));
        setBijgewerkt(Date.now());
      },
      staat: (staat) => {
        if (staat === 'open' && !s.gekoppeld) {
          s.gekoppeld = true;
          localStorage.setItem(SLEUTEL, JSON.stringify(s));
        }
        if (staat === 'gestopt' || staat === 'verlopen') {
          localStorage.removeItem(SLEUTEL);
          sessie.current = undefined;
        }
        if (staat === 'verlopen') setKop({ s: 'fout', tekst: 'De koppelcode is verlopen. Maak een nieuwe.' });
        else if (staat === 'wacht_op_telefoon') setKop(plaatje ? { s: 'qr', plaatje } : { s: 'los' });
        else setKop({ s: staat });
      },
    });
  }

  useEffect(() => {
    const s = bewaardeSessie();
    if (s && !dicht) volg(s);
    return () => stop.current?.abort();
  }, []);

  async function ontkoppel() {
    stop.current?.abort();
    const s = sessie.current;
    sessie.current = undefined;
    localStorage.removeItem(SLEUTEL);
    setKop({ s: 'los' });
    if (s && !dicht) await punt.stop(s.code.kamer, s.token).catch(() => {}); // anders ruimt het doorgeefpunt zelf op
  }

  async function koppelen() {
    void ontkoppel();
    setKop({ s: 'maken' });
    try {
      const s = await maakSessie(punt);
      volg(s, await qrPlaatje(koppelLink(APP, s.code)));
    } catch (e) {
      setKop({
        s: 'fout',
        tekst:
          e instanceof KoppelFout && e.code === 'geen_internet'
            ? 'Koppelen lukt niet zonder internet. Je kunt wel een telbestand openen.'
            : 'Koppelen is niet gelukt. Probeer het opnieuw.',
      });
    }
  }

  async function openTelbestand(f: File) {
    setBestandFout(undefined);
    try {
      if (!(await bewaarStand(await leesTelbestand(f))))
        setBestandFout('Van deze telling staat hier al een even nieuwe of nieuwere stand. Er is niets veranderd.');
    } catch (e) {
      setBestandFout((e as Error).message);
    }
  }

  async function kies(e: Event, lees: (f: File) => Promise<unknown>, wat: string) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) await lees(f).catch((err: unknown) => meldFout(wat, err, { bewaard: false }));
  }

  const verbonden = kop.s === 'open';
  return (
    <>
      <header class="pc-balk">
        <svg class="pc-logo" viewBox="0 0 32 32" aria-hidden="true">
          <path d="M7 5h4v9H7zM12.7 5h4v9h-4zM18.4 5h4v9h-4zM24 5h2v9h-2zM4 16h24v10H4z" />
          <path class="pc-logo-greep" d="M12.5 20h7v2h-7z" />
        </svg>
        <h1>Ladescan voor pc</h1>
        <span class={`pc-pil ${verbonden ? 'goed' : ''}`}>
          {dicht ? 'Werkt zonder internet' : verbonden ? 'Telefoon verbonden' : 'Geen telefoon verbonden'}
        </span>
      </header>
      <main class="pc">
        {dicht && (
          <Melding soort="info" role="status">
            De stand <b>Geen internet</b> staat aan. Zet de telling over met een telbestand.
          </Melding>
        )}
        <div class="pc-vakken">
          <Stap nr={1} titel="Inventarisatie-overzicht" klaar={!!meta} voet="Blijft op deze pc.">
            <OverzichtKiezen ingelezen={!!meta} />
            <p class="hint" role="status">
              {meta
                ? `${meta.aantal} artikelen op ${meta.lokaties.length} lokaties · stand ${meta.rapportDatum ?? 'onbekend'}`
                : 'Nog niet ingelezen.'}
            </p>
            {gegevens && <Assortiment nummers={gegevens.assortiment.size} dicht={dicht} />}
          </Stap>
          <Stap
            nr={2}
            titel="Telefoon"
            klaar={!!gegevens?.tellingen.length}
            voet={
              dicht
                ? 'Koppelen kan niet in de stand Geen internet.'
                : 'De telling komt versleuteld binnen via internet; alleen deze pc kan hem lezen. Je overzicht, voorraadstanden en verschillen blijven op deze pc. Staat op de telefoon de AI-hulp aan, dan stuurt de telefoon foto’s van vakken naar de AI. Naar deze pc gaan geen foto’s.'
            }
          >
            {kop.s === 'open' && (
              <Melding soort="info" role="status">
                Gekoppeld met de telefoon.
                {bijgewerkt && ` Bijgewerkt om ${new Date(bijgewerkt).toLocaleTimeString('nl-NL')}.`}
              </Melding>
            )}
            {kop.s === 'geen_internet' && (
              <Melding soort="binnenkort" role="status">
                Even geen verbinding met internet. De telefoon telt gewoon door en de telling komt vanzelf binnen.
              </Melding>
            )}
            {kop.s === 'gestopt' && (
              <Melding soort="binnenkort" role="status">
                De koppeling is gestopt. Wat hieronder staat, is de laatst ontvangen telling.
              </Melding>
            )}
            {kop.s === 'fout' && (
              <Melding soort="binnenkort" role="alert">
                {kop.tekst}
              </Melding>
            )}
            {kop.s === 'qr' && (
              <>
                <img class="pc-qr" src={kop.plaatje} alt="QR-code om te koppelen" />
                <p class="hint">
                  Open Ladescan op de telefoon: Instellingen → Koppelen met de pc. De code werkt één keer en geldt 5 minuten.
                </p>
              </>
            )}
            {(kop.s === 'open' || kop.s === 'geen_internet') && (
              <button type="button" class="knop-tweede" onClick={() => void ontkoppel()}>
                Ontkoppelen
              </button>
            )}
            {bestandFout && (
              <Melding soort="binnenkort" role="alert">
                {bestandFout}
              </Melding>
            )}
            <div class="pc-telefoon">
              {!dicht && kop.s !== 'open' && kop.s !== 'qr' && kop.s !== 'geen_internet' && (
                <button type="button" class="knop" disabled={kop.s === 'maken'} onClick={() => void koppelen()}>
                  Telefoon koppelen
                </button>
              )}
              <label class={`${dicht ? 'knop-tweede' : 'knop-tekst'} bestand-knop`}>
                Telbestand openen
                <input
                  type="file"
                  hidden
                  accept=".json,application/json"
                  aria-label="Telbestand kiezen"
                  onChange={(e) => void kies(e, openTelbestand, 'het lezen van het telbestand')}
                />
              </label>
            </div>
          </Stap>
        </div>
        {gegevens && (
          <>
            <Controle
              tellingen={gegevens.tellingen}
              inventaris={gegevens.inventaris}
              assortiment={gegevens.assortiment}
              opdrachten={gegevens.opdrachten}
              opiaten={opiaat!}
              log={gegevens.log}
              meta={meta}
              inst={inst}
              nu={nu}
            />
            <Opdrachten opdrachten={gegevens.opdrachten} log={gegevens.log} opiaten={opiaat!} uren={inst.opdrachtUren} nu={nu} />
            <InstellingenPc inst={inst} meta={meta} lijst={gegevens.lijst} inventaris={gegevens.inventaris} ontkoppel={ontkoppel} />
          </>
        )}
        <Toasts />
        <Bevestiging />
      </main>
    </>
  );
}

/** De tijd, elke minuut bijgewerkt: voor "ouder dan twee uur" en vervaldatums. */
function useMinuut(): number {
  const [nu, zet] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => zet(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return nu;
}
