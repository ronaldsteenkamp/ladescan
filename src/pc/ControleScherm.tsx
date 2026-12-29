/** Telling naast het overzicht: tabbladen, goedkeuren en een opdracht maken. */
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { MetaWaarden } from '../lib/db';
import { meldFout } from '../lib/fouten';
import { vervallenTekst } from '../lib/overzicht';
import { getalTekst, hoeveelheidTekst } from '../lib/rekenregel';
import type { InventarisRegel } from '../lib/types';
import { afboekTekst, receptTekst, verschilTekst, type NietGeteld } from '../lib/voorraadvergelijking';
import { Sheet, TweeTikKnop } from '../ui/common';
import { bevestig, Leeg, Melding, Tabs } from '../ui/ds';
import { VerwerktTabel, verwerkteRegels } from './Autorunner';
import { boekingTekst } from './Opdrachten';
import type { LogRegel } from './runner/logboek';
import {
  beginTelling,
  boekingen,
  controleer,
  isGoedTeKeuren,
  maakOpdracht,
  opVoorraad,
  rapportTijd,
  rapportWaarschuwingen,
  verlopenGoedkeuringen,
  type ControleRegel,
  type Opdracht,
  type Opiaten,
  type Tab,
  type Volgorde,
} from './controle';
import type { PcInstellingen } from './instellingen';
import { Stap } from './Stap';
import { WensKnop, wensRij, WensVenster, type WensenBijTelling } from './Wensen';
import {
  bewaarOpdracht,
  keurGoed,
  markeerVervallen,
  trekGoedkeuringIn,
  verwijderTelling,
  wijsAf,
  zetLokaties,
  zetTerug,
  type TellingRecord,
} from './opslag';

interface Props {
  tellingen: TellingRecord[];
  inventaris: InventarisRegel[];
  assortiment: Map<string, string>;
  opdrachten: Opdracht[];
  log: LogRegel[];
  opiaten: Opiaten;
  meta: MetaWaarden['laatsteInventarisatie'] | undefined;
  inst: PcInstellingen;
  wensen: WensenBijTelling;
  nu: number;
}
const probeer = (bij: string, p: Promise<unknown>) => void p.catch((e: unknown) => meldFout(bij, e, { bewaard: false }));

export function Controle(p: Props) {
  const [gekozen, setGekozen] = useState<string>();
  const t = p.tellingen.find((x) => x.id === gekozen) ?? p.tellingen[0];
  if (!t)
    return (
      <Stap nr={3} titel="Controleren">
        <Leeg>Er is nog geen telling. Koppel de telefoon of open een telbestand.</Leeg>
      </Stap>
    );
  return (
    <>
      {p.tellingen.length > 1 && (
        <label class="pc-kies">
          Telling
          <select value={t.id} onChange={(e) => setGekozen(e.currentTarget.value)}>
            {p.tellingen.map((x) => (
              <option key={x.id} value={x.id}>
                {x.stand.telling.naam} ({x.stand.dozen.length} doosjes)
              </option>
            ))}
          </select>
        </label>
      )}
      <Telling key={t.id} {...p} t={t} />
    </>
  );
}

function Telling(p: Props & { t: TellingRecord }) {
  const { t, inventaris, nu } = p;
  const { stand } = t;
  const [tab, setTab] = useState<Tab>('verschillen');
  const [selectie, setSelectie] = useState<Set<string>>(new Set());
  const [groot, setGroot] = useState<ControleRegel[]>();
  const [klaar, setKlaar] = useState(false);
  const [wens, setWens] = useState<{ intnr: string; naam: string }>();
  // blijft staan bij het wisselen van tabblad
  const [volgorde, setVolgorde] = useState<Volgorde>();
  const openWens = (intnr: string, naam: string) => setWens({ intnr, naam });

  const c = useMemo(
    () =>
      controleer({
        stand,
        inventaris,
        assortiment: p.assortiment,
        lokaties: t.lokaties,
        goedkeuringen: t.goedkeuringen,
        afwijzingen: t.afwijzingen,
        opiaten: p.opiaten,
        opdrachten: p.opdrachten,
        log: p.log,
        rapportTijd: rapportTijd(p.meta?.rapportDatum),
        grootVanaf: p.inst.grootVanaf,
      }),
    // nu: om middernacht kan een doosje vervallen zijn
    [t, inventaris, p.assortiment, p.opdrachten, p.log, p.meta?.rapportDatum, p.opiaten.bekend, p.opiaten.intnrs.size, p.inst, nu],
  );

  // goedgekeurd, maar daarna veranderd: de goedkeuring vervalt voorgoed
  useEffect(() => {
    const weg = verlopenGoedkeuringen(c.regels, t.goedkeuringen);
    if (weg.length)
      probeer('het bijwerken van de goedkeuringen', markeerVervallen(t.id, new Map(weg.map((k) => [k, t.goedkeuringen[k].vinger]))));
  }, [c, t]);

  const per = (x: Tab) => c.regels.filter((r) => r.tab === x);
  const verwerkt = verwerkteRegels(p.opdrachten, p.log, t.id);
  const goed = c.regels.filter((r) => r.goedgekeurd);
  const teKeuren = c.regels.filter(isGoedTeKeuren);
  const gekozen = teKeuren.filter((r) => selectie.has(r.regel.sleutel));
  const tijd = rapportTijd(p.meta?.rapportDatum);
  const waarschuwingen = inventaris.length ? rapportWaarschuwingen(tijd, beginTelling(stand), nu, p.inst.rapportUren) : [];

  function leg(regels: ControleRegel[]) {
    setSelectie(new Set());
    setGroot(undefined);
    probeer('het goedkeuren', keurGoed(t.id, regels, c.lokaties));
  }
  function keur(regels: ControleRegel[]) {
    if (regels.some((r) => r.groot)) setGroot(regels);
    else leg(regels);
  }
  const wissel = (k: string) =>
    setSelectie((s) => {
      const n = new Set(s);
      if (!n.delete(k)) n.add(k);
      return n;
    });

  const titel = `${stand.telling.naam} · ${stand.dozen.length} doosjes`;
  if (!inventaris.length)
    return (
      <Stap nr={3} titel={titel}>
        <Leeg>Kies het Inventarisatie-overzicht om de telling te vergelijken.</Leeg>
      </Stap>
    );
  const rijen = tab === 'niet_geteld' || tab === 'verwerkt' ? [] : opVoorraad(per(tab), volgorde, (r) => r.regel.pharmacom);
  return (
    <Stap
      nr={3}
      titel={titel}
      sub={
        <>
          Overzicht van {p.meta?.rapportDatum ?? 'onbekende tijd'} · telling begonnen{' '}
          {new Date(beginTelling(stand)).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' })}
          {stand.telling.afgerond ? ' · afgerond' : ' · nog niet afgerond op de telefoon'}
        </>
      }
    >
      <Tabs<Tab>
        label="Uitslag"
        waarde={tab}
        onKies={setTab}
        opties={[
          ['verschillen', 'Verschillen', per('verschillen').length],
          ['gelijk', 'Gelijk', per('gelijk').length],
          ['verrekend', 'Verrekend met recept', per('verrekend').length],
          ['niet_geteld', 'Niet geteld', c.vergelijking.nietGeteld.length],
          ['handmatig', 'Handmatig bekijken', per('handmatig').length],
          ['verwerkt', 'Verwerkt', verwerkt.length],
        ]}
      />
      {tab === 'verschillen' && rijen.length > 0 && (
        <div class="pc-acties">
          <button type="button" class="knop-tweede" disabled={!gekozen.length} onClick={() => keur(gekozen)}>
            Selectie goedkeuren ({gekozen.length})
          </button>
          <button type="button" class="knop" disabled={!goed.length} onClick={() => setKlaar(true)}>
            Opdracht maken ({goed.length})
          </button>
        </div>
      )}
      {tab === 'handmatig' && (
        <OokGeteld
          alleenOp={c.alleenOp}
          onKies={(l) => probeer('het kiezen van de lokatie', zetLokaties(t.id, [...c.lokaties, l].sort()))}
        />
      )}
      {tab === 'niet_geteld' ? (
        <NietGeteldTabel
          regels={opVoorraad(c.vergelijking.nietGeteld, volgorde, (n) => n)}
          volgorde={volgorde}
          onVolgorde={setVolgorde}
          opRecept={c.vergelijking.alleenOpRecept.length}
          wensen={p.wensen.regels}
          onWens={openWens}
        />
      ) : tab === 'verwerkt' && verwerkt.length ? (
        <VerwerktTabel regels={verwerkt} wensen={p.wensen.regels} onWens={openWens} />
      ) : rijen.length ? (
        <Tabel
          regels={rijen}
          volgorde={volgorde}
          onVolgorde={setVolgorde}
          kies={
            tab === 'verschillen'
              ? { selectie, wissel, teKeuren, alles: (aan) => setSelectie(new Set(aan ? teKeuren.map((r) => r.regel.sleutel) : [])) }
              : undefined
          }
          wens={tab === 'gelijk' || tab === 'verrekend' ? { regels: p.wensen.regels, open: openWens } : undefined}
          keur={(r) => keur([r])}
          trekIn={(r) => probeer('het intrekken', trekGoedkeuringIn(t.id, r.regel.sleutel))}
          wijsAf={(r) => {
            // anders staat het vinkje er na terugzetten nog
            if (selectie.has(r.regel.sleutel)) wissel(r.regel.sleutel);
            probeer('het afwijzen', wijsAf(t.id, r, c.lokaties));
          }}
          zetTerug={(r) => probeer('het terugzetten', zetTerug(t.id, r.regel.sleutel))}
        />
      ) : (
        <Leeg>{tab === 'verwerkt' ? 'Hier komt wat de autorunner in Pharmacom heeft verwerkt.' : 'Geen regels.'}</Leeg>
      )}
      <TweeTikKnop
        class="knop-tekst gevaar"
        label="Telling van deze pc verwijderen"
        bevestig="Echt verwijderen?"
        onBevestig={() => probeer('het verwijderen', verwijderTelling(t.id))}
      />
      {wens && <WensVenster key={wens.intnr} {...p.wensen} {...wens} onSluit={() => setWens(undefined)} />}
      {groot && <GroteVerschillen regels={groot} grens={p.inst.grootVanaf} onSluit={() => setGroot(undefined)} onGoed={() => leg(groot)} />}
      {klaar && (
        <OpdrachtMaken
          aantal={goed.length}
          bekend={p.opiaten.bekend}
          tijd={tijd}
          waarschuwingen={[
            // één melding: ze gaan over hetzelfde overzicht
            ...(waarschuwingen.length ? [[...waarschuwingen, 'Maak liefst een nieuw overzicht.'].join(' ')] : []),
            ...(stand.telling.afgerond ? [] : ['De telling is op de telefoon nog niet afgerond. Er kunnen nog doosjes bij komen.']),
          ]}
          onSluit={() => setKlaar(false)}
          onMaak={async () => {
            const o = maakOpdracht({ stand, regels: c.regels, inventaris, opiaten: p.opiaten, rapportTijd: tijd, nu: Date.now() });
            await bewaarOpdracht(o, stand.volgnr);
            setKlaar(false);
            bevestig(`Opdracht ${o.nummer} gemaakt`);
          }}
        />
      )}
    </Stap>
  );
}

/** Hoort een plek toch bij de telling, bijvoorbeeld een kleine koelkast? Alleen de gebruiker weet of die helemaal geteld is. */
function OokGeteld(p: { alleenOp: Map<string, number>; onKies: (l: string) => void }) {
  return (
    <>
      {[...p.alleenOp].sort().map(([l, n]) => (
        <p key={l} class="pc-ook-geteld">
          {n === 1 ? '1 product staat' : `${n} producten staan`} in Pharmacom alleen op {l}.
          <button type="button" class="pc-klein" onClick={() => p.onKies(l)}>
            {l} is ook geteld
          </button>
        </p>
      ))}
    </>
  );
}

interface Sortering {
  volgorde: Volgorde;
  onVolgorde: (v: Volgorde) => void;
}

/** Klikken: hoogste voorraad bovenaan, dan de laagste, dan weer op naam. */
function VoorraadKop({ volgorde, onVolgorde }: Sortering) {
  return (
    <th aria-sort={volgorde && (volgorde === 'hoog' ? 'descending' : 'ascending')}>
      <button
        type="button"
        class="pc-sorteer"
        title="Sorteren op voorraad in Pharmacom"
        onClick={() => onVolgorde(volgorde === 'hoog' ? 'laag' : volgorde ? undefined : 'hoog')}
      >
        Pharmacom <span aria-hidden="true">{volgorde === 'hoog' ? '▼' : volgorde ? '▲' : '↕'}</span>
      </button>
    </th>
  );
}

function Tabel(
  props: Sortering & {
    regels: ControleRegel[];
    kies?: { selectie: Set<string>; wissel: (k: string) => void; teKeuren: ControleRegel[]; alles: (aan: boolean) => void };
    /** alleen waar er aan de voorraad niets meer te doen is */
    wens?: { regels: WensenBijTelling['regels']; open: (intnr: string, naam: string) => void };
    keur: (r: ControleRegel) => void;
    trekIn: (r: ControleRegel) => void;
    wijsAf: (r: ControleRegel) => void;
    zetTerug: (r: ControleRegel) => void;
  },
) {
  const { kies } = props;
  return (
    <div class="pc-schuif">
      <table class="pc-tabel" aria-label="Regels">
        <thead>
          <tr>
            {kies && (
              <th>
                <input
                  type="checkbox"
                  aria-label="Alles selecteren"
                  disabled={!kies.teKeuren.length}
                  checked={kies.teKeuren.length > 0 && kies.teKeuren.every((r) => kies.selectie.has(r.regel.sleutel))}
                  onChange={(e) => kies.alles(e.currentTarget.checked)}
                />
              </th>
            )}
            <th>Product</th>
            <th>Geteld</th>
            <VoorraadKop volgorde={props.volgorde} onVolgorde={props.onVolgorde} />
            <th>Verschil</th>
            <th>Doelstand</th>
            {kies && <th>Goedkeuren</th>}
            {props.wens && <th>Gewenste voorraad</th>}
          </tr>
        </thead>
        <tbody>
          {props.regels.map((r) => {
            const { regel } = r;
            const s = regel.pharmacom;
            const b = s?.berekening;
            // alleen als zeker is welk artikel het is
            const intnr = s?.artikelen.length === 1 ? s.artikelen[0].intnr : undefined;
            return (
              <tr
                key={regel.sleutel}
                class={r.afgewezen ? 'pc-afgewezen' : undefined}
                {...(props.wens && intnr && wensRij(() => props.wens!.open(intnr, regel.naam)))}
              >
                {kies && (
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`${regel.naam} selecteren`}
                      disabled={!isGoedTeKeuren(r)}
                      checked={isGoedTeKeuren(r) && kies.selectie.has(regel.sleutel)}
                      onChange={() => kies.wissel(regel.sleutel)}
                    />
                  </td>
                )}
                <td>
                  <b class="pc-naam">{regel.naam}</b>
                  <span class="hint">
                    {[s?.artikelen.map((a) => a.intnr).join(', '), s?.lokaties.join(', '), regel.vakken.join(', ')]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </td>
                <td>
                  {regel.invoerVerp} verp.{regel.invoerLos ? ` + ${getalTekst(regel.invoerLos)} los` : ''}
                  {vervallenTekst(regel.vervallen) && <span class="hint">{vervallenTekst(regel.vervallen)}</span>}
                </td>
                <td>
                  {s ? `${s.vol} verp.${s.los ? ` + ${getalTekst(s.los)} los` : ''}` : 'niet gevonden'}
                  {s && s.opRecept > 0 && <span class="hint">{getalTekst(s.opRecept)} op recept</span>}
                  {s && s.lokaties.length > 0 && s.elders.length > 0 && (
                    <span class="hint">
                      ook op {s.elders.map((e) => `${e.lokatie}: ${e.vol} verp.${e.los ? ` + ${getalTekst(e.los)} los` : ''}`).join(', ')}
                    </span>
                  )}
                </td>
                <td>
                  {s ? <b class="pc-verschil">{verschilTekst(s)}</b> : '—'}
                  {s && <span class="hint">{[...afboekTekst(s), ...receptTekst(s)].join(' · ')}</span>}
                  {r.tab === 'verschillen' && b && <span class="hint">{boekingTekst(boekingen(b))}</span>}
                  {r.tab === 'handmatig' && <span class="hint">{s ? s.redenen.join(', ') : 'niet gevonden in het overzicht'}</span>}
                </td>
                <td>{b && r.tab !== 'handmatig' ? hoeveelheidTekst(b.doelstand, b.verpakking) : '—'}</td>
                {kies && (
                  <td>
                    {r.inOpdracht ? (
                      <span class="pc-label">in opdracht {r.inOpdracht}</span>
                    ) : r.opiaat ? (
                      <span class="pc-label">Opiaat: zelf verwerken</span>
                    ) : r.afgewezen ? (
                      <div class="pc-keuze">
                        <span class="pc-label">Afgewezen</span>
                        <button type="button" class="pc-klein" aria-label={`${regel.naam} terugzetten`} onClick={() => props.zetTerug(r)}>
                          Terugzetten
                        </button>
                      </div>
                    ) : (
                      <>
                        <div class="pc-keuze">
                          {r.goedgekeurd ? (
                            <button
                              type="button"
                              class="pc-klein goed"
                              title="Klik om de goedkeuring in te trekken"
                              aria-label={`Goedkeuring van ${regel.naam} intrekken`}
                              onClick={() => props.trekIn(r)}
                            >
                              ✓ Goedgekeurd
                            </button>
                          ) : (
                            <button type="button" class="pc-klein" aria-label={`${regel.naam} goedkeuren`} onClick={() => props.keur(r)}>
                              Goedkeuren
                            </button>
                          )}
                          <button
                            type="button"
                            class="pc-klein"
                            title="Komt niet in een opdracht"
                            aria-label={`${regel.naam} afwijzen`}
                            onClick={() => props.wijsAf(r)}
                          >
                            Afwijzen
                          </button>
                        </div>
                        {r.goedkeuringVervallen && <span class="hint pc-let-op">Goedkeuring vervallen: er is iets veranderd</span>}
                        {r.afwijzingVervallen && <span class="hint pc-let-op">Was afgewezen, maar er is iets veranderd: kijk opnieuw</span>}
                      </>
                    )}
                  </td>
                )}
                {props.wens && (
                  <td>
                    <WensKnop regels={props.wens.regels} intnr={intnr} naam={regel.naam} />
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function NietGeteldTabel({
  regels,
  opRecept,
  wensen,
  onWens,
  volgorde,
  onVolgorde,
}: Sortering & {
  regels: NietGeteld[];
  opRecept: number;
  wensen: WensenBijTelling['regels'];
  onWens: (intnr: string, naam: string) => void;
}) {
  return (
    <>
      <p class="hint">
        Staat in Pharmacom, maar is niet gescand. Dat betekent niet dat het er niet ligt: deze artikelen worden nooit vanzelf op 0 gezet.
        {opRecept > 0 && ` Daarnaast staan er ${opRecept} artikelen zonder voorraad alleen op recept.`}
      </p>
      {regels.length ? (
        <div class="pc-schuif">
          <table class="pc-tabel" aria-label="Niet geteld">
            <thead>
              <tr>
                <th>Artikel</th>
                <th>Verpakking</th>
                <th>Lokatie</th>
                <VoorraadKop volgorde={volgorde} onVolgorde={onVolgorde} />
                <th>Gewenste voorraad</th>
              </tr>
            </thead>
            <tbody>
              {regels.map((n) => (
                <tr key={n.intnr} {...wensRij(() => onWens(n.intnr, n.naam))}>
                  <td>
                    <b class="pc-naam">{n.naam}</b>
                    <span class="hint">{n.intnr}</span>
                  </td>
                  <td>{n.verpakkingTekst ?? '—'}</td>
                  <td>{n.lokaties.join(', ')}</td>
                  <td>
                    {n.vol} verp.{n.los ? ` + ${getalTekst(n.los)} los` : ''}
                  </td>
                  <td>
                    <WensKnop regels={wensen} intnr={n.intnr} naam={n.naam} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Leeg>Alles op de getelde lokaties is gescand.</Leeg>
      )}
    </>
  );
}

function GroteVerschillen(props: { regels: ControleRegel[]; grens: number; onSluit: () => void; onGoed: () => void }) {
  const groot = props.regels.filter((r) => r.groot);
  const rest = props.regels.length - groot.length;
  return (
    <Sheet titel="Groot verschil: klopt dit?" sub={`Meer dan ${getalTekst(props.grens)} verpakkingen verschil`} onSluit={props.onSluit}>
      <ul class="pc-lijst">
        {groot.map((r) => (
          <li key={r.regel.sleutel}>
            <b>{r.regel.naam}</b>: {verschilTekst(r.regel.pharmacom!)}
          </li>
        ))}
      </ul>
      <p class="hint">
        Kijk of er nog doosjes in een andere lade liggen.{rest > 0 && ` De andere ${rest} geselecteerde regels worden ook goedgekeurd.`}
      </p>
      <div class="knoppen">
        <button type="button" class="knop-tweede" onClick={props.onSluit}>
          Annuleren
        </button>
        <button type="button" class="knop" onClick={props.onGoed}>
          Klopt, goedkeuren
        </button>
      </div>
    </Sheet>
  );
}

function OpdrachtMaken(props: {
  aantal: number;
  bekend: boolean;
  tijd?: number;
  waarschuwingen: string[];
  onSluit: () => void;
  onMaak: () => Promise<void>;
}) {
  const [fout, setFout] = useState<string>();
  const [bezig, setBezig] = useState(false);
  async function maak() {
    setBezig(true);
    try {
      await props.onMaak();
    } catch (e) {
      setFout((e as Error).message);
      setBezig(false);
    }
  }
  return (
    <Sheet titel="Opdracht maken" onSluit={props.onSluit}>
      <p class="sheet-tekst">
        {props.aantal === 1 ? 'De goedgekeurde regel wordt' : `De ${props.aantal} goedgekeurde regels worden`} vastgelegd op deze pc. Er
        verandert niets in Pharmacom.
      </p>
      {props.waarschuwingen.map((w) => (
        <Melding key={w} soort="binnenkort">
          {w}
        </Melding>
      ))}
      {!props.bekend && (
        <Melding soort="fout" role="alert">
          Ladescan weet niet welke artikelen opiaten zijn. Staat elke lokatie die je bij Instellingen → Opiaten hebt aangewezen ook in dit
          overzicht?
        </Melding>
      )}
      {props.tijd === undefined && (
        <Melding soort="fout" role="alert">
          Van dit overzicht is geen tijd bekend. Lees een nieuw overzicht in.
        </Melding>
      )}
      {fout && (
        <Melding soort="fout" role="alert">
          {fout}
        </Melding>
      )}
      <div class="knoppen">
        <button type="button" class="knop-tweede" onClick={props.onSluit}>
          Annuleren
        </button>
        <button type="button" class="knop" disabled={bezig || !props.bekend || props.tijd === undefined} onClick={() => void maak()}>
          Vastleggen
        </button>
      </div>
    </Sheet>
  );
}
