/** Proef voor fase 2: rapport inlezen, koppelen met de telefoon en de telling live tonen. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { leesTelbestand, neemOver, type Stand, type Standen } from '../koppel/bericht';
import { koppelLink } from '../koppel/kluis';
import { doorgeefpunt, KoppelFout } from '../koppel/punt';
import { importeerRapportBestand, intnrNaarZi } from '../lib/assortiment';
import { meldFout } from '../lib/fouten';
import { alleInventarisRegels, importeerInventarisatieBestand, laatsteInventarisatie } from '../lib/inventarisatie';
import { maakOverzicht, peildatum, vervallenTekst } from '../lib/overzicht';
import type { ProductInfo } from '../lib/products';
import { hoeveelheidTekst } from '../lib/rekenregel';
import { STANDAARD_WORKER } from '../lib/settings';
import type { InventarisRegel } from '../lib/types';
import {
  afboekTekst,
  isHandmatig,
  koppel,
  metStand,
  receptTekst,
  vergelijk,
  verschilTekst,
  voorgesteldeLokaties,
} from '../lib/voorraadvergelijking';
import { useQuery } from '../ui/common';
import { Melding, Sectie } from '../ui/ds';
import { Toasts } from '../ui/Toasts';
import { luister, maakSessie, type PcSessie } from './luister';
import { qrPlaatje } from './qr';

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
  const [standen, setStanden] = useState<Standen>({});
  const [kop, setKop] = useState<Koppeling>({ s: 'los' });
  const [bijgewerkt, setBijgewerkt] = useState<number>();
  const [bestandFout, setBestandFout] = useState<string>();
  const sessie = useRef<PcSessie | undefined>(undefined);
  const stop = useRef<AbortController | undefined>(undefined);
  const meta = useQuery(laatsteInventarisatie, [], undefined);
  const inventaris = useQuery(alleInventarisRegels, [], [] as InventarisRegel[]);
  const assortiment = useQuery(intnrNaarZi, [], new Map<string, string>());

  function volg(s: PcSessie, plaatje?: string) {
    const eigen = new AbortController();
    stop.current = eigen;
    sessie.current = s;
    setKop(plaatje ? { s: 'qr', plaatje } : { s: 'geen_internet' });
    void luister(s, punt, eigen.signal, {
      stand: (n) => {
        setStanden((oud) => neemOver(oud, n));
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
    if (s) volg(s);
    return () => stop.current?.abort();
  }, []);

  function ontkoppel() {
    stop.current?.abort();
    const s = sessie.current;
    sessie.current = undefined;
    localStorage.removeItem(SLEUTEL);
    setKop({ s: 'los' });
    if (s) void punt.stop(s.code.kamer, s.token).catch(() => {}); // anders ruimt het doorgeefpunt zelf op
  }

  async function koppelen() {
    ontkoppel();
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
      const n = await leesTelbestand(f);
      setStanden((oud) => neemOver(oud, n));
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

  return (
    <main class="pc">
      <h1>Ladescan voor pc (proef)</h1>
      <div class="pc-vakken">
        <Sectie titel="Inventarisatie-overzicht" voet="Blijft op deze pc.">
          <div class="knoppen">
            <label class="knop-tweede bestand-knop">
              Overzicht kiezen
              <input
                type="file"
                hidden
                aria-label="Inventarisatie-overzicht kiezen"
                onChange={(e) => void kies(e, importeerInventarisatieBestand, 'het lezen van het inventarisatie-overzicht')}
              />
            </label>
            <label class="knop-tweede bestand-knop">
              Assortiment kiezen
              <input
                type="file"
                hidden
                aria-label="Assortiment kiezen"
                onChange={(e) => void kies(e, importeerRapportBestand, 'het lezen van het assortiment')}
              />
            </label>
          </div>
          <p class="hint" role="status">
            {meta
              ? `${meta.aantal} artikelen op ${meta.lokaties.length} lokaties · stand ${meta.rapportDatum ?? 'onbekend'}`
              : 'Nog niet ingelezen.'}
            {assortiment.size > 0 && ` · assortiment: ${assortiment.size} interne nummers`}
          </p>
        </Sectie>
        <Sectie
          titel="Telefoon"
          voet="De telling komt versleuteld binnen via internet; alleen deze pc kan hem lezen. Je overzicht, voorraadstanden en verschillen blijven op deze pc."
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
            <button type="button" class="knop-tweede" onClick={ontkoppel}>
              Ontkoppelen
            </button>
          )}
          {bestandFout && (
            <Melding soort="binnenkort" role="alert">
              {bestandFout}
            </Melding>
          )}
          <label class="knop-tekst bestand-knop">
            Telbestand openen
            <input
              type="file"
              hidden
              accept=".json,application/json"
              aria-label="Telbestand kiezen"
              onChange={(e) => void kies(e, openTelbestand, 'het lezen van het telbestand')}
            />
          </label>
          {kop.s !== 'open' && kop.s !== 'qr' && kop.s !== 'geen_internet' && (
            <button type="button" class="knop" disabled={kop.s === 'maken'} onClick={() => void koppelen()}>
              Telefoon koppelen
            </button>
          )}
        </Sectie>
      </div>
      {Object.values(standen).map((s) => (
        <TellingTabel key={s.telling.id} stand={s} inventaris={inventaris} assortiment={assortiment} />
      ))}
      <Toasts />
    </main>
  );
}

function TellingTabel(props: { stand: Stand; inventaris: InventarisRegel[]; assortiment: Map<string, string> }) {
  const { telling, dozen, vakken, producten } = props.stand;
  const id = telling.id;
  const info = new Map<string, ProductInfo>(producten.map((p) => [p.gtin, { ...p, handmatig: false }]));
  const basis = maakOverzicht(
    dozen.map((d) => ({ ...d, tellingId: id })),
    info,
    vakken.map((v) => ({ ...v, tellingId: id })),
    {},
    peildatum(telling),
  );
  const k = koppel(basis, props.inventaris, props.assortiment);
  const lokaties = voorgesteldeLokaties(props.inventaris.filter((r) => k.has(r.intnr)));
  const v = props.inventaris.length ? vergelijk(basis, props.inventaris, props.assortiment, lokaties) : undefined;
  return (
    <Sectie titel={`${telling.naam} · ${dozen.length} doosjes`}>
      <table class="pc-tabel" aria-label={telling.naam}>
        <thead>
          <tr>
            <th>Product</th>
            <th>Geteld</th>
            <th>Verschil met Pharmacom</th>
            <th>Doelstand</th>
          </tr>
        </thead>
        <tbody>
          {metStand(basis, v).map((r) => {
            const s = r.pharmacom;
            const b = s?.berekening;
            return (
              <tr key={r.sleutel}>
                <td>{r.naam}</td>
                <td>
                  {r.invoerVerp} verp.{r.invoerLos ? ` + ${r.invoerLos} los` : ''}
                  {vervallenTekst(r.vervallen) && ` · ${vervallenTekst(r.vervallen)}`}
                </td>
                <td>
                  {!v ? 'nog geen overzicht' : !s ? 'niet gevonden' : [verschilTekst(s), ...afboekTekst(s), ...receptTekst(s)].join(' · ')}
                  {v && isHandmatig(s) && <span class="hint"> · handmatig bekijken{s ? `: ${s.redenen.join(', ')}` : ''}</span>}
                </td>
                <td>{b ? hoeveelheidTekst(b.doelstand, b.verpakking) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Sectie>
  );
}
