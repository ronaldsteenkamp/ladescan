import { useState } from 'preact/hooks';
import { Trash2 } from 'lucide-preact';
import { normRvg, normZi } from '../lib/csv';
import { verwijderDoos } from '../lib/counting';
import { bewaarProductEdit, type ProductInfo } from '../lib/products';
import type { Doos, Eenheid } from '../lib/types';
import { Sheet, TweeTikKnop, useVerval } from './common';
import { I, StatusLabel, Verval } from './ds';
import { moetOmdraaien } from '../lib/vakanalyse';

/** Formulier om een onbekend product aan te vullen of verpakkingsgrootte te corrigeren. */
export function ProductFormulier(props: { product: ProductInfo; rvgSuggestie?: string; onKlaar: () => void }) {
  const p = props.product;
  const [naam, setNaam] = useState(p.onbekend ? '' : p.naam);
  const [zi, setZi] = useState(p.zi ?? '');
  const [rvg, setRvg] = useState(p.rvg ?? props.rvgSuggestie ?? '');
  const [vp, setVp] = useState(p.verpakking ? String(p.verpakking) : '');
  const [eenheid, setEenheid] = useState<Eenheid>(p.eenheid ?? 'stuks');

  async function bewaar(e: Event) {
    e.preventDefault();
    await bewaarProductEdit(p.gtin, {
      naam: naam.trim() || undefined,
      zi: normZi(zi),
      rvg: normRvg(rvg),
      verpakking: Number(vp) > 0 ? Math.round(Number(vp)) : undefined,
      eenheid: eenheid === 'stuks' && !p.eenheid ? undefined : eenheid,
    });
    props.onKlaar();
  }

  return (
    <Sheet
      titel={p.onbekend ? 'Onbekend product' : 'Product aanpassen'}
      sub={<span class="mono">GTIN {p.gtin}</span>}
      onSluit={props.onKlaar}
    >
      <form class="formulier" onSubmit={bewaar}>
        <label class="veld">
          Naam
          <input value={naam} onInput={(e) => setNaam(e.currentTarget.value)} placeholder="bijv. Ferrofumaraat Auro 200 mg" required />
        </label>
        <div class="veld-paar">
          <label class="veld">
            ZI-nummer
            <input class="mono" value={zi} inputMode="numeric" onInput={(e) => setZi(e.currentTarget.value)} placeholder="8 cijfers" />
          </label>
          <label class="veld">
            RVG/EU-nummer
            <input class="mono" value={rvg} onInput={(e) => setRvg(e.currentTarget.value)} />
          </label>
        </div>
        {props.rvgSuggestie && (
          <p class="hint">
            Van de foto gelezen: <span class="mono">{props.rvgSuggestie}</span>
          </p>
        )}
        <div class="veld-paar">
          <label class="veld">
            Verpakkingsgrootte
            <input class="mono" value={vp} inputMode="numeric" onInput={(e) => setVp(e.currentTarget.value)} />
          </label>
          <label class="veld">
            Eenheid
            <select value={eenheid} onChange={(e) => setEenheid(e.currentTarget.value as Eenheid)}>
              <option value="stuks">stuks</option>
              <option value="ml">ml</option>
              <option value="g">g</option>
            </select>
          </label>
        </div>
        <p class="hint">Wordt onthouden voor volgende scans.</p>
        <button class="knop" type="submit">
          Product opslaan
        </button>
      </form>
    </Sheet>
  );
}

/** Status van één doosje als tekst of label. */
export function DoosStatusTekst({ d }: { d: Doos }) {
  if (moetOmdraaien(d)) return <StatusLabel s="zonder_code" />;
  if (d.status === 'twijfel') return <StatusLabel s="twijfel">twijfel</StatusLabel>;
  if (d.status === 'aangebroken') {
    const n = d.telStatus === 'geteld' || d.telStatus === 'twijfel' ? d.aantal : undefined;
    return (
      <StatusLabel s="aangebroken">
        {n !== undefined ? (
          <>
            aangebr. <span class="mono">{n}</span>
          </>
        ) : (
          'aangebroken'
        )}
      </StatusLabel>
    );
  }
  if (d.status === 'vol') return <span class="doos-st">vol</span>;
  return <span class="doos-st doos-st-open">niet beoordeeld</span>;
}

function naamVan(d: Doos, p?: ProductInfo): string {
  return p?.naam ?? (d.gelezen?.naam || 'Onbekend product');
}

/**
 * Eén doosje.
 * - standaard (scannen, per vak): naam, codes en vervaldatum
 * - `kolom` (uitgeklapt onder een product): lot, vervaldatum, vak en status in uitgelijnde kolommen
 */
export function DoosRegel(props: { doos: Doos; product?: ProductInfo; vakNaam?: string; onProduct?: () => void; kolom?: boolean }) {
  const { doos: d, product: p } = props;
  const verval = useVerval();
  const vs = verval(d.expiry);
  const wis = (
    <TweeTikKnop
      class="knop-icoon doos-wis"
      aria="Doosje verwijderen"
      label={<I als={Trash2} maat={18} />}
      bevestig="Wissen"
      onBevestig={() => verwijderDoos(d.id)}
    />
  );

  if (props.kolom) {
    return (
      <li class="doos doos-kolom">
        <span class="mono doos-lot" title="Lot">
          {d.lot ?? '—'}
        </span>
        <Verval expiry={d.expiry} status={vs} />
        <span class="doos-status">
          <DoosStatusTekst d={d} />
        </span>
        {wis}
        <span class="doos-sn">
          <span class="mono">
            {d.serial
              ? `SN ${d.serial}`
              : d.soort === 'ean'
                ? 'zonder serienummer'
                : d.soort === 'zonder_code'
                  ? d.herkendAanOpdruk
                    ? 'herkend aan opdruk'
                    : 'geen code gelezen'
                  : ''}
          </span>
          {props.vakNaam ? ` · ${props.vakNaam}` : ''}
        </span>
      </li>
    );
  }

  const naam = naamVan(d, p);
  const codes = [d.lot ? `lot ${d.lot}` : undefined, d.serial ? `SN ${d.serial}` : d.soort === 'ean' ? 'zonder SN' : undefined]
    .filter(Boolean)
    .join(' · ');
  return (
    <li class="doos doos-los">
      <div class="doos-hoofd">
        {props.onProduct ? (
          <button type="button" class={`doos-naam ${p?.onbekend ? 'onbekend' : ''}`} onClick={props.onProduct}>
            <span class="naam-2">{naam}</span>
          </button>
        ) : (
          <span class="doos-naam">
            <span class="naam-2">{naam}</span>
          </span>
        )}
        <Verval expiry={d.expiry} status={vs} />
      </div>
      <div class="doos-onder">
        <span class="mono doos-codes">
          {codes || (d.soort === 'zonder_code' ? (d.herkendAanOpdruk ? 'herkend aan opdruk' : 'geen code gelezen') : '—')}
          {props.vakNaam ? ` · ${props.vakNaam}` : ''}
        </span>
        {(moetOmdraaien(d) || d.status === 'aangebroken' || d.status === 'twijfel') && <DoosStatusTekst d={d} />}
      </div>
      {wis}
    </li>
  );
}
