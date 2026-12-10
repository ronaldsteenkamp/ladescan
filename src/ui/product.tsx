import { useState } from 'preact/hooks';
import { normRvg, normZi } from '../lib/csv';
import { verwijderDoos } from '../lib/counting';
import { formatExpiry } from '../lib/gs1';
import { bewaarProductEdit, type ProductInfo } from '../lib/products';
import type { Doos } from '../lib/types';
import { Sheet, STATUSTEKST, TweeTikKnop, useVerval, VervalLabel } from './common';

/** Formulier om een onbekend product aan te vullen of verpakkingsgrootte te corrigeren. */
export function ProductFormulier(props: { product: ProductInfo; rvgSuggestie?: string; onKlaar: () => void }) {
  const p = props.product;
  const [naam, setNaam] = useState(p.onbekend ? '' : p.naam);
  const [zi, setZi] = useState(p.zi ?? '');
  const [rvg, setRvg] = useState(p.rvg ?? props.rvgSuggestie ?? '');
  const [vp, setVp] = useState(p.verpakking ? String(p.verpakking) : '');

  async function bewaar(e: Event) {
    e.preventDefault();
    await bewaarProductEdit(p.gtin, {
      naam: naam.trim() || undefined,
      zi: normZi(zi),
      rvg: normRvg(rvg),
      verpakking: Number(vp) > 0 ? Math.round(Number(vp)) : undefined,
    });
    props.onKlaar();
  }

  return (
    <Sheet titel={p.onbekend ? 'Onbekend product' : 'Product aanpassen'} onSluit={props.onKlaar}>
      <form class="formulier" onSubmit={bewaar}>
        <p class="muted">GTIN {p.gtin}. Deze gegevens worden onthouden voor volgende scans.</p>
        <label>Naam<input value={naam} onInput={(e) => setNaam(e.currentTarget.value)} placeholder="bijv. Ferrofumaraat Auro 200 mg" required /></label>
        <label>ZI-nummer<input value={zi} inputMode="numeric" onInput={(e) => setZi(e.currentTarget.value)} placeholder="8 cijfers" /></label>
        <label>RVG/EU-nummer<input value={rvg} onInput={(e) => setRvg(e.currentTarget.value)} />
          {props.rvgSuggestie && <small>Suggestie van de foto: {props.rvgSuggestie}</small>}
        </label>
        <label>Verpakkingsgrootte (stuks)<input value={vp} inputMode="numeric" onInput={(e) => setVp(e.currentTarget.value)} /></label>
        <button class="knop-groot" type="submit">Opslaan</button>
      </form>
    </Sheet>
  );
}

/** Eén regel in een lijst met doosjes. */
export function DoosRegel(props: { doos: Doos; product?: ProductInfo; vakNaam?: string; onProduct?: () => void }) {
  const { doos: d, product: p } = props;
  const verval = useVerval();
  const vs = verval(d.expiry);
  return (
    <li class={`doos-regel status-${d.status}`}>
      <div class="doos-hoofd">
        <button class={`doos-naam ${p?.onbekend ? 'onbekend' : ''}`} onClick={props.onProduct}>
          {d.soort === 'zonder_code' ? '⟲ ' : ''}{p?.naam ?? (d.gelezen?.naam || 'Onbekend product')}
        </button>
        <VervalLabel expiry={d.expiry} status={vs} />
      </div>
      <div class="doos-details">
        <span>ZI {p?.zi ?? '—'}</span>
        <span>RVG {p?.rvg ?? '—'}</span>
        {d.lot && <span>Lot {d.lot}</span>}
        {d.soort === 'ean' && <span>zonder SN</span>}
        <span class={`status-tekst s-${d.status}`}>{STATUSTEKST[d.status]}</span>
        {props.vakNaam && <span>{props.vakNaam}</span>}
      </div>
      <div class="doos-acties">
        <small class="muted">{d.serial ? `SN ${d.serial}` : ''} {d.expiry ? `· exp ${formatExpiry(d.expiry, true)}` : ''}</small>
        <TweeTikKnop label="Verwijderen" bevestig="Zeker?" onBevestig={() => verwijderDoos(d.id)} />
      </div>
    </li>
  );
}
