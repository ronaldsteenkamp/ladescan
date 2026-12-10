import { useState } from 'preact/hooks';
import { zetVerwerkt } from '../lib/counting';
import { bestandsnaam, csvBestand, deel, download, kanDelen, kopieer } from '../lib/delen';
import { formatExpiry } from '../lib/gs1';
import { doosjesCsv, maakOverzicht, openTekst, overzichtCsv, verwerktStand, type ProductRegel } from '../lib/overzicht';
import type { ProductInfo } from '../lib/products';
import { useInstellingen } from '../lib/settings';
import type { Doos, Telling, Vak } from '../lib/types';
import { useVerval } from './common';
import { DoosRegel } from './product';

type Filter = 'te_doen' | 'open' | 'alles';

/** Overzicht per ZI-nummer: kopiëren naar Pharmacom, afvinken als verwerkt, exporteren. */
export function Overzicht(props: { telling: Telling; dozen: Doos[]; vakken: Vak[]; producten: Map<string, ProductInfo>; onProduct: (p: ProductInfo) => void }) {
  const inst = useInstellingen();
  const verval = useVerval();
  const [filter, setFilter] = useState<Filter>('te_doen');
  const [zoek, setZoek] = useState('');
  const [open, setOpen] = useState<string>();
  const [melding, setMelding] = useState<string>();
  const regels = maakOverzicht(props.dozen, props.producten, props.vakken, props.telling.verwerkt);

  const teDoen = regels.filter((r) => !r.verwerkt || r.gewijzigd);
  const metOpen = regels.filter((r) => r.aantalOpen > 0);
  const z = zoek.trim().toLowerCase();
  const zichtbaar = (filter === 'te_doen' ? teDoen : filter === 'open' ? metOpen : regels)
    .filter((r) => !z || r.naam.toLowerCase().includes(z) || r.zi?.includes(z) || r.rvg?.toLowerCase().includes(z));

  function meld(t: string) {
    setMelding(t);
    setTimeout(() => setMelding((m) => (m === t ? undefined : m)), 2500);
  }
  async function kopieerTekst(t: string, wat: string) {
    meld((await kopieer(t)) ? `${wat} gekopieerd` : 'Kopiëren lukt niet in deze browser');
  }
  async function exporteer(soort: 'overzicht' | 'doosjes', hoe: 'download' | 'delen') {
    const s = inst.exportScheiding;
    const inhoud = soort === 'overzicht' ? overzichtCsv(regels, inst.exportKolommen, s) : doosjesCsv(props.dozen, props.producten, props.vakken, s);
    const f = csvBestand(inhoud, bestandsnaam(props.telling.naam, soort));
    if (hoe === 'delen' && kanDelen(f)) await deel(f, props.telling.naam);
    else download(f);
  }
  async function kopieerTabel() {
    await kopieerTekst(overzichtCsv(regels, inst.exportKolommen, '\t'), 'Overzicht (voor Excel)');
  }

  const voorbeeld = csvBestand('', 'x.csv');
  return (
    <div class="overzicht">
      <p class="muted">
        {regels.length} producten · {teDoen.length} nog te verwerken
        {metOpen.length > 0 && ` · ${metOpen.length} met open punten`}
      </p>
      <div class="filters" role="tablist">
        {([['te_doen', `Te verwerken (${teDoen.length})`], ['open', `Open punten (${metOpen.length})`], ['alles', `Alles (${regels.length})`]] as [Filter, string][]).map(([id, t]) => (
          <button key={id} role="tab" aria-selected={filter === id} class={filter === id ? 'actief' : ''} onClick={() => setFilter(id)}>{t}</button>
        ))}
      </div>
      <input class="zoek" type="search" placeholder="Zoek op naam, ZI of RVG" value={zoek} onInput={(e) => setZoek(e.currentTarget.value)} />

      <ul class="regel-lijst">
        {zichtbaar.map((r) => (
          <Regel key={r.sleutel} r={r} open={open === r.sleutel} verval={verval}
            onOpen={() => setOpen(open === r.sleutel ? undefined : r.sleutel)}
            onKopieer={kopieerTekst}
            onVinkje={(aan) => void zetVerwerkt(props.telling.id, r.sleutel, aan ? verwerktStand(r) : undefined)}
            onProduct={props.onProduct} producten={props.producten} vakken={props.vakken} />
        ))}
      </ul>
      {zichtbaar.length === 0 && (
        <p class="muted">{filter === 'te_doen' && regels.length ? '✓ Alles is verwerkt.' : 'Geen producten.'}</p>
      )}

      <h2>Exporteren</h2>
      <p class="muted klein">Scheidingsteken en kolommen stel je in bij Instellingen → Export.</p>
      <div class="knoppen-rij">
        <button class="knop-tweede" onClick={() => void exporteer('overzicht', 'download')}>⬇ Overzicht (CSV)</button>
        <button class="knop-tweede" onClick={() => void exporteer('doosjes', 'download')}>⬇ Alle doosjes (CSV)</button>
      </div>
      <div class="knoppen-rij">
        <button class="knop-tweede" onClick={() => void kopieerTabel()}>⧉ Kopiëren voor Excel</button>
        {kanDelen(voorbeeld) && <button class="knop-tweede" onClick={() => void exporteer('overzicht', 'delen')}>↗ Delen</button>}
      </div>
      {melding && <div class="toast" role="status">{melding}</div>}
    </div>
  );
}

function Regel(props: {
  r: ProductRegel; open: boolean; verval: (e?: string) => string;
  onOpen: () => void; onKopieer: (t: string, wat: string) => void; onVinkje: (aan: boolean) => void;
  onProduct: (p: ProductInfo) => void; producten: Map<string, ProductInfo>; vakken: Vak[];
}) {
  const { r } = props;
  const vs = props.verval(r.vroegsteVervaldatum);
  const opmerkingen = openTekst(r.open);
  const klaar = !!r.verwerkt && !r.gewijzigd;
  return (
    <li class={`regel ${klaar ? 'verwerkt' : ''} ${r.aantalOpen ? 'heeft-open' : ''}`}>
      <div class="regel-kop">
        <label class="vinkje" title="Verwerkt in Pharmacom">
          <input type="checkbox" checked={klaar} onChange={(e) => props.onVinkje(e.currentTarget.checked)} aria-label={`${r.naam} verwerkt`} />
        </label>
        <button class="regel-naam" onClick={props.onOpen} aria-expanded={props.open}>{r.naam}</button>
      </div>
      <div class="regel-cijfers">
        {r.zi ? (
          <button class="kopieer zi" onClick={() => props.onKopieer(r.zi!, `ZI ${r.zi}`)} aria-label={`ZI-nummer ${r.zi} kopiëren`}>
            <small>ZI</small><span>{r.zi}</span><i aria-hidden>⧉</i>
          </button>
        ) : <span class="kopieer leeg"><small>ZI</small><span>—</span></span>}
        <button class="kopieer doosjes" onClick={() => props.onKopieer(String(r.invoerVerp), `${r.invoerVerp} volle verpakkingen`)} aria-label={`${r.invoerVerp} volle verpakkingen kopiëren`}>
          <small>verp.</small><span>{r.invoerVerp}</span><i aria-hidden>⧉</i>
        </button>
        <button class={`kopieer los ${r.open.teTellen ? 'onvolledig' : ''}`} onClick={() => props.onKopieer(String(r.invoerLos), `${r.invoerLos} losse stuks`)} aria-label={`${r.invoerLos} losse stuks kopiëren`}>
          <small>los</small><span>{r.invoerLos}{r.open.teTellen ? '+?' : ''}</span><i aria-hidden>⧉</i>
        </button>
      </div>
      <p class="regel-uitleg muted klein">
        {r.vol} {r.vol === 1 ? 'volle verpakking' : 'volle verpakkingen'}
        {r.aangebroken ? ` + ${r.stuksAangebroken} los uit ${r.aangebroken} aangebroken` : ''}
        {r.invoerVerp !== r.vol ? ` → omgerekend ${r.invoerVerp} verp. + ${r.invoerLos} los` : ''}
        {r.totaal !== undefined && r.verpakking ? ` (= ${r.totaal} stuks)` : ''}
        {r.rvg ? ` · RVG ${r.rvg}` : ''} · {r.vakken.join(', ')}
        {r.vroegsteVervaldatum && <> · <span class={`verval verval-${vs}`}>exp {formatExpiry(r.vroegsteVervaldatum, true)}</span></>}
      </p>
      {(opmerkingen.length > 0 || r.gewijzigd) && (
        <p class="regel-open">
          {r.gewijzigd && <span class="chip chip-let">gewijzigd na verwerken</span>}
          {opmerkingen.map((o) => <span key={o} class="chip">{o}</span>)}
        </p>
      )}
      {props.open && (
        <ul class="doos-lijst">
          {r.dozen.map((d) => {
            const p = d.gtin ? props.producten.get(d.gtin) : undefined;
            return <DoosRegel key={d.id} doos={d} product={p} vakNaam={props.vakken.find((v) => v.id === d.vakId)?.naam} onProduct={p ? () => props.onProduct(p) : undefined} />;
          })}
        </ul>
      )}
    </li>
  );
}
