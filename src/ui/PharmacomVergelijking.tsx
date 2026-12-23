/**
 * Vergelijken met de Pharmacom-voorraad: inventarisatie-overzicht inlezen, lokaties kiezen,
 * en de lijst "In Pharmacom, niet geteld". Het verschil per product staat in de productregels (Overzicht).
 */
import { useEffect, useState } from 'preact/hooks';
import { ChevronDown } from 'lucide-preact';
import { intnrNaarZi } from '../lib/assortiment';
import { zetVergelijkLokaties } from '../lib/counting';
import { meldFout } from '../lib/fouten';
import { alleInventarisRegels, importeerInventarisatieBestand, laatsteInventarisatie, wisInventarisatie } from '../lib/inventarisatie';
import type { ProductRegel } from '../lib/overzicht';
import { getalTekst } from '../lib/rekenregel';
import type { Telling } from '../lib/types';
import { koppel, vergelijk, voorgesteldeLokaties, type NietGeteld, type Vergelijking } from '../lib/voorraadvergelijking';
import { TweeTikKnop, useQuery } from './common';
import { I, Leeg, Melding, Rij, Sectie } from './ds';

export interface PharmacomGegevens {
  meta?: Awaited<ReturnType<typeof laatsteInventarisatie>>;
  vergelijking?: Vergelijking;
  lokaties: string[];
  /** de lokaties zijn nog niet gekozen, maar voorgesteld */
  voorgesteld: boolean;
  /** de opgeslagen stand wordt nog gelezen */
  laden: boolean;
}

/** Laadt de ingelezen stand en vergelijkt die met de productregels van de telling. */
export function usePharmacomVergelijking(telling: Telling, regels: ProductRegel[]): PharmacomGegevens {
  const q = useQuery(async () => ({ meta: await laatsteInventarisatie(), laden: false }), [], { meta: undefined, laden: true });
  const meta = q.meta;
  const inventaris = useQuery(() => (meta ? alleInventarisRegels() : Promise.resolve([])), [meta?.datum], []);
  const assortiment = useQuery(() => (meta ? intnrNaarZi() : Promise.resolve(new Map<string, string>())), [meta?.datum], new Map());
  if (!meta || !inventaris.length) return { meta, lokaties: [], voorgesteld: false, laden: q.laden || (!!meta && !inventaris.length) };
  let lokaties = telling.vergelijkLokaties;
  const voorgesteld = !lokaties;
  if (!lokaties) {
    const k = koppel(regels, inventaris, assortiment);
    lokaties = voorgesteldeLokaties(inventaris.filter((r) => k.has(r.intnr)));
  }
  return { meta, vergelijking: vergelijk(regels, inventaris, assortiment, lokaties), lokaties, voorgesteld, laden: false };
}

/** Inlezen, stand en lokatiekeuze. */
export function VoorraadPaneel(props: { telling: Telling; g: PharmacomGegevens; aantalVerschil: number; aantalHandmatig: number }) {
  const { meta, vergelijking } = props.g;
  // De keuze staat in de database en komt pas na het opslaan terug; tot dan geldt wat er net is aangevinkt.
  // Anders springt een vinkje bij een tussentijdse render terug (in Safari: het vinkje reageert niet).
  const [lokaal, setLokaal] = useState<string[]>();
  const lokaties = lokaal ?? props.g.lokaties;
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<string>();
  /** zelf open- of dichtgeklapt; anders open als er nog niets is ingelezen */
  const [open, setOpen] = useState<boolean>();
  const isOpen = open ?? (!props.g.laden && !meta);

  async function kies(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    setBezig(true);
    setMelding(undefined);
    setOpen(true);
    try {
      const u = await importeerInventarisatieBestand(f);
      setMelding(`${u.regels.length} artikelen op ${u.lokaties.length} lokaties ingelezen uit “${f.name}”.`);
    } catch (err) {
      meldFout('het lezen van het inventarisatie-overzicht', err, { bewaard: false });
    } finally {
      setBezig(false);
    }
  }

  async function wissel(code: string, aan: boolean) {
    const nieuw = aan ? [...lokaties.filter((l) => l !== code), code] : lokaties.filter((l) => l !== code);
    setLokaal(nieuw);
    try {
      await zetVergelijkLokaties(props.telling.id, nieuw);
    } catch (e) {
      meldFout('het bewaren van de lokatiekeuze', e);
      setLokaal(undefined);
    }
  }
  // opgeslagen keuze is binnen: de database geldt weer
  const opgeslagen = props.g.lokaties.join('|');
  useEffect(() => {
    if (lokaal && lokaal.join('|') === opgeslagen) setLokaal(undefined);
  }, [opgeslagen, lokaal]);

  const kiesKnop = (
    <label class={`knop-tekst bestand-knop ${bezig ? 'uit' : ''}`}>
      {meta ? 'Vervangen' : 'Inventarisatie kiezen'}
      <input
        type="file"
        accept=".txt,.lst,.prn,text/plain"
        aria-label="Pharmacom-inventarisatie-overzicht kiezen"
        onChange={kies}
        disabled={bezig}
        hidden
      />
    </label>
  );

  const samenvatting = vergelijking
    ? [
        `${props.aantalVerschil} ${props.aantalVerschil === 1 ? 'verschil' : 'verschillen'}`,
        props.aantalHandmatig ? `${props.aantalHandmatig} handmatig bekijken` : '',
        `${vergelijking.nietGeteld.length} niet geteld`,
      ]
        .filter(Boolean)
        .join(' · ')
    : props.g.laden
      ? 'Laden…'
      : 'Nog niet ingelezen';

  return (
    <details
      class="geavanceerd voorraad-paneel"
      open={isOpen}
      onToggle={(e) => {
        if (e.currentTarget.open !== isOpen) setOpen(e.currentTarget.open);
      }}
    >
      <summary>
        <span>
          Vergelijken met Pharmacom <span class="hint voorraad-samenvatting">{samenvatting}</span>
        </span>
        <I als={ChevronDown} maat={18} class="geavanceerd-pijl" />
      </summary>
      <Sectie voet="Rapport “Inventarisatie-overzicht” uit Pharmacom (tekstbestand). Het verschil is telling min Pharmacom. Een overschot wordt eerst weggestreept tegen “op recept”; een tekort niet. Blijft alleen op dit toestel.">
        {melding && (
          <Melding soort="info" role="status">
            {melding}
          </Melding>
        )}
        <Rij
          label={meta ? `${meta.aantal} artikelen` : 'Nog geen inventarisatie ingelezen'}
          sub={
            meta ? (
              <span class="mono">
                {meta.bestand} · stand {meta.rapportDatum ?? new Date(meta.datum).toLocaleDateString('nl-NL')}
              </span>
            ) : undefined
          }
        >
          {kiesKnop}
        </Rij>
        {meta && (
          <fieldset class="lokaties">
            <legend>
              Lokaties in deze telling
              {props.g.voorgesteld && <span class="hint"> · voorgesteld, vink aan wat je hebt geteld</span>}
            </legend>
            {meta.lokaties.map((l) => (
              <label key={l.code} class="lokatie">
                <input
                  type="checkbox"
                  class="vink"
                  checked={lokaties.includes(l.code)}
                  onChange={(e) => wissel(l.code, e.currentTarget.checked)}
                />
                <span>
                  <span class="mono">{l.code}</span> {l.naam.toLowerCase()} <span class="hint">({l.artikelen})</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {meta && (
          <div class="knoppen knoppen-tekst">
            <TweeTikKnop
              class="knop-tekst gevaar"
              label="Inventarisatie wissen"
              bevestig="Wissen"
              onBevestig={() => void wisInventarisatie()}
            />
          </div>
        )}
      </Sectie>
    </details>
  );
}

/** Artikelen in Pharmacom op de gekozen lokaties die niet in de telling voorkomen. */
export function NietGeteldLijst(props: { titel: string; voet: string; lijst: NietGeteld[]; zoek: string }) {
  const z = props.zoek.trim().toLowerCase();
  const lijst = props.lijst.filter((a) => !z || a.naam.toLowerCase().includes(z) || a.intnr.toLowerCase().includes(z));
  if (!props.lijst.length) return null;
  return (
    <Sectie
      titel={
        <>
          {props.titel} <span class="sectie-n">{lijst.length}</span>
        </>
      }
      voet={props.voet}
    >
      {lijst.length === 0 ? (
        <Leeg>Geen artikelen gevonden.</Leeg>
      ) : (
        <ul class="lijst">
          {lijst.map((a) => (
            <li key={a.intnr} class="lijst-blok">
              <span class="lijst-hoofd">
                <span class="lijst-naam">
                  <span class="naam-2">{a.naam}</span>
                </span>
                <span class="lijst-sub">
                  <span class="mono">{a.intnr}</span> · {a.lokaties.join(', ')}
                  {a.verpakkingTekst && <> · {a.verpakkingTekst}</>}
                  {a.opRecept > 0 && <> · {getalTekst(a.opRecept)} op recept</>}
                </span>
              </span>
              <span class="lijst-rechts mono">
                {a.vol} verp.{a.los ? ` + ${a.los}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Sectie>
  );
}
