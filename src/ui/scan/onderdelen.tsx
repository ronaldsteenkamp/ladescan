/** Losse onderdelen van het scanscherm: waarschuwingskaarten, vragen, labelmodus en de strip "Laatst gescand". */
import { Ban, Check, ChevronUp, Clock, Info, RotateCcw, Undo2, X } from 'lucide-preact';
import { vervalStatus } from '../../lib/expiry';
import type { TermijnEenheid } from '../../lib/settings';
import { formatExpiry, type Gs1Data } from '../../lib/gs1';
import type { ProductInfo } from '../../lib/products';
import type { Doos, Vak } from '../../lib/types';
import { Sheet } from '../common';
import { I } from '../ds';
import { DoosRegel } from '../product';

export interface Banner {
  id: number;
  soort: 'verlopen' | 'binnenkort';
  naam: string;
  lot?: string;
  expiry?: string;
  /** het gescande doosje, zodat "Ongedaan" ook de waarschuwing weghaalt */
  doosId?: string;
}
export interface EanVraag {
  data: Gs1Data;
  product: ProductInfo;
}
export interface AnderVak {
  doos: Doos;
  vak?: Vak;
  product: ProductInfo;
}

/** Waarschuwing voor de vervaldatum als kaart van onderen: product, vervaldatum groot en het lot. */
export function ThtKaart(props: { banner: Banner; meer: number; termijnTekst: string; onVolgende: () => void }) {
  const b = props.banner;
  return (
    <div class={`scan-kaart kaart-${b.soort}`} key={b.id} role="alert">
      <p class="kaart-kop">
        <I als={b.soort === 'verlopen' ? Ban : Clock} />
        {b.soort === 'verlopen' ? 'Vervallen' : `Vervalt binnen ${props.termijnTekst}`}
        {props.meer > 0 && <span class="kaart-meer mono">+{props.meer}</span>}
      </p>
      <p class="kaart-naam">{b.naam}</p>
      <div class="kaart-feiten">
        <span>
          <span class="kaart-lbl">Vervaldatum</span>
          <span class="kaart-groot mono">{formatExpiry(b.expiry)}</span>
        </span>
        {b.lot && (
          <span>
            <span class="kaart-lbl">Lot</span>
            <span class="mono">{b.lot}</span>
          </span>
        )}
      </div>
      {b.soort === 'binnenkort' && <span class="kaart-tijd" aria-hidden />}
      <button class="knop-tweede" onClick={props.onVolgende}>
        {props.meer > 0 ? 'Volgende' : 'Doorgaan'}
      </button>
    </div>
  );
}

/** Instructie bij doosjes zonder leesbare code. */
export function OmdraaiKaart(props: { namen: string[]; heeftFoto: boolean; onFoto: () => void; onLater: () => void }) {
  const n = props.namen.length;
  return (
    <div class="scan-kaart kaart-omdraaien" role="status">
      <div class="kaart-draai">
        <span class="draai-icoon">
          <I als={RotateCcw} maat={32} />
        </span>
        <div>
          <p class="kaart-kop">Draai het doosje om</p>
          <p class="kaart-sub">
            {props.namen[0]}
            {n > 1 ? ` + ${n - 1} ${n === 2 ? 'ander' : 'andere'}` : ''} · code niet leesbaar
          </p>
        </div>
      </div>
      <div class="knoppen">
        {props.heeftFoto && (
          <button class="knop-tweede" onClick={props.onFoto}>
            Foto bekijken
          </button>
        )}
        <button class="knop-tweede" onClick={props.onLater}>
          Later
        </button>
      </div>
    </div>
  );
}

/** Melding van de vakfoto of het vaklabel; tik om te sluiten. */
export function ScanInfo(props: { melding: string; onSluit: () => void }) {
  return (
    <button class="scan-info" onClick={props.onSluit} aria-label={`${props.melding}. Sluiten`}>
      <I als={Info} maat={18} />
      <span>{props.melding}</span>
      <I als={X} maat={18} class="scan-info-x" />
    </button>
  );
}

export function LabelModus(props: {
  bezig: boolean;
  /** camera en scanner zijn er; eerder zou een tik niets doen */
  klaar: boolean;
  onVastleggen: () => void;
  onZelfKiezen: () => void;
  onAnnuleer: () => void;
}) {
  return (
    <div class="label-modus">
      <div class="label-kader" aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </div>
      <p>
        <strong>Fotografeer de voorkant van de lade.</strong> De letters worden de naam van de lade. Daarna maak je van elk vak één foto.
      </p>
      <div class="knoppen">
        <button class="knop" onClick={props.onVastleggen} disabled={props.bezig || !props.klaar}>
          {props.bezig ? 'Label lezen…' : 'Voorkant fotograferen'}
        </button>
        <button class="knop-tweede" onClick={props.onZelfKiezen} disabled={props.bezig}>
          Zelf kiezen
        </button>
        <button class="knop-tweede" onClick={props.onAnnuleer} disabled={props.bezig}>
          Annuleren
        </button>
      </div>
    </div>
  );
}

/**
 * "Lade klaar" terwijl de analyse uit staat (geen toegangstoken): zonder AI worden alleen leesbare codes geteld,
 * dus doosjes op hun kant en aangebroken doosjes niet. Eerst instellen; de vakfoto's blijven bewaard.
 */
export function AiUitVraag(props: { fotos: number; onInstellen: () => void; onZonder: () => void; onAnnuleer: () => void }) {
  return (
    <div class="label-modus" role="dialog" aria-label="Analyse staat uit">
      <p>
        <strong>De analyse staat nog uit.</strong> Zonder analyse telt de app alleen doosjes met een leesbare code: doosjes op hun kant en
        aangebroken doosjes worden niet herkend. Vul bij Instellingen eenmalig het toegangstoken in; je{' '}
        {props.fotos === 1 ? 'vakfoto blijft' : `${props.fotos} vakfoto’s blijven`} bewaard.
      </p>
      <div class="knoppen">
        <button class="knop" onClick={props.onInstellen}>
          Toegangstoken invullen
        </button>
        <button class="knop-tweede" onClick={props.onZonder}>
          Zonder analyse verder
        </button>
        <button class="knop-tweede" onClick={props.onAnnuleer}>
          Annuleren
        </button>
      </div>
    </div>
  );
}

/** De analyse van een net gemaakte vakfoto zag een elastiekje: meteen het losse aantal tellen of later. */
export function ElastiekKaart(props: { vakNaam: string; namen: string[]; onTellen: () => void; onLater: () => void }) {
  const kort = props.vakNaam.replace(/^Lade\s+.+?\s+[–-]\s+/i, '').replace(/^vak/, 'Vak');
  const n = props.namen.length;
  return (
    <div class="scan-kaart kaart-omdraaien kaart-elastiek" role="dialog" aria-label="Aangebroken doosje">
      <p class="kaart-kop">
        {kort}: {n === 1 ? 'aangebroken doosje' : `${n} aangebroken doosjes`}
      </p>
      <p class="kaart-sub">
        {props.namen.slice(0, 3).join(' · ')}
        {n > 3 ? ` · +${n - 3}` : ''} · elastiekje gezien. Haal de strips eruit en tel het losse aantal.
      </p>
      <div class="knoppen">
        <button class="knop-tweede" onClick={props.onLater}>
          Later
        </button>
        <button class="knop" onClick={props.onTellen}>
          Nu tellen
        </button>
      </div>
    </div>
  );
}

/** Eén vak in de lade-analyse na "Lade klaar". */
export interface LadeRegel {
  vakId: string;
  naam: string;
  /** de vakfoto, tot de analyse gelukt is (dan kan "Opnieuw proberen") */
  blob?: Blob;
  stand: 'wacht' | 'bezig' | 'klaar' | 'fout';
  aantal?: number;
  /** doosjes met een DataMatrix-code waarvan de THT verlopen is of binnen de termijn valt */
  verlopen?: number;
  binnenkort?: number;
  melding?: string;
}

/** Na "Lade klaar": alle vakfoto's van de lade worden na elkaar geanalyseerd; daarna de uitkomst per vak. */
export function LadeAnalyse(props: {
  regels: LadeRegel[];
  /** aangebroken doosjes in deze lade die nog geteld moeten worden */
  teTellen: number;
  onTellen: () => void;
  onOpnieuw: () => void;
  onVolgendeLade: () => void;
  onSluit: () => void;
}) {
  const { regels } = props;
  const klaar = regels.every((r) => r.stand === 'klaar' || r.stand === 'fout');
  const gedaan = regels.filter((r) => r.stand === 'klaar' || r.stand === 'fout').length;
  const fouten = regels.filter((r) => r.stand === 'fout').length;
  const kort = (naam: string) => naam.replace(/^Lade\s+.+?\s+[–-]\s+/i, '').replace(/^vak/, 'Vak');
  const lade = regels[0]?.naam.match(/^Lade\s+(.+?)\s+[–-]\s+vak/i)?.[1];
  return (
    <div class="label-modus lade-analyse" role="dialog" aria-label="Lade analyseren">
      <p>
        <strong>{klaar ? `Lade ${lade ?? ''} geanalyseerd` : `Lade ${lade ?? ''} analyseren… ${gedaan + 1} van ${regels.length}`}</strong>
      </p>
      <ul class="lade-regels" aria-live="polite">
        {regels.map((r) => (
          <li key={r.vakId} class={`lade-regel lade-regel-${r.stand}`}>
            <span class="lade-regel-naam">{kort(r.naam)}</span>
            <span class="lade-regel-stand">
              {r.stand === 'wacht'
                ? 'wacht'
                : r.stand === 'bezig'
                  ? 'bezig…'
                  : r.stand === 'fout'
                    ? 'mislukt'
                    : `${r.aantal ?? 0} ${r.aantal === 1 ? 'doosje' : 'doosjes'}`}
            </span>
            {!!(r.verlopen || r.binnenkort) && (
              <span class={`lade-regel-tht ${r.verlopen ? 'lade-regel-verlopen' : ''}`}>
                {[r.verlopen && `${r.verlopen} vervallen`, r.binnenkort && `${r.binnenkort} vervalt binnenkort`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
            {r.melding && <span class="lade-regel-melding">{r.melding}</span>}
          </li>
        ))}
      </ul>
      {klaar && props.teTellen > 0 && (
        <p class="lade-te-tellen">
          {props.teTellen} aangebroken {props.teTellen === 1 ? 'doosje' : 'doosjes'} nog tellen
        </p>
      )}
      {klaar && (
        <div class="knoppen">
          {props.teTellen > 0 && (
            <button class="knop" onClick={props.onTellen}>
              Nu tellen
            </button>
          )}
          <button class={props.teTellen > 0 ? 'knop-tweede' : 'knop'} onClick={props.onVolgendeLade}>
            Volgende lade
          </button>
          {fouten > 0 && (
            <button class="knop-tweede" onClick={props.onOpnieuw}>
              Opnieuw proberen
            </button>
          )}
          <button class="knop-tweede" onClick={props.onSluit}>
            Sluiten
          </button>
        </div>
      )}
    </div>
  );
}

export function EanVraagKaart(props: { vraag: EanVraag; onAntwoord: (ja: boolean) => void }) {
  return (
    <div class="ean-vraag" role="dialog" aria-label="Doosje zonder serienummer">
      <div class="ean-tekst">
        <span class="ean-titel">Zonder serienummer. Tellen?</span>
        <strong class="naam-2">{props.vraag.product.naam}</strong>
        <span class="ean-uitleg">Breng elk doosje apart in beeld en bevestig.</span>
      </div>
      <div class="knoppen">
        <button class="knop-tweede" onClick={() => props.onAntwoord(false)}>
          Niet tellen
        </button>
        <button class="knop" onClick={() => props.onAntwoord(true)}>
          <span class="mono">+1</span>
        </button>
      </div>
    </div>
  );
}

/** Onderin: de laatste scan met status, het aantal en 8 s lang "Ongedaan"; tik voor de hele lijst. */
export function ScanPaneel(props: {
  open: boolean;
  onWissel: () => void;
  dozen: Doos[];
  producten: Map<string, ProductInfo>;
  onProduct: (p: ProductInfo) => void;
  termijn: { waarde: number; eenheid: TermijnEenheid };
  ongedaan: boolean;
  onOngedaan: () => void;
}) {
  const zonderSn = props.dozen.filter((d) => d.soort === 'ean').length;
  const laatste = props.dozen[0];
  const naam = laatste ? (laatste.gtin && props.producten.get(laatste.gtin)?.naam) || laatste.gelezen?.naam || 'Onbekend product' : '';
  const vs = laatste ? vervalStatus(laatste.expiry, props.termijn) : 'onbekend';
  const stip = vs === 'verlopen' || vs === 'binnenkort' ? vs : 'ok';
  return (
    <section class={`paneel ${props.open ? 'open' : ''}`} aria-label="Laatst gescand">
      {props.open && (
        <div class="paneel-inhoud">
          {props.dozen.length === 0 ? (
            <p class="hint">Richt de camera op de codes in het vak. Meerdere codes tegelijk mag.</p>
          ) : (
            <ul class="doos-lijst">
              {props.dozen.slice(0, 12).map((d) => {
                const p = d.gtin ? props.producten.get(d.gtin) : undefined;
                return <DoosRegel key={d.id} doos={d} product={p} onProduct={() => p && props.onProduct(p)} />;
              })}
            </ul>
          )}
        </div>
      )}
      <div class="strip">
        <button class="strip-knop" onClick={props.onWissel} aria-expanded={props.open}>
          <span class="sr-only">Laatst gescand: </span>
          {laatste ? (
            <>
              <span class={`strip-stip strip-${stip}`}>
                <I als={stip === 'verlopen' ? Ban : stip === 'binnenkort' ? Clock : Check} maat={14} />
              </span>
              <span class="strip-naam">{naam}</span>
              {laatste.expiry && <span class="mono strip-tht">{formatExpiry(laatste.expiry)}</span>}
            </>
          ) : (
            <span class="strip-naam strip-leeg">Nog niets gescand in dit vak</span>
          )}
          <span class="mono strip-n">
            {props.dozen.length}
            {zonderSn > 0 ? ` · ${zonderSn} z. SN` : ''}
          </span>
          <I als={ChevronUp} maat={18} class={props.open ? 'draai' : ''} />
        </button>
        {props.ongedaan && (
          <button class="knop-ongedaan" onClick={props.onOngedaan}>
            <I als={Undo2} maat={18} />
            Ongedaan
          </button>
        )}
      </div>
    </section>
  );
}

export function AnderVakSheet(props: { vraag: AnderVak; hierNaam?: string; onKies: (verplaatsen: boolean) => void }) {
  const a = props.vraag;
  return (
    <Sheet titel="Al gescand in ander vak" onSluit={() => props.onKies(false)}>
      <p class="sheet-tekst">
        <strong>{a.product.naam}</strong>
        <br />
        <span class="mono">SN {a.doos.serial}</span> staat al in <strong>{a.vak?.naam ?? 'een ander vak'}</strong>.
      </p>
      <div class="knoppen">
        <button class="knop-tweede" onClick={() => props.onKies(false)}>
          Negeren
        </button>
        <button class="knop" onClick={() => props.onKies(true)}>
          Naar {props.hierNaam ?? 'dit vak'}
        </button>
      </div>
    </Sheet>
  );
}
