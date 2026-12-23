/**
 * De ruimtelijke kaart van een gefilmde kolom: waar ligt elk doosje ten opzichte van de andere?
 * De bewegingsmeting alleen is daarvoor niet genoeg: die loopt langzaam weg en raakt bij snel bewegen de plek kwijt. Codes die
 * samen in één beeld staan, liggen zeker goed ten opzichte van elkaar. Deze kaart zoekt achteraf de plekken die het best bij alle
 * beelden samen passen (kleinste kwadraten); een meting die niet bij de rest past, telt nauwelijks mee.
 */
import type { Plek } from './volger';

export interface Beeld {
  codes: { sleutel: string; x: number; y: number }[];
  /** gemeten beweging sinds het vorige beeld, en hoe onzeker die is (pixels) */
  dx: number;
  dy: number;
  sigma: number;
}

export interface Kaart {
  /** per beeld: beeldplek + offset = plek in de kolom */
  beelden: Plek[];
  dozen: Map<string, Plek>;
}

/** meer beelden maken de kaart niet beter, wel trager */
const MAX_BEELDEN = 240;
const RONDEN = 12;

export interface KaartStand {
  beelden: Beeld[];
  weg: { dx: number; dy: number; lengte: number; onzeker: number };
}

export class RuimteKaart {
  private beelden: Beeld[] = [];
  private weg = { dx: 0, dy: 0, lengte: 0, onzeker: 0 };

  stand(): KaartStand {
    return { beelden: this.beelden, weg: this.weg };
  }

  herstel(s: KaartStand): void {
    this.beelden = s.beelden;
    this.weg = s.weg;
    this.onderbroken();
  }

  /** De inhoud van het beeld is dx, dy opgeschoven; `zeker` is lager als de meting niet goed paste. */
  beweeg(dx: number, dy: number, zeker: number, beeldhoogte: number): void {
    this.weg.dx -= dx;
    this.weg.dy -= dy;
    this.weg.lengte += Math.hypot(dx, dy);
    if (zeker < 0.3) this.weg.onzeker += beeldhoogte / 10;
  }

  /** Codes uit één beeld. `na`: beweging tussen dat beeld en nu, want lezen duurt even. Geeft het nummer van het beeld. */
  beeld(codes: { sleutel: string; midden: Plek }[], na: Plek = { x: 0, y: 0 }): number {
    if (!codes.length) return this.beelden.length - 1;
    const w = this.weg;
    this.beelden.push({
      codes: codes.map((c) => ({ sleutel: c.sleutel, x: c.midden.x, y: c.midden.y })),
      dx: w.dx - na.x,
      dy: w.dy - na.y,
      sigma: 8 + w.lengte * 0.1 + w.onzeker,
    });
    this.weg = { dx: na.x, dy: na.y, lengte: Math.hypot(na.x, na.y), onzeker: 0 };
    return this.beelden.length - 1;
  }

  /** Even niet gefilmd: waar het volgende beeld ligt, is onbekend tot er een code in staat die al bekend is. */
  onderbroken(): void {
    this.weg.onzeker += 100_000;
  }

  los(): Kaart {
    // te veel beelden: gelijkmatig uitdunnen, de beweging ertussen optellen; een code die daardoor weg zou vallen, houdt zijn beeld
    const aantal = this.beelden.length;
    const stap = Math.max(1, aantal / MAX_BEELDEN);
    const gezien = new Set<string>();
    const gekozen: { b: Beeld; nr: number }[] = [];
    let som = { dx: 0, dy: 0, sigma: 0 };
    let volgende = 0;
    this.beelden.forEach((b, nr) => {
      som = { dx: som.dx + b.dx, dy: som.dy + b.dy, sigma: som.sigma + b.sigma };
      const nieuw = b.codes.some((c) => !gezien.has(c.sleutel));
      if (nr < volgende && !nieuw) return;
      if (nr >= volgende) volgende += stap;
      for (const c of b.codes) gezien.add(c.sleutel);
      gekozen.push({ b: { ...b, ...som }, nr });
      som = { dx: 0, dy: 0, sigma: 0 };
    });
    const sleutels = [...gezien];
    const nrVan = new Map(sleutels.map((s, i) => [s, i]));
    const bs = gekozen.map((g) => g.b);
    const x = losOp(bs, nrVan, 'x', 'dx');
    const y = losOp(bs, nrVan, 'y', 'dy');
    const beelden: Plek[] = [];
    let k = 0;
    for (let nr = 0; nr < aantal; nr++) {
      while (k + 1 < gekozen.length && gekozen[k + 1].nr <= nr) k++;
      const plek = { x: x[k], y: y[k] };
      // een overgeslagen beeld: de plek van het gekozen beeld ervoor, plus de gemeten beweging
      for (let i = gekozen[k].nr + 1; i <= nr; i++) {
        plek.x += this.beelden[i].dx;
        plek.y += this.beelden[i].dy;
      }
      beelden.push(plek);
    }
    return { beelden, dozen: new Map(sleutels.map((s, i) => [s, { x: x[bs.length + i], y: y[bs.length + i] }])) };
  }
}

/** Plek van de beelden en daarna van de doosjes, langs één as. Het eerste beeld ligt vast op 0. */
function losOp(bs: Beeld[], nrVan: Map<string, number>, as: 'x' | 'y', stap: 'dx' | 'dy'): number[] {
  const n = bs.length + nrVan.size;
  /** plek[b] - plek[a] = d */
  const metingen: { a: number; b: number; d: number; sigma: number }[] = [];
  bs.forEach((f, i) => {
    if (i) metingen.push({ a: i - 1, b: i, d: f[stap], sigma: f.sigma });
    for (const c of f.codes) metingen.push({ a: i, b: bs.length + nrVan.get(c.sleutel)!, d: c[as], sigma: 6 });
  });
  let plek = new Array<number>(n).fill(0);
  for (let ronde = 0; ronde < RONDEN; ronde++) {
    const A = Array.from({ length: n }, () => new Float64Array(n));
    const r = new Float64Array(n);
    if (n) A[0][0] = 1;
    for (const m of metingen) {
      const fout = ronde ? (plek[m.b] - plek[m.a] - m.d) / (3 * m.sigma) : 0;
      const w = 1 / (m.sigma * m.sigma * (1 + fout * fout));
      A[m.a][m.a] += w;
      A[m.b][m.b] += w;
      A[m.a][m.b] -= w;
      A[m.b][m.a] -= w;
      r[m.a] -= w * m.d;
      r[m.b] += w * m.d;
    }
    const nieuw = cholesky(A, r);
    const verschil = nieuw.reduce((t, p, i) => Math.max(t, Math.abs(p - plek[i])), 0);
    plek = nieuw;
    if (ronde && verschil < 0.5) break;
  }
  return plek;
}

/** Lost A·x = r op voor een symmetrische, positief definiete A (A wordt overschreven). */
function cholesky(A: Float64Array[], r: Float64Array): number[] {
  const n = r.length;
  for (let j = 0; j < n; j++) {
    for (let i = j; i < n; i++) {
      let s = A[i][j];
      const ri = A[i],
        rj = A[j];
      for (let k = 0; k < j; k++) s -= ri[k] * rj[k];
      A[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / A[j][j];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let s = r[i];
    for (let k = 0; k < i; k++) s -= A[i][k] * x[k];
    x[i] = s / A[i][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = x[i];
    for (let k = i + 1; k < n; k++) s -= A[k][i] * x[k];
    x[i] = s / A[i][i];
  }
  return x;
}
