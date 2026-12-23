/** Kaart voor één stap van het werk op de pc: nummer (of vinkje als de stap klaar is), titel en inhoud. */
import type { ComponentChildren } from 'preact';
import { Check } from 'lucide-preact';
import { I } from '../ui/ds';

export function Stap(p: {
  nr: number;
  titel: string;
  klaar?: boolean;
  sub?: ComponentChildren;
  voet?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <section class="pc-stap">
      <header class="pc-stap-kop">
        <span class={`pc-nr ${p.klaar ? 'klaar' : ''}`} aria-hidden="true">
          {p.klaar ? <I als={Check} maat={16} /> : p.nr}
        </span>
        <div>
          <h2>{p.titel}</h2>
          {p.sub && <p class="hint">{p.sub}</p>}
        </div>
      </header>
      <div class="pc-stap-inhoud">{p.children}</div>
      {p.voet && <p class="pc-stap-voet">{p.voet}</p>}
    </section>
  );
}
