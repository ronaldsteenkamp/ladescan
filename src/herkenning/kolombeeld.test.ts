// @vitest-environment node
/** Doosjes en schotjes op het testbeeld van een kolom, op verschillende plekken, zoals de app het tijdens het filmen ziet. */
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import svg from '../../testbeelden/e2e/kolom.svg?raw';
import { naarGrijs } from './beweging';
import { ontleedKolom } from './doosjes';

let png: Uint8Array;
beforeAll(async () => {
  png = await sharp(new TextEncoder().encode(svg)).flatten({ background: '#fff' }).png().toBuffer();
});

/** stuk van 1280 × 960 vanaf `kijk`, verkleind tot `breedte`; uitkomst in pixels van het testbeeld */
async function ontleed(kijk: number, breedte: number, kernel: 'linear' | 'cubic' | 'lanczos3' = 'lanczos3') {
  const h = Math.round((breedte * 960) / 1280);
  const rgba = new Uint8ClampedArray(
    await sharp(png)
      .extract({ left: 0, top: kijk, width: 1280, height: 960 })
      .resize(breedte, h, { kernel, fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer(),
  );
  const r = ontleedKolom(naarGrijs(rgba, breedte, h), breedte * 0.1, breedte * 0.9, rgba);
  const s = 960 / h;
  return {
    doosjes: r.doosjes.map((d) => [Math.round(d.y * s + kijk), Math.round((d.y + d.h) * s + kijk)]),
    schotjes: r.schotjes.map((d) => Math.round((d.y + d.h / 2) * s + kijk)),
  };
}

const bij = (a: number[][], verwacht: number[][]) => {
  expect(a).toHaveLength(verwacht.length);
  a.forEach(([y0, y1], i) => {
    expect(Math.abs(y0 - verwacht[i][0])).toBeLessThan(16);
    expect(Math.abs(y1 - verwacht[i][1])).toBeLessThan(16);
  });
};

describe('kolom op het testbeeld', () => {
  for (const kernel of ['linear', 'cubic', 'lanczos3'] as const) {
    it(`vindt elk doosje één keer, ook dat zonder code en dat met een elastiekje (${kernel})`, async () => {
      bij((await ontleed(0, 320, kernel)).doosjes, [
        [200, 500],
        [540, 840],
      ]);
      bij((await ontleed(800, 320, kernel)).doosjes, [
        [880, 1180],
        [1220, 1520],
      ]);
    });
    it(`ziet het schotje, en het lege stuk lade ervoor is geen doosje (${kernel})`, async () => {
      const r = await ontleed(1200, 320, kernel);
      bij(r.doosjes, [
        [1220, 1520],
        [1700, 2000],
      ]);
      expect(r.schotjes).toHaveLength(1);
      expect(Math.abs(r.schotjes[0] - 1608)).toBeLessThan(16);
    });
  }
});
