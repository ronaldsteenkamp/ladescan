import { describe, expect, it } from 'vitest';
import { maakBeeld } from './machine';
import type { Beeld } from './schermlezer';
import { CB, CH, nepLetters, nepVenster } from './nepbeeld';
import { leesLetters, leesScherm, leesVak, ONLEESBAAR, TEKENS, vindRaster } from './schermlezer';

const letters = leesLetters(nepLetters());
const lees = (b: Beeld) => leesScherm(b, vindRaster(b)!, letters);

describe('schermlezer', () => {
  it('leest alle tekens, ook op een gekleurde achtergrond of donker op licht', () => {
    const regels = ['kop', TEKENS.slice(0, 80), TEKENS.slice(80), 'Voorraad 4 ( 433.00)'];
    for (const o of [{}, { grond: 43, voor: 255 }])
      expect(
        lees(nepVenster(regels, o))
          .map((r) => r.trimEnd())
          .slice(0, 4),
      ).toEqual(regels);
    const b = nepVenster(regels);
    const r = vindRaster(b)!;
    expect(r).toEqual({ x: 20, y: 40, cb: CB, ch: CH });
    const omgekeerd = { ...b, px: b.px.map((v) => 255 - v) };
    expect(leesVak(omgekeerd, r, 0, 0, letters).teken).toBe('k');
  });
  it('een beschadigd teken wordt onleesbaar en geen gok', () => {
    const b = nepVenster(['4 0 8']);
    for (let y = 42; y < 54; y++) for (let x = 20; x < 28; x++) b.px[y * b.breed + x] = (x + y) % 2 ? 192 : 0;
    expect(lees(b)[0].slice(0, 5)).toBe(`${ONLEESBAAR} 0 8`);
  });
  it('een letter die één punt overloopt, maakt het lege vakje ernaast niet onleesbaar', () => {
    const b = nepVenster(['m m']);
    for (let y = 48; y < 54; y++) b.px[y * b.breed + 20 + CB] = 150;
    expect(lees(b)[0].slice(0, 3)).toBe('m m');
  });
  it('een achtergrond die net niet zwart is, stoort niet', () => {
    const s = nepLetters();
    const grijzer = leesLetters({ ...s, px: s.px.map((v) => Math.max(v, 2)) });
    const b = nepVenster([TEKENS.slice(0, 80)]);
    expect(leesScherm(b, vindRaster(b)!, grijzer)[0]).toBe(TEKENS.slice(0, 80));
  });
  it('leest een ingevuld veld met een lijn eronder', () => {
    const b = nepVenster(['', '27']);
    for (let x = 20; x < 20 + 2 * CB; x++) b.px[(40 + CH + 17) * b.breed + x] = 192;
    expect(lees(b)[1].slice(0, 2)).toBe('27');
  });
  it('na een vorig beeld precies hetzelfde als zonder: één ander beeldpunt telt al, en ook een verschoven venster', () => {
    const beelden = [['Voorraad 4', 'HI'], ['Voorraad 5', 'HI'], ['Voorraad 5'], ['Akkoord']].map((r) => nepVenster(r));
    const kapot = nepVenster(['Akkoord']);
    for (let y = 42; y < 54; y++) for (let x = 20; x < 28; x++) kapot.px[y * kapot.breed + x] = (x + y) % 2 ? 192 : 0;
    const verschoven = { ...beelden[0], px: new Uint8Array(beelden[0].px.length).fill(128) };
    verschoven.px.set(beelden[0].px.subarray(0, -beelden[0].breed), beelden[0].breed);
    for (const b of [...beelden, kapot, verschoven, beelden[0]])
      expect(lees(b)).toEqual(leesScherm(b, vindRaster(b)!, leesLetters(nepLetters())));
  });
  it('geen tekstvlak, of een maat die niet past: niets', () => {
    expect(vindRaster({ breed: 300, hoog: 200, px: new Uint8Array(60_000).fill(128) })).toBeUndefined();
    const b = nepVenster(['x']);
    expect(vindRaster({ ...b, hoog: 300, px: b.px.slice(0, b.breed * 300) })).toBeUndefined();
  });
  it('opvulling per regel gaat eraf; een half beeld wordt geweigerd', () => {
    expect([...maakBeeld(3, 2, 4, Uint8Array.from([1, 2, 3, 0, 4, 5, 6, 0])).px]).toEqual([1, 2, 3, 4, 5, 6]);
    expect(() => maakBeeld(3, 2, 4, new Uint8Array(7))).toThrow('niet compleet');
  });
});
