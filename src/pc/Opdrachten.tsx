/** Vastgelegde opdrachten. De regels zijn alleen te bekijken; een opdracht is wel te verwijderen. */
import { meldFout } from '../lib/fouten';
import { getalTekst, hoeveelheidTekst } from '../lib/rekenregel';
import { TweeTikKnop } from '../ui/common';
import { Autorunner } from './Autorunner';
import type { Boeking, Opdracht, Opiaten } from './controle';
import type { LogRegel } from './runner/logboek';
import { useRonde } from './runner/ronde';
import { verwijderOpdracht } from './opslag';
import { Stap } from './Stap';

const tijd = (t: number) => new Date(t).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' });
const stand = (s: { verp: number; los: number }) =>
  [s.verp || !s.los ? `${s.verp} verp.` : '', s.los ? `${getalTekst(s.los)} los` : ''].filter(Boolean).join(' + ');

/** "HI 4 verp. + 3 los, dan VV 1 verp." */
export const boekingTekst = (l: Boeking[]) => l.map((x) => `${x.soort} ${stand(x.soort === 'HI' ? x.stand : x.aantal)}`).join(', dan ');

export function Opdrachten(p: { opdrachten: Opdracht[]; log: LogRegel[]; opiaten: Opiaten; uren: number; nu: number }) {
  const opdrachten = p.opdrachten.filter((o) => !o.verwijderd);
  const bezig = useRonde()?.bezig;
  if (!opdrachten.length) return null;
  return (
    <Stap
      nr={4}
      titel="Opdrachten"
      voet="Opdrachten en het logboek staan alleen op deze pc. In Pharmacom verandert pas iets als je op Start klikt. Verwijderen maakt een boeking niet ongedaan."
    >
      {opdrachten.map((o) => (
        <details key={o.nummer} class="pc-opdracht">
          <summary>
            Opdracht {o.nummer} · {o.regels.length} {o.regels.length === 1 ? 'regel' : 'regels'}
            {o.ingetrokken && <span class="pc-label">ingetrokken</span>}
          </summary>
          <p class="hint pc-herkomst">
            {o.tellingNaam} · gemaakt {tijd(o.gemaakt)} · overzicht van {tijd(o.rapportTijd)}
          </p>
          <div class="pc-schuif">
            <table class="pc-tabel" aria-label={`Opdracht ${o.nummer}`}>
              <thead>
                <tr>
                  <th>Artikel</th>
                  <th>Lokatie en lade</th>
                  <th>Geteld op</th>
                  <th>Verwacht</th>
                  <th>Geteld</th>
                  <th>Verschil</th>
                  <th>Doelstand</th>
                  <th>Boeken als</th>
                </tr>
              </thead>
              <tbody>
                {o.regels.map((r) => (
                  <tr key={r.regelnummer}>
                    <td>
                      <b class="pc-naam">{r.naam}</b>
                      <span class="hint">
                        {r.internNummer} · {r.verpakkingTekst ?? r.verpakking} · regel {r.regelnummer.slice(-3)}
                      </span>
                    </td>
                    <td>
                      {r.lokatie}
                      <span class="hint">{r.plekken.map((p) => p.vak).join(', ')}</span>
                    </td>
                    <td>{tijd(r.geteldOp)}</td>
                    <td>
                      {stand(r.verwacht)}
                      {r.opRecept > 0 && <span class="hint">{getalTekst(r.opRecept)} op recept</span>}
                    </td>
                    <td>
                      {hoeveelheidTekst(r.geteld, r.verpakking)}
                      {r.vervallen > 0 && <span class="hint">waarvan {hoeveelheidTekst(r.vervallen, r.verpakking)} vervallen</span>}
                    </td>
                    <td>
                      <b class="pc-verschil">{hoeveelheidTekst(r.verschil, r.verpakking, true)}</b>
                    </td>
                    <td>{stand(r.doelstand)}</td>
                    <td>{r.boekingen ? boekingTekst(r.boekingen) : 'oude opdracht: verwijder en maak opnieuw'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!o.ingetrokken && (
            <Autorunner opdracht={o} log={p.log.filter((l) => l.opdracht === o.nummer)} opiaten={p.opiaten} uren={p.uren} nu={p.nu} />
          )}
          {!bezig && (
            <TweeTikKnop
              class="knop-tekst gevaar"
              label="Opdracht verwijderen"
              bevestig="Echt verwijderen?"
              onBevestig={() => void verwijderOpdracht(o.nummer).catch((e: unknown) => meldFout('het verwijderen', e, { bewaard: false }))}
            />
          )}
        </details>
      ))}
    </Stap>
  );
}
