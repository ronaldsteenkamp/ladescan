import { describe, expect, it } from 'vitest';
import { camera, cameraTransform, FRONT_DIKTE, glij, maskerBoven, projecteer, WAND, type Plaats } from './ladeGeometrie';
import { SCHUIF } from './ladeWaarden';

/** open lade op een scherm van 390 × 844, met een front linksboven, middenin en rechtsonder */
const plaats = (frontMidden: number, frontBoven: number): Plaats => ({
  midden: 195,
  onder: 780,
  breedte: 342,
  hoogte: 660,
  frontMidden,
  frontBoven,
  frontBreedte: 80,
  frontHoogte: 62,
  schermHoogte: 844,
});
const PLEKKEN = { linksboven: plaats(63, 134), middenin: plaats(151, 340), rechtsonder: plaats(327, 547) };
const stappen = Array.from({ length: 201 }, (_, i) => i / 200);

for (const [naam, w] of Object.entries(SCHUIF))
  for (const [plek, m] of Object.entries(PLEKKEN))
    describe(`variant ${naam}, ${plek}`, () => {
      const front = (p: number, x: number, z: number) => {
        const q = projecteer(camera(p, m, w), x, FRONT_DIKTE, z);
        return { x: m.midden + q.x, y: m.onder + q.y };
      };
      it('dicht past het front precies op het front in de kast', () => {
        const hoog = (m.frontHoogte * m.breedte) / m.frontBreedte;
        const a = front(0, -m.breedte / 2, WAND);
        const b = front(0, m.breedte / 2, WAND - hoog);
        expect(a.x).toBeCloseTo(m.frontMidden - m.frontBreedte / 2, 6);
        expect(a.y).toBeCloseTo(m.frontBoven, 6);
        expect(b.x).toBeCloseTo(m.frontMidden + m.frontBreedte / 2, 6);
        expect(b.y).toBeCloseTo(m.frontBoven + m.frontHoogte, 6);
      });

      it('open ligt de lade precies op zijn plek in het scherm', () => {
        const c = camera(1, m, w);
        for (const [x, y] of [
          [-171, 0],
          [171, -660],
        ]) {
          const q = projecteer(c, x, y, 0);
          expect(q.x).toBeCloseTo(x, 6);
          expect(q.y).toBeCloseTo(y, 6);
        }
        expect(maskerBoven(c, m, w)).toBe(0);
        expect(cameraTransform(c, 0)).toContain('rotateX(0deg)');
      });

      it('blijft vastzitten aan de rand van de opening tot hij er helemaal uit is', () => {
        for (const p of stappen.filter((p) => p <= w.uitTot)) {
          const c = camera(p, m, w);
          const rand = projecteer(c, 0, -c.uit, WAND);
          expect(m.midden + rand.x).toBeCloseTo(m.frontMidden, 6);
          expect(Math.abs(m.onder + rand.y - m.frontBoven)).toBeLessThan(0.01);
          expect(Math.abs(maskerBoven(c, m, w) - m.frontBoven)).toBeLessThan(0.01);
        }
      });

      it('komt steeds verder uit de kast, wordt niet tussendoor kleiner en komt niet achter de kijker', () => {
        let [uit, breed] = [-Infinity, 0];
        for (const p of stappen) {
          const c = camera(p, m, w);
          const b = front(p, 171, WAND).x - front(p, -171, WAND).x;
          expect(c.uit).toBeGreaterThanOrEqual(uit);
          if (p < 0.85) expect(b).toBeGreaterThan(breed - 0.6);
          [uit, breed] = [c.uit, b];
          expect(projecteer(c, 0, FRONT_DIKTE, WAND).f).toBeLessThan(2);
        }
      });
    });

describe('glij', () => {
  it('begint op plek en snelheid, en eindigt precies op het doel, stil en zonder uitloop', () => {
    const g = glij(0, 1, 1.4, 640);
    expect(g.pos(0)).toBe(0);
    expect(g.snelheid(0)).toBeCloseTo(1.4, 9);
    expect(g.pos(640)).toBe(1);
    expect(g.snelheid(640)).toBeCloseTo(0, 9);
    for (let t = 0; t <= 640; t += 5) expect(g.pos(t)).toBeLessThanOrEqual(1);
    expect(g.snelheid(200)).toBeCloseTo((g.pos(200.01) - g.pos(199.99)) / 0.00002, 3);
  });
  it('omkeren halverwege: plek en snelheid lopen door', () => {
    const heen = glij(0, 1, 1.4, 640);
    for (const t of [160, 320, 480]) {
      const terug = glij(heen.pos(t), 0, heen.snelheid(t), 400);
      expect(terug.pos(0)).toBeCloseTo(heen.pos(t), 9);
      expect(terug.snelheid(0)).toBeCloseTo(heen.snelheid(t), 9);
      expect(terug.pos(400)).toBe(0);
    }
  });
});
