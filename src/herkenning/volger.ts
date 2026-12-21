/**
 * Houdt bij welke doosjes er tijdens het filmen langs zijn gekomen. Elk doosje krijgt een vaste plek in de kolom
 * (beeldplek + hoe ver de telefoon bewogen is), zodat het niet dubbel telt als het in een volgend beeld weer te zien is.
 * Een DataMatrix met serienummer is altijd de sleutel; plek is alleen nodig voor doosjes zonder zo'n code.
 */
import { boxKey, type Gs1Data } from '../lib/gs1';
import type { Kader } from './doosjes';

export interface Plek {
  x: number;
  y: number;
}

export type LiveStatus = 'vol' | 'aangebroken' | 'twijfel';

export interface LiveDoos {
  id: string;
  /** 'code': DataMatrix met serienummer; 'ean': alleen een streepjescode; 'los': rechthoek of met de hand toegevoegd */
  soort: 'code' | 'ean' | 'los';
  sleutel?: string;
  data?: Gs1Data;
  gtin?: string;
  /** midden, in kolomcoördinaten */
  plek: Plek;
  /** waar de code stond in het laatste beeld waarin hij gelezen is (beeldpixels); `plek` kan daarvan afwijken */
  beeld?: Plek;
  /** zijde van de code in beeldpixels (0 = onbekend) */
  maat: number;
  kader?: Kader;
  status: LiveStatus;
  /** status is met een tik gekozen */
  handmatig?: boolean;
  /** telt mee; een doosje zonder unieke code pas na een tik */
  telt: boolean;
  gezien: number;
  laatst: number;
  /** wanneer hij (voor het eerst) telde, voor de animatie */
  sinds: number;
}

/** vanaf zoveel oordelen over het elastiekje geldt de uitslag */
const OORDELEN = 3;
export const SCORE_AANGEBROKEN = 0.7;
export const SCORE_VOL = 0.35;
/** zo vaak moet een rechthoek op dezelfde plek staan voordat hij in beeld komt */
const RECHTHOEK_KEER = 5;

let teller = 0;

export class KolomVolger {
  /** kolomplek = beeldplek + offset */
  offset: Plek = { x: 0, y: 0 };
  dozen: LiveDoos[] = [];
  /** per doosje: hoe ver andere doosjes ervan af liggen, gemeten toen ze samen in één beeld stonden */
  private samen = new Map<string, Map<string, Plek>>();
  private oordelen = new Map<string, { som: number; n: number }>();

  /** De inhoud van het beeld is dx, dy opgeschoven. */
  beweeg(dx: number, dy: number): void {
    this.offset = { x: this.offset.x - dx, y: this.offset.y - dy };
  }

  /** Gelezen codes van één beeld; `offset` is die van het moment waarop dat beeld is gemaakt. Geeft de nieuwe doosjes terug. */
  codes(gelezen: { data: Gs1Data; midden: Plek; maat: number }[], offset: Plek, nu: number): LiveDoos[] {
    const bekend = gelezen
      .map((c) => ({ c, d: this.dozen.find((x) => x.sleutel && x.sleutel === boxKey(c.data)) }))
      .filter((x): x is { c: (typeof gelezen)[number]; d: LiveDoos } => !!x.d);
    // bekende codes zijn vaste bakens: daarmee verdwijnt de afwijking die bij het volgen van beweging oploopt
    if (bekend.length) {
      const ex = mediaan(bekend.map(({ c, d }) => d.plek.x - c.midden.x - offset.x)),
        ey = mediaan(bekend.map(({ c, d }) => d.plek.y - c.midden.y - offset.y));
      this.offset = { x: this.offset.x + ex, y: this.offset.y + ey };
      offset = { x: offset.x + ex, y: offset.y + ey };
    }
    for (const { c, d } of bekend) {
      d.plek = { x: meng(d.plek.x, c.midden.x + offset.x), y: meng(d.plek.y, c.midden.y + offset.y) };
      d.maat = c.maat;
      d.beeld = c.midden;
      d.gezien++;
      d.laatst = nu;
    }

    const nieuw: LiveDoos[] = [];
    for (const c of gelezen) {
      const plek = { x: c.midden.x + offset.x, y: c.midden.y + offset.y };
      const sleutel = boxKey(c.data);
      if (sleutel) {
        if (this.dozen.some((d) => d.sleutel === sleutel)) continue;
        // hier stond al een rechthoek of streepjescode van hetzelfde doosje: die wordt dit doosje
        const zelfde = this.dozen.find(
          (d) =>
            (d.soort === 'ean' && d.gtin === c.data.gtin && afstand(d.plek, plek) < c.maat * 4) ||
            (d.soort === 'los' && d.kader && binnen(d.kader, plek)),
        );
        if (zelfde) this.dozen = this.dozen.filter((d) => d !== zelfde);
        const d = this.maak('code', plek, nu, {
          sleutel,
          data: c.data,
          gtin: c.data.gtin,
          maat: c.maat,
          beeld: c.midden,
          kader: zelfde?.kader,
        });
        if (zelfde?.handmatig) Object.assign(d, { status: zelfde.status, handmatig: true });
        nieuw.push(d);
        continue;
      }
      // Een doosje heeft vaak een DataMatrix én een streepjescode: die laatste is dan geen tweede doosje
      if (this.dozen.some((d) => d.soort === 'code' && d.gtin === c.data.gtin && afstand(d.plek, plek) < d.maat * 8)) continue;
      const ean = this.dozen.find((d) => d.soort === 'ean' && d.gtin === c.data.gtin && afstand(d.plek, plek) < c.maat);
      if (ean) {
        ean.plek = plek;
        ean.gezien++;
        ean.laatst = nu;
      } else this.maak('ean', plek, nu, { data: c.data, gtin: c.data.gtin, maat: c.maat, telt: false });
    }
    this.onthoudBuren(gelezen);
    return nieuw;
  }

  /**
   * Afstanden tot doosjes die ooit samen met dit doosje in beeld waren. Die kloppen altijd; het verschil tussen twee plekken
   * in de kolom niet, want bij een snelle beweging raakt de app de tussenliggende afstand kwijt.
   */
  buren(id: string): Plek[] {
    return [...(this.samen.get(id)?.values() ?? [])];
  }

  private onthoudBuren(gelezen: { data: Gs1Data; midden: Plek }[]): void {
    const l = gelezen
      .map((c) => ({ p: c.midden, d: this.dozen.find((x) => x.sleutel && x.sleutel === boxKey(c.data)) }))
      .filter((x): x is { p: Plek; d: LiveDoos } => !!x.d);
    for (const a of l) {
      const m = this.samen.get(a.d.id) ?? new Map<string, Plek>();
      for (const b of l) if (a.d !== b.d) m.set(b.d.id, { x: b.p.x - a.p.x, y: b.p.y - a.p.y });
      this.samen.set(a.d.id, m);
    }
  }

  /** Gevonden rechthoeken (beeldcoördinaten) van één beeld. */
  rechthoeken(kaders: Kader[], offset: Plek, nu: number): void {
    for (const k of kaders) {
      const kader = { ...k, x: k.x + offset.x, y: k.y + offset.y };
      const code = this.dozen.find((d) => d.soort !== 'los' && binnen(kader, d.plek));
      if (code) {
        code.kader = kader;
        continue;
      }
      const zelfde = this.dozen.find((d) => d.soort === 'los' && d.kader && overlap(d.kader, kader) > 0.4);
      if (zelfde) {
        zelfde.kader = kader;
        zelfde.plek = middenVan(kader);
        zelfde.gezien++;
        zelfde.laatst = nu;
      } else this.maak('los', middenVan(kader), nu, { kader, telt: false });
    }
    // rechthoeken die maar even te zien waren, waren ruis
    this.dozen = this.dozen.filter((d) => d.soort !== 'los' || d.telt || d.gezien >= RECHTHOEK_KEER || nu - d.laatst < 600);
  }

  /**
   * Oordeel over het elastiekje in één beeld; pas na een paar beelden verandert de status. `compleet`: het doosje was ver genoeg
   * in beeld. Zo niet, dan kan een elastiekje nog buiten beeld vallen of te kort lijken: dat maakt het doosje niet vol.
   */
  elastiek(id: string, score: number, compleet = true): void {
    if (!compleet && score < SCORE_AANGEBROKEN) return;
    const o = this.oordelen.get(id) ?? { som: 0, n: 0 };
    // voortschrijdend gemiddelde: één slecht beeld beslist niet, een beter zicht later wel
    if (o.n >= 8) o.som *= 7 / 8;
    else o.n++;
    o.som += score;
    this.oordelen.set(id, o);
    const d = this.dozen.find((x) => x.id === id);
    if (!d || d.handmatig || o.n < OORDELEN) return;
    const g = o.som / o.n;
    d.status = g >= SCORE_AANGEBROKEN ? 'aangebroken' : g <= SCORE_VOL ? 'vol' : 'twijfel';
  }

  /** Tik op een doosje: vol ↔ aangebroken. Zonder unieke code eerst meetellen, daarna aangebroken, daarna weer niet. */
  tik(id: string, nu: number): void {
    const d = this.dozen.find((x) => x.id === id);
    if (!d) return;
    if (!d.telt) Object.assign(d, { telt: true, status: 'vol', sinds: nu });
    else if (d.status !== 'aangebroken') d.status = 'aangebroken';
    else if (d.soort === 'code') d.status = 'vol';
    else Object.assign(d, { telt: false, status: 'vol' });
    d.handmatig = true;
  }

  /** In beeld te tonen: codes altijd, een rechthoek pas als hij blijft staan. */
  zichtbaar(): LiveDoos[] {
    return this.dozen.filter((d) => d.soort !== 'los' || d.telt || d.gezien >= RECHTHOEK_KEER);
  }

  private maak(soort: LiveDoos['soort'], plek: Plek, nu: number, extra: Partial<LiveDoos>): LiveDoos {
    const d: LiveDoos = {
      id: `live${++teller}`,
      soort,
      plek,
      maat: 0,
      // nog niet beoordeeld is niet hetzelfde als vol
      status: soort === 'code' ? 'twijfel' : 'vol',
      telt: soort === 'code',
      gezien: 1,
      laatst: nu,
      sinds: nu,
      ...extra,
    };
    this.dozen.push(d);
    return d;
  }
}

/** Doosje dat niet uit het camerabeeld komt (voorste doosje opgetild, of met + toegevoegd). */
export function extraDoos(extra: Partial<LiveDoos>): LiveDoos {
  return {
    id: `live${++teller}`,
    soort: 'los',
    plek: { x: 0, y: 0 },
    maat: 0,
    status: 'vol',
    telt: true,
    gezien: 1,
    laatst: 0,
    sinds: 0,
    ...extra,
  };
}

function mediaan(l: number[]): number {
  const s = [...l].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
const meng = (oud: number, nieuw: number) => oud * 0.8 + nieuw * 0.2;
export const afstand = (a: Plek, b: Plek) => Math.hypot(a.x - b.x, a.y - b.y);
const middenVan = (k: Kader): Plek => ({ x: k.x + k.b / 2, y: k.y + k.h / 2 });
const binnen = (k: Kader, p: Plek) => p.x >= k.x && p.x <= k.x + k.b && p.y >= k.y && p.y <= k.y + k.h;
function overlap(a: Kader, b: Kader): number {
  const x = Math.min(a.x + a.b, b.x + b.b) - Math.max(a.x, b.x),
    y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (x <= 0 || y <= 0) return 0;
  return (x * y) / (a.b * a.h + b.b * b.h - x * y);
}
