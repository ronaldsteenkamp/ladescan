/** Gewenste voorraad en Pharmacom: de knoppen om te laten instellen of controleren, en de uitslag van de laatste ronde. */
import { CircleAlert, Info } from 'lucide-preact';
import { useEffect, useState } from 'preact/hooks';
import { useQuery } from '../ui/common';
import { I, Melding } from '../ui/ds';
import type { Opiaten } from './controle';
import { heeftHost } from './host';
import { laatsteParameterRonde } from './opslag';
import { haalProfiel } from './runner/machine';
import { parameterBezwaren, type ParameterLog, type ParameterModus, type ParameterRegel } from './runner/parameters';
import type { Profiel } from './runner/profiel';
import { startParameters, useOphaal, useRonde, vraagPauze, vraagStop } from './runner/ronde';
import { instellingTekst, zelfdeInstelling, type WensRegel } from './wens';

const artikelen = (n: number) => `${n} ${n === 1 ? 'artikel' : 'artikelen'}`;
const isParameter = (m?: string): m is ParameterModus => m === 'instellen' || m === 'controleren';

/** Mag de autorunner deze wens instellen? Overschreven wensen alleen met "Opnieuw instellen". */
export const isInTeStellen = (r: WensRegel) =>
  (r.status === 'goedgekeurd' || r.status === 'overschreven') && r.goedgekeurd && !r.opiaat && !!r.verpakking;
/** Lezen mag bij elke wens waarvan het artikel zeker is. */
export const isTeControleren = (r: WensRegel) =>
  !!r.intnr && !!r.verpakking && !r.opiaat && r.status !== 'afgewezen' && r.status !== 'in_opdracht';

export function WensRonde(p: {
  /** zonder selectie: alles wat in beeld is */
  regels: WensRegel[];
  opiaten: Opiaten;
  klaar: () => void;
}) {
  const ronde = useRonde();
  const ophalen = !!useOphaal()?.bezig;
  const eigen = ronde && isParameter(ronde.modus) ? ronde : undefined;
  const [profiel, setProfiel] = useState<Profiel>();
  const [fout, setFout] = useState<string>();
  const [vraag, setVraag] = useState<{ modus: ParameterModus; opnieuw: boolean }>();
  useEffect(() => {
    haalProfiel().then(setProfiel, (e: Error) => setFout(e.message));
  }, []);

  const goed = p.regels.filter((r) => isInTeStellen(r) && r.status === 'goedgekeurd');
  const over = p.regels.filter((r) => isInTeStellen(r) && r.status === 'overschreven');
  const lezen = p.regels.filter(isTeControleren);
  const mis = (modus: ParameterModus, regels: WensRegel[]) => [
    ...(heeftHost() ? [] : ['Dit werkt alleen in het programma Ladescan voor pc.']),
    ...(fout ? [fout] : []),
    ...(profiel
      ? parameterBezwaren({
          modus,
          regels: regels.map((r) => ({ internNummer: r.intnr! })),
          opiaten: p.opiaten,
          parameters: profiel.parameters,
        })
      : []),
  ];
  const bezet = ophalen || !!ronde?.bezig || !profiel;
  const kan = (modus: ParameterModus, regels: WensRegel[]) => !bezet && regels.length > 0 && !mis(modus, regels).length;
  const redenen = [...new Set([...mis('controleren', lezen), ...[goed, over].flatMap((l) => (l.length ? mis('instellen', l) : []))])];

  const gekozen = !vraag ? [] : vraag.modus === 'controleren' ? lezen : vraag.opnieuw ? over : goed;
  const mag = !!vraag && kan(vraag.modus, gekozen);
  function start() {
    if (!mag) return;
    void startParameters(gekozen, vraag.modus, p.opiaten);
    setVraag(undefined);
    p.klaar();
  }

  return (
    <div class="pc-runner" role="group" aria-label="Gewenste voorraad in Pharmacom">
      {eigen?.bezig ? (
        <Melding soort="binnenkort" role="status">
          <b>{eigen.modus === 'instellen' ? 'Bezig met instellen' : 'Bezig met controleren'}</b>
          {eigen.van > 0 && ` · artikel ${eigen.n} van ${eigen.van}`}. Je kunt intussen in een ander programma doorwerken. Haal Pharmacom
          niet naar voren: dan stopt hij meteen. Noodstop: de toets Pause.
        </Melding>
      ) : (
        eigen?.einde && (
          <Melding soort={eigen.einde === 'klaar' ? 'info' : 'binnenkort'} role="status">
            {eigen.einde === 'klaar'
              ? `Klaar.${eigen.tekst ? ` ${eigen.tekst}` : ''}`
              : `${eigen.einde === 'gepauzeerd' ? 'Gepauzeerd' : 'Gestopt'}: ${eigen.tekst}`}
            {eigen.einde !== 'klaar' &&
              ' Kijk welk scherm er in Pharmacom openstaat. Staat Stamgegevens nog open, sluit dat dan met Esc en niet met F8: met Esc wordt er niets opgeslagen. Zet Pharmacom daarna terug op het zoekscherm.'}
          </Melding>
        )
      )}
      {eigen?.bezig ? (
        <div class="knoppen">
          <button type="button" class="knop-tweede" onClick={vraagPauze}>
            Pauze
          </button>
          <button type="button" class="knop-tweede" onClick={vraagStop}>
            Stop
          </button>
        </div>
      ) : vraag ? (
        <Melding soort="info">
          <p>
            {vraag.modus === 'instellen' ? (
              <>
                <b>{artikelen(gekozen.length)} instellen in Pharmacom?</b> Ladescan past alleen het minimum, de bestelwijze en de
                bestelhoeveelheid aan, en leest daarna terug of het zo is opgeslagen.
              </>
            ) : (
              <>
                <b>{artikelen(gekozen.length)} controleren?</b> Ladescan leest de waarden in Pharmacom en verandert niets.
              </>
            )}
          </p>
          <div class="knoppen">
            <button type="button" class="knop-tweede" onClick={() => setVraag(undefined)}>
              Annuleren
            </button>
            <button type="button" class="knop" autoFocus disabled={!mag} onClick={start}>
              {vraag.modus === 'instellen' ? `Ja, ${artikelen(gekozen.length)} instellen` : `Ja, ${artikelen(gekozen.length)} controleren`}
            </button>
          </div>
        </Melding>
      ) : (
        <div class="knoppen">
          <button
            type="button"
            class="knop"
            disabled={!kan('instellen', goed)}
            aria-describedby="wens-uitleg"
            onClick={() => setVraag({ modus: 'instellen', opnieuw: false })}
          >
            Instellen in Pharmacom ({goed.length})
          </button>
          {over.length > 0 && (
            <button
              type="button"
              class="knop-tweede"
              disabled={!kan('instellen', over)}
              aria-describedby="wens-uitleg"
              onClick={() => setVraag({ modus: 'instellen', opnieuw: true })}
            >
              Opnieuw instellen ({over.length})
            </button>
          )}
          <button
            type="button"
            class="knop-tweede"
            disabled={!kan('controleren', lezen)}
            aria-describedby="wens-uitleg"
            onClick={() => setVraag({ modus: 'controleren', opnieuw: false })}
          >
            Alleen controleren ({lezen.length})
          </button>
        </div>
      )}
      {!eigen?.bezig && (
        <ul class="pc-punten" id="wens-uitleg">
          {redenen.map((m) => (
            <li key={m} class="mis">
              <I als={CircleAlert} maat={16} />
              {m}
            </li>
          ))}
          {profiel && !profiel.parameters?.bekend && (
            <li>
              <I als={Info} maat={16} />
              Pas een goedgekeurde wens tot die tijd zelf aan in Pharmacom en klik daarna op Zelf aangepast.
            </li>
          )}
          <li>
            <I als={Info} maat={16} />
            De bestelhoeveelheid staat niet altijd in het overzicht. Met Alleen controleren leest Ladescan hem in Pharmacom; bij instellen
            gebeurt dat vanzelf.
          </li>
        </ul>
      )}
      <Uitslagen />
    </div>
  );
}

function uitslagTekst(regel: ParameterRegel, l: ParameterLog | undefined, opslaan: ParameterLog | undefined): string {
  const { doel } = regel;
  if (!l)
    return opslaan
      ? `niet zeker of dit is opgeslagen; was ${instellingTekst(opslaan.oud!)}, moest worden ${instellingTekst(opslaan.nieuw!)}`
      : 'niet aan de beurt gekomen';
  if (l.uitslag === 'ingesteld') return `ingesteld; was ${instellingTekst(l.oud!)}, nu ${instellingTekst(l.nieuw!)}`;
  if (l.uitslag === 'al_goed') return `stond al goed: ${instellingTekst(l.oud!)}`;
  if (l.uitslag === 'gelezen')
    return `${doel ? (zelfdeInstelling(l.oud!, doel) ? 'klopt met de wens' : 'anders dan de wens') : 'gelezen'}: ${instellingTekst(l.oud!)}`;
  return l.tekst!;
}

/** Blijft na het sluiten van Ladescan te bekijken, tot de bewaartermijn om is. */
function Uitslagen() {
  const laatste = useQuery(laatsteParameterRonde, [], undefined);
  if (!laatste?.log.length) return null;
  const { opdracht: o, log } = laatste;
  const van = (nr: string, soort: ParameterLog['soort']) => log.find((l) => l.regelnummer === nr && l.soort === soort);
  return (
    <details class="pc-uitslag">
      <summary>
        Uitslag van {o.modus === 'instellen' ? 'instellen' : 'controleren'} op{' '}
        {new Date(o.gemaakt).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' })}
      </summary>
      <ul>
        {o.regels.map((r) => {
          const l = van(r.regelnummer, 'regel');
          return (
            <li key={r.regelnummer}>
              {r.internNummer} {r.naam}: {uitslagTekst(r, l, van(r.regelnummer, 'opslaan'))}
              {l?.overzicht && ` (in het overzicht stond ${instellingTekst(l.overzicht)})`}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
