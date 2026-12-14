/** Losse onderdelen van het scanscherm: meldingen, vragen, labelmodus en het paneel "Laatst gescand". */
import { Ban, ChevronUp, Clock, Info, RotateCcw } from 'lucide-preact';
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

export function ScanMeldingen(props: {
  banners: Banner[];
  onBanner: (id: number) => void;
  zonderCodeOpen: number;
  omdraaien: boolean;
  heeftFoto: boolean;
  onOmdraaien: () => void;
  melding?: string;
  onMelding: () => void;
}) {
  const n = props.zonderCodeOpen;
  return (
    <div class="meldingen" aria-live="assertive">
      {props.banners.map((b) => (
        <button
          key={b.id}
          class={`balk balk-${b.soort}`}
          onClick={() => props.onBanner(b.id)}
          title={`Lot ${b.lot ?? '—'} · ${formatExpiry(b.expiry, true)}`}
        >
          <I als={b.soort === 'verlopen' ? Ban : Clock} maat={18} />
          <strong>
            {b.soort === 'verlopen' ? 'Verlopen' : 'Bijna verlopen'} <span class="mono">{formatExpiry(b.expiry)}</span>
          </strong>
          <span class="balk-naam">{b.naam}</span>
        </button>
      ))}
      {props.omdraaien && n > 0 && (
        <button class="balk balk-zonder_code" onClick={props.onOmdraaien}>
          <I als={RotateCcw} maat={18} />
          <strong>Omdraaien</strong>
          <span class="balk-naam">
            {n} {n === 1 ? 'doosje' : 'doosjes'} zonder leesbare code{props.heeftFoto ? ' · foto' : ''}
          </span>
        </button>
      )}
      {props.melding && (
        <button class="balk balk-info" onClick={props.onMelding} aria-label={`${props.melding}. Sluiten`}>
          <I als={Info} maat={18} />
          <span class="balk-naam balk-vrij">{props.melding}</span>
        </button>
      )}
    </div>
  );
}

export function LabelModus(props: { bezig: boolean; onVastleggen: () => void; onAnnuleer: () => void }) {
  return (
    <div class="label-modus">
      <div class="label-kader" aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </div>
      <p>Richt op de letters op de voorkant van de lade, of op het vaklabel</p>
      <div class="knoppen">
        <button class="knop" onClick={props.onVastleggen} disabled={props.bezig}>
          {props.bezig ? 'Label lezen…' : 'Label vastleggen'}
        </button>
        <button class="knop-tweede" onClick={props.onAnnuleer}>
          Annuleren
        </button>
      </div>
    </div>
  );
}

export function EanVraagKaart(props: { vraag: EanVraag; onAntwoord: (ja: boolean) => void }) {
  return (
    <div class="ean-vraag" role="dialog" aria-label="Doosje zonder serienummer">
      <div class="ean-tekst">
        <span class="ean-titel">Zonder serienummer. Tellen?</span>
        <strong>{props.vraag.product.naam}</strong>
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

export function ScanPaneel(props: {
  open: boolean;
  onWissel: () => void;
  dozen: Doos[];
  producten: Map<string, ProductInfo>;
  onProduct: (p: ProductInfo) => void;
}) {
  const zonderSn = props.dozen.filter((d) => d.soort === 'ean').length;
  return (
    <section class={`paneel ${props.open ? 'open' : ''}`} aria-label="Laatst gescand">
      <button class="paneel-greep" onClick={props.onWissel} aria-expanded={props.open}>
        <span class="paneel-titel">Laatst gescand</span>
        <span class="mono paneel-n">
          {props.dozen.length}
          {zonderSn > 0 ? ` · ${zonderSn} zonder SN` : ''}
        </span>
        <I als={ChevronUp} maat={18} class={props.open ? 'draai' : ''} />
      </button>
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
