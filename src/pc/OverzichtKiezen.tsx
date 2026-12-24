/** Knop Overzicht kiezen. In het Windows-programma opent die de map van Pharmacom; een gewone browser kan geen map voorstellen. */
import { useEffect } from 'preact/hooks';
import { meldFout } from '../lib/fouten';
import { importeerInventarisatieBestand } from '../lib/inventarisatie';
import { heeftHost, naarHost, vanHost } from './host';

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
  if (heeftHost())
    return (
      <button type="button" class={stijl} onClick={() => naarHost('overzicht kiezen')}>
        Overzicht kiezen
      </button>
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
