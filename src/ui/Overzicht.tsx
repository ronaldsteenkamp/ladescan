import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Check, ChevronDown, Clock, Download, Search, Share2, Table2 } from 'lucide-preact';
import { zetVerwerkt } from '../lib/counting';
import { bestandsnaam, csvBestand, deel, download, kanDelen, kopieer } from '../lib/delen';
import type { VervalStatus } from '../lib/expiry';
import { formatExpiry } from '../lib/gs1';
import { aantalTeControleren, afmakenHash } from '../lib/nogafmaken';
import {
  doosjesCsv,
  KOLOMMEN,
  maakOverzicht,
  openTekst,
  overzichtCsv,
  peildatum,
  vervallenTekst,
  verwerktStand,
  type ProductRegel,
} from '../lib/overzicht';
import type { ProductInfo } from '../lib/products';
import { EXPORT_SCHEIDING, getInstellingen, setInstellingen, useInstellingen } from '../lib/settings';
import type { Doos, Telling, Vak } from '../lib/types';
import { Sheet, useVerval } from './common';
import { Aantal, Chips, Elastiek, I, Kopieer, Leeg, Rij, Schakelaar, Sectie, StatusLabel, Verval } from './ds';
import { DoosRegel } from './product';
import { getalTekst, hoeveelheidTekst, splits, type Berekening } from '../lib/rekenregel';
import {
  afboekTekst,
  heeftVerschil,
  isHandmatig,
  isVerrekend,
  metStand,
  receptTekst,
  verschilTekst,
  type PharmacomStand,
} from '../lib/voorraadvergelijking';
import { NietGeteldLijst, usePharmacomVergelijking, VoorraadPaneel } from './PharmacomVergelijking';

export type Filter = 'te_doen' | 'tht' | 'aangebroken' | 'open' | 'verschil' | 'verrekend' | 'handmatig' | 'alles';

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
  const basis = maakOverzicht(props.dozen, props.producten, props.vakken, props.telling.verwerkt, peildatum(props.telling));
  const ph = usePharmacomVergelijking(props.telling, basis);
  const regels = metStand(basis, ph.vergelijking);

  const teDoen = regels.filter((r) => !r.verwerkt || r.gewijzigd);
  const metOpen = regels.filter((r) => r.aantalOpen > 0);
  const rang = (r: ProductRegel) => RANG[verval(r.vroegsteVervaldatum)];
  const metTht = regels.filter((r) => rang(r) < 2);
  const metAangebroken = regels.filter((r) => r.aangebroken > 0);
  // THT-overzicht: losse doosjes over alle vakken, vroegste THT eerst
  const naamVan = (d: Doos) => (d.gtin && props.producten.get(d.gtin)?.naam) || d.gelezen?.naam || 'Onbekend product';
  const vakNaam = new Map(props.vakken.map((v) => [v.id, v.naam]));
  const thtDozen = props.dozen
    .filter((d) => RANG[verval(d.expiry)] < 2)
    .sort((a, b) => (a.expiry ?? '').localeCompare(b.expiry ?? '') || naamVan(a).localeCompare(naamVan(b), 'nl'));
  // bij twijfel alleen onder "Handmatig bekijken"; daar staat ook wat in Pharmacom niet is gevonden
  const handmatig = ph.vergelijking ? regels.filter((r) => isHandmatig(r.pharmacom)) : [];
  const zeker = ph.vergelijking ? regels.filter((r) => !isHandmatig(r.pharmacom)) : [];
  const metVerschil = zeker.filter((r) => heeftVerschil(r.pharmacom));
  const verrekend = zeker.filter((r) => isVerrekend(r.pharmacom));
  const vergelijkFilter = filter === 'verschil' || filter === 'verrekend' || filter === 'handmatig';
  const lijst = {
    te_doen: teDoen,
    tht: metTht,
    aangebroken: metAangebroken,
    open: metOpen,
    verschil: metVerschil,
    verrekend,
    handmatig,
    alles: regels,
  }[vergelijkFilter && !ph.vergelijking ? 'alles' : filter];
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
      <VoorraadPaneel telling={props.telling} g={ph} aantalVerschil={metVerschil.length} aantalHandmatig={handmatig.length} />
      <Chips
        label="Filter"
        waarde={filter}
        onKies={setFilter}
        opties={[
          { id: 'te_doen', tekst: 'Te verwerken', n: teDoen.length },
          { id: 'tht', tekst: 'Vervaldatum', n: thtDozen.length, icoon: Clock, soort: 'binnenkort' },
          { id: 'aangebroken', tekst: 'Aangebroken', n: metAangebroken.length, icoon: Elastiek },
          { id: 'open', tekst: 'Open punten', n: metOpen.length },
          ...(ph.vergelijking
            ? [
                { id: 'verschil' as const, tekst: 'Verschil Pharmacom', n: metVerschil.length },
                { id: 'verrekend' as const, tekst: 'Verrekend met recept', n: verrekend.length },
                { id: 'handmatig' as const, tekst: 'Handmatig bekijken', n: handmatig.length },
              ]
            : []),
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

      {filter === 'tht' && (
        <ThtLijst
          dozen={thtDozen.filter(
            (d) => !z || naamVan(d).toLowerCase().includes(z) || d.lot?.toLowerCase().includes(z) || d.gtin?.includes(z),
          )}
          naamVan={naamVan}
          vakNaam={vakNaam}
          verval={verval}
          onDoos={(d) => {
            const p = d.gtin ? props.producten.get(d.gtin) : undefined;
            if (p) props.onProduct(p);
          }}
        />
      )}
      {filter !== 'tht' && zichtbaar.length > 0 && (
        <ul class="prod-lijst">
          {zichtbaar.map((r) => (
            <ProductRij
              key={r.sleutel}
              r={r}
              open={open === r.sleutel}
              vervalStatus={verval(r.vroegsteVervaldatum)}
              onOpen={() => setOpen(open === r.sleutel ? undefined : r.sleutel)}
              onVinkje={(aan) => void zetVerwerkt(props.telling.id, r.sleutel, aan ? verwerktStand(r) : undefined)}
              vergelijken={!!ph.vergelijking}
            >
              <ProductDetail r={r} verval={verval} producten={props.producten} vakken={props.vakken} onProduct={props.onProduct} />
            </ProductRij>
          ))}
        </ul>
      )}
      {filter !== 'tht' && zichtbaar.length === 0 && (
        <Leeg>
          {z
            ? 'Geen producten gevonden.'
            : filter === 'te_doen' && regels.length
              ? 'Alles is verwerkt in Pharmacom.'
              : filter === 'open'
                ? 'Geen open punten.'
                : filter === 'verschil'
                  ? 'Geen verschillen met Pharmacom.'
                  : filter === 'verrekend'
                    ? 'Niets verrekend met recepten.'
                    : filter === 'handmatig'
                      ? 'Niets om handmatig te bekijken.'
                      : filter === 'aangebroken'
                        ? 'Geen aangebroken doosjes.'
                        : 'Nog geen doosjes gescand.'}
        </Leeg>
      )}
      {filter === 'verschil' && ph.vergelijking && (
        <>
          <NietGeteldLijst
            titel="In Pharmacom, niet geteld"
            voet="Voorraad volgens Pharmacom op de gekozen lokaties, maar niet gescand. Nog niet geteld, ergens anders, of weg? Niet gescand betekent niet nul."
            lijst={ph.vergelijking.nietGeteld}
            zoek={zoek}
          />
          <NietGeteldLijst
            titel="Alleen op recept, niet geteld"
            voet="Geen voorraad in Pharmacom, wel op recept: in bestelling, of klaargelegd en niet gescand. Dit is geen verschil."
            lijst={ph.vergelijking.alleenOpRecept}
            zoek={zoek}
          />
        </>
      )}
    </div>
  );
}

/** THT-overzicht over alle vakken: per doosje de THT groot, met lot en vak; eerst verlopen, dan binnen termijn. */
function ThtLijst(props: {
  dozen: Doos[];
  naamVan: (d: Doos) => string;
  vakNaam: Map<string, string>;
  verval: (e?: string) => VervalStatus;
  onDoos: (d: Doos) => void;
}) {
  if (!props.dozen.length) return <Leeg>Geen doosjes die binnen de termijn vervallen.</Leeg>;
  const groepen: [VervalStatus, string][] = [
    ['verlopen', 'Vervallen'],
    ['binnenkort', 'Vervalt binnen termijn'],
  ];
  return (
    <>
      {groepen.map(([soort, titel]) => {
        const lijst = props.dozen.filter((d) => props.verval(d.expiry) === soort);
        if (!lijst.length) return null;
        return (
          <Sectie
            key={soort}
            titel={
              <>
                {titel} <span class="mono tht-aantal">{lijst.length}</span>
              </>
            }
          >
            <ul class="tht-lijst">
              {lijst.map((d) => (
                <li key={d.id}>
                  <button type="button" class={`tht-rij tht-${soort}`} onClick={() => props.onDoos(d)}>
                    <span class="tht-datum mono">{formatExpiry(d.expiry)}</span>
                    <span class="tht-midden">
                      <span class="tht-naam naam-2">{props.naamVan(d)}</span>
                      <span class="tht-sub">
                        {props.vakNaam.get(d.vakId) ?? 'Onbekend vak'}
                        {d.lot && (
                          <>
                            {' · lot '}
                            <span class="mono">{d.lot}</span>
                          </>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Sectie>
        );
      })}
    </>
  );
}

/** Eén productregel: naam en codes links, aantallen voor Pharmacom rechts. */
export function ProductRij(props: {
  r: ProductRegel;
  open: boolean;
  vervalStatus: VervalStatus;
  onOpen: () => void;
  onVinkje: (aan: boolean) => void;
  /** er is een Pharmacom-stand ingelezen: ook "niet gevonden" tonen */
  vergelijken?: boolean;
  children?: ComponentChildren;
}) {
  const { r, vervalStatus: vs } = props;
  const klaar = !!r.verwerkt && !r.gewijzigd;
  // met een Pharmacom-stand staan de open punten al bij "Handmatig bekijken"
  const opmerkingen = r.pharmacom ? [] : openTekst(r.open);
  const vervallen = vervallenTekst(r.vervallen);
  // met een Pharmacom-stand gaat de doelstand naar Pharmacom, niet het getelde aantal
  const b = r.pharmacom?.berekening;
  const naar = b ? splits(b.doelstand, b.verpakking) : { verp: r.invoerVerp, los: r.invoerLos };
  const soort = b ? 'Doelstand' : 'Geteld';
  // stand gevonden, maar niet te berekenen: niets om te kopiëren, anders belandt het getelde aantal in Pharmacom
  const kopieerbaar = !r.pharmacom || !!b;
  const toonLos = naar.los > 0 || r.open.teTellen > 0;
  const vraag = r.open.teTellen ? '?' : '';
  const aantalVerp = <Aantal n={getalTekst(naar.verp)} eenheid="verp." groot />;
  const aantalLos = <Aantal n={`+${getalTekst(naar.los)}${vraag}`} eenheid="los" />;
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
                  Vervallen <span class="mono">{formatExpiry(r.vroegsteVervaldatum)}</span>
                </StatusLabel>
              )}
              {vs === 'binnenkort' && (
                <StatusLabel s="binnenkort">
                  Vervalt <span class="mono">{formatExpiry(r.vroegsteVervaldatum)}</span>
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
          {r.pharmacom ? (
            <PharmacomRegel s={r.pharmacom} />
          ) : (
            props.vergelijken && <p class="prod-pharmacom">Handmatig bekijken: niet gevonden in Pharmacom</p>
          )}
          {(opmerkingen.length > 0 || r.gewijzigd) && (
            <p class="prod-let">
              {r.gewijzigd && <span class="prod-gewijzigd">gewijzigd na verwerken</span>}
              {opmerkingen.join(' · ')}
            </p>
          )}
        </div>
        <div class="prod-rechts">
          {props.vergelijken && <span class="prod-soort">{soort}</span>}
          {kopieerbaar ? (
            <Kopieer waarde={getalTekst(naar.verp)} label={`${soort}: ${getalTekst(naar.verp)} volle verpakkingen`} class="kopieer-groot">
              {aantalVerp}
            </Kopieer>
          ) : (
            aantalVerp
          )}
          {toonLos &&
            (kopieerbaar ? (
              <Kopieer
                waarde={getalTekst(naar.los)}
                label={`${soort}: ${getalTekst(naar.los)} losse stuks`}
                class={r.open.teTellen ? 'onvolledig' : ''}
              >
                {aantalLos}
              </Kopieer>
            ) : (
              aantalLos
            ))}
          <span class="prod-uitleg">
            {r.pharmacom && 'geteld '}
            {r.vol} vol{r.aangebroken ? ` · ${r.aangebroken} aangebr.` : ''}
            {vervallen && ` · ${vervallen}`}
          </span>
        </div>
      </div>
      {props.open && <div class="prod-detail">{props.children}</div>}
    </li>
  );
}

/** "Pharmacom 2 verp. + 12 · gelijk · 1 verp. ligt klaar voor recept · ook op MG", met de redenen om zelf te kijken */
function PharmacomRegel({ s }: { s: PharmacomStand }) {
  const verschil = heeftVerschil(s);
  return (
    <>
      <p class="prod-pharmacom">
        Pharmacom{' '}
        <span class="mono">
          {getalTekst(s.vol)} verp.{s.los ? ` + ${getalTekst(s.los)}` : ''}
        </span>
        {' · '}
        <strong class={verschil ? 'pharmacom-verschil' : 'pharmacom-gelijk'}>{verschilTekst(s)}</strong>
        {[...afboekTekst(s), ...receptTekst(s)].map((t) => ` · ${t}`)}
        {s.elders.length > 0 && <> · ook op {[...new Set(s.elders.map((e) => e.lokatie))].join(', ')}</>}
      </p>
      {s.redenen.length > 0 && <p class="prod-pharmacom prod-handmatig">Handmatig bekijken: {s.redenen.join(' · ')}</p>}
    </>
  );
}

/** De som achter het verschil, regel voor regel. */
function BerekeningFeiten({ b }: { b: Berekening }) {
  const t = (n: number) => hoeveelheidTekst(n, b.verpakking);
  const rijen: [string, string][] = [
    ['Geteld', t(b.geteld)],
    ['In Pharmacom', t(b.pharmacom)],
    ['Op recept', t(b.opRecept)],
    ['Verrekend', t(b.verrekend)],
    ['In bestelling', t(b.inBestelling)],
    ...(b.vervallen ? [['Vervallen, afboeken', t(b.vervallen)] as [string, string]] : []),
    ['Verschil', b.verschil ? hoeveelheidTekst(b.verschil, b.verpakking, true) : 'gelijk'],
    ['Doelstand', t(b.doelstand)],
  ];
  return (
    <>
      {rijen.map(([naam, waarde]) => [
        <dt key={naam}>{naam}</dt>,
        <dd key={`${naam}-w`} class="mono">
          {waarde}
        </dd>,
      ])}
    </>
  );
}

const KOPPELING_TEKST = { intnr: 'intern nummer', rvg: 'RVG + verpakking', naam: 'naam + verpakking' } as const;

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
        {r.pharmacom?.berekening && <BerekeningFeiten b={r.pharmacom.berekening} />}
        {r.pharmacom && (
          <>
            <dt>Artikel</dt>
            <dd>
              {r.pharmacom.artikelen.map((a) => (
                <span key={a.intnr} class="blok">
                  <span class="mono">{a.intnr}</span> {a.naam} <span class="hint">(via {KOPPELING_TEKST[a.koppeling]})</span>
                </span>
              ))}
              {r.pharmacom.elders.map((e) => (
                <span key={e.lokatie} class="blok hint">
                  Op <span class="mono">{e.lokatie}</span>: {e.vol} verp.{e.los ? ` + ${e.los}` : ''} (niet in deze telling)
                </span>
              ))}
            </dd>
          </>
        )}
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

const MET_INVENTARISATIE = [
  'pharmacom',
  'pharmacom_los',
  'op_recept',
  'verrekend',
  'in_bestelling',
  'verschil',
  'doel_verp',
  'doel_los',
  'handmatig',
];

/** Kolom in het overzicht aan- of uitzetten; de vaste volgorde blijft. */
function zetKolom(id: string, aan: boolean) {
  const nu = getInstellingen().exportKolommen;
  setInstellingen({
    exportKolommen: aan ? KOLOMMEN.map((x) => x.id).filter((x) => x === id || nu.includes(x)) : nu.filter((x) => x !== id),
  });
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
  const basis = maakOverzicht(props.dozen, props.producten, props.vakken, props.telling.verwerkt, peildatum(props.telling));
  const { vergelijking } = usePharmacomVergelijking(props.telling, basis);
  const regels = metStand(basis, vergelijking);

  async function exporteer(soort: 'overzicht' | 'doosjes', hoe: 'download' | 'delen') {
    const s = EXPORT_SCHEIDING;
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
  const metOpen = regels.filter((r) => r.aantalOpen > 0);
  const voorbeeld = regels.slice(0, 5).map((r) => {
    const b = r.pharmacom?.berekening;
    const { verp, los } = b ? splits(b.doelstand, b.verpakking) : { verp: r.invoerVerp, los: r.invoerLos };
    // zonder betrouwbare doelstand niets tonen of kopiëren
    return { r, verp: getalTekst(verp), los: getalTekst(los), bruikbaar: !vergelijking || !!b };
  });
  const delen = kanDelen(csvBestand('', 'x.csv'));

  return (
    <Sheet titel="Exporteren" sub={`${regels.length} producten · ${props.dozen.length} doosjes`} onSluit={props.onSluit}>
      <ol class="export-stappen">
        <li class="export-stap">
          <h3 class="export-kop">
            <span class="export-nr">1</span> Controleren
          </h3>
          {metOpen.length === 0 ? (
            <p class="export-ok">
              <I als={Check} maat={18} /> Geen open punten.
            </p>
          ) : (
            <p class="export-tekst">
              <span class="tekst-binnenkort">
                {metOpen.length} {metOpen.length === 1 ? 'product heeft' : 'producten hebben'} nog open punten
              </span>{' '}
              (te tellen, twijfel, zonder code of zonder ZI-nummer). Je kunt toch exporteren; die regels zijn dan nog niet compleet.
              {/* een ontbrekend ZI-nummer vul je aan bij het product, niet bij Nog afmaken */}
              {aantalTeControleren(props.dozen) > 0 && (
                <>
                  {' '}
                  <a href={afmakenHash()} onClick={props.onSluit}>
                    Naar Nog afmaken
                  </a>
                </>
              )}
            </p>
          )}
        </li>
        <li class="export-stap">
          <h3 class="export-kop">
            <span class="export-nr">2</span> Voorbeeld
          </h3>
          {vergelijking && (
            <p class="hint">
              Hier staat de <strong>doelstand</strong> voor Pharmacom; een streepje betekent handmatig bekijken. Het CSV-bestand bevat het
              getelde aantal. De doelstand zet je aan bij <strong>Kolommen kiezen</strong>.
            </p>
          )}
          <table class="export-voorbeeld">
            <thead>
              <tr>
                <th>ZI</th>
                <th>Product</th>
                <th class="getal">verp.</th>
                <th class="getal">los</th>
                <th>
                  <span class="sr-only">Kopiëren</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {voorbeeld.map(({ r, verp, los, bruikbaar }) => (
                <tr key={r.sleutel}>
                  <td class="mono">{r.zi ?? '—'}</td>
                  <td class="export-naam">{r.naam}</td>
                  <td class="mono getal">{bruikbaar ? verp : '—'}</td>
                  <td class="mono getal">{bruikbaar ? los : '—'}</td>
                  <td>
                    {bruikbaar && (
                      <Kopieer waarde={[r.zi ?? '', verp, los].join('\t')} label={`regel ${r.naam}`} class="export-kopieer">
                        {''}
                      </Kopieer>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {regels.length > voorbeeld.length && (
            <p class="hint">
              + {regels.length - voorbeeld.length} {regels.length - voorbeeld.length === 1 ? 'product' : 'producten'} meer
            </p>
          )}
        </li>
        <li class="export-stap">
          <h3 class="export-kop">
            <span class="export-nr">3</span> Downloaden
          </h3>
          <div class="knoppen">
            <button class="knop" onClick={() => void exporteer('overzicht', 'download')}>
              <I als={Download} /> CSV downloaden
            </button>
            <button class="knop-tweede" onClick={() => void kopieerTabel()}>
              <I als={Table2} /> Kopiëren voor Excel
            </button>
          </div>
          {melding && (
            <p class="hint" role="status">
              {melding}
            </p>
          )}
          <p class="hint export-voet">Met puntkomma als scheidingsteken; dat past bij Nederlandse Excel.</p>
        </li>
      </ol>
      <details class="geavanceerd export-meer">
        <summary>
          Kolommen kiezen <I als={ChevronDown} maat={18} class="geavanceerd-pijl" />
        </summary>
        <Sectie>
          {KOLOMMEN.map((k) => (
            <Rij key={k.id} label={k.titel} sub={MET_INVENTARISATIE.includes(k.id) ? 'Alleen met een ingelezen inventarisatie' : undefined}>
              <Schakelaar label={k.titel} aan={inst.exportKolommen.includes(k.id)} onWissel={(aan) => zetKolom(k.id, aan)} />
            </Rij>
          ))}
        </Sectie>
      </details>
      <details class="geavanceerd export-meer">
        <summary>
          Meer opties <I als={ChevronDown} maat={18} class="geavanceerd-pijl" />
        </summary>
        <Sectie>
          <Rij label="Alle doosjes" sub="CSV met lot, serienummer en vervaldatum" onKlik={() => void exporteer('doosjes', 'download')}>
            <I als={Download} />
          </Rij>
          {delen && (
            <Rij label="Delen" sub="Overzicht via mail of een andere app" onKlik={() => void exporteer('overzicht', 'delen')}>
              <I als={Share2} />
            </Rij>
          )}
        </Sectie>
      </details>
    </Sheet>
  );
}
