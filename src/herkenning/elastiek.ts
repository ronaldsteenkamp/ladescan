/**
 * Elastiekje om een doosje herkennen, op het toestel. Eerste versie zonder model: een elastiekje is een smalle, egaal
 * gekleurde streep die duidelijk afsteekt tegen de doos aan weerszijden. Een bedrukte streep lijkt daarop: die kan een vals
 * "aangebroken" geven. Een kier tussen twee doosjes is altijd een grijze of donkere streep; die telt daarom niet. Gevolg:
 * een zwart, grijs of wit elastiekje herkent deze versie niet, dat tik je zelf aan.
 * Later te vervangen door een getraind model: houd dan `ElastiekZoeker` aan.
 */
export interface KleurBeeld {
  b: number;
  h: number;
  rgba: Uint8ClampedArray;
}

/** Zo groot (pixels) staat de DataMatrix in de uitsnede. Een code is ± 12 mm, dus dit legt de schaal vast. */
export const CODE_PX = 16;

/**
 * Zoveel keer groter tekent de app de uitsnede eerst; daarna verkleint `gemiddeld` hem. Elke browser verkleint anders, en een
 * verscherpende manier geeft randjes langs het elastiekje waardoor het niet meer als één streep telt.
 */
export const FIJNER = 4;

/** Verkleint `k` keer: elke pixel wordt het gemiddelde van k × k pixels. */
export function gemiddeld({ b, h, rgba }: KleurBeeld, k: number): KleurBeeld {
  const nb = Math.floor(b / k),
    nh = Math.floor(h / k);
  const uit = new Uint8ClampedArray(nb * nh * 4);
  for (let y = 0; y < nh; y++)
    for (let x = 0; x < nb; x++)
      for (let c = 0; c < 4; c++) {
        let som = 0;
        for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) som += rgba[((y * k + v) * b + x * k + u) * 4 + c];
        uit[(y * nb + x) * 4 + c] = som / (k * k);
      }
  return { b: nb, h: nh, rgba: uit };
}

/** Score 0–1: hoe zeker zit er een elastiekje om. `code`: midden van de DataMatrix in de uitsnede. */
export type ElastiekZoeker = (uitsnede: KleurBeeld, code: { x: number; y: number }, grens?: Grens) => number;

/** Aan welke kanten van de code de uitsnede ophoudt bij een bekend buurdoosje. */
export interface Grens {
  links: boolean;
  rechts: boolean;
  boven: boolean;
  onder: boolean;
}
const ALLES_BEKEND: Grens = { links: true, rechts: true, boven: true, onder: true };
/** een streep die ook om een nog onbekend buurdoosje kan zitten: twijfel, geen aangebroken */
const MISSCHIEN_BUUR = 0.5;

export const zoekElastiek: ElastiekZoeker = (u, code, grens = ALLES_BEKEND) =>
  Math.max(langsteStreep(u, code, false, grens), langsteStreep(u, code, true, grens));

const CONTRAST = 60;
/** zoveel mag een kleur afwijken van het verloop tussen band en doos (onscherpte, ruis van de camera) */
const MENG = 26;
/** zover mag opdruk naast het elastiekje het zicht op de randen onderbreken, zolang de kleur van het bandje doorloopt */
const OPDRUK = CODE_PX * 0.75;
const ZELFDE_KLEUR = 45;

function langsteStreep({ b, h, rgba }: KleurBeeld, code: { x: number; y: number }, staand: boolean, grens: Grens): number {
  // `lang` loopt met de streep mee, `dwars` erop
  const lang = staand ? h : b,
    dwars = staand ? b : h;
  const px = (l: number, d: number) => (staand ? (l * b + d) * 4 : (d * b + l) * 4);
  const verschil = (i: number, j: number) =>
    Math.abs(rgba[i] - rgba[j]) + Math.abs(rgba[i + 1] - rgba[j + 1]) + Math.abs(rgba[i + 2] - rgba[j + 2]);
  /** past deze kleur niet op de overgang van bandkleur naar dooskleur? */
  const vreemd = (i: number, band: number, vlak: number) => {
    let boven = 0,
      onder = 0;
    for (let c = 0; c < 3; c++) {
      const d = rgba[vlak + c] - rgba[band + c];
      boven += (rgba[i + c] - rgba[band + c]) * d;
      onder += d * d;
    }
    const t = Math.max(0, Math.min(1, boven / (onder || 1)));
    let rest = 0;
    for (let c = 0; c < 3; c++) rest += Math.abs(rgba[i + c] - rgba[band + c] - t * (rgba[vlak + c] - rgba[band + c]));
    return rest > MENG;
  };
  const zelfdeKleur = (i: number, som: number[], n: number) =>
    Math.abs(rgba[i] - som[0] / n) + Math.abs(rgba[i + 1] - som[1] / n) + Math.abs(rgba[i + 2] - som[2] / n) < ZELFDE_KLEUR;
  const codeL = staand ? code.y : code.x,
    codeD = staand ? code.x : code.y;
  const vrij = CODE_PX * 0.65;
  /**
   * Een elastiekje kan overal zitten, ook schuin over een hoek. Komt de streep niet langs de code, dan kan hij ook om het
   * doosje ernaast zitten; dat is pas uitgesloten als de uitsnede aan die kant bij een bekende buur ophoudt.
   */
  const hoogstens = (van: number, tot: number, naast: number) => {
    // de band loopt over of vlak langs de code, en is daar alleen onderbroken omdat de code zelf wordt overgeslagen
    if (naast < vrij + 1 && van <= codeL + vrij + 3 && tot >= codeL - vrij - 3) return 1;
    const voor = tot + CODE_PX / 2 < codeL,
      na = van - CODE_PX / 2 > codeL;
    const zeker = voor ? (staand ? grens.boven : grens.links) : na ? (staand ? grens.onder : grens.rechts) : true;
    return zeker ? 1 : MISSCHIEN_BUUR;
  };
  let beste = 0;

  // in beide richtingen: ligt er opdruk waar het bandje begint, dan is het vanaf de andere kant wel goed te volgen
  for (const terug of [false, true])
    for (const flank of [3, 4, 6]) {
      for (let d0 = flank; d0 < dwars - flank; d0++) {
        let d = d0,
          lengte = 0,
          gat = 0,
          opdruk = 0,
          begin = 0,
          eind = 0;
        const som = [0, 0, 0];
        const klaar = () => {
          if (lengte > CODE_PX)
            beste = Math.max(
              beste,
              Math.min(score(lengte, som), hoogstens(Math.min(begin, eind), Math.max(begin, eind), Math.abs(d0 - codeD))),
            );
          lengte = gat = opdruk = 0;
          som[0] = som[1] = som[2] = 0;
          d = d0;
        };
        for (let i = 0; i < lang; i++) {
          const l = terug ? lang - 1 - i : i;
          // de blokjes van de code zelf zijn geen elastiekje
          if (Math.abs(l - codeL) < vrij && Math.abs(d - codeD) < vrij) {
            klaar();
            continue;
          }
          let sterkst = 0,
            plek = d;
          // een elastiekje ligt zelden kaarsrecht: per pixel mag de streep één pixel opschuiven
          for (const k of lengte ? [d, d - 1, d + 1] : [d]) {
            if (k < flank || k >= dwars - flank) continue;
            const m = px(l, k),
              p = px(l, k - flank),
              q = px(l, k + flank);
            const c = Math.min(verschil(m, p), verschil(m, q));
            if (c < CONTRAST || verschil(p, q) > c * 0.6) continue;
            // tussen band en doos zit niets anders: een kier met daarnaast de gekleurde rand van een doosje is geen elastiekje
            let derde = false;
            for (let t = 1; t < flank && !derde; t++) derde = vreemd(px(l, k - t), m, p) || vreemd(px(l, k + t), m, q);
            if (derde) continue;
            if (lengte) {
              const anders =
                Math.abs(rgba[m] - som[0] / lengte) + Math.abs(rgba[m + 1] - som[1] / lengte) + Math.abs(rgba[m + 2] - som[2] / lengte);
              if (anders > 55) continue;
            }
            if (c > sterkst) {
              sterkst = c;
              plek = k;
            }
          }
          if (sterkst) {
            d = plek;
            const m = px(l, d);
            som[0] += rgba[m];
            som[1] += rgba[m + 1];
            som[2] += rgba[m + 2];
            if (!lengte) begin = l;
            eind = l;
            // het stuk met opdruk ernaast hoort bij het bandje zodra dat erna weer duidelijk verdergaat
            if (opdruk) for (let c = 0; c < 3; c++) som[c] *= (lengte + 1 + opdruk) / (lengte + 1);
            lengte += 1 + opdruk;
            gat = opdruk = 0;
          } else if (lengte > 3 && opdruk < OPDRUK && zelfdeKleur(px(l, d), som, lengte)) opdruk++;
          else if (lengte && ++gat > 2) klaar();
        }
        klaar();
      }
    }
  return beste;
}

function score(lengte: number, som: number[]): number {
  const [r, g, b] = som.map((x) => x / lengte);
  const max = Math.max(r, g, b);
  const kleurrijk = max > 0 ? (max - Math.min(r, g, b)) / max : 0;
  // vanaf 1 codebreedte (12 mm) telt het mee, vanaf 2 (24 mm) is het een duidelijke streep
  const s = Math.min(1, (lengte / CODE_PX - 1) / 1);
  return max < 60 || kleurrijk < 0.2 ? Math.min(0.3, s) : s;
}
