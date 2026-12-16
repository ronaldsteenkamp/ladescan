import { useState } from 'preact/hooks';
import { Trash2 } from 'lucide-preact';
import { normRvg, normZi } from '../lib/csv';
import { verwijderDoos } from '../lib/counting';
import { bewaarProductEdit, type ProductInfo } from '../lib/products';
import type { Doos, Eenheid } from '../lib/types';
import { Sheet, TweeTikKnop, useQuery, useVerval } from './common';
import { I, StatusLabel, Verval } from './ds';
import { moetOmdraaien } from '../lib/vakanalyse';
import { assortimentAantal, zoekAssortiment } from '../lib/assortiment';
import type { AssortimentArtikel } from '../lib/types';

/** Formulier om een onbekend product aan te vullen of verpakkingsgrootte te corrigeren. */
export function ProductFormulier(props: { product: ProductInfo; rvgSuggestie?: string; onKlaar: () => void }) {
  const p = props.product;
  const [naam, setNaam] = useState(p.onbekend ? '' : p.naam);
  const [zi, setZi] = useState(p.zi ?? '');
  const [rvg, setRvg] = useState(p.rvg ?? props.rvgSuggestie ?? '');
  const [vp, setVp] = useState(p.verpakking ? String(p.verpakking) : '');
  const [eenheid, setEenheid] = useState<Eenheid>(p.eenheid ?? 'stuks');
  const [gekozen, setGekozen] = useState<AssortimentArtikel>();

  function neemOver(a: AssortimentArtikel) {
    setGekozen(a);
    setNaam(a.naam);
    setZi(a.zi);
    if (a.rvg) setRvg(a.rvg.split(/\/\/|=|\s/)[0]);
    if (a.verpakking) setVp(String(a.verpakking));
    if (a.eenheid) setEenheid(a.eenheid);
  }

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
        <AssortimentZoeker start={props.rvgSuggestie ?? ''} gekozen={gekozen} onKies={neemOver} />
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

/**
 * Zoeken in het Pharmacom-assortiment (als dat is ingelezen): een treffer vult naam, ZI, RVG,
 * verpakkingsgrootte en eenheid in. Zo ontstaat de koppeling GTIN → ZI zonder taxe met GTIN.
 */
function AssortimentZoeker(props: { start: string; gekozen?: AssortimentArtikel; onKies: (a: AssortimentArtikel) => void }) {
  const aantal = useQuery(assortimentAantal, [], 0);
  const [vraag, setVraag] = useState(props.start);
  const treffers = useQuery(() => zoekAssortiment(vraag, 8), [vraag], [] as AssortimentArtikel[]);
  if (!aantal) return null;
  return (
    <div class="assortiment-zoeker">
      <label class="veld">
        Zoek in het assortiment
        <input
          type="search"
          value={vraag}
          onInput={(e) => setVraag(e.currentTarget.value)}
          placeholder="Naam, ZI, HPK of RVG, bijv. furos 40"
          autocomplete="off"
        />
      </label>
      {vraag.trim().length >= 2 && (
        <ul class="assortiment-treffers" aria-label="Gevonden in het assortiment">
          {treffers.map((a) => (
            <li key={a.zi}>
              <button
                type="button"
                class={props.gekozen?.zi === a.zi ? 'gekozen' : ''}
                aria-pressed={props.gekozen?.zi === a.zi}
                onClick={() => props.onKies(a)}
              >
                <span class="treffer-naam">{a.naam}</span>
                <span class="mono treffer-codes">
                  ZI {a.zi}
                  {a.verpakking ? ` · ${a.verpakking} ${a.eenheid && a.eenheid !== 'stuks' ? a.eenheid : 'st'}` : ''}
                  {a.rvg ? ` · RVG ${a.rvg}` : ''}
                  {a.vervallen ? ` · vervallen ${a.vervallen}` : ''}
                </span>
              </button>
            </li>
          ))}
          {treffers.length === 0 && <li class="hint">Niets gevonden.</li>}
        </ul>
      )}
    </div>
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
