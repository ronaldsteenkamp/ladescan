/**
 * Gewenste voorraad op de pc: wensen van de telefoon nakijken, aanvullen en goedkeuren, of hier een wens maken. Werkt ook
 * zonder telling. In Pharmacom verandert pas iets na goedkeuren én een klik op Instellen (WensRonde.tsx).
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { meldFout } from '../lib/fouten';
import { REDENEN, wensFouten, wensKort, wensWaarschuwingen, type Reden, type WensArtikel, type WensWaarden } from '../lib/wensen';
import { Sheet, TweeTikKnop } from '../ui/common';
import { bevestig, Kopieer, Leeg, Melding, Segment, Tabs } from '../ui/ds';
import type { Opiaten } from './controle';
import {
  bevestigWens,
  bewaakWensen,
  bewaarWensPc,
  keurWensenGoed,
  meldZelfIngesteld,
  probeerWensOpnieuw,
  trekWensGoedkeuringIn,
  trekWensInPc,
  wijsWensAf,
  zetWensTerug,
} from './opslag';
import {
  andereMerken,
  instellingTekst,
  isWensGoedTeKeuren,
  vergelijkInstelling,
  volledig,
  WENS_STATUS,
  wensRegels,
  wensVinger,
  zoekInOverzicht,
  type WensGegevens,
  type WensRecord,
  type WensRegel,
  type WensStatus,
} from './wens';
import { isInTeStellen, isTeControleren, WensRonde } from './WensRonde';

const probeer = (bij: string, p: Promise<unknown>) => void p.catch((e: unknown) => meldFout(bij, e, { bewaard: false }));
const datum = (t: number) => new Date(t).toLocaleDateString('nl-NL');
const tijd = (t: number) => new Date(t).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' });

/** Voor het getal bij het onderdeel: waar iemand iets mee moet. */
export const vraagtAandacht = (r: WensRegel) => r.status === 'nieuw' || r.status === 'handmatig' || r.status === 'overschreven';

/** Vergelijkt met elk nieuw overzicht, ook als dit onderdeel niet open staat. */
export function useWensBewaking(rapportDatum: string | undefined, records: WensRecord[] | undefined): void {
  useEffect(() => {
    if (rapportDatum && records?.length) probeer('het nakijken van de gewenste voorraad', bewaakWensen());
  }, [rapportDatum, records]);
}

type Filter = 'alle' | WensStatus;

export function Wensen(p: { records: WensRecord[]; gegevens: WensGegevens; opiaten: Opiaten; rapportDatum?: string }) {
  const { gegevens: g } = p;
  const regels = useMemo(() => wensRegels(p.records, g), [p.records, g]);
  const [filter, setFilter] = useState<Filter>('alle');
  const [selectie, setSelectie] = useState<Set<string>>(new Set());
  const [openId, setOpenId] = useState<string>();
  const [nieuw, setNieuw] = useState(false);

  const per = (s: WensStatus) => regels.filter((r) => r.status === s);
  const statussen = (Object.keys(WENS_STATUS) as WensStatus[]).filter((s) => per(s).length);
  // is het laatste uit een status weg, dan weer alles laten zien
  const gekozenFilter = filter !== 'alle' && statussen.includes(filter) ? filter : 'alle';
  const rijen = gekozenFilter === 'alle' ? regels : per(gekozenFilter);
  const kiesbaar = rijen.filter(isKiesbaar);
  const selectieRijen = kiesbaar.filter((r) => selectie.has(r.record.id));
  const gekozen = selectieRijen.filter(isWensGoedTeKeuren);
  const open = regels.find((r) => r.record.id === openId);

  function keur(l: WensRegel[]) {
    setSelectie(new Set());
    probeer('het goedkeuren', keurWensenGoed(new Map(l.map((r) => [r.record.id, wensVinger(r.wens, r.intnr!)]))));
  }
  const wissel = (id: string) =>
    setSelectie((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  return (
    <section class="pc-stap" aria-labelledby="wens-kop">
      <header class="pc-stap-kop pc-wens-kop">
        <div>
          <h2 id="wens-kop">Gewenste voorraad</h2>
          <p class="hint">
            {p.rapportDatum ? `Vergeleken met het overzicht van ${p.rapportDatum}` : 'Nog geen overzicht ingelezen'} · aantallen in
            verpakkingen, voor alle lokaties samen
          </p>
        </div>
        <button type="button" class="knop-tweede" onClick={() => setNieuw(true)}>
          Wens toevoegen
        </button>
      </header>
      <div class="pc-stap-inhoud">
        {!regels.length ? (
          <Leeg>
            Er zijn nog geen wensen. Leg ze op de telefoon vast bij een vak in de open lade, of klik op <b>Wens toevoegen</b>.
          </Leeg>
        ) : (
          <>
            <Tabs<Filter>
              label="Status"
              waarde={gekozenFilter}
              onKies={setFilter}
              opties={[
                ['alle', 'Alle', regels.length],
                ...statussen.map((s): [Filter, string, number] => [s, WENS_STATUS[s], per(s).length]),
              ]}
            />
            <div class="pc-acties">
              <button type="button" class="knop-tweede" disabled={!gekozen.length} onClick={() => keur(gekozen)}>
                Selectie goedkeuren ({gekozen.length})
              </button>
            </div>
            <WensRonde regels={selectieRijen.length ? selectieRijen : rijen} opiaten={p.opiaten} klaar={() => setSelectie(new Set())} />
            <div class="pc-schuif">
              <table class="pc-tabel" aria-label="Gewenste voorraad">
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox"
                        aria-label="Alles selecteren"
                        disabled={!kiesbaar.length}
                        checked={kiesbaar.length > 0 && selectieRijen.length === kiesbaar.length}
                        onChange={(e) => setSelectie(new Set(e.currentTarget.checked ? kiesbaar.map((r) => r.record.id) : []))}
                      />
                    </th>
                    <th>Middel</th>
                    <th>Nu in Pharmacom</th>
                    <th>Gewenst</th>
                    <th>Status</th>
                    <th>
                      <span class="sr-only">Acties</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rijen.map((r) => (
                    <Rij
                      key={r.record.id}
                      r={r}
                      gekozen={selectie.has(r.record.id)}
                      wissel={() => wissel(r.record.id)}
                      keur={() => keur([r])}
                      open={() => setOpenId(r.record.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <p class="pc-stap-voet">
        Een wens staat los van de telling en verandert niets aan de voorraad. Er gaat niets naar Pharmacom zonder jouw goedkeuring.
      </p>
      {open && <WensDetail key={open.record.id} r={open} regels={regels} gegevens={g} onSluit={() => setOpenId(undefined)} />}
      {nieuw && (
        <Toevoegen
          regels={regels}
          gegevens={g}
          onSluit={() => setNieuw(false)}
          onBestaand={(id) => {
            setNieuw(false);
            setOpenId(id);
          }}
        />
      )}
    </section>
  );
}

const isKiesbaar = (r: WensRegel) => isWensGoedTeKeuren(r) || isInTeStellen(r) || isTeControleren(r);
const DOOR = { zelf: 'zelf aangepast', autorunner: 'ingesteld door Ladescan', stond_al: 'stond al goed' };

const vergelijk = (r: WensRegel) => {
  const doel = volledig(r.wens);
  return doel && vergelijkInstelling(r.huidig, doel);
};

function Rij(p: { r: WensRegel; gekozen: boolean; wissel: () => void; keur: () => void; open: () => void }) {
  const { r } = p;
  const { record, wens, huidig } = r;
  const wijzeAnders = huidig?.wijze !== undefined && huidig.wijze !== wens.wijze;
  const nu = () =>
    bevestigEnMeld(r)
      .then(() => bevestig('Genoteerd als ingesteld'))
      .catch((e: unknown) => meldFout('het bewaren', e, { bewaard: false }));
  return (
    <tr>
      <td>
        <input
          type="checkbox"
          aria-label={`${r.naam} selecteren`}
          disabled={!isKiesbaar(r)}
          checked={isKiesbaar(r) && p.gekozen}
          onChange={p.wissel}
        />
      </td>
      <td>
        <b class="pc-naam">{r.naam}</b>
        <span class="hint">{r.verpakkingTekst}</span>
        {r.intnr && (
          <Kopieer waarde={r.intnr} label={`intern nummer ${r.intnr}`} class="pc-kopieer">
            {r.intnr}
          </Kopieer>
        )}
      </td>
      <td>
        {huidig ? (
          <Waarden minimum={huidig.minimum} wijze={huidig.wijze} hoeveelheid={huidig.hoeveelheid} />
        ) : (
          <span class="hint">{r.intnr ? 'niet (eenduidig) in het overzicht' : 'onbekend'}</span>
        )}
        {r.huidigGelezen && <span class="hint">gelezen op {tijd(r.huidigGelezen)}</span>}
      </td>
      <td>
        <Waarden minimum={wens.minimum} wijze={wens.wijze} hoeveelheid={wens.hoeveelheid} />
        {wijzeAnders && (
          <span class="pc-wissel">
            Bestelwijze {huidig.wijze} → {wens.wijze}
          </span>
        )}
        {wens.reden && <span class="hint">Reden: {REDENEN[wens.reden].toLowerCase()}</span>}
      </td>
      <td>
        <span class={`pc-wens-status ws-${r.status}`}>{WENS_STATUS[r.status]}</span>
        <Uitleg r={r} />
        {r.opiaat && r.status !== 'afgewezen' && <span class="hint pc-let-op">Opiaat: zelf doen in Pharmacom</span>}
        {r.oud && (
          <span class="hint">
            Nog steeds gewenst?{' '}
            <button
              type="button"
              class="pc-klein"
              aria-label={`${r.naam}: nog steeds gewenst`}
              onClick={() => probeer('het bewaren', bevestigWens(record.id))}
            >
              Ja
            </button>
          </span>
        )}
      </td>
      <td class="pc-wens-knoppen">
        {isWensGoedTeKeuren(r) && (
          <button type="button" class="pc-klein goed" aria-label={`${r.naam} goedkeuren`} onClick={p.keur}>
            Goedkeuren
          </button>
        )}
        {(r.status === 'goedgekeurd' || r.status === 'overschreven') && (
          <TweeTikKnop
            class="pc-klein"
            label="Zelf aangepast"
            aria={`Zelf aangepast in Pharmacom: ${r.naam}`}
            bevestig="Staat het zo in Pharmacom?"
            onBevestig={() => void nu()}
          />
        )}
        <button type="button" class="pc-klein" aria-label={`${r.naam} bekijken of wijzigen`} onClick={p.open}>
          {r.status === 'nieuw' && wens.hoeveelheid === undefined ? 'Aanvullen' : 'Bekijken'}
        </button>
      </td>
    </tr>
  );
}

const bevestigEnMeld = (r: WensRegel) => meldZelfIngesteld(r.record.id, r.intnr!, r.huidig);

function Waarden(p: { minimum: number; wijze?: string; hoeveelheid?: number }) {
  const n = p.hoeveelheid ?? '…';
  return (
    <>
      <span class="pc-wens-regel">
        minimum <b>{p.minimum}</b>
      </span>
      <span class="pc-wens-regel">
        {p.wijze === 'A' ? 'aanvullen tot' : p.wijze === 'H' ? 'vaste hoeveelheid' : `bestelwijze ${p.wijze ?? 'onbekend'},`} <b>{n}</b>
      </span>
    </>
  );
}

function Uitleg({ r }: { r: WensRegel }) {
  const { ingesteld, overschreven: o } = r.record;
  if (r.status === 'handmatig') return <span class="hint">{r.redenen.join(', ')}</span>;
  if (r.status === 'overschreven' && o)
    return (
      <span class="hint">
        {instellingTekst(o.waarde)}, {r.record.gelezen?.op === o.op ? 'gelezen op' : 'gezien in het overzicht van'} {tijd(o.op)}
        {o.aantal > 1 && ` · al ${o.aantal} keer`}
      </span>
    );
  if (r.status === 'ingesteld' && ingesteld)
    return (
      <span class="hint">
        {DOOR[ingesteld.door]} op {datum(ingesteld.op)}
        {ingesteld.door === 'autorunner' && ingesteld.oud && `, was ${instellingTekst(ingesteld.oud)}`}
        {!r.record.bekekenTot || r.record.bekekenTot < ingesteld.op
          ? ' · nog niet nagekeken met een nieuwer overzicht'
          : r.record.bekekenTot === (r.record.gelezen?.op ?? ingesteld.op)
            ? ' · teruggelezen in Pharmacom'
            : ' · klopt met het overzicht'}
        {!!o && ` · eerder ${o.aantal} keer overschreven`}
      </span>
    );
  if (r.status === 'nieuw')
    return (
      <>
        {r.goedkeuringVervallen && <span class="hint pc-let-op">Goedkeuring vervallen: er is iets veranderd</span>}
        {r.wens.hoeveelheid === undefined && <span class="hint">Vul eerst de hoeveelheid in</span>}
        {vergelijk(r) === 'gelijk' && <span class="hint">Staat al zo in Pharmacom</span>}
      </>
    );
  if (r.status === 'goedgekeurd' && vergelijk(r) === 'gelijk') return <span class="hint">Staat al zo in Pharmacom</span>;
  return null;
}

// ---- venster voor één wens ---------------------------------------------------------------------

function WensDetail(p: { r: WensRegel; regels: WensRegel[]; gegevens: WensGegevens; onSluit: () => void }) {
  const { r, gegevens: g } = p;
  const { record, wens } = r;
  const [zoek, setZoek] = useState(false);
  const merken = andereMerken(r, g);
  const { ingesteld: i, overschreven: o } = record;
  const artikel: WensArtikel = { gtin: wens.gtin, zi: wens.zi, intnr: r.intnr ?? wens.intnr };
  const doe = (bij: string, actie: Promise<unknown>) => {
    probeer(bij, actie);
    p.onSluit();
  };
  return (
    <Sheet titel={r.naam} sub={[r.verpakkingTekst, r.intnr].filter(Boolean).join(' · ')} onSluit={p.onSluit}>
      {r.status === 'handmatig' && (
        <Melding soort="binnenkort">
          Handmatig bekijken: {r.redenen.join(', ')}.
          {!r.intnr && !zoek && g.inventaris.length > 0 && (
            <button type="button" class="knop-tekst" onClick={() => setZoek(true)}>
              Artikel zelf kiezen
            </button>
          )}
        </Melding>
      )}
      {zoek && (
        <Zoek
          gegevens={g}
          onKies={(intnr) => {
            // de gebruiker kiest het artikel; het ZI-nummer uit het assortiment hoort daar dan bij
            const zi = g.assortiment.find((a) => a.intnr === intnr)?.zi;
            const { minimum, wijze, hoeveelheid, reden } = wens;
            doe(
              'het kiezen van het artikel',
              trekWensInPc(record.id).then(() => bewaarWensPc({ intnr, zi }, { minimum, wijze, hoeveelheid, reden })),
            );
          }}
        />
      )}
      <p class="pc-wens-nu">
        Nu in Pharmacom: <b>{r.huidig ? instellingTekst(r.huidig) : 'niet bekend'}</b>
      </p>
      <WensFormulier
        begin={wens}
        huidigeWijze={r.huidig?.wijze}
        onAnnuleer={p.onSluit}
        onBewaar={(w) => bewaarWensPc(artikel, w).then(p.onSluit)}
      />
      {(i || o) && (
        <ul class="pc-lijst pc-wens-verloop" aria-label="Verloop">
          {i && (
            <li>
              {datum(i.op)}: {DOOR[i.door]}
              {i.oud && ` van ${instellingTekst(i.oud)}`}
              {i.door === 'stond_al' ? ': ' : ' naar '}
              {instellingTekst(i.nieuw)}
            </li>
          )}
          {o && (
            <li>
              {o.aantal === 1 ? 'Eén keer' : `${o.aantal} keer`} overschreven, het laatst gezien op {datum(o.op)}:{' '}
              {instellingTekst(o.waarde)}
            </li>
          )}
        </ul>
      )}
      {merken.length > 0 && (
        <>
          <h3 class="pc-wens-tussen">Andere merken van dit middel</h3>
          <ul class="pc-lijst">
            {merken.map((m) => {
              const w = p.regels.find((x) => x.intnr === m.intnr && x.status !== 'afgewezen')?.wens;
              return (
                <li key={m.intnr}>
                  {m.naam} ({m.intnr}): {m.huidig ? instellingTekst(m.huidig) : 'niet in het overzicht'}
                  {w && `, gewenst ${wensKort(w)}`}
                </li>
              );
            })}
          </ul>
        </>
      )}
      <div class="pc-wens-onder">
        {r.status === 'goedgekeurd' && (
          <button type="button" class="knop-tekst" onClick={() => doe('het intrekken', trekWensGoedkeuringIn(record.id))}>
            Goedkeuring intrekken
          </button>
        )}
        {record.mislukt?.gewijzigd === wens.gewijzigd && (
          <button type="button" class="knop-tekst" onClick={() => doe('het bewaren', probeerWensOpnieuw(record.id))}>
            Opnieuw proberen
          </button>
        )}
        {record.onzeker && r.intnr && volledig(wens) && (
          <TweeTikKnop
            label="Nagekeken: het staat goed in Pharmacom"
            bevestig="Staat het zo in Pharmacom?"
            onBevestig={() => doe('het bewaren', bevestigEnMeld(r))}
          />
        )}
        {r.status === 'afgewezen' ? (
          <button type="button" class="knop-tekst" onClick={() => doe('het terugzetten', zetWensTerug(record.id))}>
            Toch weer bekijken
          </button>
        ) : (
          (r.status === 'nieuw' || r.status === 'handmatig' || r.status === 'goedgekeurd') && (
            <button type="button" class="knop-tekst" onClick={() => doe('het afwijzen', wijsWensAf(record.id, wens.gewijzigd))}>
              Afwijzen
            </button>
          )
        )}
        <TweeTikKnop
          class="knop-tekst gevaar"
          label="Wens intrekken"
          bevestig="Zeker? De wens vervalt"
          onBevestig={() => doe('het intrekken', trekWensInPc(record.id))}
        />
      </div>
    </Sheet>
  );
}

function WensFormulier(p: {
  begin?: WensWaarden;
  huidigeWijze?: string;
  onAnnuleer: () => void;
  onBewaar: (w: WensWaarden) => Promise<unknown>;
}) {
  const [minimum, setMinimum] = useState(p.begin ? String(p.begin.minimum) : '');
  const [wijze, setWijze] = useState(p.begin?.wijze ?? 'A');
  const [reden, setReden] = useState<Reden | undefined>(p.begin?.reden);
  const [bezig, setBezig] = useState(false);
  // een half getypt of leeg getal blijft staan, en telt als niet ingevuld
  const getal = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN);
  const [tekst, setTekst] = useState(p.begin?.hoeveelheid === undefined ? '' : String(p.begin.hoeveelheid));
  const waarden: WensWaarden = {
    minimum: getal(minimum),
    wijze,
    hoeveelheid: tekst.trim() ? getal(tekst) : undefined,
    reden,
  };
  const ingevuld = minimum.trim() !== '';
  const fouten = ingevuld ? wensFouten(waarden) : [];
  const b = p.begin;
  const zelfde =
    !!b && b.minimum === waarden.minimum && b.wijze === waarden.wijze && b.hoeveelheid === waarden.hoeveelheid && b.reden === reden;
  async function bewaar(e: Event) {
    e.preventDefault();
    setBezig(true);
    try {
      await p.onBewaar(waarden);
      bevestig('Gewenste voorraad bewaard');
    } catch (x) {
      setBezig(false);
      meldFout('het bewaren van de gewenste voorraad', x, { bewaard: false });
    }
  }
  return (
    <form class="pc-wens-form" onSubmit={(e) => void bewaar(e)}>
      <Segment
        label="Bestelwijze"
        waarde={wijze}
        opties={[
          ['A', 'Aanvullen tot'],
          ['H', 'Vaste hoeveelheid'],
        ]}
        onKies={(w) => {
          if (w === wijze) return;
          setWijze(w);
          // betekent bij A en H iets anders, dus opnieuw invullen
          setTekst('');
        }}
      />
      <div class="pc-wens-velden">
        <label>
          Minimum
          <input type="text" inputMode="numeric" value={minimum} onInput={(e) => setMinimum(e.currentTarget.value)} />
        </label>
        <label>
          {wijze === 'A' ? 'Aanvullen tot' : 'Vaste hoeveelheid'}
          <input type="text" inputMode="numeric" value={tekst} onInput={(e) => setTekst(e.currentTarget.value)} />
        </label>
        <label>
          Reden
          <select value={reden ?? ''} onChange={(e) => setReden((e.currentTarget.value || undefined) as Reden | undefined)}>
            <option value="">Geen</option>
            {Object.entries(REDENEN).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>
      {(p.huidigeWijze === 'A' || p.huidigeWijze === 'H') && p.huidigeWijze !== wijze && (
        <p class="hint pc-let-op">
          Let op: de bestelwijze in Pharmacom verandert van {p.huidigeWijze} naar {wijze}.
        </p>
      )}
      {[...fouten, ...(fouten.length ? [] : wensWaarschuwingen(waarden))].map((f) => (
        <p key={f} class="hint pc-let-op" role="status">
          {f}
        </p>
      ))}
      <div class="knoppen">
        <button type="button" class="knop-tweede" onClick={p.onAnnuleer}>
          {b ? 'Sluiten' : 'Annuleren'}
        </button>
        <button class="knop" disabled={!ingevuld || fouten.length > 0 || zelfde || bezig}>
          Opslaan
        </button>
      </div>
    </form>
  );
}

// ---- toevoegen -----------------------------------------------------------------------------------

export function Zoek(p: { gegevens: Pick<WensGegevens, 'inventaris'>; onKies: (intnr: string) => void }) {
  const [vraag, setVraag] = useState('');
  const treffers = zoekInOverzicht(p.gegevens.inventaris, vraag);
  return (
    <>
      <label class="pc-wens-zoek">
        Zoek in het overzicht op naam of intern nummer
        <input type="search" autoFocus value={vraag} onInput={(e) => setVraag(e.currentTarget.value)} />
      </label>
      <ul class="pc-wens-treffers" aria-label="Gevonden artikelen">
        {treffers.map((t) => (
          <li key={t.intnr}>
            <button type="button" onClick={() => p.onKies(t.intnr)}>
              <b>{t.naam}</b>
              <span class="hint">{[t.verpakkingTekst, t.intnr].filter(Boolean).join(' · ')}</span>
            </button>
          </li>
        ))}
      </ul>
      {vraag.trim().length > 1 && !treffers.length && <p class="hint">Niet gevonden in het overzicht.</p>}
    </>
  );
}

function Toevoegen(p: { regels: WensRegel[]; gegevens: WensGegevens; onSluit: () => void; onBestaand: (id: string) => void }) {
  const { gegevens: g } = p;
  const [intnr, setIntnr] = useState<string>();
  if (intnr) return <NieuweWens intnr={intnr} gegevens={g} onSluit={p.onSluit} />;
  return (
    <Sheet titel="Wens toevoegen" onSluit={p.onSluit}>
      {!g.inventaris.length ? (
        <p class="sheet-tekst">Lees eerst een Inventarisatie-overzicht in. Daarin zoek je het artikel op.</p>
      ) : (
        <Zoek
          gegevens={g}
          onKies={(nr) => {
            const er = p.regels.find((r) => r.intnr === nr);
            if (er) p.onBestaand(er.record.id);
            else setIntnr(nr);
          }}
        />
      )}
    </Sheet>
  );
}

function NieuweWens(p: { intnr: string; naam?: string; gegevens: WensGegevens; onSluit: () => void }) {
  const { intnr, gegevens: g } = p;
  const art = g.inventaris.find((r) => r.intnr === intnr);
  // dezelfde regels als in de tabel: zo is de stand van nu op één manier bepaald
  const huidig = useMemo(
    () => wensRegels([{ id: 'x', wens: { id: 'x', intnr, minimum: 0, wijze: 'A', gemaakt: 0, gewijzigd: 0 } }], g)[0].huidig,
    [intnr, g],
  );
  return (
    <Sheet titel={art?.naam ?? p.naam ?? intnr} sub={[art?.verpakkingTekst, intnr].filter(Boolean).join(' · ')} onSluit={p.onSluit}>
      <p class="pc-wens-nu">
        Nu in Pharmacom: <b>{huidig ? instellingTekst(huidig) : art ? 'verschilt per lokatie' : 'niet bekend'}</b>
      </p>
      <WensFormulier
        huidigeWijze={huidig?.wijze}
        onAnnuleer={p.onSluit}
        onBewaar={(w) => bewaarWensPc({ intnr, zi: g.assortiment.find((a) => a.intnr === intnr)?.zi }, w).then(p.onSluit)}
      />
    </Sheet>
  );
}

// ---- vanuit de telling ---------------------------------------------------------------------------

/** Alles wat de telling nodig heeft om een wens te laten zien en in te vullen. */
export interface WensenBijTelling {
  regels: WensRegel[];
  gegevens: WensGegevens;
}

/** Eén artikel: is er al een wens, dan die; anders een nieuwe. */
export function WensVenster(p: WensenBijTelling & { intnr: string; naam: string; onSluit: () => void }) {
  // vastgehouden vanaf het openen: na het opslaan mag het venster niet nog even omspringen naar de bestaande wens
  const [er] = useState(() => p.regels.find((r) => r.intnr === p.intnr)?.record.id);
  const r = er && p.regels.find((x) => x.record.id === er);
  if (r) return <WensDetail r={r} regels={p.regels} gegevens={p.gegevens} onSluit={p.onSluit} />;
  return <NieuweWens intnr={p.intnr} naam={p.naam} gegevens={p.gegevens} onSluit={p.onSluit} />;
}

/** De cel in de telling. De klik gaat naar de rij, zodat je overal op de regel kunt klikken. */
export function WensKnop(p: { regels: WensRegel[]; intnr?: string; naam: string }) {
  if (!p.intnr) return <>—</>;
  const r = p.regels.find((x) => x.intnr === p.intnr);
  return (
    <>
      <button type="button" class="pc-klein" aria-label={`Gewenste voorraad van ${p.naam} ${r ? 'bekijken of wijzigen' : 'invullen'}`}>
        {r ? wensKort(r.wens) : 'Invullen'}
      </button>
      {r && <span class="hint">{WENS_STATUS[r.status]}</span>}
    </>
  );
}
/** Tekst selecteren om te kopiëren is geen klik op de regel. */
export const wensRij = (open: () => void) => ({
  class: 'pc-rij-klik',
  onClick: () => {
    if (!getSelection()?.toString()) open();
  },
});
