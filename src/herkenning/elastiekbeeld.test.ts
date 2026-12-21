// @vitest-environment node
/** Elastiekjes op het testbeeld van een kolom, met verschillende manieren van verkleinen: elke browser doet dat anders. */
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import svg from '../../testbeelden/e2e/kolom.svg?raw';
import { anderStuk, naarGrijs } from './beweging';
import { CODE_PX, FIJNER, gemiddeld, zoekElastiek } from './elastiek';
import { uitsnede } from './uitsnede';
import { SCORE_AANGEBROKEN, SCORE_VOL } from './volger';

const B = 1280,
  H = 960;
/** de productnaam is per computer anders van breedte; in de grotere letter loopt hij tot onder het elastiekje door */
const LETTERS = [46, 54, 62, 72];
const kolommen = new Map<number, Uint8Array>();
beforeAll(async () => {
  for (const l of LETTERS) {
    const met = svg.replaceAll('font-size="46"', `font-size="${l}"`);
    kolommen.set(l, await sharp(new TextEncoder().encode(met)).flatten({ background: '#fff' }).png().toBuffer());
  }
});

async function score(
  letter: number,
  codeY: number,
  kijk: number,
  maat: number,
  kernel: 'nearest' | 'linear' | 'cubic' | 'lanczos3',
  buurY: number,
) {
  const mid = { x: 905, y: codeY - kijk };
  const u = uitsnede(mid, maat, [{ x: 0, y: buurY }], B, H)!;
  const k = CODE_PX / maat;
  const b = Math.round((u.x1 - u.x0) * k) * FIJNER,
    h = Math.round((u.y1 - u.y0) * k) * FIJNER;
  const stuk = { left: Math.round(u.x0), top: kijk + Math.round(u.y0), width: Math.floor(u.x1 - u.x0), height: Math.floor(u.y1 - u.y0) };
  const rgba = await sharp(kolommen.get(letter)!).extract(stuk).resize(b, h, { kernel, fit: 'fill' }).ensureAlpha().raw().toBuffer();
  return zoekElastiek(
    gemiddeld({ b, h, rgba: new Uint8ClampedArray(rgba) }, FIJNER),
    { x: (mid.x - u.x0) * k, y: (mid.y - u.y0) * k },
    u.grens,
  );
}

describe('elastiekje op het testbeeld', () => {
  const gevallen = LETTERS.flatMap((letter) => (['nearest', 'linear', 'cubic', 'lanczos3'] as const).map((kernel) => ({ letter, kernel })));
  for (const { letter, kernel } of gevallen)
    it(`letter ${letter}, verkleind met ${kernel}`, async () => {
      for (const maat of [115, 125, 135, 150]) {
        const wat = `code ${maat} px`;
        // staande band, liggende band, en twee doosjes zonder band (het ene ligt naast een doosje mét band)
        expect(await score(letter, 2195, 1640, maat, kernel, -340), `staand, ${wat}`).toBeGreaterThan(SCORE_AANGEBROKEN);
        expect(await score(letter, 695, 0, maat, kernel, -340), `liggend, ${wat}`).toBeGreaterThan(SCORE_AANGEBROKEN);
        expect(await score(letter, 1855, 1640, maat, kernel, 340), `kaal, ${wat}`).toBeLessThan(SCORE_VOL);
        expect(await score(letter, 355, 0, maat, kernel, 340), `kaal bovenaan, ${wat}`).toBeLessThan(SCORE_VOL);
      }
    });
});

describe('doorgeschoven naar een ander stuk', () => {
  /** klein beeld zoals tijdens het filmen; `vaag`: van een onscherpe camera, `licht`: de belichting is versprongen */
  async function klein(y: number, vaag = false, licht = 1) {
    let i = await sharp(kolommen.get(46)!).extract({ left: 0, top: y, width: B, height: H }).png().toBuffer();
    if (vaag) i = await sharp(i).resize(200, 150).png().toBuffer();
    const d = await sharp(i).resize(160, 120).linear(licht, 0).removeAlpha().ensureAlpha().raw().toBuffer();
    return naarGrijs(new Uint8ClampedArray(d), 160, 120);
  }
  it.each([
    [0, 0],
    [0, 40],
    [0, 150],
    [800, 830],
    [1640, 1500],
  ])('van %i naar %i is hetzelfde stuk, ook wazig of donkerder', async (van, naar) => {
    expect(anderStuk(await klein(van), await klein(naar))).toBe(false);
    expect(anderStuk(await klein(van), await klein(naar, true, 0.8))).toBe(false);
  });
  it.each([
    [0, 800],
    [800, 1640],
    [1640, 0],
    [300, 1100],
  ])('de sprong van %i naar %i valt op, al meet de app haast geen beweging', async (van, naar) => {
    expect(anderStuk(await klein(van), await klein(naar))).toBe(true);
    expect(anderStuk(await klein(van), await klein(naar, true, 0.8))).toBe(true);
  });
});
