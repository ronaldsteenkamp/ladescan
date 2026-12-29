/** Knoppen en stand van de autorunner bij één opdracht, en de tabel van het tabblad Verwerkt. */
import { useEffect, useState } from 'preact/hooks';
import { getalTekst } from '../lib/rekenregel';
import { Check, CircleAlert, Info } from 'lucide-preact';
import { I, Melding } from '../ui/ds';
import type { Opdracht, Opiaten } from './controle';
import { heeftHost } from './host';
import { bezwaren, geslaagdeProef, regelStand, type Hoeveelheid, type LogRegel, type RegelStaat, type RegelStand } from './runner/logboek';
import { haalProfiel, heeftCode } from './runner/machine';
import type { Profiel } from './runner/profiel';
import { CODE_GEWIJZIGD } from './Inlogcode';
import { startRonde, useOphaal, useRonde, vraagPauze, vraagStop } from './runner/ronde';
import type { WensRegel } from './wens';
import { WensKnop, wensRij } from './Wensen';

const tijd = (t: number) => new Date(t).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'medium' });
const voorraad = (v?: Hoeveelheid) => (v ? `${v.verp} verp.${v.los ? ` + ${getalTekst(v.los)} los` : ''}` : '–');
const STAAT: Record<RegelStaat, string> = {
  open: 'Nog niet verwerkt',
  verwerkt: 'Verwerkt',
  veranderd: 'Tussendoor veranderd, opnieuw tellen',
  handmatig: 'Zelf boeken',
  onzeker: 'Niet zeker of dit is geboekt',
};

export function Autorunner(p: { opdracht: Opdracht; log: LogRegel[]; opiaten: Opiaten; uren: number; nu: number }) {
  const { opdracht: o, log } = p;
  const ronde = useRonde();
  const bezet = !!useOphaal()?.bezig || !!ronde?.bezig;
  const [profiel, setProfiel] = useState<Profiel>();
  const [fout, setFout] = useState<string>();
  const [code, setCode] = useState(false);
  useEffect(() => {
    // na het bewaren van een code bij Instellingen klopt dit ook meteen
    const f = () => void heeftCode().then(setCode, () => {});
    f();
    addEventListener(CODE_GEWIJZIGD, f);
    return () => removeEventListener(CODE_GEWIJZIGD, f);
  }, []);
  useEffect(() => {
    haalProfiel().then(setProfiel, (e: Error) => setFout(e.message));
  }, []);
  const mis = (modus: 'proef' | 'echt') => [
    ...(heeftHost() ? [] : ['Dit werkt alleen in het programma Ladescan voor pc.']),
    ...(fout ? [fout] : profiel ? [] : ['Even wachten: de instellingen worden gelezen.']),
    ...bezwaren({
      opdracht: o,
      log,
      modus,
      nu: p.nu,
      uren: p.uren,
      opiaten: p.opiaten,
      boeken: profiel?.boeken ?? { bekend: true },
    }),
  ];
  const proefMis = mis('proef');
  const echtMis = mis('echt').filter((m) => !proefMis.includes(m));
  const proef = geslaagdeProef(log, o.nummer);
  const eigen = ronde?.opdracht === o.nummer ? ronde : undefined;
  const start = (modus: 'proef' | 'echt') => void startRonde(o, modus, p.opiaten, p.uren);
  const nietBesteld = o.regels.flatMap((r) => {
    const wat = regelStand(log, r.regelnummer).nietBesteld;
    return wat ? [{ ...r, wat }] : [];
  });
  const inProef = (nr: string) => log.filter((l) => l.modus === 'proef' && l.soort === 'regel' && l.regelnummer === nr).at(-1);

  return (
    <div class="pc-runner" role="group" aria-label={`Verwerken van opdracht ${o.nummer}`}>
      <h3>Verwerken in Pharmacom</h3>
      {eigen?.bezig ? (
        <Melding soort="binnenkort" role="status">
          <b>{eigen.modus === 'proef' ? 'Proefronde' : 'Ronde'} bezig</b>
          {eigen.van > 0 && ` · regel ${eigen.n} van ${eigen.van}`}. Je kunt intussen in een ander programma doorwerken. Haal Pharmacom niet
          naar voren: dan stopt hij meteen. Noodstop: de toets Pause.
        </Melding>
      ) : (
        eigen?.einde && (
          <Melding soort={eigen.einde === 'klaar' ? 'info' : 'binnenkort'} role="status">
            {eigen.einde === 'klaar'
              ? `${eigen.modus === 'proef' ? 'Proefronde' : 'Ronde'} klaar.${eigen.tekst ? ` ${eigen.tekst}` : ''}`
              : `${eigen.einde === 'gepauzeerd' ? 'Gepauzeerd' : 'Gestopt'}: ${eigen.tekst}`}
            {eigen.einde !== 'klaar' &&
              ' Kijk welk scherm er in Pharmacom openstaat. Staat er een boeking open, sluit die dan met Esc en niet met J. Zet Pharmacom daarna terug op het zoekscherm.'}
          </Melding>
        )
      )}
      <div class="knoppen">
        <button type="button" class="knop-tweede" disabled={bezet || proefMis.length > 0} onClick={() => start('proef')}>
          Proefronde
        </button>
        <button type="button" class="knop" disabled={bezet || proefMis.length + echtMis.length > 0} onClick={() => start('echt')}>
          Start
        </button>
        <span class="pc-ruimte" />
        <button type="button" class="knop-tweede" disabled={!eigen?.bezig} onClick={vraagPauze}>
          Pauze
        </button>
        <button type="button" class="knop-tweede" disabled={!eigen?.bezig} onClick={vraagStop}>
          Stop
        </button>
      </div>
      {!ronde?.bezig && (
        <ul class="pc-punten">
          {proefMis.length === 0 && (
            <li>
              <I als={Info} maat={16} />
              {code
                ? 'Staat Pharmacom Classic dicht, dan opent Ladescan het, logt in met jouw code en sluit het na de ronde weer af. Staat het al open, zet het dan op Voorraad per geneesmiddel, met zoeken vast op intern nummer (Shift + F2).'
                : 'Zet Pharmacom Classic open op Voorraad per geneesmiddel, met zoeken vast op intern nummer (Shift + F2).'}
            </li>
          )}
          {[...proefMis, ...echtMis].map((m) => (
            <li key={m} class="mis">
              <I als={CircleAlert} maat={16} />
              {m}
            </li>
          ))}
          {proef && (
            <li class="goed">
              <I als={Check} maat={16} />
              Proefronde geslaagd: {proef.size} van {o.regels.length} regels klopten.
            </li>
          )}
        </ul>
      )}
      {nietBesteld.length > 0 && (
        <Melding soort="info">
          <b>Pharmacom wilde dit bestellen.</b> Ladescan heeft het aantal op 0 gezet en niets besteld. Bestel zelf wat nodig is:
          <ul aria-label="Niet besteld">
            {nietBesteld.map((r) => (
              <li key={r.regelnummer}>
                {r.internNummer} {r.naam}: {r.wat}
              </li>
            ))}
          </ul>
        </Melding>
      )}
      {log.length > 0 && (
        <details class="pc-uitslag">
          <summary>Uitslag per regel</summary>
          <ul>
            {o.regels.map((r) => {
              const s = regelStand(log, r.regelnummer);
              const pr = inProef(r.regelnummer);
              return (
                <li key={r.regelnummer}>
                  {r.internNummer} {r.naam}: {s.staat !== 'open' ? (s.tekst ?? STAAT[s.staat]) : STAAT.open}
                  {s.staat === 'open' && pr && ` · proefronde: ${pr.uitslag === 'klopt' ? 'klopt' : pr.tekst}`}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}

export interface VerwerkteRegel extends RegelStand {
  regelnummer: string;
  internNummer: string;
  naam: string;
}
/** Alles van deze telling waar de autorunner een uitslag voor heeft. */
export function verwerkteRegels(opdrachten: Opdracht[], log: LogRegel[], tellingId: string): VerwerkteRegel[] {
  return opdrachten
    .filter((o) => o.tellingId === tellingId)
    .flatMap((o) =>
      o.regels.map(({ regelnummer, internNummer, naam }) => ({ regelnummer, internNummer, naam, ...regelStand(log, regelnummer) })),
    )
    .filter((r) => r.staat !== 'open');
}
export function VerwerktTabel(p: { regels: VerwerkteRegel[]; wensen: WensRegel[]; onWens: (intnr: string, naam: string) => void }) {
  return (
    <div class="pc-schuif">
      <table class="pc-tabel" aria-label="Verwerkt">
        <thead>
          <tr>
            <th>Artikel</th>
            <th>Uitslag</th>
            <th>Was</th>
            <th>Is geworden</th>
            <th>Tijd</th>
            <th>Gewenste voorraad</th>
          </tr>
        </thead>
        <tbody>
          {p.regels.map((r) => (
            <tr key={r.regelnummer} {...wensRij(() => p.onWens(r.internNummer, r.naam))}>
              <td>
                <b class="pc-naam">{r.naam}</b>
                <span class="hint">
                  {r.internNummer} · regel {r.regelnummer}
                </span>
              </td>
              <td>
                {r.tekst ?? STAAT[r.staat]}
                {r.nietBesteld && <span class="hint">Niet besteld: {r.nietBesteld}</span>}
              </td>
              <td>{voorraad(r.voor)}</td>
              <td>{voorraad(r.na)}</td>
              <td>{r.op ? tijd(r.op) : '–'}</td>
              <td>
                <WensKnop regels={p.wensen} intnr={r.internNummer} naam={r.naam} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
