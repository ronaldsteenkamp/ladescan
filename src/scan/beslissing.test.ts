import { describe, expect, it } from 'vitest';
import { ANDER_BEELD, eanMoetVragen, moetVakfotoMaken, vorigVakNegeren, type EanStand } from './beslissing';

describe('EAN "+1?" opnieuw vragen', () => {
  it('eerste keer: vragen; niet als er al een vraag open staat', () => {
    expect(eanMoetVragen(undefined, 0, 0, false)).toBe(true);
    expect(eanMoetVragen(undefined, 0, 0, true)).toBe(false);
  });
  it('zelfde doosje blijft in beeld: niet opnieuw vragen, ook niet na de wachttijd', () => {
    const s: EanStand = { tot: 1000, gezien: 0, weg: false };
    for (let t = 100; t < 5000; t += 100) expect(eanMoetVragen(s, t, 5000, false)).toBe(false);
  });
  it('uit beeld geweest én wachttijd voorbij: opnieuw vragen', () => {
    const s: EanStand = { tot: 1000, gezien: 0, weg: false };
    expect(eanMoetVragen(s, 900, 500, false)).toBe(false); // uit beeld, wachttijd nog niet voorbij
    expect(s.weg).toBe(true);
    expect(eanMoetVragen(s, 1000, 1500, false)).toBe(true);
  });
});

describe('automatische vakfoto', () => {
  const basis = { nu: 10_000, laatsteFoto: 0, zichtbaar: ['a'], geanalyseerd: new Set<string>(), handmatig: false, nieuwBeeld: false };
  it('nieuwe code en 1 s stil', () => {
    expect(moetVakfotoMaken({ ...basis, stilSinds: 9000 })).toBe(true);
    expect(moetVakfotoMaken({ ...basis, stilSinds: 9500 })).toBe(false);
    expect(moetVakfotoMaken({ ...basis, stilSinds: undefined })).toBe(false);
  });
  it('al geanalyseerde codes: geen nieuwe foto (geen dubbele analyse)', () => {
    expect(moetVakfotoMaken({ ...basis, stilSinds: 0, geanalyseerd: new Set(['a']) })).toBe(false);
  });
  it('niet vaker dan elke 2,5 s', () => {
    expect(moetVakfotoMaken({ ...basis, stilSinds: 0, laatsteFoto: 8000 })).toBe(false);
  });
  it('zonder codes: ander beeld, 1,5 s stil, hooguit elke 4 s', () => {
    const z = { ...basis, zichtbaar: [], nieuwBeeld: true };
    expect(moetVakfotoMaken({ ...z, stilSinds: 8500 })).toBe(true);
    expect(moetVakfotoMaken({ ...z, stilSinds: 9000 })).toBe(false);
    expect(moetVakfotoMaken({ ...z, stilSinds: 0, laatsteFoto: 7000 })).toBe(false);
  });
  it('fotoknop: altijd', () => {
    expect(moetVakfotoMaken({ ...basis, handmatig: true })).toBe(true);
  });
});

describe('vorig vak negeren na automatische vakwissel', () => {
  it('negeert codes uit het vorige vak zolang het beeld hetzelfde is', () => {
    expect(vorigVakNegeren('v1', 'v1', 0)).toBe(true);
    expect(vorigVakNegeren('v1', 'v1', ANDER_BEELD)).toBe(true);
  });
  it('vraagt weer zodra de telefoon is verplaatst', () => {
    expect(vorigVakNegeren('v1', 'v1', ANDER_BEELD + 1)).toBe(false);
  });
  it('alleen voor het vorige vak, en alleen na een automatische wissel', () => {
    expect(vorigVakNegeren('v1', 'v7', 0)).toBe(false);
    expect(vorigVakNegeren(undefined, 'v1', 0)).toBe(false);
  });
});
