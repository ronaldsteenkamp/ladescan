/**
 * Houdt bij welke doosjes er tijdens het filmen langs zijn gekomen. Elk doosje krijgt een vaste plek in de kolom
 * (beeldplek + hoe ver de telefoon bewogen is), zodat het niet dubbel telt als het in een volgend beeld weer te zien is.
 * Een DataMatrix met serienummer is altijd de sleutel; plek is alleen nodig voor doosjes zonder zo'n code.
 */
import { boxKey, type Gs1Data } from '../lib/gs1';
import type { VoorlopigeTelling } from '../lib/stripsfoto';
import type { Kader, Schot } from './doosjes';
import { RuimteKaart, type KaartStand } from './ruimte';

export interface Plek {
  x: number;
  y: number;
}

/**
 * Hoe de kolom door het beeld loopt. Wie voor de lade staat, filmt van boven naar beneden ('y'); wie ernaast staat, van links naar
 * rechts ('x'). Achterin de lade is boven of links, tenzij `om`.
 */
export interface Richting {
  as: 'x' | 'y';
  om: boolean;
}
export const VAN_BOVEN: Richting = { as: 'y', om: false };

/** Hoe ver naar voren in de lade (kolompixels, van achter naar voren). */
export const langs = (p: Plek, r: Richting): number => (r.om ? -p[r.as] : p[r.as]);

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
  /** niet bij het filmen gezien (alleen opgepakt of met de hand toegevoegd): `plek` zegt dan niets */
  zonderPlek?: boolean;
  /** beeld in de ruimtelijke kaart waarbij `plek` is gemeten */
  beeldNr?: number;
  /** waar de code stond in het laatste beeld waarin hij gelezen is (beeldpixels); `plek` kan daarvan afwijken */
  beeld?: Plek;
  /** zijde van de code in beeldpixels (0 = onbekend) */
  maat: number;
  kader?: Kader;
  status: LiveStatus;
  /** status is met een tik gekozen */
  handmatig?: boolean;
  /** telt mee; een doosje zonder code pas na een tik */
  telt: boolean;
  gezien: number;
  laatst: number;
  /** wanneer hij (voor het eerst) telde, voor de animatie */
  sinds: number;
  /** aangebroken: de losse tabletten, meteen na het aanwijzen geteld; `telling` is de foto met wat de AI telde */
  strips?: { aantal: number; telling?: VoorlopigeTelling };
  /** al ingevuld bij het tellen van de tabletten, maar nog niet opgeslagen */
  invoer?: { aantal?: number; telling?: VoorlopigeTelling };
}

/** zo vaak moet een rechthoek op dezelfde plek staan voordat hij in beeld komt */
const RECHTHOEK_KEER = 5;
/** een streepjescode zonder serienummer: zo vaak gelezen en het is een doosje */
const EAN_KEER = 2;
/** zo vaak moet een schotje op dezelfde plek staan voordat het een vakgrens is */
const SCHOT_KEER = 3;
/** een rechthoek die zoveel overlapt met een doosje met code, is dat doosje */
const ZELFDE_KADER = 0.4;

export interface SchotLijn {
  /** midden van het schotje, in kolomcoördinaten */
  y: number;
  gezien: number;
  laatst: number;
  beeldNr: number;
}

let teller = 0;

/** Alles wat nodig is om later verder te filmen; kan zo de database in. */
export interface VolgerStand {
  offset: Plek;
  dozen: LiveDoos[];
  schotLijnen: SchotLijn[];
  nr: number;
  geschat: Plek[];
  begin: Plek;
  kaart: KaartStand;
}

export class KolomVolger {
  /** kolomplek = beeldplek + offset */
  offset: Plek = { x: 0, y: 0 };
  dozen: LiveDoos[] = [];
  schotLijnen: SchotLijn[] = [];

  private kaart = new RuimteKaart();
  /** nummer van het laatste beeld in de kaart, en per beeld de offset waarmee de plekken zijn uitgerekend */
  private nr = -1;
  private geschat: Plek[] = [];
  /** offset van het eerste beeld */
  private begin: Plek = { x: 0, y: 0 };

  stand(): VolgerStand {
    const { offset, dozen, schotLijnen, nr, geschat, begin } = this;
    return structuredClone({ offset, dozen, schotLijnen, nr, geschat, begin, kaart: this.kaart.stand() });
  }

  /** Verder met een bewaarde opname. De klok van een nieuwe pagina begint weer bij nul, dus de tijden van toen zeggen niets meer. */
  static herstel(bewaard: VolgerStand): KolomVolger {
    const { offset, dozen, schotLijnen, nr, geschat, begin, kaart } = structuredClone(bewaard);
    const v = new KolomVolger();
    v.offset = offset;
    v.nr = nr;
    v.geschat = geschat;
    v.begin = begin;
    v.dozen = dozen.map((d) => ({ ...d, laatst: 0, sinds: 0 }));
    v.schotLijnen = schotLijnen.map((l) => ({ ...l, laatst: 0 }));
    v.kaart.herstel(kaart);
    // nieuwe doosjes mogen geen nummer krijgen dat al bestaat
    teller = Math.max(teller, ...dozen.map((d) => Number(d.id.replace('live', '')) || 0));
    return v;
  }

  /** De inhoud van het beeld is dx, dy opgeschoven. */
  beweeg(dx: number, dy: number, zeker = 1, beeldhoogte = 1000): void {
    this.kaart.beweeg(dx, dy, zeker, beeldhoogte);
    this.offset = { x: this.offset.x - dx, y: this.offset.y - dy };
  }

  /** Gelezen codes van één beeld; `offset` is die van het moment waarop dat beeld is gemaakt. Geeft de nieuwe doosjes terug. */
  codes(gelezen: { data: Gs1Data; midden: Plek; maat: number }[], offset: Plek, nu: number): LiveDoos[] {
    const bekend = gelezen
      .map((c) => ({ c, d: this.dozen.find((x) => x.sleutel && x.sleutel === boxKey(c.data)) }))
      .filter((x): x is { c: (typeof gelezen)[number]; d: LiveDoos } => !!x.d);
    const metSleutel = gelezen.flatMap((c) => {
      const sleutel = boxKey(c.data);
      return sleutel ? [{ sleutel, midden: c.midden }] : [];
    });
    this.nr = this.kaart.beeld(metSleutel, { x: this.offset.x - offset.x, y: this.offset.y - offset.y });
    // bekende codes zijn vaste bakens: daarmee verdwijnt de afwijking die bij het volgen van beweging oploopt
    if (bekend.length) {
      const ex = mediaan(bekend.map(({ c, d }) => d.plek.x - c.midden.x - offset.x)),
        ey = mediaan(bekend.map(({ c, d }) => d.plek.y - c.midden.y - offset.y));
      this.offset = { x: this.offset.x + ex, y: this.offset.y + ey };
      offset = { x: offset.x + ex, y: offset.y + ey };
    }
    if (metSleutel.length) {
      if (!this.geschat.length) this.begin = { ...offset };
      this.geschat[this.nr] = { ...offset };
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
        ean.beeldNr = this.nr;
        ean.gezien++;
        ean.laatst = nu;
        if (!ean.telt && !ean.handmatig && ean.gezien >= EAN_KEER) Object.assign(ean, { telt: true, sinds: nu });
      } else this.maak('ean', plek, nu, { data: c.data, gtin: c.data.gtin, maat: c.maat, telt: false });
    }
    return nieuw;
  }

  /** Gevonden rechthoeken (beeldcoördinaten) van één beeld. */
  rechthoeken(kaders: Kader[], offset: Plek, nu: number): void {
    for (const k of kaders) {
      const kader = { ...k, x: k.x + offset.x, y: k.y + offset.y };
      const code = this.dozen.find(
        (d) => d.soort !== 'los' && (binnen(kader, d.plek) || (d.kader && overlap(d.kader, kader) > ZELFDE_KADER)),
      );
      if (code) {
        code.kader = kader;
        continue;
      }
      const zelfde = this.dozen.find((d) => d.soort === 'los' && d.kader && overlap(d.kader, kader) > ZELFDE_KADER);
      if (zelfde) {
        zelfde.kader = kader;
        zelfde.plek = middenVan(kader);
        zelfde.beeldNr = this.nr;
        zelfde.gezien++;
        zelfde.laatst = nu;
      } else this.maak('los', middenVan(kader), nu, { kader, telt: false });
    }
    // rechthoeken die maar even te zien waren, waren ruis
    this.dozen = this.dozen.filter((d) => d.soort !== 'los' || d.telt || d.gezien >= RECHTHOEK_KEER || nu - d.laatst < 600);
  }

  /** Gevonden schotjes (beeldcoördinaten) van één beeld. `marge`: zover mag hetzelfde schotje verschoven lijken. */
  schotjes(lijst: Schot[], offset: Plek, nu: number, marge: number): void {
    for (const s of lijst) {
      const y = s.y + s.h / 2 + offset.y;
      const zelfde = this.schotLijnen.find((l) => Math.abs(l.y - y) < marge);
      if (zelfde) Object.assign(zelfde, { y: meng(zelfde.y, y), gezien: zelfde.gezien + 1, laatst: nu, beeldNr: this.nr });
      else this.schotLijnen.push({ y, gezien: 1, laatst: nu, beeldNr: this.nr });
    }
    this.schotLijnen = this.schotLijnen.filter((l) => l.gezien >= SCHOT_KEER || nu - l.laatst < 600);
  }

  /**
   * Klaar met filmen: alle plekken opnieuw uitrekenen uit wat samen in beeld was (zie ruimte.ts). Zo klopt de volgorde ook als de
   * app onderweg de beweging even kwijt was. Doosjes zonder serienummer en schotjes schuiven mee met het beeld waarin ze stonden.
   */
  plaats(): void {
    if (this.nr < 0) return;
    const { beelden, dozen } = this.kaart.los();
    const goed = beelden.map((p) => ({ x: p.x + this.begin.x, y: p.y + this.begin.y }));
    const schuif = (nr = 0): Plek => {
      const n = Math.max(0, Math.min(nr, goed.length - 1));
      return { x: goed[n].x - this.geschat[n].x, y: goed[n].y - this.geschat[n].y };
    };
    for (const d of this.dozen) {
      if (d.zonderPlek) continue;
      const p = d.sleutel ? dozen.get(d.sleutel) : undefined;
      const s = p ? { x: p.x + this.begin.x - d.plek.x, y: p.y + this.begin.y - d.plek.y } : schuif(d.beeldNr);
      d.plek = { x: d.plek.x + s.x, y: d.plek.y + s.y };
      if (d.kader) d.kader = { ...d.kader, x: d.kader.x + s.x, y: d.kader.y + s.y };
    }
    for (const l of this.schotLijnen) l.y += schuif(l.beeldNr).y;
    const eind = schuif(this.nr);
    this.offset = { x: this.offset.x + eind.x, y: this.offset.y + eind.y };
    this.geschat = goed;
    // wie daarna verder filmt, begint misschien ergens anders
    this.kaart.onderbroken();
  }

  /** Langs welke as de kolom loopt: de codes liggen daarlangs het verst uit elkaar. Leeg als dat niet duidelijk is (kort stukje). */
  as(): 'x' | 'y' | undefined {
    const p = this.dozen.filter((d) => d.telt && !d.zonderPlek).map((d) => d.plek);
    if (p.length < 2) return undefined;
    const bereik = (as: 'x' | 'y') => Math.max(...p.map((q) => q[as])) - Math.min(...p.map((q) => q[as]));
    const x = bereik('x'),
      y = bereik('y');
    return x > 1.6 * y ? 'x' : y > 1.6 * x ? 'y' : undefined;
  }

  /** De schotjes die vaak genoeg gezien zijn, van boven naar beneden (kolomcoördinaten). */
  vakgrenzen(): number[] {
    return this.schotLijnen
      .filter((l) => l.gezien >= SCHOT_KEER)
      .map((l) => l.y)
      .sort((a, b) => a - b);
  }

  /**
   * Een opgepakt doosje is aangebroken: de code die voor de camera wordt gehouden. Met een serienummer is het precies dat doosje;
   * met alleen een streepjescode een doosje van dat product dat nog vol was. Is het doosje bij het filmen niet gezien (code omlaag),
   * dan komt het erbij, in plaats van een aangetikt doosje zonder code van hetzelfde product als dat er is.
   */
  markeerAangebroken(data: Gs1Data, nu: number): { soort: 'al' | 'gemarkeerd' | 'nieuw'; doos: LiveDoos } {
    const sleutel = boxKey(data);
    const telt = this.dozen.filter((d) => d.telt);
    const zelfde = sleutel
      ? telt.find((d) => d.sleutel === sleutel)
      : (telt.find((d) => d.gtin === data.gtin && d.status !== 'aangebroken' && d.soort !== 'code') ??
        telt.find((d) => d.gtin === data.gtin && d.soort !== 'code'));
    if (zelfde) {
      if (zelfde.status === 'aangebroken') return { soort: 'al', doos: zelfde };
      Object.assign(zelfde, { status: 'aangebroken', handmatig: true });
      return { soort: 'gemarkeerd', doos: zelfde };
    }
    const los = telt.find((d) => d.soort === 'los' && d.gtin === data.gtin && d.status !== 'aangebroken');
    if (los) this.dozen = this.dozen.filter((d) => d !== los);
    const doos = this.maak(sleutel ? 'code' : 'ean', los?.plek ?? { x: 0, y: 0 }, nu, {
      zonderPlek: !los || los.zonderPlek,
      sleutel,
      data,
      gtin: data.gtin,
      kader: los?.kader,
      status: 'aangebroken',
      handmatig: true,
      telt: true,
    });
    return { soort: 'nieuw', doos };
  }

  /** Terug naar vol, of weg als het doosje pas bij het aanwijzen erbij kwam. */
  ongedaan(id: string, nieuw: boolean): void {
    if (nieuw) this.dozen = this.dozen.filter((d) => d.id !== id);
    else {
      const d = this.dozen.find((x) => x.id === id);
      if (d) Object.assign(d, { status: 'vol', strips: undefined });
    }
  }

  /** Tik op een doosje: vol ↔ aangebroken. Zonder unieke code: meetellen, aangebroken, en daarna weer niet. */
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
      // aangebroken wijs je daarna zelf aan door de code te laten zien
      status: 'vol',
      telt: soort === 'code',
      gezien: 1,
      laatst: nu,
      sinds: nu,
      beeldNr: this.nr,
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
