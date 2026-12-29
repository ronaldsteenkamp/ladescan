/**
 * Gewenste voorraad van een artikel vastleggen, vanuit een vak in de open lade. Eén artikel tegelijk; liggen er meer producten
 * in het vak, dan kies je eerst. Er verandert hier niets in Pharmacom en niets aan de telling.
 */
import { useRef, useState } from 'preact/hooks';
import { ArrowLeft, ChevronDown, ChevronRight, Minus, Plus, Search } from 'lucide-preact';
import { intnrNaarZi } from '../../lib/assortiment';
import { bevestig, I } from '../ds';
import { meldFout } from '../../lib/fouten';
import { alleInventarisRegels, laatsteInventarisatie } from '../../lib/inventarisatie';
import { bewaarInvoer, leesInvoer } from '../../lib/invoer';
import type { VakStand } from '../../lib/kast';
import type { ProductInfo } from '../../lib/products';
import { getalTekst } from '../../lib/rekenregel';
import { artikelenInVak, huidigeInstelling, zekerIntnr, type HuidigeInstelling, type VakArtikel } from '../../lib/wensartikel';
import {
  bewaarWens,
  MAX_AANTAL,
  REDENEN,
  trekWensIn,
  wensFouten,
  wensKort,
  wensVoor,
  wensWaarschuwingen,
  wisselWijze,
  type Bestelwijze,
  type Reden,
  type Wens,
} from '../../lib/wensen';
import { TweeTikKnop, useQuery } from '../common';
import { haptiek } from './beweging';
import { Pil } from './onderdelen';

interface Invoer {
  minimum?: number;
  wijze: Bestelwijze;
  hoeveelheid?: number;
  reden?: Reden;
}

const sleutelVan = (a: VakArtikel) => `wens:${a.zi ?? a.gtin}`;
const doosjes = (n: number) => `${n} ${n === 1 ? 'doosje' : 'doosjes'}`;

export function WensPaneel(props: {
  stand: VakStand;
  producten: Map<string, ProductInfo>;
  wensen: Wens[];
  /** een GTIN die nog bij geen product hoort, eerst koppelen */
  onKoppel: (gtin: string) => void;
  onKlaar: () => void;
}) {
  const { artikelen, onbekend } = artikelenInVak(props.stand, props.producten);
  const [keuze, setKeuze] = useState<string>();
  const gekozen = artikelen.length === 1 ? artikelen[0] : artikelen.find((a) => sleutelVan(a) === keuze);

  if (gekozen)
    return (
      <WensFormulier
        key={sleutelVan(gekozen)}
        artikel={gekozen}
        wens={wensVoor(props.wensen, gekozen)}
        onAnder={artikelen.length > 1 ? () => setKeuze(undefined) : undefined}
        onKlaar={props.onKlaar}
      />
    );
  return (
    <>
      <div class="detail-kop">
        <h2>Gewenste voorraad</h2>
        {artikelen.length > 0 && <p class="detail-naam">In dit vak liggen meer producten. Voor welk product?</p>}
      </div>
      {artikelen.length > 0 ? (
        <ul class="wens-keuze">
          {artikelen.map((a) => {
            const w = wensVoor(props.wensen, a);
            return (
              <li key={sleutelVan(a)}>
                <button type="button" onClick={() => setKeuze(sleutelVan(a))}>
                  <span>{a.naam}</span>
                  {w && <span class="wens-label">gewenst: {wensKort(w)}</span>}
                  <I als={ChevronRight} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p>
          De app weet nog niet welk product hier ligt. Een gewenste voorraad geldt voor precies één artikel, dus{' '}
          {onbekend.length ? 'kies eerst het product.' : 'film eerst een doosje in dit vak.'}
        </p>
      )}
      {onbekend.length > 0 && (
        <Pil breed soort="zacht" icoon={Search} onClick={() => props.onKoppel(onbekend[0])}>
          {artikelen.length ? 'Nog een product in dit vak koppelen' : 'Product kiezen'}
        </Pil>
      )}
      <Pil breed soort="rand" onClick={props.onKlaar}>
        Terug
      </Pil>
    </>
  );
}

function WensFormulier(props: { artikel: VakArtikel; wens?: Wens; onAnder?: () => void; onKlaar: () => void }) {
  const { artikel, wens } = props;
  const sleutel = sleutelVan(artikel);
  const basis = wens?.gewijzigd ?? 0;
  const pharmacom = useQuery(
    async () => {
      const [meta, regels, naarZi] = await Promise.all([laatsteInventarisatie(), alleInventarisRegels(), intnrNaarZi()]);
      const intnr = zekerIntnr(artikel.zi, naarZi);
      return { geladen: true, overzicht: regels.length ? meta : undefined, intnr, nu: huidigeInstelling(intnr, regels) };
    },
    [artikel.zi],
    { geladen: false, overzicht: undefined, intnr: undefined, nu: undefined },
  );
  // wat is ingevuld blijft staan tot opslaan of annuleren, ook als dit venster per ongeluk dichtgaat
  const [eerder] = useState(() => {
    const b = leesInvoer<{ basis: number; naar: Invoer }>(sleutel);
    return b?.basis === basis ? b.naar : undefined;
  });
  const [invoer, zetInvoer] = useState<Invoer>(
    () => eerder ?? { minimum: wens?.minimum, wijze: wens?.wijze ?? 'A', hoeveelheid: wens?.hoeveelheid, reden: wens?.reden },
  );
  const [bezig, setBezig] = useState(false);
  const { minimum, wijze, hoeveelheid } = invoer;

  function zet(naar: Invoer) {
    zetInvoer(naar);
    bewaarInvoer(sleutel, { basis, naar });
  }
  function klaar() {
    bewaarInvoer(sleutel, undefined);
    props.onKlaar();
  }
  async function doe(wat: string, f: () => Promise<void>, gelukt: string) {
    if (bezig) return;
    setBezig(true);
    try {
      await f();
      haptiek('succes');
      bevestig(gelukt);
      klaar();
    } catch (e) {
      meldFout(wat, e, { bewaard: false });
      setBezig(false);
    }
  }
  const bewaar = () =>
    minimum !== undefined &&
    void doe(
      'het bewaren van de gewenste voorraad',
      () => bewaarWens({ gtin: artikel.gtin, zi: artikel.zi, intnr: pharmacom.intnr }, { ...invoer, minimum }),
      'Gewenste voorraad bewaard',
    );

  const ingevuld = minimum !== undefined && { minimum, wijze, hoeveelheid };
  const fouten = ingevuld ? wensFouten(ingevuld) : [];
  const waarschuwingen = ingevuld ? wensWaarschuwingen(ingevuld) : [];
  /** bij A is lager dan het minimum zinloos, bij H is 0 doosjes bestellen zinloos */
  const laagst = wijze === 'A' ? (minimum ?? 0) : 1;

  return (
    <>
      <div class="detail-kop">
        {props.onAnder && (
          <button type="button" class="wens-ander" onClick={props.onAnder}>
            <I als={ArrowLeft} maat={18} />
            Ander product
          </button>
        )}
        <h2>Gewenste voorraad</h2>
        <p class="detail-merk">{artikel.naam}</p>
      </div>
      <dl class="wens-nu">
        <div>
          <dt>Geteld in dit vak</dt>
          <dd>
            {artikel.vol + artikel.aangebroken
              ? [artikel.vol ? `${artikel.vol} vol` : '', artikel.aangebroken ? `${artikel.aangebroken} aangebroken` : '']
                  .filter(Boolean)
                  .join(', ')
              : 'geen doosjes'}
          </dd>
        </div>
        {pharmacom.geladen && (
          <div>
            <dt>Nu in Pharmacom{pharmacom.overzicht?.rapportDatum ? ` (${pharmacom.overzicht.rapportDatum.slice(0, 10)})` : ''}</dt>
            <dd>
              {pharmacom.nu
                ? nuTekst(pharmacom.nu)
                : pharmacom.overzicht
                  ? 'niet zeker welk artikel dit is'
                  : 'onbekend, er is geen overzicht ingelezen'}
            </dd>
          </div>
        )}
      </dl>
      {eerder && <p class="benu-hint">Dit vulde je eerder in, maar het is nog niet opgeslagen.</p>}
      <div class="wens-velden">
        <WensVeld
          label="Minimum"
          waarde={minimum}
          onWaarde={(n) => zet({ ...invoer, minimum: n })}
          minder={minimum === undefined ? 0 : minimum - 1}
          meer={(minimum ?? 0) + 1}
        />
        <WensVeld
          label={wijze === 'A' ? 'Aanvullen tot' : 'Vaste hoeveelheid'}
          waarde={hoeveelheid}
          onWaarde={(n) => zet({ ...invoer, hoeveelheid: n })}
          minder={hoeveelheid === undefined ? -1 : hoeveelheid > laagst ? hoeveelheid - 1 : undefined}
          meer={hoeveelheid === undefined ? (wijze === 'A' ? laagst + 1 : 1) : hoeveelheid + 1}
        />
      </div>
      <p class="wens-uitleg" aria-live="polite">
        {fouten[0] ? (
          <strong class="wens-fout">{fouten[0]}</strong>
        ) : waarschuwingen[0] ? (
          <strong class="wens-let-op">{waarschuwingen[0]}</strong>
        ) : (
          <span>{uitleg(invoer)}</span>
        )}
        {LANGSTE.map((t) => (
          <i key={t} data-tekst={t} />
        ))}
      </p>
      <details class="wens-meer" open={wens?.wijze === 'H' || !!wens?.reden || eerder?.wijze === 'H' || !!eerder?.reden}>
        <summary>
          Meer
          <I als={ChevronDown} maat={18} />
        </summary>
        <div class="wens-meer-in">
          <div class="benu-segment" role="radiogroup" aria-label="Manier van bestellen">
            <span class={`benu-segment-duim ${wijze === 'H' ? 'rechts' : ''}`} aria-hidden="true" />
            {(['A', 'H'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={wijze === k} onClick={() => zet(wisselWijze(invoer, k))}>
                {k === 'A' ? 'Aanvullen tot' : 'Vaste hoeveelheid'}
              </button>
            ))}
          </div>
          <p class="wens-tussenkop" id="wens-reden">
            Reden
          </p>
          <div class="benu-chips" role="radiogroup" aria-labelledby="wens-reden">
            {([undefined, ...Object.keys(REDENEN)] as (Reden | undefined)[]).map((r) => (
              <button
                key={r ?? 'geen'}
                type="button"
                role="radio"
                aria-checked={invoer.reden === r}
                class="benu-chip"
                onClick={() => zet({ ...invoer, reden: r })}
              >
                {r ? REDENEN[r] : 'Geen'}
              </button>
            ))}
          </div>
        </div>
      </details>
      {wens && (
        <TweeTikKnop
          class="pil pil-breed detail-weg"
          label="Intrekken"
          bevestig="Zeker? De wens vervalt"
          onBevestig={() => void doe('het intrekken van de gewenste voorraad', () => trekWensIn(wens.id), 'Gewenste voorraad ingetrokken')}
        />
      )}
      <div class="benu-actie benu-actie-twee wens-actie">
        <Pil soort="zacht" onClick={klaar}>
          Annuleren
        </Pil>
        <Pil disabled={bezig || minimum === undefined || fouten.length > 0} onClick={bewaar}>
          Opslaan
        </Pil>
      </div>
    </>
  );
}

function nuTekst(n: HuidigeInstelling): string {
  const min = `minimum ${getalTekst(n.minimum)}`;
  if (!n.wijze) return min;
  if (n.wijze !== 'A' && n.wijze !== 'H') return `${min}, bestelwijze ${n.wijze}`;
  if (n.hoeveelheid === undefined) return `${min}, ${n.wijze === 'A' ? 'aanvullen' : 'vaste hoeveelheid'}`;
  return n.wijze === 'A' ? `${min}, aanvullen tot ${n.hoeveelheid}` : `${min}, vaste hoeveelheid ${n.hoeveelheid}`;
}

function uitleg({ minimum, wijze, hoeveelheid }: Invoer): string {
  if (minimum === undefined) return 'Hoeveel doosjes moeten er minstens liggen?';
  if (hoeveelheid === undefined)
    return `${wijze === 'A' ? 'Aanvullen tot' : 'De hoeveelheid'} mag leeg blijven. Dat vul je dan later op de pc in.`;
  if (minimum === 0) return 'Bij minimum 0 wordt er niet op voorraad besteld.';
  return `Zijn er minder dan ${doosjes(minimum)}, dan ${
    wijze === 'A' ? `wordt er aangevuld tot ${doosjes(hoeveelheid)}` : `worden er steeds ${doosjes(hoeveelheid)} besteld`
  }.`;
}

/**
 * De langste teksten die onder de getallen kunnen staan. Ze liggen er onzichtbaar onder en houden samen de ruimte vrij, op elk
 * scherm en bij elke lettergrootte: dan verspringt er niets onder je duim.
 */
const LANGSTE = [
  uitleg({ minimum: MAX_AANTAL, wijze: 'A', hoeveelheid: MAX_AANTAL }),
  uitleg({ minimum: MAX_AANTAL, wijze: 'H', hoeveelheid: MAX_AANTAL }),
  uitleg({ minimum: MAX_AANTAL, wijze: 'A' }),
  uitleg({ minimum: MAX_AANTAL, wijze: 'H' }),
  ...wensWaarschuwingen({ minimum: 1, wijze: 'A', hoeveelheid: 1 }),
  ...wensFouten({ minimum: 1, wijze: 'A', hoeveelheid: 0 }),
  ...wensFouten({ minimum: 1, wijze: 'H', hoeveelheid: 0 }),
];

/** Groot getal met − en +; intypen kan ook. `minder` undefined = leegmaken, negatief = kan niet. */
function WensVeld(props: { label: string; waarde?: number; onWaarde: (n?: number) => void; minder?: number; meer: number }) {
  const { label, waarde, minder, meer, onWaarde } = props;
  // Met de vinger: de cursor achter het getal en niets geselecteerd. Een selectie opent op de telefoon het menu met knippen,
  // kopiëren en vertalen, over de knoppen heen.
  const vinger = useRef(false);
  const naarEinde = (el: HTMLInputElement) => {
    if (vinger.current && (el.selectionStart !== el.value.length || el.selectionEnd !== el.value.length))
      el.setSelectionRange(el.value.length, el.value.length);
  };
  const stap = (n?: number) => (haptiek('tik'), onWaarde(n));
  return (
    <div class="wens-veld" role="group" aria-label={label}>
      <span class="wens-veld-label" aria-hidden="true">
        {label}
      </span>
      <button
        type="button"
        class="stapper-knop"
        disabled={minder !== undefined && minder < 0}
        onClick={() => stap(minder)}
        aria-label={minder === undefined ? `${label}: leegmaken` : `${label}: minder`}
      >
        <I als={Minus} maat={26} />
      </button>
      <span key={waarde === undefined ? 'leeg' : 'vol'} class="wens-getal">
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autocomplete="off"
          aria-label={`${label}, aantal doosjes`}
          placeholder="–"
          value={waarde ?? ''}
          onPointerDown={(e) => void (vinger.current = e.pointerType !== 'mouse')}
          onFocus={(e) => naarEinde(e.currentTarget)}
          onClick={(e) => naarEinde(e.currentTarget)}
          onSelect={(e) => naarEinde(e.currentTarget)}
          onContextMenu={(e) => vinger.current && e.preventDefault()}
          onInput={(e) => {
            const t = e.currentTarget.value.replace(/\D/g, '').slice(0, String(MAX_AANTAL).length);
            e.currentTarget.value = t;
            onWaarde(t === '' ? undefined : Number(t));
          }}
        />
      </span>
      <button type="button" class="stapper-knop" disabled={meer > MAX_AANTAL} onClick={() => stap(meer)} aria-label={`${label}: meer`}>
        <I als={Plus} maat={26} />
      </button>
    </div>
  );
}
