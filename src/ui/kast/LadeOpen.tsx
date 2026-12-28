/** Bovenaanzicht van een uitgeschoven lade (G3): de vakken in twee kolommen, legenda en de knoppen om te filmen. */
import type { ComponentChildren } from 'preact';
import { useMemo } from 'preact/hooks';
import { ChevronRight, Sparkles, Video } from 'lucide-preact';
import { bereikVan, bewaarLade, nieuwLadeVak, voorstelIndeling, zetKolomLeeg, type LadeStand, type VakStand } from '../../lib/kast';
import { KOLOMNAAM } from '../../lib/livekolom';
import { meldFout } from '../../lib/fouten';
import { getInstellingen } from '../../lib/settings';
import { afmakenHash, nogAfmaken } from '../../lib/nogafmaken';
import type { Lade, LadeVak } from '../../lib/types';
import { wensenInVak } from '../../lib/wensartikel';
import { wensKort } from '../../lib/wensen';
import { Elastiek, I } from '../ds';
import { minderBeweging } from './beweging';
import { Lade3D, LadeKolommen, type Lade3DProps } from './Lade3D';
import { aantalDoosjes, OpenOpnames } from './OpenOpnames';
import { Pil, VakLegenda, VakTegel } from './onderdelen';
import type { KastGegevens } from './useKast';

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
  const { producten, wensen } = props.gegevens;
  const heeftIndeling = lade.kolommen[0].vakken.length + lade.kolommen[1].vakken.length > 0;
  const nietGeteld = !stand || stand.status === 'nietGeteld';
  /** ook doosjes zonder bekende plek: die staan niet in Strips tellen */
  const teTellen = nogAfmaken(props.gegevens.dozenPerLade.get(lade.id) ?? []).tellen.length;
  const b = bereikVan(lade);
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

  function tegel(s: VakStand) {
    const w = wensenInVak(s, producten, wensen);
    const tekst = w.length > 1 ? `${w.length} producten` : w[0] && wensKort(w[0]);
    return <VakTegel key={s.vak.id} stand={s} wens={tekst} onClick={() => openVak(s.vak)} />;
  }

  async function zetLeeg(kolom: 0 | 1, leeg: boolean) {
    const tid = getInstellingen().actieveTellingId;
    if (!tid) return;
    try {
      await zetKolomLeeg(lade.id, kolom, tid, leeg);
    } catch (e) {
      meldFout('het aanmerken van de lege kolom', e);
    }
  }

  // alleen opnieuw opbouwen als de telling of indeling verandert, niet bij het openen en sluiten zelf
  const vakken = useMemo(() => {
    const kolommen: [ComponentChildren[], ComponentChildren[]] = heeftIndeling
      ? [(stand?.kolommen[0] ?? []).map(tegel), (stand?.kolommen[1] ?? []).map(tegel)]
      : [[0, 1, 2].map((i) => <VakTegel key={i} leeg />), [0, 1, 2].map((i) => <VakTegel key={i} leeg />)];
    return <LadeKolommen kolommen={kolommen} leeg={!heeftIndeling} />;
  }, [stand, heeftIndeling, lade.nummer, producten, wensen]);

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
                {aantalDoosjes(stand?.aantalDozen ?? 0)} geteld, van {voorstellen.length} {voorstellen.length === 1 ? 'merk' : 'merken'}.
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
          <OpenOpnames ladeId={lade.id} />
          {teTellen > 0 && (
            <button type="button" class="lade-voorstel lade-tellen" onClick={() => (location.hash = afmakenHash(lade.nummer))}>
              <I als={Elastiek} />
              <span>{aantalDoosjes(teTellen)} nog tellen</span>
              <I als={ChevronRight} />
            </button>
          )}
          {!nietGeteld &&
            ([0, 1] as const).map((k) => {
              const naam = k ? 'Rechterkolom' : 'Linkerkolom';
              const ietsIn = stand.kolommen[k].some((s) => s.dozen.length);
              if (stand.leeg[k])
                return (
                  <div key={k} class="lade-voorstel">
                    <p>{naam} is leeg.</p>
                    <Pil soort="zacht" onClick={() => void zetLeeg(k, false)}>
                      Toch niet leeg
                    </Pil>
                  </div>
                );
              return (
                !stand.helften[k] && (
                  <div key={k} class="lade-voorstel">
                    <p>
                      <strong>{naam} nog niet geteld.</strong> {ietsIn ? 'Film hem nog.' : 'Film hem, of ligt er niets in?'}
                    </p>
                    {!ietsIn && (
                      <Pil soort="zacht" onClick={() => void zetLeeg(k, true)}>
                        {naam} is leeg
                      </Pil>
                    )}
                  </div>
                )
              );
            })}
          {!nietGeteld && <VakLegenda />}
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
          {!heeftIndeling && nietGeteld && <p class="benu-hint">Na het filmen maakt de app zelf de vakindeling.</p>}
        </>
      }
    >
      {vakken}
    </Lade3D>
  );
}
