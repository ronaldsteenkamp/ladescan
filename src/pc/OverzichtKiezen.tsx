/**
 * Overzicht ophalen uit Pharmacom, of zelf kiezen. Het Windows-programma opent bij kiezen de map van Pharmacom; een gewone
 * browser kan geen map voorstellen en ook niets ophalen.
 */
import { useEffect } from 'preact/hooks';
import { meldFout } from '../lib/fouten';
import { importeerInventarisatieBestand } from '../lib/inventarisatie';
import { Melding } from '../ui/ds';
import { heeftHost, naarHost, vanHost } from './host';
import { startOphalen, useOphaal, useRonde, vraagStop } from './runner/ronde';

const lees = (f: File) =>
  importeerInventarisatieBestand(f).catch((e: unknown) => meldFout('het lezen van het inventarisatie-overzicht', e, { bewaard: false }));

function vanProgramma(tekst: string): void {
  if (!tekst.startsWith('{"overzicht":')) return;
  const { overzicht, naam } = JSON.parse(tekst) as { overzicht: string | null; naam?: string };
  if (overzicht === null) return meldFout('het openen van het inventarisatie-overzicht', undefined, { bewaard: false });
  void lees(new File([Uint8Array.from(atob(overzicht), (c) => c.charCodeAt(0))], naam ?? 'overzicht'));
}

export function OverzichtKiezen({ ingelezen }: { ingelezen: boolean }) {
  useEffect(() => vanHost(vanProgramma), []);
  const stijl = ingelezen ? 'knop-tweede' : 'knop';
  const ophaal = useOphaal();
  const ronde = useRonde();
  if (heeftHost())
    return (
      <>
        <div class="knoppen">
          {ophaal?.bezig ? (
            <button type="button" class="knop-tweede" onClick={vraagStop}>
              Stop
            </button>
          ) : (
            <>
              <button type="button" class={stijl} disabled={ronde?.bezig} onClick={() => void startOphalen()}>
                Overzicht ophalen
              </button>
              <button type="button" class="knop-tweede" onClick={() => naarHost('overzicht kiezen')}>
                Overzicht kiezen
              </button>
            </>
          )}
        </div>
        {ophaal && (
          <Melding soort={ophaal.goed ? 'info' : 'binnenkort'} role="status">
            {ophaal.bezig ? `${ophaal.tekst} Laat Pharmacom even met rust; in andere programma’s kun je doorwerken.` : ophaal.tekst}
          </Melding>
        )}
      </>
    );
  return (
    <label class={`${stijl} bestand-knop`}>
      Overzicht kiezen
      <input
        type="file"
        hidden
        aria-label="Inventarisatie-overzicht kiezen"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (f) void lees(f);
        }}
      />
    </label>
  );
}
