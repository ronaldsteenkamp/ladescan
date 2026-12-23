/** Vastgelegde opdrachten. De regels zijn alleen te bekijken; een opdracht is wel in te trekken. */
import { meldFout } from '../lib/fouten';
import { getalTekst, hoeveelheidTekst } from '../lib/rekenregel';
import { TweeTikKnop } from '../ui/common';
import { Sectie } from '../ui/ds';
import type { Boeking, Opdracht } from './controle';
import { trekOpdrachtIn } from './opslag';

const tijd = (t: number) => new Date(t).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' });
const stand = (s: { verp: number; los: number }) =>
  [s.verp || !s.los ? `${s.verp} verp.` : '', s.los ? `${getalTekst(s.los)} los` : ''].filter(Boolean).join(' + ');

/** "HI 4 verp. + 3 los, dan VV 1 verp." */
export const boekingTekst = (l: Boeking[]) => l.map((x) => `${x.soort} ${stand(x.soort === 'HI' ? x.stand : x.aantal)}`).join(', dan ');

export function Opdrachten({ opdrachten }: { opdrachten: Opdracht[] }) {
  if (!opdrachten.length) return null;
  return (
    <Sectie titel="Opdrachten" voet="Een opdracht staat alleen op deze pc. Er is nog niets in Pharmacom veranderd.">
      {opdrachten.map((o) => (
        <details key={o.nummer} class="pc-opdracht">
          <summary>
            Opdracht {o.nummer} · {o.regels.length} {o.regels.length === 1 ? 'regel' : 'regels'}
            {o.ingetrokken ? ' · ingetrokken' : ''}
          </summary>
          <p class="hint">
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
                      {r.naam}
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
                    <td>{hoeveelheidTekst(r.verschil, r.verpakking, true)}</td>
                    <td>{stand(r.doelstand)}</td>
                    <td>{r.boekingen ? boekingTekst(r.boekingen) : 'oude opdracht: trek in en maak opnieuw'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!o.ingetrokken && (
            <TweeTikKnop
              class="knop-tekst gevaar"
              label="Opdracht intrekken"
              bevestig="Echt intrekken?"
              onBevestig={() => void trekOpdrachtIn(o.nummer).catch((e: unknown) => meldFout('het intrekken', e, { bewaard: false }))}
            />
          )}
        </details>
      ))}
    </Sectie>
  );
}
