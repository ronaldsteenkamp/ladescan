/** Proef voor fase 2: rapport inlezen, koppelen met de telefoon en de telling live tonen. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { neemOver, StandSchema, type Stand, type Standen } from '../koppel/bericht';
import { koppelLink, nieuweKoppelcode } from '../koppel/kluis';
import { KoppelFout, workerSignaal } from '../koppel/signaal';
import { wachtOpTelefoon, type Verbinding } from '../koppel/verbinding';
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
import { qrPlaatje } from './qr';

const APP = 'https://ronaldsteenkamp.github.io/ladescan/';

type Koppeling = { s: 'los' } | { s: 'maken' } | { s: 'qr'; plaatje: string } | { s: 'open' } | { s: 'weg' } | { s: 'fout'; tekst: string };

export function PcApp() {
  const [standen, setStanden] = useState<Standen>({});
  const [kop, setKop] = useState<Koppeling>({ s: 'los' });
  const verbinding = useRef<Verbinding | undefined>(undefined);
  const stop = useRef<AbortController | undefined>(undefined);
  const meta = useQuery(laatsteInventarisatie, [], undefined);
  const inventaris = useQuery(alleInventarisRegels, [], [] as InventarisRegel[]);
  const assortiment = useQuery(intnrNaarZi, [], new Map<string, string>());

  useEffect(() => () => stop.current?.abort(), []);

  async function koppelen() {
    stop.current?.abort();
    verbinding.current?.sluit();
    const eigen = new AbortController();
    stop.current = eigen;
    setKop({ s: 'maken' });
    try {
      const code = nieuweKoppelcode();
      const plaatje = await qrPlaatje(koppelLink(APP, code));
      verbinding.current = await wachtOpTelefoon(
        code,
        workerSignaal(STANDAARD_WORKER),
        {
          opBericht: (t) => {
            const stand = StandSchema.parse(JSON.parse(t));
            setStanden((s) => neemOver(s, stand));
          },
          opStaat: (s) => stop.current === eigen && setKop({ s: s === 'open' ? 'open' : 'weg' }),
        },
        eigen.signal,
        () => setKop({ s: 'qr', plaatje }),
      );
    } catch (e) {
      if (stop.current !== eigen) return;
      setKop({ s: 'fout', tekst: e instanceof KoppelFout ? e.message : 'Koppelen is niet gelukt. Probeer het opnieuw.' });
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
        <Sectie titel="Telefoon" voet="De telling komt rechtstreeks binnen over het eigen netwerk, niet via internet.">
          {kop.s === 'open' && (
            <Melding soort="info" role="status">
              Gekoppeld met de telefoon.
            </Melding>
          )}
          {kop.s === 'weg' && (
            <Melding soort="binnenkort" role="status">
              De verbinding is weg. De telefoon telt gewoon door. Koppel opnieuw om bij te werken.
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
          {kop.s !== 'open' && kop.s !== 'qr' && (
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
