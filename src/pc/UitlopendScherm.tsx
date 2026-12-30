/**
 * Uitlopende artikelen op de pc: een Excel-lijst inlezen, in Pharmacom laten nakijken wat er in rubriek 10 staat, en wat op J
 * staat op U laten zetten. Eerst nakijken is verplicht: dat is hier de proefronde.
 */
import { CircleAlert, Info } from 'lucide-preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { meldFout } from '../lib/fouten';
import type { AssortimentArtikel, InventarisRegel } from '../lib/types';
import { leesXlsx } from '../lib/xlsx';
import { Sheet, TweeTikKnop } from '../ui/common';
import { I, Kopieer, Leeg, Melding, Tabs } from '../ui/ds';
import type { Opiaten } from './controle';
import { heeftHost } from './host';
import { haalUitlopendWeg, keurUitlopendGoed, trekUitlopendIn, voegUitlopendToe } from './opslag';
import { haalProfiel } from './runner/machine';
import type { Profiel } from './runner/profiel';
import { startUitlopend, useOphaal, useRonde, vraagPauze, vraagStop } from './runner/ronde';
import { uitlopendBezwaren, type UitlopendModus } from './runner/uitlopend';
import {
  leesUitlopendLijst,
  UITLOPEND_STATUS,
  uitlopendRijen,
  type UitlopendRecord,
  type UitlopendRij,
  type UitlopendStatus,
} from './uitlopend';
import { Zoek } from './Wensen';

const artikelen = (n: number) => `${n} ${n === 1 ? 'artikel' : 'artikelen'}`;
const tijd = (t: number) => new Date(t).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' });
/** de letters die er nu staan, zoals: T of N */
const letters = (l: UitlopendRij[]) => [...new Set(l.map((r) => r.record.gelezen!.waarde))].sort().join(' of ');
type Filter = 'alle' | UitlopendStatus;

export function Uitlopend(p: {
  records: UitlopendRecord[];
  inventaris: InventarisRegel[];
  assortiment: AssortimentArtikel[];
  opiaten: Opiaten;
}) {
  const rijen = useMemo(
    () => uitlopendRijen(p.records, { inventaris: p.inventaris, assortiment: p.assortiment, opiaten: p.opiaten.intnrs }),
    [p.records, p.inventaris, p.assortiment, p.opiaten],
  );
  const [filter, setFilter] = useState<Filter>('alle');
  const [selectie, setSelectie] = useState<Set<string>>(new Set());
  const [melding, setMelding] = useState<{ goed: boolean; tekst: string }>();
  const [zoek, setZoek] = useState(false);
  const bezig = !!useRonde()?.bezig;

  const per = (s: UitlopendStatus) => rijen.filter((r) => r.status === s);
  const statussen = (Object.keys(UITLOPEND_STATUS) as UitlopendStatus[]).filter((s) => per(s).length);
  const gekozenFilter = filter !== 'alle' && statussen.includes(filter) ? filter : 'alle';
  const zicht = gekozenFilter === 'alle' ? rijen : per(gekozenFilter);
  const gekozen = zicht.filter((r) => selectie.has(r.record.id));
  const wissel = (id: string) =>
    setSelectie((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  const goedTeKeuren = (gekozen.length ? gekozen : gekozenFilter === 'handmatig' ? zicht : []).filter((r) => r.goedTeKeuren);
  const keur = (l: UitlopendRij[]) =>
    void keurUitlopendGoed(l.map((r) => ({ id: r.record.id, intnr: r.artikel!.internNummer, waarde: r.record.gelezen!.waarde }))).catch(
      (e: unknown) => meldFout('het goedkeuren', e, { bewaard: false }),
    );

  async function open(f: File) {
    setMelding(undefined);
    try {
      const { artikelen: l, ongeldig } = leesUitlopendLijst(await leesXlsx(f));
      const nieuw = await voegUitlopendToe(l);
      setMelding({
        goed: true,
        tekst: [
          `${artikelen(l.length)} gelezen, ${nieuw} nieuw in de lijst.`,
          ...(ongeldig ? [`${ongeldig} ${ongeldig === 1 ? 'regel' : 'regels'} zonder geldig ZI-nummer overgeslagen.`] : []),
        ].join(' '),
      });
    } catch (e) {
      setMelding({ goed: false, tekst: (e as Error).message });
    }
  }

  return (
    <section class="pc-stap" aria-labelledby="uitlopend-kop">
      <header class="pc-stap-kop pc-wens-kop">
        <div>
          <h2 id="uitlopend-kop">Uitlopend</h2>
          <p class="hint">
            Zet artikelen in Pharmacom op uitlopend (rubriek 10 op U). De voorraad en de bestelwaarden blijven zoals ze zijn.
          </p>
        </div>
        <div class="knoppen">
          <button type="button" class="knop-tweede" onClick={() => setZoek(true)}>
            Artikel toevoegen
          </button>
          <label class="knop-tweede bestand-knop">
            Lijst openen
            <input
              type="file"
              hidden
              accept=".xlsx"
              aria-label="Lijst met uitlopende artikelen kiezen"
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (f) void open(f);
              }}
            />
          </label>
        </div>
      </header>
      <div class="pc-stap-inhoud">
        {melding && (
          <Melding soort={melding.goed ? 'info' : 'binnenkort'} role={melding.goed ? 'status' : 'alert'}>
            {melding.tekst}
          </Melding>
        )}
        {!rijen.length ? (
          <Leeg>
            Er staan nog geen artikelen in. Klik op <b>Lijst openen</b> en kies een Excel-bestand met een kolom ZI-nummer.
          </Leeg>
        ) : (
          <>
            <Tabs<Filter>
              label="Status"
              waarde={gekozenFilter}
              onKies={setFilter}
              opties={[
                ['alle', 'Alle', rijen.length],
                ...statussen.map((s): [Filter, string, number] => [s, UITLOPEND_STATUS[s], per(s).length]),
              ]}
            />
            <Knoppen
              rijen={gekozen.length ? gekozen : zicht}
              gekozen={gekozen.length > 0}
              opiaten={p.opiaten}
              klaar={() => setSelectie(new Set())}
            />
            {(gekozen.length > 0 || goedTeKeuren.length > 0) && !bezig && (
              <div class="pc-acties">
                {goedTeKeuren.length > 0 && (
                  <TweeTikKnop
                    class="knop-tweede"
                    label={`Goedkeuren (${goedTeKeuren.length})`}
                    aria={`${artikelen(goedTeKeuren.length)} goedkeuren`}
                    bevestig={`Zeker? ${letters(goedTeKeuren)} mag U worden`}
                    onBevestig={() => {
                      setSelectie(new Set());
                      keur(goedTeKeuren);
                    }}
                  />
                )}
                {gekozen.length > 0 && (
                  <TweeTikKnop
                    class="knop-tweede"
                    label={`Uit de lijst halen (${gekozen.length})`}
                    aria={`${artikelen(gekozen.length)} uit de lijst halen`}
                    bevestig="Zeker? In Pharmacom verandert niets"
                    onBevestig={() => {
                      setSelectie(new Set());
                      void haalUitlopendWeg(gekozen.map((r) => r.record.id)).catch((e: unknown) =>
                        meldFout('het weghalen uit de lijst', e, { bewaard: false }),
                      );
                    }}
                  />
                )}
              </div>
            )}
            <div class="pc-schuif">
              <table class="pc-tabel" aria-label="Uitlopende artikelen">
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox"
                        aria-label="Alles selecteren"
                        checked={gekozen.length === zicht.length}
                        onChange={(e) => setSelectie(new Set(e.currentTarget.checked ? zicht.map((r) => r.record.id) : []))}
                      />
                    </th>
                    <th>Middel</th>
                    <th>ZI-nummer</th>
                    <th>Rubriek 10</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {zicht.map((r) => (
                    <Rij
                      key={r.record.id}
                      r={r}
                      bezig={bezig}
                      gekozen={selectie.has(r.record.id)}
                      wissel={() => wissel(r.record.id)}
                      keur={() => keur([r])}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      {zoek && (
        <Sheet titel="Artikel toevoegen" onSluit={() => setZoek(false)}>
          {!p.inventaris.length ? (
            <p class="sheet-tekst">Lees eerst een Inventarisatie-overzicht in. Daarin zoek je het artikel op.</p>
          ) : (
            <Zoek
              gegevens={{ inventaris: p.inventaris }}
              onKies={(intnr) => {
                setZoek(false);
                const naam = p.inventaris.find((r) => r.intnr === intnr)!.naam;
                if (rijen.some((r) => r.artikel?.internNummer === intnr))
                  return setMelding({ goed: true, tekst: `${naam} staat al in de lijst.` });
                void voegUitlopendToe([{ id: `nr-${intnr}`, intnr, naam }]).then(
                  () => setMelding({ goed: true, tekst: `${naam} staat in de lijst.` }),
                  (e: unknown) => meldFout('het toevoegen aan de lijst', e, { bewaard: false }),
                );
              }}
            />
          )}
        </Sheet>
      )}
    </section>
  );
}

const KLEUR: Record<UitlopendStatus, string> = {
  klaar: 'ws-nieuw',
  controleren: 'ws-nieuw',
  handmatig: 'ws-handmatig',
  uitlopend: 'ws-uitlopend',
  onbekend: 'ws-afgewezen',
};

function Rij(p: { r: UitlopendRij; bezig: boolean; gekozen: boolean; wissel: () => void; keur: () => void }) {
  const { r } = p;
  const { gelezen, gezet, onzeker, zi } = r.record;
  const nr = r.artikel?.internNummer;
  // tijdens de ronde staat er al even dat het onzeker is; dat is pas iets voor de gebruiker als hij klaar is
  const loopt = p.bezig && !!onzeker;
  return (
    <tr>
      <td>
        <input type="checkbox" aria-label={`${r.naam} selecteren`} checked={p.gekozen} onChange={p.wissel} />
      </td>
      <td>
        <b class="pc-naam">{r.naam}</b>
        <span class="hint">{r.verpakking}</span>
        {nr && (
          <Kopieer waarde={nr} label={`intern nummer ${nr}`} class="pc-kopieer">
            {nr}
          </Kopieer>
        )}
      </td>
      <td>{zi ?? '—'}</td>
      <td>
        {gelezen && gelezen.intnr === nr ? (
          <>
            <b>{gelezen.waarde || 'Leeg'}</b>
            <span class="hint">gelezen op {tijd(gelezen.op)}</span>
          </>
        ) : (
          '—'
        )}
      </td>
      <td>
        <span class={`pc-wens-status ${loopt ? 'ws-nieuw' : KLEUR[r.status]}`}>{loopt ? 'Bezig' : UITLOPEND_STATUS[r.status]}</span>
        {!loopt && r.reden && <span class="hint">{r.reden}</span>}
        {r.status === 'klaar' && gelezen?.waarde === '' && (
          <span class="hint">nog geen assortimentsgegevens; die maakt Ladescan dan aan</span>
        )}
        {r.goedTeKeuren && !p.bezig && (
          <button type="button" class="pc-klein goed" aria-label={`${r.naam} goedkeuren`} onClick={p.keur}>
            Goedkeuren
          </button>
        )}
        {r.goedgekeurd && r.status === 'klaar' && <span class="hint">goedgekeurd: {gelezen!.waarde} wordt U</span>}
        {r.goedgekeurd && r.status === 'klaar' && !p.bezig && (
          <button
            type="button"
            class="pc-klein"
            aria-label={`Goedkeuring van ${r.naam} intrekken`}
            onClick={() => void trekUitlopendIn(r.record.id).catch((e: unknown) => meldFout('het intrekken', e, { bewaard: false }))}
          >
            Intrekken
          </button>
        )}
        {r.status === 'uitlopend' && gezet && <span class="hint">gezet door Ladescan op {tijd(gezet.op)}</span>}
      </td>
    </tr>
  );
}

const isEigen = (m?: string): m is UitlopendModus => m === 'uitlopend_zetten' || m === 'uitlopend_kijken';

function Knoppen(p: { rijen: UitlopendRij[]; gekozen: boolean; opiaten: Opiaten; klaar: () => void }) {
  const ronde = useRonde();
  const ophalen = !!useOphaal()?.bezig;
  const eigen = ronde && isEigen(ronde.modus) ? ronde : undefined;
  const [profiel, setProfiel] = useState<Profiel>();
  const [fout, setFout] = useState<string>();
  const [vraag, setVraag] = useState<UitlopendModus>();
  useEffect(() => {
    haalProfiel().then(setProfiel, (e: Error) => setFout(e.message));
  }, []);

  const per = {
    // wat al is gelezen, hoeft niet nog een keer, behalve als het is aangevinkt
    uitlopend_kijken: p.rijen.filter((r) => r.leesbaar && (p.gekozen || r.status === 'controleren' || r.status === 'handmatig')),
    uitlopend_zetten: p.rijen.filter((r) => r.status === 'klaar'),
  };
  const mis = (modus: UitlopendModus) => [
    ...(heeftHost() ? [] : ['Dit werkt alleen in het programma Ladescan voor pc.']),
    ...(fout ? [fout] : []),
    ...(profiel
      ? uitlopendBezwaren({ modus, regels: per[modus].map((r) => r.artikel!), opiaten: p.opiaten, parameters: profiel.parameters })
      : []),
  ];
  const kan = (modus: UitlopendModus) => !ophalen && !ronde?.bezig && !!profiel && per[modus].length > 0 && !mis(modus).length;
  const redenen = [...new Set([...mis('uitlopend_kijken'), ...mis('uitlopend_zetten')])];
  const n = vraag ? per[vraag].length : 0;
  const anders = per.uitlopend_zetten.filter((r) => r.goedgekeurd);
  const leeg = per.uitlopend_zetten.filter((r) => r.record.gelezen?.waarde === '').length;

  if (eigen?.bezig)
    return (
      <div class="pc-runner" role="group" aria-label="Uitlopend in Pharmacom">
        <Melding soort="binnenkort" role="status">
          <b>{eigen.modus === 'uitlopend_zetten' ? 'Bezig met op uitlopend zetten' : 'Bezig met controleren'}</b>
          {eigen.van > 0 && ` · artikel ${eigen.n} van ${eigen.van}`}. Je kunt intussen in een ander programma doorwerken. Haal Pharmacom
          niet naar voren: dan stopt hij meteen. Noodstop: de toets Pause.
        </Melding>
        <div class="knoppen">
          <button type="button" class="knop-tweede" onClick={vraagPauze}>
            Pauze
          </button>
          <button type="button" class="knop-tweede" onClick={vraagStop}>
            Stop
          </button>
        </div>
      </div>
    );
  return (
    <div class="pc-runner" role="group" aria-label="Uitlopend in Pharmacom">
      {eigen?.einde && (
        <Melding soort={eigen.einde === 'klaar' ? 'info' : 'binnenkort'} role="status">
          {eigen.einde === 'klaar'
            ? `Klaar.${eigen.tekst ? ` ${eigen.tekst}` : ''}`
            : `${eigen.einde === 'gepauzeerd' ? 'Gepauzeerd' : 'Gestopt'}: ${eigen.tekst} Kijk welk scherm er in Pharmacom openstaat. Staat Stamgegevens nog open, sluit dat dan met Esc en niet met F8: met Esc wordt er niets opgeslagen. Zet Pharmacom daarna terug op het zoekscherm.`}
        </Melding>
      )}
      {vraag ? (
        <Melding soort="info">
          <p>
            {vraag === 'uitlopend_zetten' ? (
              <>
                <b>{artikelen(n)} op uitlopend zetten in Pharmacom?</b> Ladescan verandert alleen rubriek 10 in U, en leest daarna terug of
                het zo is opgeslagen.
                {anders.length > 0 && ` Bij ${artikelen(anders.length)} staat er nu ${letters(anders)}; dat heb je goedgekeurd.`}
                {leeg > 0 &&
                  ` Bij ${artikelen(leeg)} zijn er nog geen assortimentsgegevens. Die maakt Ladescan aan met wat Pharmacom zelf voorstelt: bestelhoeveelheid 0, groothandel en lokatie 000.`}
              </>
            ) : (
              <>
                <b>{artikelen(n)} controleren?</b> Ladescan leest rubriek 10 in Pharmacom en verandert niets.
              </>
            )}
          </p>
          <div class="knoppen">
            <button type="button" class="knop-tweede" onClick={() => setVraag(undefined)}>
              Annuleren
            </button>
            <button
              type="button"
              class="knop"
              autoFocus
              disabled={!kan(vraag)}
              onClick={() => {
                void startUitlopend(per[vraag], vraag, p.opiaten);
                setVraag(undefined);
                p.klaar();
              }}
            >
              Ja, {artikelen(n)} {vraag === 'uitlopend_zetten' ? 'op uitlopend zetten' : 'controleren'}
            </button>
          </div>
        </Melding>
      ) : (
        <div class="knoppen">
          <button
            type="button"
            class={per.uitlopend_zetten.length ? 'knop-tweede' : 'knop'}
            disabled={!kan('uitlopend_kijken')}
            aria-describedby="uitlopend-uitleg"
            onClick={() => setVraag('uitlopend_kijken')}
          >
            Alleen controleren ({per.uitlopend_kijken.length})
          </button>
          <button
            type="button"
            class={per.uitlopend_zetten.length ? 'knop' : 'knop-tweede'}
            disabled={!kan('uitlopend_zetten')}
            aria-describedby="uitlopend-uitleg"
            onClick={() => setVraag('uitlopend_zetten')}
          >
            Op uitlopend zetten ({per.uitlopend_zetten.length})
          </button>
        </div>
      )}
      <ul class="pc-punten" id="uitlopend-uitleg">
        {redenen.map((m) => (
          <li key={m} class="mis">
            <I als={CircleAlert} maat={16} />
            {m}
          </li>
        ))}
        <li>
          <I als={Info} maat={16} />
          Controleer eerst. Wat dan nog op J staat of nog geen assortimentsgegevens heeft, kan daarna op uitlopend. Een andere letter mag
          pas nadat je die bij Handmatig bekijken hebt goedgekeurd.
        </li>
      </ul>
    </div>
  );
}
