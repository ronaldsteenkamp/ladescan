import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { X } from 'lucide-preact';
import { onDataChanged } from '../lib/db';
import { vervalStatus, type VervalStatus } from '../lib/expiry';
import { useInstellingen } from '../lib/settings';
import type { Doos } from '../lib/types';
import { I, Verval } from './ds';

/** Asynchrone query die opnieuw draait als de data verandert. */
/** Volgt navigator.onLine. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const aan = () => setOnline(true);
    const uit = () => setOnline(false);
    window.addEventListener('online', aan);
    window.addEventListener('offline', uit);
    return () => {
      window.removeEventListener('online', aan);
      window.removeEventListener('offline', uit);
    };
  }, []);
  return online;
}

export function useQuery<T>(fn: () => Promise<T>, deps: unknown[], start: T): T {
  const [v, set] = useState<T>(start);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let actief = true;
    const run = () => void fnRef.current().then((r) => actief && set(r));
    run();
    const off = onDataChanged(run);
    return () => {
      actief = false;
      off();
    };
  }, deps);
  return v;
}

export function useVerval(): (expiry?: string) => VervalStatus {
  const s = useInstellingen();
  return (expiry) => vervalStatus(expiry, { waarde: s.termijnWaarde, eenheid: s.termijnEenheid });
}

export function Sheet(props: { titel: string; onSluit: () => void; children: ComponentChildren; sub?: ComponentChildren }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && props.onSluit();
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [props.onSluit]);
  return (
    <div class="sheet-achter" onClick={(e) => e.target === e.currentTarget && props.onSluit()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={props.titel}>
        <div class="sheet-kop">
          <div class="sheet-titel">
            <h2 class="naam-2">{props.titel}</h2>
            {props.sub && <p class="sheet-sub">{props.sub}</p>}
          </div>
          <button class="knop-icoon" onClick={props.onSluit} aria-label="Sluiten">
            <I als={X} />
          </button>
        </div>
        <div class="sheet-inhoud">{props.children}</div>
      </div>
    </div>
  );
}

/** @deprecated gebruik Verval uit ./ds */
export function VervalLabel({ expiry, status }: { expiry?: string; status: VervalStatus }) {
  return <Verval expiry={expiry} status={status} />;
}

export const STATUSTEKST: Record<Doos['status'], string> = {
  nieuw: 'nog niet beoordeeld',
  vol: 'vol',
  aangebroken: 'aangebroken',
  twijfel: 'twijfel',
  onbekend: 'niet beoordeeld',
};

/** Knop die eerst om bevestiging vraagt (twee keer tikken). */
export function TweeTikKnop(props: { label: ComponentChildren; bevestig: string; onBevestig: () => void; class?: string; aria?: string }) {
  const [vraag, setVraag] = useState(false);
  useEffect(() => {
    if (!vraag) return;
    const t = setTimeout(() => setVraag(false), 3000);
    return () => clearTimeout(t);
  }, [vraag]);
  return (
    <button
      type="button"
      class={`${props.class ?? 'knop-tekst'} ${vraag ? 'bevestig' : ''}`}
      aria-label={vraag ? props.bevestig : props.aria}
      onClick={(e) => {
        e.stopPropagation();
        if (vraag) {
          setVraag(false);
          props.onBevestig();
        } else setVraag(true);
      }}
    >
      {vraag ? props.bevestig : props.label}
    </button>
  );
}

export function vandaagNaam(): string {
  const d = new Date();
  return `Telling ${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}`;
}
