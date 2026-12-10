import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { onDataChanged } from '../lib/db';
import { vervalStatus, type VervalStatus } from '../lib/expiry';
import { formatExpiry } from '../lib/gs1';
import { useInstellingen } from '../lib/settings';
import type { Doos } from '../lib/types';

/** Asynchrone query die opnieuw draait als de data verandert. */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[], start: T): T {
  const [v, set] = useState<T>(start);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let actief = true;
    const run = () => void fnRef.current().then((r) => actief && set(r));
    run();
    const off = onDataChanged(run);
    return () => { actief = false; off(); };
  }, deps);
  return v;
}

export function useVerval(): (expiry?: string) => VervalStatus {
  const s = useInstellingen();
  return (expiry) => vervalStatus(expiry, { waarde: s.termijnWaarde, eenheid: s.termijnEenheid });
}

export function Sheet(props: { titel: string; onSluit: () => void; children: ComponentChildren }) {
  return (
    <div class="sheet-achter" onClick={(e) => e.target === e.currentTarget && props.onSluit()}>
      <div class="sheet" role="dialog" aria-label={props.titel}>
        <div class="sheet-kop">
          <h2>{props.titel}</h2>
          <button class="knop-icoon" onClick={props.onSluit} aria-label="Sluiten">✕</button>
        </div>
        {props.children}
      </div>
    </div>
  );
}

export function VervalLabel({ expiry, status }: { expiry?: string; status: VervalStatus }) {
  const tekst = { verlopen: 'verlopen', binnenkort: 'verloopt binnenkort', ok: '', onbekend: 'vervaldatum onbekend' }[status];
  return (
    <span class={`verval verval-${status}`} title={tekst}>
      {status === 'onbekend' ? '?' : formatExpiry(expiry)}
      {status === 'verlopen' && ' ⛔'}
      {status === 'binnenkort' && ' ⚠'}
    </span>
  );
}

export const STATUSTEKST: Record<Doos['status'], string> = {
  nieuw: 'nog niet beoordeeld',
  vol: 'vol',
  aangebroken: 'aangebroken',
  twijfel: 'twijfel',
  onbekend: 'aangebroken: onbekend',
};

/** Knop die eerst om bevestiging vraagt (twee keer tikken). */
export function TweeTikKnop(props: { label: string; bevestig: string; onBevestig: () => void; class?: string }) {
  const [vraag, setVraag] = useState(false);
  useEffect(() => {
    if (!vraag) return;
    const t = setTimeout(() => setVraag(false), 3000);
    return () => clearTimeout(t);
  }, [vraag]);
  return (
    <button
      class={`${props.class ?? 'knop-klein'} ${vraag ? 'gevaar' : ''}`}
      onClick={() => (vraag ? (setVraag(false), props.onBevestig()) : setVraag(true))}
    >
      {vraag ? props.bevestig : props.label}
    </button>
  );
}

export function vandaagNaam(): string {
  const d = new Date();
  return `Telling ${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}`;
}
