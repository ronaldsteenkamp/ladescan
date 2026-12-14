import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { ChevronDown, Clock, Download, Search, Share2, Table2 } from 'lucide-preact';
import { zetVerwerkt } from '../lib/counting';
import { bestandsnaam, csvBestand, deel, download, kanDelen, kopieer } from '../lib/delen';
import type { VervalStatus } from '../lib/expiry';
import { formatExpiry } from '../lib/gs1';
import { doosjesCsv, maakOverzicht, openTekst, overzichtCsv, verwerktStand, type ProductRegel } from '../lib/overzicht';
import type { ProductInfo } from '../lib/products';
import { useInstellingen } from '../lib/settings';
import type { Doos, Telling, Vak } from '../lib/types';
import { Sheet, useVerval } from './common';
import { Aantal, Chips, Elastiek, I, Kopieer, Leeg, Rij, Sectie, StatusLabel, Verval } from './ds';
import { DoosRegel } from './product';

export type Filter = 'te_doen' | 'tht' | 'aangebroken' | 'open' | 'alles';

const RANG: Record<VervalStatus, number> = { verlopen: 0, binnenkort: 1, ok: 2, onbekend: 2 };

/** Overzicht per ZI-nummer: kopiëren naar Pharmacom, afvinken als verwerkt. */
export function Overzicht(props: {
  telling: Telling;
  dozen: Doos[];
  vakken: Vak[];
  producten: Map<string, ProductInfo>;
  onProduct: (p: ProductInfo) => void;
  filter: Filter;
  onFilter: (f: Filter) => void;
}) {
  const verval = useVerval();
  const { filter, onFilter: setFilter } = props;
  const [zoek, setZoek] = useState('');
  const [open, setOpen] = useState<string>();
  const regels = maakOverzicht(props.dozen, props.producten, props.vakken, props.telling.verwerkt);

  const teDoen = regels.filter((r) => !r.verwerkt || r.gewijzigd);
  const metOpen = regels.filter((r) => r.aantalOpen > 0);
  const rang = (r: ProductRegel) => RANG[verval(r.vroegsteVervaldatum)];
  const metTht = regels.filter((r) => rang(r) < 2);
  const metAangebroken = regels.filter((r) => r.aangebroken > 0);
  const lijst = { te_doen: teDoen, tht: metTht, aangebroken: metAangebroken, open: metOpen, alles: regels }[filter];
  const z = zoek.trim().toLowerCase();
  // eerst verlopen, dan THT binnen termijn, dan alfabetisch (THT-filter: op datum, vroegste eerst)
  const zichtbaar = lijst
    .filter((r) => !z || r.naam.toLowerCase().includes(z) || r.zi?.includes(z) || r.rvg?.toLowerCase().includes(z))
    .sort(
      (a, b) =>
        rang(a) - rang(b) ||
        (filter === 'tht' ? (a.vroegsteVervaldatum ?? '').localeCompare(b.vroegsteVervaldatum ?? '') : 0) ||
        a.naam.localeCompare(b.naam, 'nl'),
    );

  return (
    <div class="overzicht">
      <Chips
        label="Filter"
        waarde={filter}
        onKies={setFilter}
        opties={[
          { id: 'te_doen', tekst: 'Te verwerken', n: teDoen.length },
          { id: 'tht', tekst: 'THT', n: metTht.length, icoon: Clock, soort: 'binnenkort' },
          { id: 'aangebroken', tekst: 'Aangebroken', n: metAangebroken.length, icoon: Elastiek },
          { id: 'open', tekst: 'Open punten', n: metOpen.length },
          { id: 'alles', tekst: 'Alles', n: regels.length },
        ]}
      />
      <label class="zoekveld">
        <I als={Search} maat={18} />
        <input
          type="search"
          placeholder="Naam, ZI of RVG"
          aria-label="Zoeken op naam, ZI of RVG"
          value={zoek}
          onInput={(e) => setZoek(e.currentTarget.value)}
        />
      </label>

      {zichtbaar.length > 0 && (
        <ul class="prod-lijst">
          {zichtbaar.map((r) => (
            <ProductRij
              key={r.sleutel}
              r={r}
              open={open === r.sleutel}
              vervalStatus={verval(r.vroegsteVervaldatum)}
              onOpen={() => setOpen(open === r.sleutel ? undefined : r.sleutel)}
              onVinkje={(aan) => void zetVerwerkt(props.telling.id, r.sleutel, aan ? verwerktStand(r) : undefined)}
            >
              <ProductDetail r={r} verval={verval} producten={props.producten} vakken={props.vakken} onProduct={props.onProduct} />
            </ProductRij>
          ))}
        </ul>
      )}
      {zichtbaar.length === 0 && (
        <Leeg>
          {z
            ? 'Geen producten gevonden.'
            : filter === 'te_doen' && regels.length
              ? 'Alles is verwerkt in Pharmacom.'
              : filter === 'open'
                ? 'Geen open punten.'
                : filter === 'tht'
                  ? 'Geen doosjes met THT binnen de termijn.'
                  : filter === 'aangebroken'
                    ? 'Geen aangebroken doosjes.'
                    : 'Nog geen doosjes gescand.'}
        </Leeg>
      )}
    </div>
  );
}

/** Eén productregel: naam en codes links, aantallen voor Pharmacom rechts. */
export function ProductRij(props: {
  r: ProductRegel;
  open: boolean;
  vervalStatus: VervalStatus;
  onOpen: () => void;
  onVinkje: (aan: boolean) => void;
  children?: ComponentChildren;
}) {
  const { r, vervalStatus: vs } = props;
  const klaar = !!r.verwerkt && !r.gewijzigd;
  const opmerkingen = openTekst(r.open);
  const toonLos = r.invoerLos > 0 || r.open.teTellen > 0;
  return (
    <li class={`prod ${klaar ? 'klaar' : ''} ${props.open ? 'open' : ''}`}>
      <div class="prod-rij">
        <input
          type="checkbox"
          class="vink prod-vink"
          checked={klaar}
          onChange={(e) => props.onVinkje(e.currentTarget.checked)}
          aria-label={`${r.naam}: verwerkt in Pharmacom`}
          title="Verwerkt in Pharmacom"
        />
        <div class="prod-links">
          <button type="button" class="prod-naam" onClick={props.onOpen} aria-expanded={props.open}>
            <span class="prod-naam-tekst">{r.naam}</span>
            <I als={ChevronDown} maat={16} class={`prod-pijl ${props.open ? 'draai' : ''}`} />
          </button>
          {(vs === 'verlopen' || vs === 'binnenkort' || r.aangebroken > 0) && (
            <span class="prod-labels">
              {vs === 'verlopen' && (
                <StatusLabel s="verlopen">
                  Verlopen <span class="mono">{formatExpiry(r.vroegsteVervaldatum)}</span>
                </StatusLabel>
              )}
              {vs === 'binnenkort' && (
                <StatusLabel s="binnenkort">
                  THT <span class="mono">{formatExpiry(r.vroegsteVervaldatum)}</span>
                </StatusLabel>
              )}
              {r.aangebroken > 0 && (
                <StatusLabel s="aangebroken">
                  <span class="mono">{r.aangebroken}</span> aangebr.
                </StatusLabel>
              )}
            </span>
          )}
          <div class="prod-codes">
            {r.zi ? (
              <Kopieer waarde={r.zi} label={`ZI-nummer ${r.zi}`}>
                ZI {r.zi}
              </Kopieer>
            ) : (
              <span class="mono prod-geen">geen ZI</span>
            )}
            {r.rvg && <span class="mono prod-rvg">RVG {r.rvg}</span>}
          </div>
          {(opmerkingen.length > 0 || r.gewijzigd) && (
            <p class="prod-let">
              {r.gewijzigd && <span class="prod-gewijzigd">gewijzigd na verwerken</span>}
              {opmerkingen.join(' · ')}
            </p>
          )}
        </div>
        <div class="prod-rechts">
          <Kopieer waarde={String(r.invoerVerp)} label={`${r.invoerVerp} volle verpakkingen`} class="kopieer-groot">
            <Aantal n={r.invoerVerp} eenheid="verp." groot />
          </Kopieer>
          {toonLos && (
            <Kopieer waarde={String(r.invoerLos)} label={`${r.invoerLos} losse stuks`} class={r.open.teTellen ? 'onvolledig' : ''}>
              <Aantal n={`+${r.invoerLos}${r.open.teTellen ? '?' : ''}`} eenheid="los" />
            </Kopieer>
          )}
          <span class="prod-uitleg">
            {r.vol} vol{r.aangebroken ? ` · ${r.aangebroken} aangebr.` : ''}
          </span>
        </div>
      </div>
      {props.open && <div class="prod-detail">{props.children}</div>}
    </li>
  );
}

function ProductDetail(props: {
  r: ProductRegel;
  verval: (e?: string) => VervalStatus;
  producten: Map<string, ProductInfo>;
  vakken: Vak[];
  onProduct: (p: ProductInfo) => void;
}) {
  const { r } = props;
  const p = r.gtins.map((g) => props.producten.get(g)).find(Boolean);
  return (
    <>
      <dl class="feiten">
        <dt>Verpakking</dt>
        <dd class="mono">{r.verpakking ? `${r.verpakking} st` : 'onbekend'}</dd>
        {r.totaal !== undefined && r.verpakking ? (
          <>
            <dt>Totaal</dt>
            <dd class="mono">{r.totaal} stuks</dd>
          </>
        ) : null}
        {r.invoerVerp !== r.vol && (
          <>
            <dt>Omgerekend</dt>
            <dd class="mono">
              {r.vol} vol + {r.stuksAangebroken} los → {r.invoerVerp} verp. + {r.invoerLos} los
            </dd>
          </>
        )}
        <dt>Vroegste exp.</dt>
        <dd>
          <Verval expiry={r.vroegsteVervaldatum} status={props.verval(r.vroegsteVervaldatum)} dag />
        </dd>
        <dt>Vakken</dt>
        <dd>{r.vakken.join(', ')}</dd>
        {r.gtins.length > 0 && (
          <>
            <dt>GTIN</dt>
            <dd class="mono">{r.gtins.join(' ')}</dd>
          </>
        )}
      </dl>
      <div class="doos-tabel" role="table" aria-label="Doosjes">
        <div class="doos doos-kolom doos-kop" role="row">
          <span>Lot</span>
          <span>Exp.</span>
          <span>Status</span>
          <span />
        </div>
        <ul>
          {r.dozen.map((d) => (
            <DoosRegel
              key={d.id}
              doos={d}
              kolom
              product={d.gtin ? props.producten.get(d.gtin) : undefined}
              vakNaam={props.vakken.find((v) => v.id === d.vakId)?.naam}
            />
          ))}
        </ul>
      </div>
      {p && (
        <button type="button" class="knop-tekst" onClick={() => props.onProduct(p)}>
          Productgegevens aanpassen
        </button>
      )}
    </>
  );
}

/** Exporteren: CSV downloaden, kopiëren voor Excel of delen. */
export function ExportSheet(props: {
  telling: Telling;
  dozen: Doos[];
  vakken: Vak[];
  producten: Map<string, ProductInfo>;
  onSluit: () => void;
}) {
  const inst = useInstellingen();
  const [melding, setMelding] = useState<string>();
  const regels = maakOverzicht(props.dozen, props.producten, props.vakken, props.telling.verwerkt);

  async function exporteer(soort: 'overzicht' | 'doosjes', hoe: 'download' | 'delen') {
    const s = inst.exportScheiding;
    const inhoud =
      soort === 'overzicht' ? overzichtCsv(regels, inst.exportKolommen, s) : doosjesCsv(props.dozen, props.producten, props.vakken, s);
    const f = csvBestand(inhoud, bestandsnaam(props.telling.naam, soort));
    if (hoe === 'delen' && kanDelen(f)) await deel(f, props.telling.naam);
    else download(f);
  }
  async function kopieerTabel() {
    const ok = await kopieer(overzichtCsv(regels, inst.exportKolommen, '\t'));
    setMelding(ok ? 'Gekopieerd. Plak het overzicht in Excel.' : 'Kopiëren lukt niet in deze browser. Gebruik de CSV.');
  }
  const scheiding = inst.exportScheiding === ';' ? 'puntkomma' : inst.exportScheiding === ',' ? 'komma' : 'tab';

  return (
    <Sheet titel="Exporteren" sub={`${regels.length} producten · ${props.dozen.length} doosjes`} onSluit={props.onSluit}>
      <Sectie
        voet={
          <>
            Scheidingsteken: {scheiding}. Kolommen en scheidingsteken stel je in bij <a href="#/instellingen">Instellingen</a>.
          </>
        }
      >
        <Rij
          label="Overzicht per product"
          sub="CSV, zoals in Pharmacom in te voeren"
          onKlik={() => void exporteer('overzicht', 'download')}
        >
          <I als={Download} />
        </Rij>
        <Rij label="Alle doosjes" sub="CSV met lot, serienummer en vervaldatum" onKlik={() => void exporteer('doosjes', 'download')}>
          <I als={Download} />
        </Rij>
        <Rij label="Kopiëren voor Excel" sub="Overzicht als tabel op het klembord" onKlik={() => void kopieerTabel()}>
          <I als={Table2} />
        </Rij>
        {kanDelen(csvBestand('', 'x.csv')) && (
          <Rij label="Delen" sub="Overzicht via mail of een andere app" onKlik={() => void exporteer('overzicht', 'delen')}>
            <I als={Share2} />
          </Rij>
        )}
      </Sectie>
      {melding && (
        <p class="hint" role="status">
          {melding}
        </p>
      )}
    </Sheet>
  );
}
