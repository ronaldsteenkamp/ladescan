import { useState } from 'preact/hooks';
import { kopieer } from '../lib/delen';
import { leesLog, wisLog, type LogRegel } from '../lib/fouten';
import { DB_VERSIE } from '../lib/migraties';
import { werkBij, zoekUpdate } from '../lib/update';
import { APP_VERSIE, BUILD_DATUM } from '../lib/versie';
import { TweeTikKnop } from './common';
import { Kop, Melding, Rij, Sectie } from './ds';

const tijd = (t: number) => new Date(t).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'medium' });

export function toestelInfo(): string {
  const n = globalThis.navigator;
  return [
    `Ladescan ${APP_VERSIE} (build ${BUILD_DATUM || 'onbekend'}, database v${DB_VERSIE})`,
    `Browser: ${n?.userAgent ?? 'onbekend'}`,
    `Scherm: ${globalThis.screen?.width ?? '?'}×${globalThis.screen?.height ?? '?'} @${globalThis.devicePixelRatio ?? 1}x`,
    `Online: ${n?.onLine ? 'ja' : 'nee'} · taal ${n?.language ?? '?'}`,
  ].join('\n');
}

export function logAlsTekst(log: LogRegel[]): string {
  return log.map((r) => `${new Date(r.t).toISOString()} [${r.niveau}] ${r.tekst}`).join('\n');
}

/** Instellingen → Diagnose: versie, toestel en foutenlogboek. */
export function DiagnoseScherm() {
  const [log, setLog] = useState(leesLog);
  const [melding, setMelding] = useState<string>();
  const [zoekt, setZoekt] = useState(false);
  const [updateTekst, setUpdateTekst] = useState<string>();
  const [nieuweVersie, setNieuweVersie] = useState(false);

  async function zoek() {
    setZoekt(true);
    setUpdateTekst(undefined);
    const u = await zoekUpdate();
    setNieuweVersie(u === 'nieuw');
    setUpdateTekst(
      u === 'nieuw'
        ? 'Er is een nieuwe versie. Tik op Nu bijwerken; de app start daarna opnieuw.'
        : u === 'actueel'
          ? 'Je hebt de nieuwste versie.'
          : u === 'fout'
            ? 'Zoeken lukte niet. Heb je internet?'
            : 'Bijwerken kan hier niet (geen service worker in deze browser).',
    );
    setZoekt(false);
  }

  async function kopieerAlles() {
    const ok = await kopieer(`${toestelInfo()}\n\n${logAlsTekst(log)}`);
    setMelding(ok ? 'Gekopieerd. Plak het in een bericht aan de beheerder.' : 'Kopiëren lukte niet.');
  }

  return (
    <div class="page">
      <Kop
        terug={{ href: '#/instellingen', tekst: 'Instellingen' }}
        titel="Diagnose"
        meta="Voor het melden van problemen. Bevat geen foto’s en geen token."
      />
      {melding && <Melding role="status">{melding}</Melding>}

      <Sectie titel="App en toestel">
        <Rij label="Versie">
          <span class="mono">{APP_VERSIE}</span>
        </Rij>
        <Rij label="Build">
          <span class="mono">{BUILD_DATUM ? tijd(Date.parse(BUILD_DATUM)) : '—'}</span>
        </Rij>
        <Rij label="Zoeken naar updates" sub={updateTekst}>
          <button type="button" class="knop-tekst" disabled={zoekt} onClick={() => void zoek()}>
            {zoekt ? 'Bezig…' : 'Zoeken'}
          </button>
        </Rij>
        {nieuweVersie && (
          <div class="knoppen knoppen-tekst">
            <button type="button" class="knop-tekst" onClick={() => void werkBij()}>
              Nu bijwerken
            </button>
          </div>
        )}
        <Rij label="Database">
          <span class="mono">v{DB_VERSIE}</span>
        </Rij>
        <Rij label="Browser" sub={<span class="mono diag-ua">{globalThis.navigator?.userAgent}</span>} />
      </Sectie>

      <Sectie
        titel={
          <>
            Logboek <span class="sectie-n">{log.length}</span>
          </>
        }
        voet="Laatste 500 regels, alleen op dit toestel."
      >
        <div class="rij rij-vol">
          <pre class="logboek mono" tabIndex={0} aria-label="Logboek">
            {log.length ? logAlsTekst([...log].reverse()) : 'Geen meldingen.'}
          </pre>
        </div>
      </Sectie>
      <div class="knoppen">
        <button class="knop" onClick={kopieerAlles}>
          Kopiëren
        </button>
        <TweeTikKnop
          class="knop-tweede"
          label="Logboek wissen"
          bevestig="Echt wissen"
          onBevestig={() => {
            wisLog();
            setLog([]);
          }}
        />
      </div>
      <Sectie titel="Testen" voet="Voor de beheerder: de herkenning proberen zonder iets op te slaan.">
        <Rij label="Strips" href="#/test-strips" />
        <Rij label="GS1-code ontleden" href="#/gs1" />
        <Rij label="Stijlgids" href="#/stijlgids" />
      </Sectie>
    </div>
  );
}
