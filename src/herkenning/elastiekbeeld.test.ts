// @vitest-environment node
/** Elastiekjes op het testbeeld van een kolom, met verschillende manieren van verkleinen: elke browser doet dat anders. */
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { CODE_PX, FIJNER, gemiddeld, zoekElastiek } from './elastiek';
import { uitsnede } from './uitsnede';
import { SCORE_AANGEBROKEN, SCORE_VOL } from './volger';

const B = 1280,
  H = 960;
let kolom: Uint8Array;
beforeAll(async () => {
  kolom = await sharp('testbeelden/e2e/kolom.svg').flatten({ background: '#fff' }).png().toBuffer();
});

async function score(codeY: number, kijk: number, maat: number, kernel: 'nearest' | 'linear' | 'cubic' | 'lanczos3', buurY: number) {
  const mid = { x: 905, y: codeY - kijk };
  const u = uitsnede(mid, maat, [{ x: 0, y: buurY }], B, H)!;
  const k = CODE_PX / maat;
  const b = Math.round((u.x1 - u.x0) * k) * FIJNER,
    h = Math.round((u.y1 - u.y0) * k) * FIJNER;
  const stuk = { left: Math.round(u.x0), top: kijk + Math.round(u.y0), width: Math.floor(u.x1 - u.x0), height: Math.floor(u.y1 - u.y0) };
  const rgba = await sharp(kolom).extract(stuk).resize(b, h, { kernel, fit: 'fill' }).ensureAlpha().raw().toBuffer();
  return zoekElastiek(
    gemiddeld({ b, h, rgba: new Uint8ClampedArray(rgba) }, FIJNER),
    { x: (mid.x - u.x0) * k, y: (mid.y - u.y0) * k },
    u.grens,
  );
}

describe('elastiekje op het testbeeld', () => {
  for (const kernel of ['nearest', 'linear', 'cubic', 'lanczos3'] as const)
    it(`verkleind met ${kernel}`, async () => {
      for (const maat of [115, 125, 135, 150]) {
        const wat = `code ${maat} px`;
        // staande band, liggende band, en twee doosjes zonder band (het ene ligt naast een doosje mét band)
        expect(await score(2195, 1640, maat, kernel, -340), `staand, ${wat}`).toBeGreaterThan(SCORE_AANGEBROKEN);
        expect(await score(695, 0, maat, kernel, -340), `liggend, ${wat}`).toBeGreaterThan(SCORE_AANGEBROKEN);
        expect(await score(1855, 1640, maat, kernel, 340), `kaal, ${wat}`).toBeLessThan(SCORE_VOL);
        expect(await score(355, 0, maat, kernel, 340), `kaal bovenaan, ${wat}`).toBeLessThan(SCORE_VOL);
      }
    });
});
