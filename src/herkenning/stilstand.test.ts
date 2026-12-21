import { describe, expect, it } from 'vitest';
import { Stilstand } from './stilstand';

const H = 1000;
/** meet elke 50 ms dezelfde snelheid, van `van` tot en met `tot` */
function houd(s: Stilstand, snelheid: number, van: number, tot: number, y = 0): void {
  for (let t = van; t <= tot; t += 50) s.meet(snelheid, { x: 0, y }, H, t);
}

describe('stilstand', () => {
  it('foto pas als de telefoon even stil is', () => {
    const s = new Stilstand();
    houd(s, 0.4, 0, 500);
    expect(s.magFoto(500, false)).toBe(false);
    houd(s, 0.02, 550, 750);
    expect(s.magFoto(750, false)).toBe(false);
    houd(s, 0.02, 800, 850);
    expect(s.magFoto(850, false)).toBe(true);
  });
  it('een onvaste hand krijgt ook een foto, iets later', () => {
    const s = new Stilstand();
    houd(s, 0.1, 0, 600);
    expect(s.magFoto(600, false)).toBe(false);
    houd(s, 0.1, 650, 900);
    expect(s.magFoto(900, false)).toBe(true);
  });
  it('op dezelfde plek één foto; na doorschuiven de volgende', () => {
    const s = new Stilstand();
    houd(s, 0, 0, 300);
    s.begin();
    expect(s.stand).toBe('foto');
    expect(s.magFoto(400, false)).toBe(false);
    s.klaar({ x: 0, y: 0 }, 3, 500);
    expect(s.stand).toBe('klaar');
    houd(s, 0, 550, 9000);
    expect(s.magFoto(9000, false)).toBe(false);
    houd(s, 0.3, 9050, 9500, 400);
    expect(s.stand).toBe('bewegen');
    houd(s, 0, 9550, 9900, 400);
    expect(s.magFoto(9900, false)).toBe(true);
  });
  it('snelle beweging: de plek klopt niet meer, dus opnieuw kijken', () => {
    const s = new Stilstand();
    houd(s, 0, 0, 300);
    s.klaar({ x: 0, y: 0 }, 3, 300);
    houd(s, 0.9, 350, 500);
    houd(s, 0, 550, 900);
    expect(s.magFoto(900, false)).toBe(true);
  });
  it('niets gelezen of twijfel: opnieuw, maar niet eindeloos', () => {
    const s = new Stilstand();
    houd(s, 0, 0, 300);
    let nu = 300;
    let fotos = 0;
    for (; nu < 20_000; nu += 50) {
      s.meet(0, { x: 0, y: 0 }, H, nu);
      if (s.magFoto(nu, false)) {
        s.klaar({ x: 0, y: 0 }, 0, nu);
        fotos++;
      }
    }
    expect(fotos).toBe(3);
    expect(s.stand).toBe('niets');
    // het doosje is gekanteld: er beweegt iets, dus nog eens kijken
    houd(s, 0.2, nu, nu + 200);
    houd(s, 0, nu + 250, nu + 600);
    expect(s.magFoto(nu + 600, false)).toBe(true);
    s.klaar({ x: 0, y: 0 }, 2, nu + 600);
    houd(s, 0, nu + 650, nu + 2200);
    expect(s.magFoto(nu + 2200, true)).toBe(true);
    expect(s.magFoto(nu + 2200, false)).toBe(false);
  });
  it('ander beeld zonder gemeten beweging: opnieuw kijken, maar niet aan één stuk door', () => {
    const s = new Stilstand();
    houd(s, 0, 0, 300);
    s.klaar({ x: 0, y: 0 }, 3, 300);
    s.anderBeeld(900);
    expect(s.stand).toBe('klaar');
    s.anderBeeld(1300);
    expect(s.stand).toBe('bewegen');
    houd(s, 0, 350, 1300);
    expect(s.magFoto(1300, false)).toBe(true);
  });
  it('mislukte foto: gewoon opnieuw', () => {
    const s = new Stilstand();
    houd(s, 0, 0, 300);
    s.begin();
    s.mislukt();
    expect(s.magFoto(300, false)).toBe(true);
  });
});
