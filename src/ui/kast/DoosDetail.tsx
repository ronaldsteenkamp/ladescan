/** Doos-detail van één vak: middel, merk, status, resterende tabletten, THT; "Aanpassen" (hier meteen), "Klopt" en "Weggegooid". Sleepbare sheet. */
import type { CSSProperties } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ChevronRight, Search } from 'lucide-preact';
import { nieuweTelling, tellingen, updateDoos } from '../../lib/counting';
import { meldFout, toon } from '../../lib/fouten';
import { bewaarInvoer, leesInvoer } from '../../lib/invoer';
import type { LadeStand } from '../../lib/kast';
import { getInstellingen, setInstellingen } from '../../lib/settings';
import { zetVoorraad, type OpenDoos } from '../../lib/voorraad';
import { TweeTikKnop, vandaagNaam } from '../common';
import { ProductFormulier } from '../product';
import type { Lade } from '../../lib/types';
import { wensenInVak } from '../../lib/wensartikel';
import { wensKort } from '../../lib/wensen';
import { I } from '../ds';
import { EASE, haptiek, minderBeweging, naAnimaties, spring, vang } from './beweging';
import { aantalTekst, DoosBlokjes, Pil, Stapper, StatusChip } from './onderdelen';
import { maandJaar } from '../../lib/livekolom';
import type { KastGegevens } from './useKast';
import { WensPaneel } from './WensPaneel';

interface Aanpassing {
  vol: number;
  open: OpenDoos[];
}

export function DoosDetail(props: { lade: Lade; vakId: string; wens?: boolean; stand?: LadeStand; gegevens: KastGegevens }) {
  const s = props.stand && [...props.stand.kolommen[0], ...props.stand.kolommen[1]].find((x) => x.vak.id === props.vakId);
  const sleutel = `vak:${getInstellingen().actieveTellingId ?? '-'}:${props.lade.id}:${props.vakId}`;
  const basis = JSON.stringify(s?.dozen.map((d) => [d.id, d.status, d.aantal]) ?? []);
  const sheet = useRef<HTMLDivElement>(null);
  const ladeHash = `#/kast/lade/${encodeURIComponent(props.lade.nummer)}`;
  const vakHash = `${ladeHash}/vak/${encodeURIComponent(props.vakId)}`;
  const terug = () => (location.hash = ladeHash);
  /** Escape en naast het venster tikken: eerst terug van de gewenste voorraad naar het vak */
  const stapTerug = () => (location.hash = props.wens ? vakHash : ladeHash);
  const stapTerugRef = useRef(stapTerug);
  stapTerugRef.current = stapTerug;
  /** pas na een wissel schuift het vak weer in beeld; bij het openen beweegt het hele venster al */
  const gewisseld = useRef(false);
  if (props.wens) gewisseld.current = true;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && stapTerugRef.current();
    addEventListener('keydown', esc);
    if (sheet.current && !minderBeweging())
      sheet.current.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], {
        ...spring('smooth'),
        fill: 'backwards',
      });
    return () => removeEventListener('keydown', esc);
  }, []);

  /* sleepbaar: twee snap-punten (open, dicht) */
  const sleep = useRef<{ y0: number; dy: number; t: number; v: number } | undefined>(undefined);
  function neer(e: PointerEvent) {
    sleep.current = { y0: e.clientY, dy: 0, t: e.timeStamp, v: 0 };
    vang(e.currentTarget, e.pointerId);
  }
  function beweeg(e: PointerEvent) {
    const d = sleep.current;
    if (!d || !sheet.current) return;
    const dy = Math.max(0, e.clientY - d.y0);
    d.v = (dy - d.dy) / Math.max(1, e.timeStamp - d.t);
    d.dy = dy;
    d.t = e.timeStamp;
    sheet.current.style.transform = `translateY(${dy}px)`;
  }
  function los() {
    const d = sleep.current;
    sleep.current = undefined;
    const el = sheet.current;
    if (!d || !el) return;
    const h = el.offsetHeight;
    if (d.v > 0.6 || d.dy > h * 0.4) {
      const weg = el.animate([{ transform: `translateY(${d.dy}px)` }, { transform: 'translateY(100%)' }], {
        duration: 220,
        easing: EASE,
        fill: 'forwards',
      });
      void naAnimaties([weg], 220).then(terug);
    } else {
      el.style.transform = '';
      el.animate([{ transform: `translateY(${d.dy}px)` }, { transform: 'translateY(0)' }], spring('snappy'));
    }
  }

  async function klopt() {
    if (!s) return terug();
    try {
      for (const a of s.aangebroken) await updateDoos(a.doosId, { aantalHandmatig: true });
      haptiek('succes');
    } catch (e) {
      meldFout('het bevestigen van de telling', e);
    }
    terug();
  }

  /** de aantallen die nu worden aangepast; leeg: alleen bekijken */
  const [nieuw, zetNieuw] = useState<Aanpassing | undefined>(() => {
    const b = leesInvoer<{ basis: string; naar: Aanpassing }>(sleutel);
    // is de voorraad intussen veranderd, dan hoort wat toen is ingevuld daar niet meer bij
    return b && b.basis === basis ? b.naar : undefined;
  });
  const [eerder, setEerder] = useState(!!nieuw);
  /** wat is ingevuld blijft staan tot opslaan of annuleren, ook als dit venster per ongeluk dichtgaat */
  function setNieuw(naar?: Aanpassing) {
    zetNieuw(naar);
    if (!naar) setEerder(false);
    bewaarInvoer(sleutel, naar && { basis, naar });
  }
  useEffect(
    () => () => {
      if (leesInvoer(sleutel)) toon('Je aanpassing is bewaard, maar nog niet opgeslagen. Open het vak om verder te gaan.');
    },
    [],
  );
  const [bezig, setBezig] = useState(false);
  /** staat de GTIN van dit vak niet in het assortiment, dan kies je hier het product */
  const [koppel, setKoppel] = useState<string>();
  const onbekend = s?.vak.middel.startsWith('Onbekend') ? s.vak.gtins[0] : undefined;

  async function bewaar(naar: { vol: number; open: OpenDoos[] }): Promise<boolean> {
    if (!s || bezig) return false;
    setBezig(true);
    try {
      let tid = getInstellingen().actieveTellingId;
      if (!tid || !(await tellingen()).some((t) => t.id === tid)) {
        tid = (await nieuweTelling(vandaagNaam())).id;
        setInstellingen({ actieveTellingId: tid });
      }
      await zetVoorraad(props.lade, s.vak, tid, s.dozen, naar);
      haptiek('succes');
      return true;
    } catch (e) {
      meldFout('het aanpassen van de voorraad', e);
      return false;
    } finally {
      setBezig(false);
    }
  }

  async function weggegooid() {
    if (!s || !(await bewaar({ vol: 0, open: [] }))) return;
    toon(`${`${s.vak.middel} ${s.vak.sterkte}`.trim()}: weggegooid, de voorraad is 0.`);
    terug();
  }

  const aangebrokenTotaal = s?.aangebroken.reduce((t, a) => t + (a.geschatAantal ?? 0), 0) ?? 0;
  const { aantal } = s ? aantalTekst(s) : { aantal: '0' };
  const wensen = s ? wensenInVak(s, props.gegevens.producten, props.gegevens.wensen) : [];
  const product = s?.dozen[0] && props.gegevens.productVan(s.dozen[0]);

  return (
    <div class="detail-achter" onClick={(e) => e.target === e.currentTarget && stapTerug()}>
      <div
        ref={sheet}
        class="detail-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={s ? `${props.wens ? 'Gewenste voorraad, ' : ''}${s.vak.middel} ${s.vak.sterkte}, ${s.vak.merk}` : 'Vak'}
        style={{ viewTransitionName: 'vak-detail' } as CSSProperties}
      >
        <div class="sheet-greep" onPointerDown={neer} onPointerMove={beweeg} onPointerUp={los} onPointerCancel={los} aria-hidden="true">
          <span />
        </div>
        {!s ? (
          <p class="benu-hint">Dit vak bestaat niet meer.</p>
        ) : props.wens ? (
          <div key="wens" class="detail-deel modus-wissel van-rechts">
            <WensPaneel
              stand={s}
              producten={props.gegevens.producten}
              wensen={props.gegevens.wensen}
              onKoppel={setKoppel}
              onKlaar={() => (location.hash = vakHash)}
            />
          </div>
        ) : (
          <div key="vak" class={`detail-deel ${gewisseld.current ? 'modus-wissel van-links' : ''}`}>
            <div class="detail-kop">
              <h2>
                {s.vak.middel} <span class="detail-sterkte">{s.vak.sterkte}</span>
              </h2>
              <p class="detail-merk">
                {s.vak.merk || 'Merk onbekend'} · Lade {props.lade.nummer}
              </p>
              {product?.naam && <p class="detail-naam">{product.naam}</p>}
            </div>
            <div class="detail-status">
              {s.leeg ? (
                <StatusChip soort="geteld">Geteld: leeg</StatusChip>
              ) : s.dozen.length === 0 ? (
                <StatusChip soort="open" />
              ) : s.aangebroken.length ? (
                <StatusChip soort="aangebroken">{`${s.aangebroken.length} aangebroken`}</StatusChip>
              ) : (
                <StatusChip soort="vol" />
              )}
              <span class="detail-aantal">
                <DoosBlokjes vol={s.vol} aangebroken={s.aangebroken.length} /> {aantal}{' '}
                {s.vol + s.aangebroken.length === 1 ? 'doos' : 'dozen'}
              </span>
            </div>
            {onbekend && !nieuw && (
              <>
                <p class="benu-hint">Deze GTIN staat niet in het assortiment. Kies één keer het product; de app onthoudt het.</p>
                <Pil breed soort="zacht" icoon={Search} onClick={() => setKoppel(onbekend)}>
                  Product kiezen
                </Pil>
              </>
            )}
            {nieuw && (
              <div class="detail-aanpassen">
                {eerder && <p class="benu-hint">Dit vulde je eerder in, maar het is nog niet opgeslagen.</p>}
                <div class="stapper-rij">
                  <Stapper label="Vol" waarde={nieuw.vol} min={0} max={99} onWaarde={(vol) => setNieuw({ ...nieuw, vol })} />
                  <Stapper
                    label="Aangebroken"
                    waarde={nieuw.open.length}
                    min={0}
                    max={20}
                    onWaarde={(n) => setNieuw({ ...nieuw, open: n > nieuw.open.length ? [...nieuw.open, {}] : nieuw.open.slice(0, n) })}
                  />
                </div>
                {nieuw.open.map((o, i) => (
                  <label key={i} class="detail-los">
                    <span>Tabletten in aangebroken doos {nieuw.open.length > 1 ? i + 1 : ''}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      placeholder="?"
                      value={o.aantal ?? ''}
                      onInput={(e) => {
                        const t = e.currentTarget.value;
                        const aantal = t === '' ? undefined : Math.max(0, Math.round(Number(t)));
                        setNieuw({ ...nieuw, open: nieuw.open.map((x, j) => (j === i ? { ...x, aantal } : x)) });
                      }}
                    />
                  </label>
                ))}
              </div>
            )}
            {!nieuw && s.aangebroken.length > 0 && (
              <div class="detail-tabletten">
                <span class="detail-groot">±{aangebrokenTotaal}</span>
                <span class="detail-groot-label">tabletten over in aangebroken {s.aangebroken.length === 1 ? 'doos' : 'dozen'}</span>
                {s.aangebroken.map((a, i) => (
                  <div
                    key={a.doosId}
                    class="detail-stippen"
                    role="img"
                    aria-label={`Doos ${i + 1}: ${a.geschatAantal ?? 'nog niet geteld'}${a.geschatAantal !== undefined ? ' tabletten' : ''}`}
                  >
                    {a.geschatAantal === undefined ? (
                      <span class="benu-hint">Nog niet geteld</span>
                    ) : (
                      Array.from({ length: Math.min(60, a.geschatAantal) }, (_, j) => (
                        <span key={j} class={`stip ${j % 10 === 9 ? 'stip-tien' : ''}`} />
                      ))
                    )}
                  </div>
                ))}
              </div>
            )}
            {s.tht && (
              <div class={`detail-tht ${s.thtNiveau ? `detail-tht-${s.thtNiveau}` : ''}`}>
                <span>Vroegste gescande datum:</span>
                <strong>{maandJaar(s.tht)}</strong>
                {s.thtNiveau && <StatusChip soort={s.thtNiveau}>{s.thtNiveau === 'verlopen' ? 'Vervallen' : 'Binnen termijn'}</StatusChip>}
              </div>
            )}
            {!nieuw && s.thtNiveau === 'verlopen' && (
              <TweeTikKnop
                class="pil pil-breed detail-weg"
                label="Weggegooid"
                bevestig={s.dozen.length === 1 ? 'Zeker? Voorraad wordt 0' : `Zeker? Alle ${s.dozen.length} dozen weg, voorraad 0`}
                onBevestig={() => void weggegooid()}
              />
            )}
            {!nieuw && (
              <button type="button" class="wens-knop" onClick={() => (location.hash = `${vakHash}/wens`)}>
                <span>Gewenste voorraad</span>
                {wensen.length > 0 && <strong>{wensen.length > 1 ? `${wensen.length} producten` : wensKort(wensen[0])}</strong>}
                <I als={ChevronRight} />
              </button>
            )}
            {nieuw ? (
              <div class="benu-actie benu-actie-twee">
                <Pil soort="zacht" onClick={() => setNieuw(undefined)}>
                  Annuleren
                </Pil>
                <Pil disabled={bezig} onClick={() => void bewaar(nieuw).then((ok) => ok && setNieuw(undefined))}>
                  Opslaan
                </Pil>
              </div>
            ) : (
              <div class="benu-actie benu-actie-twee">
                <Pil
                  soort="zacht"
                  onClick={() => zetNieuw({ vol: s.vol, open: s.aangebroken.map((a) => ({ doosId: a.doosId, aantal: a.geschatAantal })) })}
                >
                  Aanpassen
                </Pil>
                <Pil onClick={() => void klopt()}>Klopt</Pil>
              </div>
            )}
          </div>
        )}
      </div>
      {koppel && (
        <ProductFormulier
          product={props.gegevens.producten.get(koppel) ?? { gtin: koppel, naam: '', onbekend: true, handmatig: false }}
          onKlaar={() => setKoppel(undefined)}
        />
      )}
    </div>
  );
}
