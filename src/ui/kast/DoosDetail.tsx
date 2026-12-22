/** Doos-detail van één vak: middel, merk, status, resterende tabletten, THT; "Aanpassen" en "Klopt". Sleepbare sheet. */
import type { CSSProperties } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { updateDoos } from '../../lib/counting';
import { meldFout } from '../../lib/fouten';
import { scanVakkenVan, type LadeStand } from '../../lib/kast';
import { vakken } from '../../lib/counting';
import { getInstellingen } from '../../lib/settings';
import type { Lade } from '../../lib/types';
import { EASE, haptiek, minderBeweging, naAnimaties, spring, vang } from './beweging';
import { aantalTekst, DoosBlokjes, Pil, StatusChip } from './onderdelen';
import { maandJaar } from '../../lib/livekolom';
import type { KastGegevens } from './useKast';

export function DoosDetail(props: { lade: Lade; vakId: string; stand?: LadeStand; gegevens: KastGegevens }) {
  const s = props.stand && [...props.stand.kolommen[0], ...props.stand.kolommen[1]].find((x) => x.vak.id === props.vakId);
  const sheet = useRef<HTMLDivElement>(null);
  const terug = () => (location.hash = `#/kast/lade/${encodeURIComponent(props.lade.nummer)}`);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && terug();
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

  async function aanpassen() {
    const tid = getInstellingen().actieveTellingId;
    if (!tid) return;
    const ids = scanVakkenVan(await vakken(tid), props.lade.nummer).map((v) => v.id);
    location.hash = `#/controleren?tellen=${ids.join(',')}`;
  }

  const aangebrokenTotaal = s?.aangebroken.reduce((t, a) => t + (a.geschatAantal ?? 0), 0) ?? 0;
  const { aantal } = s ? aantalTekst(s) : { aantal: '0' };
  const product = s?.dozen[0] && props.gegevens.productVan(s.dozen[0]);

  return (
    <div class="detail-achter" onClick={(e) => e.target === e.currentTarget && terug()}>
      <div
        ref={sheet}
        class="detail-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={s ? `${s.vak.middel} ${s.vak.sterkte}, ${s.vak.merk}` : 'Vak'}
        style={{ viewTransitionName: 'vak-detail' } as CSSProperties}
      >
        <div class="sheet-greep" onPointerDown={neer} onPointerMove={beweeg} onPointerUp={los} onPointerCancel={los} aria-hidden="true">
          <span />
        </div>
        {!s ? (
          <p class="benu-hint">Dit vak bestaat niet meer.</p>
        ) : (
          <>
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
              {s.dozen.length === 0 ? (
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
            {s.aangebroken.length > 0 && (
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
                {s.thtNiveau && <StatusChip soort={s.thtNiveau}>{s.thtNiveau === 'verlopen' ? 'Verlopen' : 'Binnen termijn'}</StatusChip>}
              </div>
            )}
            <div class="benu-actie benu-actie-twee">
              <Pil soort="zacht" onClick={() => void aanpassen()}>
                Aanpassen
              </Pil>
              <Pil onClick={() => void klopt()}>Klopt</Pil>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
