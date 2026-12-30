/** Ladescan voor pc: overzicht inlezen, telling van de telefoon ontvangen, controleren en een opdracht maken. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { leesTelbestand } from '../koppel/bericht';
import { koppelLink } from '../koppel/kluis';
import { doorgeefpunt, KoppelFout } from '../koppel/punt';
import { alleArtikelen, intnrNaarZi } from '../lib/assortiment';
import { meldFout } from '../lib/fouten';
import { alleInventarisRegels, laatsteInventarisatie } from '../lib/inventarisatie';
import { STANDAARD_WORKER } from '../lib/settings';
import { useQuery } from '../ui/common';
import { Bevestiging, Melding } from '../ui/ds';
import { Toasts } from '../ui/Toasts';
import { Assortiment, neemToegangOver } from './Assortiment';
import { Controle } from './ControleScherm';
import { opiaten, rapportTijd } from './controle';
import { usePcInstellingen } from './instellingen';
import { InstellingenPc } from './InstellingenPc';
import { geenInternet } from './internet';
import { luister, maakSessie, type PcSessie } from './luister';
import { Opdrachten } from './Opdrachten';
import { OverzichtKiezen } from './OverzichtKiezen';
import {
  alleOpdrachten,
  alleOpiaten,
  alleTellingen,
  alleUitlopend,
  alleWensRecords,
  bewaarStand,
  heelLogboek,
  maakWensenVrij,
  neemWensenOver,
  ruimOp,
} from './opslag';
import { useProgramma } from './programma';
import { ProgrammaMelding } from './ProgrammaMelding';
import { qrPlaatje } from './qr';
import { rondeBezig } from './runner/ronde';
import { Stap } from './Stap';
import { Uitlopend } from './UitlopendScherm';
import { wensRegels, type WensGegevens } from './wens';
import { useWensBewaking, vraagtAandacht, Wensen } from './Wensen';

const APP = 'https://ronaldsteenkamp.github.io/ladescan/';

const SLEUTEL = 'ladescan.pc.koppeling';
const punt = doorgeefpunt(STANDAARD_WORKER);

type Koppeling = 'los' | 'open' | 'geen_internet' | 'gestopt';
/** Een nieuwe koppelcode. Ondertussen blijft de telefoon die er al was gekoppeld. */
type NieuweCode = { s: 'maken' } | { s: 'qr'; plaatje: string } | { s: 'fout'; tekst: string };
interface Lopend {
  sessie: PcSessie;
  stop: AbortController;
}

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
  const programma = useProgramma();
  const [kop, setKop] = useState<Koppeling>('los');
  const [code, setCode] = useState<NieuweCode>();
  const [bijgewerkt, setBijgewerkt] = useState<number>();
  const [bestandFout, setBestandFout] = useState<string>();
  const gekoppeld = useRef<Lopend | undefined>(undefined);
  const wachtend = useRef<Lopend | undefined>(undefined);
  const meta = useQuery(laatsteInventarisatie, [], undefined);
  // undefined = nog aan het laden; dan nog niets beoordelen, anders vervallen goedkeuringen onterecht
  const gegevens = useQuery(
    async () => {
      const [inventaris, assortiment, tellingen, opdrachten, lijst, log, wensen, artikelen, uitlopend] = await Promise.all([
        alleInventarisRegels(),
        intnrNaarZi(),
        alleTellingen(),
        alleOpdrachten(),
        alleOpiaten(),
        heelLogboek(),
        alleWensRecords(),
        alleArtikelen(),
        alleUitlopend(),
      ]);
      return { inventaris, assortiment, tellingen, opdrachten, lijst, log, wensen, artikelen, uitlopend };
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
  const [deel, setDeel] = useState<'telling' | 'wensen' | 'uitlopend'>('telling');
  useWensBewaking(meta?.rapportDatum, gegevens?.wensen);
  const dag = new Date(nu).setHours(0, 0, 0, 0);
  const wensGegevens = useMemo(
    (): WensGegevens | undefined =>
      gegevens && {
        inventaris: gegevens.inventaris,
        assortiment: gegevens.artikelen,
        producten: gegevens.tellingen.flatMap((t) => t.stand.producten),
        opiaten: opiaat!.intnrs,
        overzichtTijd: rapportTijd(meta?.rapportDatum),
        nu: dag,
      },
    [gegevens, inst, dag, meta],
  );
  const wensen = useMemo(() => (gegevens && wensGegevens ? wensRegels(gegevens.wensen, wensGegevens) : []), [gegevens, wensGegevens]);
  const aandacht = wensen.filter(vraagtAandacht).length;
  useEffect(() => {
    // viel de pc uit tijdens een ronde, dan staan er nog wensen op In opdracht
    if (!rondeBezig())
      void maakWensenVrij().catch((e: unknown) => meldFout('het nakijken van de gewenste voorraad', e, { bewaard: false }));
  }, []);
  const { bewaarDagen } = inst;
  useEffect(() => {
    const ruim = () => void ruimOp(bewaarDagen).catch((e: unknown) => meldFout('het opruimen van oude gegevens', e, { bewaard: false }));
    ruim();
    const t = setInterval(ruim, 3_600_000);
    return () => clearInterval(t);
  }, [bewaarDagen]);

  /** Stopt met luisteren en ruimt de kamer op; lukt dat niet, dan doet het doorgeefpunt het later zelf. */
  async function beeindig(ref: { current: Lopend | undefined }) {
    const l = ref.current;
    ref.current = undefined;
    l?.stop.abort();
    if (l && !dicht) await punt.stop(l.sessie.code.kamer, l.sessie.token).catch(() => {});
  }

  function volg(s: PcSessie) {
    const l: Lopend = { sessie: s, stop: new AbortController() };
    (s.gekoppeld ? gekoppeld : wachtend).current = l;
    void luister(s, punt, l.stop.signal, {
      toegang: neemToegangOver,
      wensen: (w) => void neemWensenOver(w).catch((e: unknown) => meldFout('het bewaren van de gewenste voorraad', e, { bewaard: false })),
      stand: (n) => {
        void bewaarStand(n).catch((e: unknown) => meldFout('het bewaren van de telling', e, { bewaard: false }));
        setBijgewerkt(Date.now());
      },
      staat: (staat) => {
        if (staat === 'open' && wachtend.current === l) {
          // pas nu de nieuwe telefoon er is, gaat de vorige eraf
          wachtend.current = undefined;
          void beeindig(gekoppeld);
          gekoppeld.current = l;
          s.gekoppeld = true;
          localStorage.setItem(SLEUTEL, JSON.stringify(s));
          setCode(undefined);
        }
        if (gekoppeld.current === l) {
          if (staat === 'gestopt') {
            localStorage.removeItem(SLEUTEL);
            gekoppeld.current = undefined;
          }
          if (staat === 'open' || staat === 'geen_internet' || staat === 'gestopt') setKop(staat);
        } else if (wachtend.current === l && staat === 'verlopen') {
          wachtend.current = undefined;
          setCode({ s: 'fout', tekst: 'De koppelcode is verlopen. Maak een nieuwe.' });
        }
      },
    });
  }

  useEffect(() => {
    const s = bewaardeSessie();
    if (s?.gekoppeld && !dicht) {
      setKop('geen_internet');
      volg(s);
    }
    return () => {
      gekoppeld.current?.stop.abort();
      wachtend.current?.stop.abort();
    };
  }, []);

  async function ontkoppel() {
    const klaar = Promise.all([beeindig(wachtend), beeindig(gekoppeld)]);
    localStorage.removeItem(SLEUTEL);
    setCode(undefined);
    setKop('los');
    await klaar;
  }

  async function koppelen() {
    void beeindig(wachtend);
    setCode({ s: 'maken' });
    try {
      const s = await maakSessie(punt);
      setCode({ s: 'qr', plaatje: await qrPlaatje(koppelLink(APP, s.code)) });
      volg(s);
    } catch (e) {
      setCode({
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
      const { stand, wensen } = await leesTelbestand(f);
      // los van de telling: ook uit een ouder bestand kan nog een nieuwe wens komen
      const nieuweWens = await neemWensenOver(wensen);
      if (!(await bewaarStand(stand)) && !nieuweWens)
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

  const verbonden = kop === 'open';
  const heeftTelefoon = verbonden || kop === 'geen_internet';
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
        <nav class="pc-delen" aria-label="Onderdelen">
          <button type="button" aria-current={deel === 'telling' ? 'page' : undefined} onClick={() => setDeel('telling')}>
            Telling
          </button>
          <button type="button" aria-current={deel === 'wensen' ? 'page' : undefined} onClick={() => setDeel('wensen')}>
            Gewenste voorraad
            {aandacht > 0 && (
              <span class="tabs-n">
                {aandacht}
                <span class="sr-only"> te bekijken</span>
              </span>
            )}
          </button>
          <button type="button" aria-current={deel === 'uitlopend' ? 'page' : undefined} onClick={() => setDeel('uitlopend')}>
            Uitlopend
          </button>
        </nav>
        <ProgrammaMelding p={programma} />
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
            {verbonden && (
              <Melding soort="info" role="status">
                Gekoppeld met de telefoon.
                {bijgewerkt && ` Bijgewerkt om ${new Date(bijgewerkt).toLocaleTimeString('nl-NL')}.`}
              </Melding>
            )}
            {kop === 'geen_internet' && (
              <Melding soort="binnenkort" role="status">
                Even geen verbinding met internet. De telefoon telt gewoon door en de telling komt vanzelf binnen.
              </Melding>
            )}
            {kop === 'gestopt' && (
              <Melding soort="binnenkort" role="status">
                De koppeling is gestopt. Wat hieronder staat, is de laatst ontvangen telling.
              </Melding>
            )}
            {code?.s === 'fout' && (
              <Melding soort="binnenkort" role="alert">
                {code.tekst}
              </Melding>
            )}
            {code?.s === 'qr' && (
              <>
                <img class="pc-qr" src={code.plaatje} alt="QR-code om te koppelen" />
                <p class="hint">
                  Open Ladescan op de telefoon: Instellingen → Koppelen met de pc. De code werkt één keer en geldt 5 minuten.
                  {heeftTelefoon && ' Tot die tijd blijft de vorige telefoon gekoppeld.'}
                </p>
              </>
            )}
            {heeftTelefoon && (
              <div class="knoppen">
                {code?.s !== 'qr' && (
                  <button type="button" class="knop-tweede" disabled={code?.s === 'maken'} onClick={() => void koppelen()}>
                    Andere telefoon koppelen
                  </button>
                )}
                <button type="button" class="knop-tweede" onClick={() => void ontkoppel()}>
                  Ontkoppelen
                </button>
              </div>
            )}
            {bestandFout && (
              <Melding soort="binnenkort" role="alert">
                {bestandFout}
              </Melding>
            )}
            <div class="pc-telefoon">
              {!dicht && !heeftTelefoon && code?.s !== 'qr' && (
                <button type="button" class="knop" disabled={code?.s === 'maken'} onClick={() => void koppelen()}>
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
            {deel === 'wensen' ? (
              <Wensen records={gegevens.wensen} gegevens={wensGegevens!} opiaten={opiaat!} rapportDatum={meta?.rapportDatum} />
            ) : deel === 'uitlopend' ? (
              <Uitlopend records={gegevens.uitlopend} inventaris={gegevens.inventaris} assortiment={gegevens.artikelen} opiaten={opiaat!} />
            ) : (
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
                  wensen={{ regels: wensen, gegevens: wensGegevens! }}
                  nu={nu}
                />
                <Opdrachten opdrachten={gegevens.opdrachten} log={gegevens.log} opiaten={opiaat!} uren={inst.opdrachtUren} nu={nu} />
              </>
            )}
            <InstellingenPc
              inst={inst}
              meta={meta}
              lijst={gegevens.lijst}
              inventaris={gegevens.inventaris}
              ontkoppel={ontkoppel}
              programma={programma}
            />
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
