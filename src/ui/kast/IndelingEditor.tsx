/**
 * Vakindeling van een lade bewerken: vak toevoegen/verwijderen, middel/sterkte/merk wijzigen,
 * volgorde slepen (ook naar de andere kolom). Zonder lade: kies eerst een lade.
 */
import type { TargetedEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowLeft, GripVertical, Plus, Sparkles, Trash2 } from 'lucide-preact';
import { bereikUitIndeling, bewaarLade, nieuwLadeVak, voorstelIndeling } from '../../lib/kast';
import { meldFout } from '../../lib/fouten';
import type { Lade, LadeVak } from '../../lib/types';
import { I } from '../ds';
import { haptiek, vang } from './beweging';
import { KopKaart, Pil } from './onderdelen';
import type { KastGegevens } from './useKast';

export function IndelingEditor(props: { lade?: Lade; laden: Lade[]; gegevens: KastGegevens }) {
  if (!props.lade) {
    return (
      <div class="benu-scherm">
        <KopKaart titel="Vakindeling bewerken" sub="Kies een lade" rechts={<Terug href="#/kast" />} />
        <div class="lade-keuze">
          {props.laden.map((l) => (
            <a key={l.id} class="benu-chip" href={`#/kast/indeling/${encodeURIComponent(l.nummer)}`}>
              {l.nummer}
            </a>
          ))}
        </div>
      </div>
    );
  }
  return <Editor lade={props.lade} gegevens={props.gegevens} />;
}

function Terug(props: { href: string }) {
  return (
    <a class="kop-terug" href={props.href} aria-label="Terug">
      <I als={ArrowLeft} maat={22} />
    </a>
  );
}

function Editor(props: { lade: Lade; gegevens: KastGegevens }) {
  const [kol, setKol] = useState<[LadeVak[], LadeVak[]]>(() => [props.lade.kolommen[0].vakken, props.lade.kolommen[1].vakken]);
  const [bereik, setBereik] = useState(props.lade.bereik);
  const [bezig, setBezig] = useState(false);
  const sleep = useRef<{ id: string; el: HTMLElement; y0: number; x0: number } | undefined>(undefined);

  useEffect(() => setKol([props.lade.kolommen[0].vakken, props.lade.kolommen[1].vakken]), [props.lade.id]);

  const wijzig = (k: 0 | 1, id: string, veld: keyof Pick<LadeVak, 'middel' | 'sterkte' | 'merk'>, w: string) =>
    setKol(
      (oud) =>
        oud.map((lijst, i) => (i === k ? lijst.map((v) => (v.id === id ? { ...v, [veld]: w } : v)) : lijst)) as [LadeVak[], LadeVak[]],
    );
  const verwijder = (k: 0 | 1, id: string) =>
    setKol((oud) => oud.map((lijst, i) => (i === k ? lijst.filter((v) => v.id !== id) : lijst)) as [LadeVak[], LadeVak[]]);
  const voegToe = (k: 0 | 1) =>
    setKol((oud) => oud.map((lijst, i) => (i === k ? [...lijst, nieuwLadeVak(lijst.length)] : lijst)) as [LadeVak[], LadeVak[]]);

  function voorstel() {
    const dozen = props.gegevens.dozenPerLade.get(props.lade.id) ?? [];
    const k = voorstelIndeling(dozen, props.gegevens.productVan);
    setKol([k[0].vakken, k[1].vakken]);
  }

  async function opslaan() {
    setBezig(true);
    const kolommen = kol.map((l) => ({ vakken: l.map((v, i) => ({ ...v, volgorde: i })) })) as Lade['kolommen'];
    try {
      await bewaarLade({ ...props.lade, bereik: bereik.trim(), kolommen });
      haptiek('succes');
      location.hash = `#/kast/lade/${encodeURIComponent(props.lade.nummer)}`;
    } catch (e) {
      meldFout('het bewaren van de vakindeling', e);
    } finally {
      setBezig(false);
    }
  }

  /* slepen: bepaal de doelplek uit de vakken onder de vinger */
  function neer(e: PointerEvent, id: string) {
    const el = (e.currentTarget as HTMLElement).closest<HTMLElement>('.indeling-vak');
    if (!el) return;
    vang(e.currentTarget, e.pointerId);
    sleep.current = { id, el, y0: e.clientY, x0: e.clientX };
    el.classList.add('sleept');
    haptiek('tik');
  }
  function beweeg(e: PointerEvent) {
    const s = sleep.current;
    if (!s) return;
    s.el.style.transform = `translate(${e.clientX - s.x0}px, ${e.clientY - s.y0}px) scale(1.03)`;
  }
  function los(e: PointerEvent) {
    const s = sleep.current;
    sleep.current = undefined;
    if (!s) return;
    s.el.classList.remove('sleept');
    s.el.style.transform = '';
    s.el.style.visibility = 'hidden';
    const onder = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-plek]');
    s.el.style.visibility = '';
    if (!onder) return;
    const [dk, di] = onder.dataset.plek!.split(':').map(Number) as [0 | 1, number];
    setKol((oud) => {
      const bron = oud[0].some((v) => v.id === s.id) ? 0 : 1;
      const vak = oud[bron].find((v) => v.id === s.id)!;
      const zonder = oud.map((l) => l.filter((v) => v.id !== s.id)) as [LadeVak[], LadeVak[]];
      zonder[dk] = [...zonder[dk].slice(0, di), vak, ...zonder[dk].slice(di)];
      return zonder;
    });
  }

  const afgeleid = bereikUitIndeling({ ...props.lade, kolommen: [{ vakken: kol[0] }, { vakken: kol[1] }] });
  return (
    <div class="benu-scherm indeling">
      <KopKaart
        titel={`Vakindeling ${props.lade.nummer}`}
        sub="1 merk per vak · sleep om te verplaatsen"
        rechts={<Terug href={`#/kast/lade/${encodeURIComponent(props.lade.nummer)}`} />}
      />
      <label class="benu-veld">
        <span>Bereik op het ladefront</span>
        <input value={bereik} placeholder={afgeleid || 'bijv. Mel–Ome'} onInput={(e) => setBereik(e.currentTarget.value)} />
      </label>
      <div class="indeling-kolommen">
        {kol.map((lijst, k) => (
          <div key={k} class="indeling-kolom">
            <h2>Kolom {k + 1}</h2>
            {lijst.map((v, i) => (
              <div key={v.id} class="indeling-vak" data-plek={`${k}:${i}`}>
                <button
                  type="button"
                  class="indeling-greep"
                  aria-label={`${v.middel || 'Vak'} verslepen`}
                  onPointerDown={(e) => neer(e, v.id)}
                  onPointerMove={beweeg}
                  onPointerUp={los}
                  onPointerCancel={los}
                >
                  <I als={GripVertical} maat={18} />
                </button>
                <div class="indeling-velden">
                  <Veld label="Middel" waarde={v.middel} onWaarde={(w) => wijzig(k as 0 | 1, v.id, 'middel', w)} />
                  <div class="indeling-rij">
                    <Veld label="Sterkte" waarde={v.sterkte} onWaarde={(w) => wijzig(k as 0 | 1, v.id, 'sterkte', w)} />
                    <Veld label="Merk" waarde={v.merk} onWaarde={(w) => wijzig(k as 0 | 1, v.id, 'merk', w)} />
                  </div>
                </div>
                <button
                  type="button"
                  class="indeling-weg"
                  aria-label={`Vak ${v.middel} ${v.merk} verwijderen`}
                  onClick={() => verwijder(k as 0 | 1, v.id)}
                >
                  <I als={Trash2} maat={18} />
                </button>
              </div>
            ))}
            <div class="indeling-eind" data-plek={`${k}:${lijst.length}`}>
              <Pil soort="rand" icoon={Plus} onClick={() => voegToe(k as 0 | 1)}>
                Vak toevoegen
              </Pil>
            </div>
          </div>
        ))}
      </div>
      <div class="benu-actie benu-stapel-knoppen">
        {(props.gegevens.dozenPerLade.get(props.lade.id)?.length ?? 0) > 0 && (
          <Pil soort="zacht" icoon={Sparkles} breed onClick={voorstel}>
            Voorstel uit de laatste scan
          </Pil>
        )}
        <Pil breed onClick={() => void opslaan()} disabled={bezig}>
          Indeling bewaren
        </Pil>
      </div>
    </div>
  );
}

function Veld(props: { label: string; waarde: string; onWaarde: (w: string) => void }) {
  return (
    <label class="benu-veld benu-veld-klein">
      <span>{props.label}</span>
      <input value={props.waarde} onInput={(e: TargetedEvent<HTMLInputElement>) => props.onWaarde(e.currentTarget.value)} />
    </label>
  );
}
