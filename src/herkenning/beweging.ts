/**
 * Hoe ver is het camerabeeld verschoven sinds het vorige beeld? Zuiver rekenwerk op een klein grijsbeeld.
 * Per beeld wordt een profiel van rijen en kolommen gemaakt (in vier stroken); de verschuiving waarbij die het best
 * op elkaar passen, is de beweging. Snel genoeg voor 30 beelden per seconde op een telefoon.
 */
export interface GrijsBeeld {
  b: number;
  h: number;
  /** helderheid 0–255, rij voor rij */
  px: Uint8ClampedArray | Uint8Array;
}

/** RGBA (ImageData) naar grijs. */
export function naarGrijs(rgba: Uint8ClampedArray, b: number, h: number): GrijsBeeld {
  const px = new Uint8Array(b * h);
  for (let i = 0, j = 0; i < px.length; i++, j += 4) px[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  return { b, h, px };
}

const STROKEN = 4;

/** Gemiddelde helderheid per rij (of kolom), in vier stroken naast elkaar. */
function profiel(g: GrijsBeeld, langs: 'y' | 'x'): Float32Array[] {
  const n = langs === 'y' ? g.h : g.b;
  const dwars = langs === 'y' ? g.b : g.h;
  const stap = Math.floor(dwars / STROKEN);
  return Array.from({ length: STROKEN }, (_, s) => {
    const uit = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let som = 0;
      for (let d = s * stap; d < (s + 1) * stap; d++) som += langs === 'y' ? g.px[i * g.b + d] : g.px[d * g.b + i];
      uit[i] = som / stap;
    }
    return uit;
  });
}

/** Gemiddeld verschil als b ten opzichte van a over s verschoven is. */
function afstand(a: Float32Array[], b: Float32Array[], s: number): number {
  const n = a[0].length;
  const van = Math.max(0, -s),
    tot = Math.min(n, n - s);
  let som = 0;
  for (let k = 0; k < a.length; k++) for (let i = van; i < tot; i++) som += Math.abs(a[k][i] - b[k][i + s]);
  return som / ((tot - van) * a.length);
}

function besteVerschuiving(a: Float32Array[], b: Float32Array[], max: number): { s: number; zeker: number } {
  const fout: number[] = [];
  // kleine voorkeur voor weinig beweging: gelijke doosjes naast elkaar lijken anders een sprong van één doosje
  for (let s = -max; s <= max; s++) fout.push(afstand(a, b, s) + Math.abs(s) * 0.02);
  let i = 0;
  for (let k = 1; k < fout.length; k++) if (fout[k] < fout[i]) i = k;
  const gemiddeld = fout.reduce((t, x) => t + x, 0) / fout.length;
  let s = i - max;
  if (i > 0 && i < fout.length - 1) {
    const krom = fout[i - 1] - 2 * fout[i] + fout[i + 1];
    if (krom > 0.01) s += Math.max(-0.5, Math.min(0.5, (fout[i - 1] - fout[i + 1]) / (2 * krom)));
  }
  return { s, zeker: gemiddeld > 0.5 ? 1 - fout[i] / gemiddeld : 0 };
}

export interface Verschuiving {
  /** zoveel pixels is de inhoud naar rechts/omlaag geschoven */
  dx: number;
  dy: number;
  /** 0–1; laag bij een egaal, onscherp of te snel bewegend beeld */
  zeker: number;
}

export function schatVerschuiving(vorig: GrijsBeeld, nu: GrijsBeeld, max = Math.round(Math.min(nu.b, nu.h) / 4)): Verschuiving {
  const y = besteVerschuiving(profiel(vorig, 'y'), profiel(nu, 'y'), max);
  const x = besteVerschuiving(profiel(vorig, 'x'), profiel(nu, 'x'), max);
  return { dx: x.zeker > 0.15 ? x.s : 0, dy: y.zeker > 0.15 ? y.s : 0, zeker: Math.max(x.zeker, y.zeker) };
}

/** onder deze gelijkenis kijkt de camera naar een ander stuk; bij klein schuiven is hij in de testbeelden 0,98 of hoger */
const ANDER_STUK = 0.85;

/**
 * Kijkt de camera naar een ander stuk dan in `ref`? `schatVerschuiving` ziet hoogstens een kwart beeld: na een grotere sprong
 * (trage telefoon, wazig beeld) past hij de beelden zo goed mogelijk op elkaar en lijkt de telefoon haast niet bewogen.
 */
export function anderStuk(ref: GrijsBeeld, nu: GrijsBeeld): boolean {
  const m = schatVerschuiving(ref, nu);
  return gelijkenis(ref, nu, Math.round(m.dx), Math.round(m.dy)) < ANDER_STUK;
}

/** Correlatie (-1 tot 1) tussen a en de over dx, dy verschoven b; lichter of donkerder worden maakt niet uit. */
export function gelijkenis(a: GrijsBeeld, b: GrijsBeeld, dx: number, dy: number): number {
  let n = 0,
    sa = 0,
    sb = 0,
    aa = 0,
    bb = 0,
    ab = 0;
  for (let y = Math.max(0, -dy); y < Math.min(a.h, a.h - dy); y++)
    for (let x = Math.max(0, -dx); x < Math.min(a.b, a.b - dx); x++) {
      const p = a.px[y * a.b + x],
        q = b.px[(y + dy) * b.b + x + dx];
      n++;
      sa += p;
      sb += q;
      aa += p * p;
      bb += q * q;
      ab += p * q;
    }
  const va = aa / n - (sa / n) ** 2,
    vb = bb / n - (sb / n) ** 2;
  // twee egale beelden: niets te vergelijken, dus geen reden om van een ander stuk te spreken
  if (va < 4 && vb < 4) return 1;
  return (ab / n - (sa / n) * (sb / n)) / Math.sqrt(Math.max(1, va * vb));
}
