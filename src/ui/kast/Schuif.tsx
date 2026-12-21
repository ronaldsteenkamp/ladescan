/** Raster van een ladekast dat opzij schuift zodra hij meer dan 8 kolommen heeft; smaller past alles naast elkaar. */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

const PASSEND = 8;
/** waar je per kast gebleven was: na het filmen of scannen kom je bij dezelfde kolommen terug */
const plek = new Map<string, number>();

export function Schuif(props: {
  kolommen: number;
  kastId?: string;
  hint?: boolean;
  naarEind?: boolean;
  label?: string;
  children: ComponentChildren;
}) {
  const { kastId, kolommen } = props;
  const el = useRef<HTMLDivElement>(null);
  const breed = kolommen > PASSEND;
  const [schuift, setSchuift] = useState(false);
  useLayoutEffect(() => {
    if (kastId) el.current!.scrollLeft = plek.get(kastId) ?? 0;
  }, [kastId]);
  // voorbeeld: een kolom erbij meteen laten zien
  useLayoutEffect(() => {
    if (props.naarEind && breed) el.current!.scrollLeft = el.current!.scrollWidth;
  }, [kolommen]);
  useLayoutEffect(() => {
    const meet = () => setSchuift(el.current!.scrollWidth > el.current!.clientWidth + 1);
    meet();
    addEventListener('resize', meet);
    return () => removeEventListener('resize', meet);
  }, [kolommen]);
  return (
    <>
      <div
        ref={el}
        class={`kast-schuif ${breed ? 'kast-breed' : ''}`}
        role={props.label ? 'img' : undefined}
        aria-label={props.label}
        tabIndex={props.label && schuift ? 0 : undefined}
        onScroll={() => kastId && plek.set(kastId, el.current!.scrollLeft)}
      >
        {props.children}
      </div>
      {props.hint && schuift && <p class="schuif-hint">Veeg opzij voor alle {kolommen} kolommen</p>}
    </>
  );
}

/** Lade buiten beeld (bijvoorbeeld via "volgende lade"): de kast ernaartoe schuiven, zodat de lade daar open- en dichtgaat. */
export function schuifNaarLade(ladeId: string): void {
  const front = document.querySelector<HTMLElement>(`.kast-breed [data-lade="${CSS.escape(ladeId)}"]`);
  const kast = front?.closest<HTMLElement>('.kast-breed');
  if (!front || !kast) return;
  const f = front.getBoundingClientRect();
  const k = kast.getBoundingClientRect();
  const midden = f.left + f.width / 2;
  if (midden < k.left || midden > k.right) kast.scrollLeft += midden - (k.left + k.width / 2);
}
