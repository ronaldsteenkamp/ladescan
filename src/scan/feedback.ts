/** Piepjes en trillingen bij het scannen. iOS trilt niet via het web; daar blijft alleen geluid. */
import { getInstellingen } from '../lib/settings';

let ctx: AudioContext | undefined;

/** Aanroepen vanuit een tik (bijv. "Start camera"), zodat iOS geluid toestaat. */
export function ontgrendelGeluid(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* geen audio */
  }
}

function toon(freq: number, ms: number, start = 0, type: OscillatorType = 'sine', volume = 0.15): void {
  if (!ctx) return;
  const t0 = ctx.currentTime + start / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + ms / 1000 + 0.02);
}

function tril(patroon: number | number[]): void {
  if (getInstellingen().trillen) navigator.vibrate?.(patroon);
}

export type Signaal = 'nieuw' | 'verlopen' | 'binnenkort' | 'vraag' | 'fout' | 'ongedaan';

export function signaal(s: Signaal): void {
  const geluid = getInstellingen().geluid;
  switch (s) {
    case 'nieuw':
      tril(40);
      if (geluid) toon(1760, 70);
      break;
    case 'binnenkort':
      tril([120, 80, 120]);
      if (geluid) {
        toon(880, 140, 0, 'triangle', 0.25);
        toon(660, 180, 170, 'triangle', 0.25);
      }
      break;
    case 'verlopen':
      tril([250, 100, 250, 100, 250]);
      if (geluid) {
        toon(440, 200, 0, 'square', 0.12);
        toon(330, 200, 230, 'square', 0.12);
        toon(440, 200, 460, 'square', 0.12);
      }
      break;
    case 'vraag':
      tril([30, 60, 30]);
      if (geluid) toon(1200, 60);
      break;
    case 'ongedaan':
      tril(20);
      if (geluid) toon(660, 60);
      break;
    case 'fout':
      tril(300);
      if (geluid) toon(220, 250, 0, 'sawtooth', 0.1);
      break;
  }
}
