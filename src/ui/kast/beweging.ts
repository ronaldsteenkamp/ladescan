/**
 * Beweging en haptiek voor de ladekast. Alleen transform en opacity; animaties lopen via de
 * Web Animations API op de compositor en zijn onderbreekbaar (currentTime / playbackRate).
 */
import { useEffect, useState } from 'preact/hooks';
import { getInstellingen } from '../../lib/settings';

const MQ = '(prefers-reduced-motion: reduce)';

export function minderBeweging(): boolean {
  return typeof matchMedia === 'function' && matchMedia(MQ).matches;
}

/** Volgt "Beweging verminderen", ook als die verandert terwijl de app draait. */
export function useMinderBeweging(): boolean {
  const [m, setM] = useState(minderBeweging);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const q = matchMedia(MQ);
    const f = () => setM(q.matches);
    q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  }, []);
  return m;
}

/** Waarde van een CSS-token (bijv. de spring-curves) */
export function token(naam: string, terugval = ''): string {
  if (typeof getComputedStyle !== 'function') return terugval;
  return getComputedStyle(document.documentElement).getPropertyValue(naam).trim() || terugval;
}

export const EASE = 'cubic-bezier(0.32, 0.72, 0.18, 1)';

export function spring(naam: 'snappy' | 'smooth' | 'bouncy'): { easing: string; duration: number } {
  return {
    easing: token(`--spring-${naam}`, EASE),
    duration: parseFloat(token(`--spring-${naam}-duur`, '600')) || 600,
  };
}

/**
 * Haptiek per soort. Alleen waar de browser het kan (Android); iOS Safari heeft geen trilfunctie.
 * Volgt de instelling "Haptiek" (= trillen).
 */
export function haptiek(soort: 'tik' | 'licht' | 'medium' | 'waarschuwing' | 'succes'): void {
  if (!getInstellingen().trillen) return;
  const patroon = { tik: 8, licht: 10, medium: 22, waarschuwing: [30, 60, 30, 60, 30], succes: [12, 50, 18] }[soort];
  try {
    navigator.vibrate?.(patroon);
  } catch {
    /* sommige browsers gooien buiten een gebruikersactie */
  }
}

/** Pointer vasthouden voor een sleepgebaar; mag mislukken (bijv. als de pointer al los is). */
export function vang(el: EventTarget | null, pointerId: number): void {
  try {
    (el as Element | null)?.setPointerCapture(pointerId);
  } catch {
    /* geen actieve pointer meer */
  }
}
