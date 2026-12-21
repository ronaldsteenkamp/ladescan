/** Bovenaanzicht van een uitgeschoven lade (G3): de vakken in twee kolommen, legenda en scanknop. */
import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { ScanLine, Sparkles, Video } from 'lucide-preact';
import { bereikVan, bewaarLade, nieuwLadeVak, voorstelIndeling, type LadeStand } from '../../lib/kast';
import { KOLOMNAAM } from '../../lib/livekolom';
import { meldFout } from '../../lib/fouten';
import type { Lade, LadeVak } from '../../lib/types';
import { setInstellingen, useInstellingen } from '../../lib/settings';
import { minderBeweging } from './beweging';
import { Lade3D, LadeKolommen, type Lade3DProps } from './Lade3D';
import { Pil, VakLegenda, VakTegel } from './onderdelen';
import { startLadeScan, type KastGegevens } from './useKast';

export function LadeOpen(props: {
  lade: Lade;
  stand?: LadeStand;
  gegevens: KastGegevens;
  start: Lade3DProps['start'];
  sluiten: boolean;
  onGesloten: Lade3DProps['onGesloten'];
  onHeropen: () => void;
}) {
  const { lade, stand } = props;
  const { telModus } = useInstellingen();
  const heeftIndeling = lade.kolommen[0].vakken.length + lade.kolommen[1].vakken.length > 0;
  const nietGeteld = !stand || stand.status === 'nietGeteld';
  const b = bereikVan(lade);
  const merken = [...lade.kolommen[0].vakken, ...lade.kolommen[1].vakken];
  const sub = [b || 'Bereik nog onbekend', heeftIndeling ? '1 merk per vak' : 'nog geen vakindeling'].join(' · ');

  function openVak(v: LadeVak) {
    const doel = `#/kast/lade/${encodeURIComponent(lade.nummer)}/vak/${encodeURIComponent(v.id)}`;
    const vt = (document as Document & { startViewTransition?: (f: () => void) => unknown }).startViewTransition;
    const el = document.querySelector<HTMLElement>(`[data-vak="${CSS.escape(v.id)}"]`);
    if (vt && el && !minderBeweging()) {
      el.style.viewTransitionName = 'vak-detail';
      vt.call(document, () => {
        el.style.viewTransitionName = '';
        location.hash = doel;
      });
    } else location.hash = doel;
  }

  async function voegVoorstelToe(i: number) {
    const v = stand?.voorstellen[i];
    if (!v) return;
    const k = lade.kolommen[0].vakken.length <= lade.kolommen[1].vakken.length ? 0 : 1;
    const nieuw = { ...nieuwLadeVak(lade.kolommen[k].vakken.length, v.delen), gtins: v.gtins, zi: v.zi, hpk: v.hpk };
    const kolommen = lade.kolommen.map((kol, ki) => (ki === k ? { vakken: [...kol.vakken, nieuw] } : kol)) as Lade['kolommen'];
    try {
      await bewaarLade({ ...lade, kolommen });
    } catch (e) {
      meldFout('het toevoegen van het vak', e);
    }
  }

  async function stelIndelingVoor() {
    const dozen = props.gegevens.dozenPerLade.get(lade.id) ?? [];
    try {
      await bewaarLade({ ...lade, kolommen: voorstelIndeling(dozen, props.gegevens.productVan) });
    } catch (e) {
      meldFout('het voorstellen van de indeling', e);
    }
  }

  // alleen opnieuw opbouwen als de telling of indeling verandert, niet bij het openen en sluiten zelf
  const vakken = useMemo(() => {
    const kolommen: [ComponentChildren[], ComponentChildren[]] = heeftIndeling
      ? [
          (stand?.kolommen[0] ?? []).map((s) => <VakTegel key={s.vak.id} stand={s} onClick={() => openVak(s.vak)} />),
          (stand?.kolommen[1] ?? []).map((s) => <VakTegel key={s.vak.id} stand={s} onClick={() => openVak(s.vak)} />),
        ]
      : [[0, 1, 2].map((i) => <VakTegel key={i} leeg />), [0, 1, 2].map((i) => <VakTegel key={i} leeg />)];
    return <LadeKolommen kolommen={kolommen} leeg={!heeftIndeling} />;
  }, [stand, heeftIndeling, lade.nummer]);

  const voorstellen = stand?.voorstellen ?? [];
  return (
    <Lade3D
      ladeId={lade.id}
      nummer={lade.nummer}
      bereik={b}
      sub={sub}
      start={props.start}
      sluiten={props.sluiten}
      onGesloten={props.onGesloten}
      onHeropen={props.onHeropen}
      onIndeling={() => (location.hash = `#/kast/indeling/${encodeURIComponent(lade.nummer)}`)}
      voet={
        <>
          {!heeftIndeling && voorstellen.length > 0 && (
            <div class="lade-voorstel">
              <p>
                {stand?.aantalDozen} doosjes gescand, van {voorstellen.length} {voorstellen.length === 1 ? 'merk' : 'merken'}.
              </p>
              <Pil soort="zacht" icoon={Sparkles} onClick={() => void stelIndelingVoor()}>
                Vakindeling voorstellen
              </Pil>
            </div>
          )}
          {heeftIndeling &&
            voorstellen.map((v, i) => (
              <div key={i} class="lade-voorstel">
                <p>
                  Nieuw in deze lade: <strong>{`${v.delen.middel} ${v.delen.sterkte}`.trim()}</strong> {v.delen.merk}
                </p>
                <Pil soort="zacht" onClick={() => void voegVoorstelToe(i)}>
                  Vak toevoegen
                </Pil>
              </div>
            ))}
          {!nietGeteld && <VakLegenda />}
          <div class="tel-modus" role="radiogroup" aria-label="Soort telling">
            {(['snel', 'volledig'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={telModus === m} onClick={() => setInstellingen({ telModus: m })}>
                <strong>{m === 'snel' ? 'Snelle telling' : 'Volledige telling'}</strong>
                <span>{m === 'snel' ? 'Vol en aangebroken' : 'Ook tabletten tellen'}</span>
              </button>
            ))}
          </div>
          <div class="lade-film" role="group" aria-label="Kolom live filmen">
            {([0, 1] as const).map((k) => (
              <Pil
                key={k}
                icoon={Video}
                label={`Film ${KOLOMNAAM[k]}`}
                onClick={() => (location.hash = `#/kast/film/${encodeURIComponent(lade.nummer)}/${k}`)}
              >
                {k ? 'Rechterkolom' : 'Linkerkolom'}
              </Pil>
            ))}
          </div>
          <Pil
            breed
            soort="zacht"
            icoon={ScanLine}
            onClick={() => void startLadeScan(lade).catch((e) => meldFout('het starten van de scan', e))}
          >
            {nietGeteld ? 'Scan deze lade' : 'Lade opnieuw scannen'}
          </Pil>
          {merken.length === 0 && nietGeteld && <p class="benu-hint">Bij de eerste scan stelt de app een vakindeling voor.</p>}
        </>
      }
    >
      {vakken}
    </Lade3D>
  );
}
