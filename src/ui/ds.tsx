/**
 * Ladescan — basiscomponenten van het design system.
 * Kleuren, maten en beweging komen uit src/design/tokens.css; de stijl staat in src/style.css.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Ban, Check, ChevronRight, Clock, Copy, CircleQuestionMark, RotateCcw, createLucideIcon, type LucideIcon } from 'lucide-preact';
import { kopieer } from '../lib/delen';
import type { VervalStatus } from '../lib/expiry';
import { formatExpiry } from '../lib/gs1';

/** Lucide-icoon met de vaste lijndikte van Ladescan; standaard decoratief (aria-hidden). */
export function I(props: { als: LucideIcon; maat?: number; label?: string; class?: string }) {
  const Ic = props.als;
  return (
    <Ic
      size={props.maat ?? 20}
      strokeWidth={1.75}
      class={`ic ${props.class ?? ''}`}
      aria-hidden={props.label ? undefined : 'true'}
      aria-label={props.label}
      role={props.label ? 'img' : undefined}
    />
  );
}

// ---- Status ----------------------------------------------------------------

/** Doosje met een elastiekje erom: het teken voor "aangebroken" (zelfde rooster en lijn als Lucide). */
export const Elastiek = createLucideIcon('elastiek', [
  ['rect', { x: '6', y: '3', width: '12', height: '18', rx: '2', key: 'doos' }],
  ['path', { d: 'M3 10.5h18', key: 'band1' }],
  ['path', { d: 'M3 13.5h18', key: 'band2' }],
]);

export type StatusSoort = 'verlopen' | 'binnenkort' | 'aangebroken' | 'twijfel' | 'zonder_code';

export const STATUS: Record<StatusSoort, { icoon: LucideIcon; tekst: string }> = {
  verlopen: { icoon: Ban, tekst: 'Verlopen' },
  binnenkort: { icoon: Clock, tekst: 'Verloopt binnenkort' },
  aangebroken: { icoon: Elastiek, tekst: 'Aangebroken' },
  twijfel: { icoon: CircleQuestionMark, tekst: 'Controleren' },
  zonder_code: { icoon: RotateCcw, tekst: 'Zonder code' },
};

/** Klein statusicoon in de statuskleur, met tekstalternatief. */
export function StatusIcoon(props: { s: StatusSoort; maat?: number; titel?: string }) {
  const st = STATUS[props.s];
  return (
    <span class={`st-ic st-${props.s}`} title={props.titel ?? st.tekst}>
      <I als={st.icoon} maat={props.maat ?? 16} label={props.titel ?? st.tekst} />
    </span>
  );
}

/** Statuslabel: icoon + korte tekst. Kleur nooit zonder vorm. */
export function StatusLabel(props: { s: StatusSoort; children?: ComponentChildren }) {
  const st = STATUS[props.s];
  return (
    <span class={`status status-${props.s}`}>
      <I als={st.icoon} maat={14} />
      <span>{props.children ?? st.tekst}</span>
    </span>
  );
}

/** Vervaldatum als MM-JJJJ (zoals op de doos); verlopen/binnenkort met icoon en kleur. */
export function Verval(props: { expiry?: string; status: VervalStatus; dag?: boolean }) {
  const { status } = props;
  if (status === 'onbekend' || !props.expiry)
    return (
      <span class="verval verval-onbekend" title="Vervaldatum onbekend">
        —
      </span>
    );
  const tekst = formatExpiry(props.expiry, props.dag);
  if (status === 'ok') return <span class="verval">{tekst}</span>;
  const st = STATUS[status];
  return (
    <span class={`verval verval-${status}`} title={st.tekst}>
      <I als={st.icoon} maat={14} label={st.tekst} />
      {tekst}
    </span>
  );
}

// ---- Kopiëren ----------------------------------------------------------------

// ---- Bevestiging ----------------------------------------------------------------

type BevestigLuisteraar = (t: { n: number; tekst: string } | undefined) => void;
const bevestigLuisteraars = new Set<BevestigLuisteraar>();
let bevestigNr = 0;
let bevestigTimer: number | undefined;

/** Korte bevestiging onderin het scherm (bijv. "Gekopieerd"), verdwijnt na 1,6 s. */
export function bevestig(tekst: string): void {
  const t = { n: ++bevestigNr, tekst };
  bevestigLuisteraars.forEach((f) => f(t));
  clearTimeout(bevestigTimer);
  bevestigTimer = window.setTimeout(() => bevestigLuisteraars.forEach((f) => f(undefined)), 1600);
}

/** Eén keer in de app plaatsen. */
export function Bevestiging() {
  const [t, setT] = useState<{ n: number; tekst: string }>();
  useEffect(() => {
    bevestigLuisteraars.add(setT);
    return () => void bevestigLuisteraars.delete(setT);
  }, []);
  return (
    <div class="bevestiging-plek" role="status" aria-live="polite">
      {t && (
        <p class="bevestiging" key={t.n}>
          <I als={Check} maat={16} />
          {t.tekst}
        </p>
      )}
    </div>
  );
}

/** Waarde met een kleine kopieerknop; bevestigt met een vinkje en een melding "Gekopieerd". */
export function Kopieer(props: { waarde: string; label: string; class?: string; children: ComponentChildren }) {
  const [staat, setStaat] = useState<'rust' | 'ok' | 'mis'>('rust');
  const t = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(t.current), []);
  async function klik(e: Event) {
    e.stopPropagation();
    const ok = await kopieer(props.waarde);
    setStaat(ok ? 'ok' : 'mis');
    bevestig(ok ? `Gekopieerd: ${props.label}` : 'Kopiëren lukt niet in deze browser');
    clearTimeout(t.current);
    t.current = window.setTimeout(() => setStaat('rust'), 1600);
  }
  return (
    <button type="button" class={`kopieer ${props.class ?? ''} ${staat !== 'rust' ? 'kopieer-' + staat : ''}`} onClick={klik}>
      {/* naam = zichtbare tekst + uitleg (WCAG 2.5.3: de zichtbare tekst moet in de naam staan) */}
      <span class="kopieer-waarde">{props.children}</span>
      <span class="sr-only"> ({props.label}) kopiëren</span>
      <span class="kopieer-teken">
        <I als={staat === 'ok' ? Check : Copy} maat={14} />
      </span>
    </button>
  );
}

// ---- Bediening ----------------------------------------------------------------

export function Schakelaar(props: { aan: boolean; onWissel: (aan: boolean) => void; label: string }) {
  return (
    <label class="schakelaar-vlak">
      <input
        type="checkbox"
        role="switch"
        class="schakelaar"
        checked={props.aan}
        aria-label={props.label}
        onChange={(e) => props.onWissel(e.currentTarget.checked)}
      />
    </label>
  );
}

export function Segment<T extends string>(props: {
  opties: [T, string][];
  waarde: T;
  onKies: (w: T) => void;
  label: string;
  class?: string;
}) {
  return (
    <div class={`segment ${props.class ?? ''}`} role="radiogroup" aria-label={props.label}>
      {props.opties.map(([id, tekst]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={props.waarde === id}
          class={props.waarde === id ? 'aan' : ''}
          onClick={() => props.onKies(id)}
        >
          {tekst}
        </button>
      ))}
    </div>
  );
}

/** Tabbladen als tekst met onderstreping, voor filters binnen een scherm. */
export function Tabs<T extends string>(props: { opties: [T, string, number?][]; waarde: T; onKies: (w: T) => void; label: string }) {
  return (
    <div class="tabs" role="tablist" aria-label={props.label}>
      {props.opties.map(([id, tekst, n]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={props.waarde === id}
          class={props.waarde === id ? 'aan' : ''}
          onClick={() => props.onKies(id)}
        >
          {tekst}
          {n !== undefined && <span class="tabs-n">{n}</span>}
        </button>
      ))}
    </div>
  );
}

/** Filterchips: één keuze, met aantal en eventueel een statusicoon. Tapvlak 48 px hoog. */
export function Chips<T extends string>(props: {
  opties: { id: T; tekst: string; n?: number; icoon?: LucideIcon; soort?: StatusSoort }[];
  waarde: T;
  onKies: (w: T) => void;
  label: string;
}) {
  return (
    <div class="chips" role="radiogroup" aria-label={props.label}>
      {props.opties.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={props.waarde === o.id}
          class={`chip ${props.waarde === o.id ? 'aan' : ''} ${o.soort ? 'chip-' + o.soort : ''}`}
          onClick={() => props.onKies(o.id)}
        >
          {o.icoon && <I als={o.icoon} maat={16} />}
          {o.tekst}
          {o.n !== undefined && <span class="chip-n">{o.n}</span>}
        </button>
      ))}
    </div>
  );
}

// ---- Structuur ----------------------------------------------------------------

/** Schermkop: titel, optioneel een regel metadata en een actie rechts. */
export function Kop(props: {
  titel: ComponentChildren;
  meta?: ComponentChildren;
  actie?: ComponentChildren;
  terug?: { href: string; tekst: string };
}) {
  return (
    <header class="kop">
      {props.terug && (
        <a class="kop-terug" href={props.terug.href}>
          <I als={ChevronRight} maat={18} class="omgekeerd" />
          {props.terug.tekst}
        </a>
      )}
      <div class="kop-rij">
        <h1>{props.titel}</h1>
        {props.actie}
      </div>
      {props.meta && <p class="kop-meta">{props.meta}</p>}
    </header>
  );
}

/** Groep rijen met een kop en een voettekst, zoals systeeminstellingen. */
export function Sectie(props: {
  titel?: ComponentChildren;
  voet?: ComponentChildren;
  children: ComponentChildren;
  class?: string;
  id?: string;
}) {
  return (
    <section class={`sectie ${props.class ?? ''}`} id={props.id}>
      {props.titel && <h2 class="sectie-kop">{props.titel}</h2>}
      <div class="sectie-lijst">{props.children}</div>
      {props.voet && <p class="sectie-voet">{props.voet}</p>}
    </section>
  );
}

/** Instellingen-rij: label links, bediening rechts. Met href of onKlik wordt de hele rij tikbaar. */
export function Rij(props: {
  label: ComponentChildren;
  sub?: ComponentChildren;
  children?: ComponentChildren;
  href?: string;
  onKlik?: () => void;
  class?: string;
  stapel?: boolean;
  for?: string;
}) {
  const inhoud = (
    <>
      <span class="rij-tekst">
        {props.for ? (
          <label class="rij-label" for={props.for}>
            {props.label}
          </label>
        ) : (
          <span class="rij-label">{props.label}</span>
        )}
        {props.sub && <span class="rij-sub">{props.sub}</span>}
      </span>
      {props.children !== undefined && <span class="rij-waarde">{props.children}</span>}
      {(props.href || props.onKlik) && props.children === undefined && <I als={ChevronRight} maat={18} class="rij-pijl" />}
    </>
  );
  const cls = `rij ${props.stapel ? 'rij-stapel' : ''} ${props.class ?? ''}`;
  if (props.href)
    return (
      <a class={`${cls} rij-tik`} href={props.href}>
        {inhoud}
      </a>
    );
  if (props.onKlik)
    return (
      <button type="button" class={`${cls} rij-tik`} onClick={props.onKlik}>
        {inhoud}
      </button>
    );
  return <div class={cls}>{inhoud}</div>;
}

/** Lege staat: één zakelijke zin en hooguit één actie. */
export function Leeg(props: { children: ComponentChildren; actie?: ComponentChildren }) {
  return (
    <div class="leeg">
      <p>{props.children}</p>
      {props.actie}
    </div>
  );
}

/** Melding in een regel: icoon, tekst. Voor fouten en uitleg binnen een scherm. */
export function Melding(props: {
  soort?: 'info' | 'fout' | StatusSoort;
  icoon?: LucideIcon;
  children: ComponentChildren;
  class?: string;
  role?: 'status' | 'alert';
}) {
  const { soort = 'info', icoon, children, class: c, role } = props;
  const ic = icoon ?? (soort in STATUS ? STATUS[soort as StatusSoort].icoon : undefined);
  return (
    <div class={`melding melding-${soort} ${c ?? ''}`} role={role}>
      {ic && <I als={ic} maat={18} />}
      <div class="melding-tekst">{children}</div>
    </div>
  );
}

/** Getal met eenheid, voor aantallen. */
export function Aantal(props: { n: number | string; eenheid?: string; groot?: boolean }) {
  return (
    <span class={`aantal ${props.groot ? 'aantal-groot' : ''}`}>
      <span class="aantal-n">{props.n}</span>
      {props.eenheid && <span class="aantal-e">{props.eenheid}</span>}
    </span>
  );
}
