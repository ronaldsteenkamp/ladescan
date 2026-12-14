import { describe, expect, it } from 'vitest';
import { blobNaarBase64, middelpunt, pasToe, schaalVoor, schatAfbeelding } from './beeld';

describe('beeldrekenwerk', () => {
  it('schaal en middelpunt', () => {
    expect(schaalVoor(4000, 3000, 2000)).toBe(0.5);
    expect(schaalVoor(100, 50, 2000)).toBe(1);
    expect(
      middelpunt([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 20 },
        { x: 0, y: 20 },
      ]),
    ).toEqual({ x: 5, y: 10 });
  });
  it('afbeelding foto → video uit codeparen (schaal + verschuiving)', () => {
    const paren = [
      { foto: { x: 100, y: 100 }, video: { x: 60, y: 40 } },
      { foto: { x: 300, y: 500 }, video: { x: 160, y: 240 } },
    ];
    const a = schatAfbeelding(paren, { w: 1000, h: 1000 }, { w: 500, h: 500 });
    expect(pasToe(a, { x: 200, y: 300 })).toEqual({ x: 110, y: 140 });
  });
  it('zonder paren: gecentreerd bijgesneden', () => {
    const a = schatAfbeelding([], { w: 400, h: 300 }, { w: 800, h: 800 });
    expect(a.sx).toBeCloseTo(800 / 300);
    expect(pasToe(a, { x: 200, y: 150 })).toEqual({ x: 400, y: 400 });
  });
  it('base64', async () => {
    expect(await blobNaarBase64(new Blob(['hallo']))).toBe(btoa('hallo'));
  });
});
