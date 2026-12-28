/** Herbruikbare onderdelen van de ladekast in BENU-stijl. */
import type { ComponentChildren, CSSProperties } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Minus, Plus, type LucideIcon } from 'lucide-preact';
import { I } from '../ds';
import { formatTht } from './tekst';
import type { LadeStatus, VakStand } from '../../lib/kast';

/** Placeholder voor het BENU-logo: het logo staat niet in de repo. Vervang door de SVG uit het merkpakket. */
export function BenuLogo() {
  return (
    <span class="benu-logo" role="img" aria-label="BENU-logo (placeholder)" title="Placeholder: BENU-logo uit het merkpakket toevoegen">
      <span aria-hidden="true">BENU-logo</span>
    </span>
  );
}

/** Witte koptekst-kaart met onderhoeken van 22: logo boven de titel, actie rechts, eventueel iets eronder (segment). */
export function KopKaart(props: {
  titel: string;
  sub?: ComponentChildren;
  rechts?: ComponentChildren;
  onder?: ComponentChildren;
  class?: string;
}) {
  return (
    <header class={`kop-kaart ${props.class ?? ''}`}>
      <div class="kop-kaart-rij">
        <div class="kop-kaart-tekst">
          <BenuLogo />
          <h1>{props.titel}</h1>
          {props.sub && <p>{props.sub}</p>}
        </div>
        {props.rechts}
      </div>
      {props.onder}
    </header>
  );
}

/** Pil-knop. `soort`: hoofd (donkergroen), zacht (lichtgroen), rand. */
export function Pil(props: {
  children: ComponentChildren;
  onClick?: () => void;
  soort?: 'hoofd' | 'zacht' | 'rand';
  icoon?: LucideIcon;
  breed?: boolean;
  disabled?: boolean;
  label?: string;
  class?: string;
}) {
  return (
    <button
      type="button"
      class={`pil pil-${props.soort ?? 'hoofd'} ${props.breed ? 'pil-breed' : ''} ${props.class ?? ''}`}
      onClick={props.onClick}
      disabled={props.disabled}
      aria-label={props.label}
    >
      {props.icoon && <I als={props.icoon} maat={18} />}
      <span>{props.children}</span>
    </button>
  );
}

/** Stapper − waarde + met grenzen. */
export function Stapper(props: { label: string; waarde: number; min: number; max: number; onWaarde: (n: number) => void }) {
  const { waarde, min, max } = props;
  return (
    <div class="stapper-kaart">
      <span class="stapper-label" id={`st-${props.label}`}>
        {props.label}
      </span>
      <div class="stapper" role="group" aria-labelledby={`st-${props.label}`}>
        <button
          type="button"
          class="stapper-knop"
          onClick={() => props.onWaarde(waarde - 1)}
          disabled={waarde <= min}
          aria-label={`${props.label}: minder`}
        >
          <I als={Minus} maat={20} />
        </button>
        <RolGetal waarde={waarde} class="stapper-waarde" />
        <button
          type="button"
          class="stapper-knop"
          onClick={() => props.onWaarde(waarde + 1)}
          disabled={waarde >= max}
          aria-label={`${props.label}: meer`}
        >
          <I als={Plus} maat={20} />
        </button>
      </div>
    </div>
  );
}

/** Getal dat bij een wijziging naar de nieuwe waarde rolt (oude schuift weg, nieuwe komt binnen). */
export function RolGetal(props: { waarde: number | string; class?: string }) {
  const vorige = useRef(props.waarde);
  const [richting, setRichting] = useState<'op' | 'neer' | ''>('');
  const [sleutel, setSleutel] = useState(0);
  useEffect(() => {
    if (vorige.current === props.waarde) return;
    setRichting(Number(props.waarde) >= Number(vorige.current) ? 'op' : 'neer');
    setSleutel((k) => k + 1);
    vorige.current = props.waarde;
  }, [props.waarde]);
  return (
    <span class={`rol-getal ${props.class ?? ''}`} aria-live="polite">
      <span key={sleutel} class={`rol-getal-in ${richting ? `rol-${richting}` : ''}`}>
        {props.waarde}
      </span>
    </span>
  );
}

const STATUS_TEKST: Record<LadeStatus, string> = {
  nietGeteld: 'nog niet geteld',
  half: 'half geteld',
  geteld: 'geteld',
  thtBinnenkort: 'geteld, vervalt binnen termijn',
  thtVerlopen: 'geteld, vervallen doosje',
};

export function statusTekst(s: LadeStatus): string {
  return STATUS_TEKST[s];
}

/** Statuschip: "Vervallen" (rood), "Vervalt" binnen termijn (geel), "Aangebroken" (oranje), "Geteld" (groen). Vorm + label, niet alleen kleur. */
export function StatusChip(props: {
  soort: 'verlopen' | 'binnenkort' | 'aangebroken' | 'vol' | 'geteld' | 'open';
  children?: ComponentChildren;
  puls?: boolean;
}) {
  const tekst =
    props.children ??
    { verlopen: 'Vervallen', binnenkort: 'Vervalt', aangebroken: 'Aangebroken', vol: 'VOL', geteld: 'Geteld', open: 'Nog niet geteld' }[
      props.soort
    ];
  return <span class={`status-chip chip-${props.soort} ${props.puls ? 'chip-puls' : ''}`}>{tekst}</span>;
}

/** Doosblokjes: groen = vol, oranje = aangebroken. Bij een nieuwe telling vullen ze van links naar rechts aan. */
export function DoosBlokjes(props: { vol: number; aangebroken: number; max?: number }) {
  const max = props.max ?? 8;
  const blokjes: ('vol' | 'aangebroken')[] = [...Array(props.vol).fill('vol'), ...Array(props.aangebroken).fill('aangebroken')];
  const zichtbaar = blokjes.slice(0, max);
  return (
    <span class="doos-blokjes" aria-hidden="true">
      {zichtbaar.map((s, i) => (
        <span key={`${s}${i}`} class={`blokje blokje-${s}`} style={{ '--i': i } as CSSProperties} />
      ))}
      {blokjes.length > max && <span class="blokjes-meer">+{blokjes.length - max}</span>}
    </span>
  );
}

/** "3+1" en "±12" bij een vak. */
export function aantalTekst(s: Pick<VakStand, 'vol' | 'aangebroken'>): { aantal: string; schatting?: string } {
  const a = s.aangebroken.length;
  const aantal = a ? `${s.vol}+${a}` : String(s.vol);
  const getallen = s.aangebroken.map((x) => x.geschatAantal).filter((n): n is number => n !== undefined);
  const schatting = getallen.length ? `±${getallen.reduce((t, n) => t + n, 0)}` : undefined;
  return { aantal, schatting };
}

/** Eén vak in het bovenaanzicht van de lade. */
export function VakTegel(props: {
  stand?: VakStand;
  leeg?: boolean;
  onClick?: () => void;
  label?: string;
  voorstel?: boolean;
  wens?: string;
}) {
  const s = props.stand;
  if (!s) {
    return (
      <div class={`vak vak-leeg ${props.voorstel ? 'vak-voorstel' : ''}`} aria-label={props.label}>
        {props.label && <span class="vak-leeg-tekst">{props.label}</span>}
      </div>
    );
  }
  const { aantal, schatting } = aantalTekst(s);
  const geteld = s.dozen.length > 0 || !!s.leeg;
  const klasse = s.thtNiveau ? `vak-tht-${s.thtNiveau}` : s.aangebroken.length ? 'vak-aangebroken' : geteld ? 'vak-geteld' : 'vak-open';
  const sr = [
    `${s.vak.middel} ${s.vak.sterkte}, ${s.vak.merk || 'merk onbekend'}`,
    geteld ? `${s.vol} vol` : 'nog niet geteld',
    s.aangebroken.length ? `${s.aangebroken.length} aangebroken${schatting ? `, ongeveer ${schatting.slice(1)} tabletten` : ''}` : '',
    s.thtNiveau && s.tht ? `${s.thtNiveau === 'verlopen' ? 'vervallen' : 'vervalt binnen termijn'}: ${formatTht(s.tht)}` : '',
    props.wens ? `gewenst: ${props.wens}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <button type="button" class={`vak ${klasse}`} onClick={props.onClick} aria-label={sr} data-vak={s.vak.id}>
      <span class="vak-bodem" aria-hidden="true">
        <span class="vak-regel1">
          <span class="vak-titel">
            <span class="vak-middel">{s.vak.middel || 'Middel?'}</span> <span class="vak-sterkte">{s.vak.sterkte}</span>
          </span>
          {s.thtNiveau && <StatusChip soort={s.thtNiveau} />}
        </span>
        <span class="vak-regel2">
          <span class="vak-merk">{s.vak.merk || '—'}</span>
          <span class="vak-telling">
            <DoosBlokjes vol={s.vol} aangebroken={s.aangebroken.length} max={6} />
            {geteld && <span class="vak-aantal">{aantal}</span>}
            {schatting && <span class="vak-schatting">{schatting}</span>}
          </span>
        </span>
        {props.wens && <span class="wens-label">gewenst: {props.wens}</span>}
      </span>
    </button>
  );
}

/** Legenda onder de lade. */
export function VakLegenda() {
  return (
    <ul class="vak-legenda" aria-label="Legenda">
      <li>
        <span class="blokje blokje-vol" aria-hidden="true" /> vol
      </li>
      <li>
        <span class="blokje blokje-aangebroken" aria-hidden="true" /> aangebroken
      </li>
      <li>
        <span class="vak-schatting">±12</span> = geschatte tabletten
      </li>
    </ul>
  );
}
