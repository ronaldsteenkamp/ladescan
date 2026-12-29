/**
 * Maakt tekst van een beeld van het AniTa-venster: 80 kolommen, 24 regels, vaste letterbreedte.
 *
 * Het Windows-programma levert grijze beeldpunten en tekent met hetzelfde lettertype en dezelfde maat een voorbeeld van
 * elk teken. Een vakje wordt alleen een teken als het duidelijk beter past dan alle andere. Anders wordt het ONLEESBAAR:
 * nooit de beste gok.
 */
export const KOLOMMEN = 80;
export const REGELS = 24;
/** hoogte van een strook in beeldpunten; hetzelfde getal staat in pc/Runner.ahk */
export const BAND = 16;
export const ONLEESBAAR = '\uFFFD';
/** alle tekens waarvan het Windows-programma een voorbeeld tekent, in deze volgorde */
export const TEKENS = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join('');

/** één byte per beeldpunt, van boven naar beneden */
export interface Beeld {
  breed: number;
  hoog: number;
  px: Uint8Array;
}
export interface Raster {
  x: number;
  y: number;
  cb: number;
  ch: number;
  /** aantal regels, als het er geen 24 zijn */
  regels?: number;
}
export interface Letters {
  cb: number;
  ch: number;
  /** per teken cb × ch dekking van 0 tot 1; na alle TEKENS weer alle TEKENS, in een andere tekenwijze */
  dekking: Float32Array[];
}

/** Het zwarte tekstvlak in het venster. Undefined als de maat niet precies op 80 × 24 vakjes past. */
export function vindRaster(b: Beeld): Raster | undefined {
  const donker = (x: number, y: number) => b.px[y * b.breed + x] < 60;
  // een witte lijn dwars over het scherm (hooguit 3 punten) hoort erbij
  const langste = (n: number, f: (i: number) => boolean) => {
    let [best, begin, start, laatst] = [0, 0, -9, -9];
    for (let i = 0; i < n; i++) {
      if (!f(i)) continue;
      if (i - laatst > 4) start = i;
      laatst = i;
      if (i - start + 1 > best) [best, begin] = [i - start + 1, start];
    }
    return [begin, best];
  };
  // een rij of kolom hoort bij het vlak als er veel zwart in zit; de rand is grijs en wit
  const deel = (n: number, f: (i: number) => boolean) => {
    let t = 0;
    for (let i = 0; i < n; i += 4) if (f(i)) t++;
    return (t * 4) / n;
  };
  const [x, w] = langste(b.breed, (i) => deel(b.hoog, (y) => donker(i, y)) > 0.3);
  const [y, h] = langste(b.hoog, (j) => deel(b.breed, (i) => donker(i, j)) > 0.02);
  const [cb, ch] = [Math.round(w / KOLOMMEN), Math.round(h / REGELS)];
  // een half getekend venster is lager; dat past soms toevallig ook, maar dan zijn de vakjes te plat voor letters
  if (ch < cb * 1.65) return undefined;
  if (cb < 7 || ch < 12 || Math.abs(w - cb * KOLOMMEN) > 2 || Math.abs(h - ch * REGELS) > 2) return undefined;
  return { x, y, cb, ch };
}

/**
 * Het tekstvlak van de Print- en filemanager in Pharmacom Nieuw: 25 regels, vakjes van een vaste maat, geen rand. De gekozen
 * regel is over de volle breedte gekleurd, dus hier telt alleen waar het zwart begint en eindigt. Van boven zelfs dat niet:
 * de donkerblauwe titelbalk wordt in grijs op de ene pc bijna zwart en op de andere niet.
 */
export function vindRasterNieuw(b: Beeld, [cb, ch]: readonly [number, number]): Raster | undefined {
  const zwart = (x: number, y: number) => b.px[y * b.breed + x] < 40;
  const uitersten = (n: number, m: number, f: (i: number, j: number) => boolean, deel: number) => {
    const goed = Array.from({ length: n }, (_, i) => i).filter((i) => {
      let t = 0;
      for (let j = 0; j < m; j += 4) if (f(i, j)) t++;
      return t * 4 > deel * m;
    });
    return [goed[0] ?? 0, (goed.at(-1) ?? -1) - (goed[0] ?? 0) + 1];
  };
  const [x, w] = uitersten(b.breed, b.hoog, zwart, 0.3);
  const [y, h] = uitersten(b.hoog, b.breed, (j, i) => zwart(i, j), 0.3);
  const over = h - ch * 25;
  return w === cb * KOLOMMEN && over >= 0 && over < 2 * ch ? { x, y: y + over, cb, ch, regels: 25 } : undefined;
}

/** Zwart is niet op elke pc precies 0; over een heel vakje telt zo'n verschil op en verdrinkt een klein teken als de punt. */
const schoon = (v: number) => (v < 0.06 ? 0 : v);

/**
 * Een lange strook met alle TEKENS naast elkaar op zwart. Er kunnen meer stroken onder elkaar staan: Windows maakt letters op
 * meer manieren glad, en lichtgrijze anders dan witte. Welke van toepassing is verschilt per pc en soms per keer. Met alleen
 * witte voorbeelden waren D, N, T en n in lichtgrijs soms onleesbaar (gemeten op 28-12-2026).
 */
export function leesLetters(strook: Beeld, ch = strook.hoog): Letters {
  const cb = strook.breed / TEKENS.length;
  const soorten = strook.hoog / ch;
  if (!Number.isInteger(cb) || !Number.isInteger(soorten) || strook.px.length !== strook.breed * strook.hoog)
    throw new Error('De voorbeeldletters kloppen niet.');
  const dekking = Array.from({ length: soorten }, (_, s) => {
    const px = strook.px.subarray(s * ch * strook.breed, (s + 1) * ch * strook.breed);
    const felst = px.reduce((a, b) => Math.max(a, b), 1);
    return [...TEKENS].map((_, n) => {
      const d = new Float32Array(cb * ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cb; x++) d[y * cb + x] = schoon(px[y * strook.breed + n * cb + x] / felst);
      return d;
    });
  }).flat();
  return { cb, ch, dekking };
}

/** Grootste gemiddelde afwijking, gedeeld door de hoeveelheid inkt, en hoeveel beter dan de nummer twee. */
export const GRENS = { afwijking: 0.35, voorsprong: 1.6 };

/**
 * Afwijking tussen vakje en teken: 0 = gelijk, 1 = niets gemeen. Inkt te veel in de buitenste kolom telt niet mee: die
 * kan van de letter ernaast zijn. Inkt die daar ontbreekt telt wel.
 */
function vergelijkTeken(vak: Float32Array, t: Float32Array, cb: number): number {
  let [verschil, som] = [0, 0];
  for (let i = 0; i < vak.length; i++) {
    const rand = i % cb === 0 || i % cb === cb - 1;
    const v = rand && vak[i] > t[i] ? t[i] : vak[i];
    verschil += Math.abs(v - t[i]);
    som += v + t[i];
  }
  return verschil / som;
}

export function leesVak(
  b: Beeld,
  r: Raster,
  kolom: number,
  regel: number,
  l: Letters,
): { teken: string; afwijking: number; tweede: number } {
  const [x0, y0] = [r.x + kolom * r.cb, r.y + regel * r.ch];
  const telling = new Uint32Array(256);
  const ruw = new Uint8Array(r.cb * r.ch);
  for (let y = 0; y < r.ch; y++)
    for (let x = 0; x < r.cb; x++) {
      const v = b.px[(y0 + y) * b.breed + x0 + x] ?? 0;
      ruw[y * r.cb + x] = v;
      telling[v]++;
    }
  // de achtergrond is de kleur die het meest voorkomt; de letter is wat daar het verst vanaf ligt
  let grond = 0;
  for (let v = 1; v < 256; v++) if (telling[v] > telling[grond]) grond = v;
  let ver = 0;
  for (const v of ruw) if (Math.abs(v - grond) > Math.abs(ver)) ver = v - grond;
  if (Math.abs(ver) < 24) return { teken: ' ', afwijking: 0, tweede: 1 };
  const vak = new Float32Array(ruw.length);
  for (let i = 0; i < ruw.length; i++) vak[i] = schoon((ruw[i] - grond) / ver);
  if (alleenRand(vak, r)) return { teken: ' ', afwijking: 0, tweede: 1 };
  const eerst = zoekTeken(vak, l);
  if (eerst.teken !== ONLEESBAAR || !haalLijnWeg(vak, r)) return eerst;
  return zoekTeken(vak, l); // een ingevuld veld heeft een lijn eronder
}

/** Een brede letter loopt soms één beeldpunt over in het lege vakje ernaast. Geen enkel teken staat alleen in die rand. */
function alleenRand(vak: Float32Array, r: Raster): boolean {
  return vak.every((v, i) => v < 0.1 || i % r.cb === 0 || i % r.cb === r.cb - 1);
}

function zoekTeken(vak: Float32Array, l: Letters): { teken: string; afwijking: number; tweede: number } {
  let [beste, tweede, n] = [9, 9, -1];
  for (const [i, t] of l.dekking.entries()) {
    const teken = i % TEKENS.length;
    // bijna gelijk aan een eerdere tekenwijze: de andere hoeven niet meer
    if (i && !teken && beste < 0.05 && tweede >= beste * GRENS.voorsprong) break;
    const a = vergelijkTeken(vak, t, l.cb);
    // hetzelfde teken in een andere tekenwijze is geen nummer twee
    if (a < beste) [tweede, beste, n] = [teken === n ? tweede : beste, a, teken];
    else if (a < tweede && teken !== n) tweede = a;
  }
  const goed = beste <= GRENS.afwijking && tweede >= beste * GRENS.voorsprong;
  return { teken: goed ? TEKENS[n] : ONLEESBAAR, afwijking: beste, tweede };
}

/** Wist een lijn over de volle breedte onder in het vakje. False als die er niet is. */
function haalLijnWeg(vak: Float32Array, r: Raster): boolean {
  let gevonden = false;
  for (let y = Math.floor(r.ch * 0.75); y < r.ch; y++) {
    const rij = vak.subarray(y * r.cb, (y + 1) * r.cb);
    if (rij.every((v) => v > 0.5)) {
      rij.fill(0);
      gevonden = true;
    }
  }
  return gevonden;
}

/**
 * Wat een vakje is, hangt alleen af van zijn eigen beeldpunten. Precies dezelfde beeldpunten hoeven dus maar één keer te worden
 * vergeleken met alle letters.
 */
const gezien = new WeakMap<Letters, Map<string, string>>();
const latin = new TextDecoder('latin1');
function leesVakSnel(b: Beeld, r: Raster, kolom: number, regel: number, l: Letters): string {
  let per = gezien.get(l);
  if (!per) gezien.set(l, (per = new Map()));
  const punten = new Uint8Array(r.cb * r.ch);
  const begin = (r.y + regel * r.ch) * b.breed + r.x + kolom * r.cb;
  for (let y = 0; y < r.ch; y++) punten.set(b.px.subarray(begin + y * b.breed, begin + y * b.breed + r.cb), y * r.cb);
  const k = latin.decode(punten);
  let teken = per.get(k);
  if (teken === undefined) {
    teken = leesVak(b, r, kolom, regel, l).teken;
    if (per.size > 5000) per.clear();
    per.set(k, teken);
  }
  return teken;
}

/** Het vorige beeld per stel letters: een vakje waarvan elk beeldpunt gelijk bleef, is hetzelfde teken. */
const vorige = new WeakMap<Letters, { b: Beeld; r: Raster; tekst: string[] }>();
function vakGelijk(a: Beeld, b: Beeld, r: Raster, kolom: number, regel: number): boolean {
  const begin = (r.y + regel * r.ch) * b.breed + r.x + kolom * r.cb;
  for (let y = 0; y < r.ch; y++) for (let i = begin + y * b.breed, x = 0; x < r.cb; x++, i++) if (a.px[i] !== b.px[i]) return false;
  return true;
}

/** Alle regels, elk van 80 tekens. */
export function leesScherm(b: Beeld, r: Raster, l: Letters): string[] {
  if (l.cb !== r.cb || l.ch !== r.ch) throw new Error('De voorbeeldletters hebben een andere maat dan het scherm.');
  const v = vorige.get(l);
  const oud = v && v.b.breed === b.breed && v.b.hoog === b.hoog && v.r.x === r.x && v.r.y === r.y ? v : undefined;
  const tekst = Array.from({ length: r.regels ?? REGELS }, (_, regel) =>
    Array.from({ length: KOLOMMEN }, (_, k) =>
      oud && vakGelijk(oud.b, b, r, k, regel) ? oud.tekst[regel][k] : leesVakSnel(b, r, k, regel, l),
    ).join(''),
  );
  vorige.set(l, { b, r, tekst });
  return tekst;
}
