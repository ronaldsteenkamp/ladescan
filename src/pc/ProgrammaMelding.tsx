/** Meldingen over installeren en een nieuwe versie bovenaan het scherm, en het vak Programma bij Instellingen. */
import { useState } from 'preact/hooks';
import { APP_VERSIE } from '../lib/versie';
import { Melding, Rij, Sectie } from '../ui/ds';
import { heeftHost } from './host';
import { geenInternet } from './internet';
import type { ProgrammaStand } from './programma';
import { useOphaal, useRonde } from './runner/ronde';

const NIET_NU = 'ladescan.pc.nietinstalleren';

export function ProgrammaMelding({ p }: { p: ProgrammaStand }) {
  const [later, setLater] = useState<string>();
  const [nietNu, setNietNu] = useState(() => localStorage.getItem(NIET_NU) === '1');
  const druk = useDruk(p);
  if (p.versie && later !== p.versie)
    return (
      <Melding soort="info" role="status">
        <p>
          Versie <b>{p.versie}</b> van Ladescan staat klaar. Je hebt nu {APP_VERSIE}. Je gegevens blijven staan; Ladescan start daarna
          opnieuw.
        </p>
        {p.fout && <p>{p.fout}</p>}
        <div class="knoppen">
          <button type="button" class="knop" disabled={druk} onClick={p.bijwerken}>
            {p.staat === 'plaatsen' ? 'Bezig met bijwerken…' : 'Bijwerken'}
          </button>
          <button type="button" class="knop-tweede" disabled={p.staat === 'plaatsen'} onClick={() => setLater(p.versie)}>
            Later
          </button>
        </div>
      </Melding>
    );
  if (p.geinstalleerd || nietNu) return null;
  return (
    <Melding soort="info" role="status">
      <p>
        Ladescan is nog niet op deze pc geïnstalleerd. Installeren zet het in je eigen Windows-account, met een snelkoppeling op het
        bureaublad. Je gegevens blijven staan.
      </p>
      {p.fout && <p>{p.fout}</p>}
      <div class="knoppen">
        <button type="button" class="knop" disabled={druk} onClick={p.installeer}>
          Installeren
        </button>
        <button
          type="button"
          class="knop-tweede"
          onClick={() => {
            localStorage.setItem(NIET_NU, '1');
            setNietNu(true);
          }}
        >
          Niet installeren
        </button>
      </div>
    </Melding>
  );
}

/** Nooit bijwerken terwijl de autorunner of het ophalen bezig is. */
function useDruk(p: ProgrammaStand): boolean {
  const ronde = useRonde();
  const ophaal = useOphaal();
  return !!ronde?.bezig || !!ophaal?.bezig || p.staat === 'plaatsen' || p.staat === 'zoeken';
}

export function ProgrammaVak({ p }: { p: ProgrammaStand }) {
  const druk = useDruk(p);
  const dicht = geenInternet();
  const uitleg = dicht
    ? 'In de stand Geen internet zoekt Ladescan niet naar updates.'
    : p.staat === 'zoeken'
      ? 'Zoeken…'
      : p.versie
        ? `Versie ${p.versie} staat klaar.`
        : p.staat === 'actueel'
          ? 'Je hebt de nieuwste versie.'
          : p.fout;
  return (
    <Sectie
      titel="Programma"
      voet="Ladescan kijkt bij het openen en elke vier uur of er een nieuwe versie is. Er gaat niets van je gegevens mee. Bijwerken gebeurt alleen als je erop klikt."
    >
      <Rij label={`Versie ${APP_VERSIE}`} sub={uitleg && <span role="status">{uitleg}</span>}>
        {heeftHost() && !dicht && (
          <button type="button" class="knop-tekst" disabled={druk} onClick={p.versie ? p.bijwerken : p.zoek}>
            {p.versie ? 'Bijwerken' : 'Zoeken naar updates'}
          </button>
        )}
      </Rij>
      {!p.geinstalleerd && (
        <Rij label="Nog niet geïnstalleerd" sub="Vaste plek in je eigen Windows-account">
          <button type="button" class="knop-tekst" disabled={druk} onClick={p.installeer}>
            Installeren
          </button>
        </Rij>
      )}
    </Sectie>
  );
}
