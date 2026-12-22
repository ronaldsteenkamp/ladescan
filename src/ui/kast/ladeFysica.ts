/**
 * Rekenwerk voor de lade, zonder DOM. De veer is een formule: positie én snelheid zijn op elk moment bekend. Daardoor kan
 * de hele beweging vooraf als keyframes naar de compositor, en kan hij toch halverwege omkeren zonder sprong.
 */
import { LADE, type VeerWaarden } from './ladeWaarden';

export interface Verloop {
  /** positie op tijdstip t (ms) */
  pos(t: number): number;
  /** snelheid op tijdstip t, per seconde */
  snelheid(t: number): number;
  /** ms tot de beweging stilligt */
  duur: number;
}

const MAX_DUUR = 1500;

/** Gedempte veer van `van` naar `naar` met beginsnelheid `v0` (per seconde); `rust` = afstand die je niet meer ziet. */
export function veer(van: number, naar: number, v0: number, w: VeerWaarden, rust: number): Verloop {
  const x0 = van - naar;
  const w0 = Math.sqrt(w.stijfheid / w.massa);
  const g = w.demping / (2 * w.massa);
  const d = w0 * w0 - g * g;
  /** afwijking van het doel en de afgeleide daarvan */
  let stand: (s: number) => [number, number];
  if (d > 1e-6) {
    const wd = Math.sqrt(d);
    const b = (v0 + g * x0) / wd;
    stand = (s) => {
      const e = Math.exp(-g * s);
      const c = Math.cos(wd * s);
      const n = Math.sin(wd * s);
      const x = e * (x0 * c + b * n);
      return [x, -g * x + e * wd * (b * c - x0 * n)];
    };
  } else if (d < -1e-6) {
    const q = Math.sqrt(-d);
    const r1 = -g + q;
    const r2 = -g - q;
    const a = (v0 - r2 * x0) / (r1 - r2);
    const b = x0 - a;
    stand = (s) => [a * Math.exp(r1 * s) + b * Math.exp(r2 * s), a * r1 * Math.exp(r1 * s) + b * r2 * Math.exp(r2 * s)];
  } else {
    const b = v0 + g * x0;
    stand = (s) => {
      const e = Math.exp(-g * s);
      return [e * (x0 + b * s), e * (b - g * (x0 + b * s))];
    };
  }
  // van achteren zoeken: een veer gaat onderweg door zijn doel heen
  let duur = MAX_DUUR;
  while (duur > 0) {
    const [x, v] = stand((duur - 8) / 1000);
    if (Math.abs(x) > rust || Math.abs(v) > rust * 20) break;
    duur -= 8;
  }
  return { pos: (t) => naar + stand(t / 1000)[0], snelheid: (t) => stand(t / 1000)[1], duur: Math.max(0, duur) };
}

/** Rechte lijn, voor de crossfade bij "Beweging verminderen". */
export function lijn(van: number, naar: number, volleDuur: number): Verloop {
  const duur = Math.abs(naar - van) * volleDuur;
  const v = duur ? (naar - van) / duur : 0;
  return { pos: (t) => (t >= duur ? naar : van + v * t), snelheid: () => v * 1000, duur };
}

export const klem = (x: number, min = 0, max = 1) => Math.max(min, Math.min(max, x));

/** Van a naar b, voor deel t. */
export const meng = (a: number, b: number, t: number) => a + (b - a) * t;

/** Plek van de lade in de kast ten opzichte van de open lade, één keer gemeten vóór de beweging. */
export interface Meting {
  dx: number;
  dy: number;
  /** frontbreedte / ladebreedte */
  schaal: number;
  /** hoogte van de open lade (px) */
  hoogte: number;
}

/**
 * Stand van de lade bij voortgang p (0 = in de kast, 1 = bovenaanzicht) en y px naar beneden gesleept.
 * `s` is het pad: 0 = openen (uittrekken en kantelen overlappen, geen van beide staat halverwege stil), 1 = sluiten (eerst
 * helemaal plat, dan pas de kast in), ertussen een mengsel.
 */
export function ladeTransform(p: number, y: number, m: Meting, s = 0): string {
  const u = 1 - klem(p / LADE.uittrekkenTot);
  const trek = 1 - u * u;
  const vanaf = meng(LADE.kantelenVanaf, LADE.platBij, s);
  const q = Math.max(0, (p - vanaf) / (1 - vanaf));
  // begint vlak en eindigt met een helling, zodat de uitloop van de veer (p > 1) zichtbaar blijft
  const k = q * q * (2 - q);
  const schaal = m.schaal * (1 + (LADE.schaalUittrekken - 1) * trek);
  const hoek = meng(meng(LADE.hoekInKast, LADE.hoekUitgetrokken, trek), LADE.hoekDicht, s);
  // het front is gemaakt om onder `hoekInKast` het front in de kast te bedekken; rechtop is het daarvoor net te hoog
  const frontHoogte = meng(1, Math.sin((LADE.hoekInKast * Math.PI) / 180) / Math.sin((LADE.hoekDicht * Math.PI) / 180), s * (1 - k));
  // plat = de bak verdwijnt achter het front; door het perspectief hangt hij er anders onder of boven.
  // Nooit precies 0: dan tekent de browser ook het front niet meer.
  const diepte = meng(1, Math.max(0.01, vloeiend(p, LADE.platBij, 0.95)), s);
  const n = (x: number) => +x.toFixed(4);
  return (
    `translate(${n(m.dx * (1 - k))}px, ${n((m.dy + LADE.zakken * trek) * (1 - k) + y)}px) ` +
    `scale(${n(schaal + (1 - schaal) * k)}) rotateX(${n(hoek * (1 - k))}deg) scaleY(${n(diepte)}) scaleZ(${n(frontHoogte)})`
  );
}

/** 0 vóór `van`, 1 na `tot`, daartussen vloeiend. */
export function vloeiend(x: number, van: number, tot: number): number {
  const t = klem((x - van) / (tot - van));
  return t * t * (3 - 2 * t);
}

/** Slepen: tussen 0 en `max` precies de vinger; daarbuiten geeft de lade steeds minder mee. */
export function metRek(y: number, max: number): number {
  const rek = (d: number) => LADE.rek * (1 - 1 / (d / (LADE.rek * 2) + 1));
  if (y < 0) return -rek(-y);
  return y > max ? max + rek(y - max) : y;
}

/** Loslaten: dicht of open? `v` in px/ms, omlaag is positief; `p` is de voortgang toen je de lade vastpakte. */
export function sluitNaLoslaten(y: number, v: number, p: number, hoogte: number): boolean {
  if (Math.abs(v) > LADE.veegSnelheid) return v > 0;
  return p < 0.5 || y + v * LADE.veegVooruit > hoogte * LADE.sluitVanaf;
}
