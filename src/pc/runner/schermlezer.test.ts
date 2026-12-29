import { describe, expect, it } from 'vitest';
import { maakBeeld, naarGrijs, werkBij } from './machine';
import type { Beeld } from './schermlezer';
import { CB, CH, nepLetters, nepVenster, nepVensterNieuw } from './nepbeeld';
import { BAND, leesLetters, leesScherm, leesVak, ONLEESBAAR, TEKENS, vindRaster, vindRasterNieuw } from './schermlezer';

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
  it('Pharmacom Nieuw: het tekstvlak, ook als de titelbalk zwart is, en de gekozen regel', () => {
    const regels = Array.from({ length: 25 }, (_, n) =>
      (n === 4 ? ' 1> 28122026 LOG020 Inventarisatie-overzicht' : `regel ${n}`).padEnd(80),
    );
    const raster = { x: 1, y: 25, cb: 13, ch: 30, regels: 25 };
    for (const titel of [53, 0]) {
      const b = nepVensterNieuw(regels);
      b.px.fill(titel, 0, b.breed * 25);
      expect(vindRasterNieuw(b, [13, 30])).toEqual(raster);
      expect(leesScherm(b, raster, leesLetters(nepLetters([13, 30])))).toEqual(regels);
      expect(vindRasterNieuw(b, [12, 30])).toBeUndefined();
    }
  });
  it('kleur naar grijs: blauw telt weinig, groen veel', () => {
    expect([...naarGrijs(Uint8Array.from([255, 0, 0, 9, 0, 255, 0, 9, 0, 0, 255, 9, 200, 200, 200, 9]))]).toEqual([28, 150, 76, 200]);
  });
  it('een bijna wit beeldpunt in de rand van een letter blijft fel; Windows maakt er zwart van (gemeten op 29-12-2026)', () => {
    // DBFFFF, B6FFFF en A5C0C0 staan in de stok van een echte 1; blauw staat vooraan
    const px = [0xdbffff, 0xb6ffff, 0xa5c0c0].flatMap((v) => [v & 255, (v >> 8) & 255, v >> 16, 0]);
    for (const v of naarGrijs(Uint8Array.from(px))) expect(v).toBeGreaterThan(180);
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

describe('meer tekenwijzen onder elkaar', () => {
  // de tweede strook is dezelfde letter, maar anders gladgemaakt: overal een zachte rand rechts
  const een = nepLetters();
  const zacht = een.px.map((v, i) => (v ? 192 : i % een.breed && een.px[i - 1] ? 110 : 0));
  const samen = leesLetters({ breed: een.breed, hoog: een.hoog * 2, px: Uint8Array.from([...een.px, ...zacht]) }, een.hoog);
  it('herkent beide, en hetzelfde teken in een andere wijze telt niet als nummer twee', () => {
    expect(samen.dekking).toHaveLength(2 * TEKENS.length);
    for (const px of [een.px, zacht])
      for (const [n, teken] of [...TEKENS].entries()) {
        const vak = { breed: 11, hoog: 20, px: new Uint8Array(220) };
        for (let i = 0; i < 220; i++) vak.px[i] = px[Math.floor(i / 11) * een.breed + n * 11 + (i % 11)];
        expect(leesVak(vak, { x: 0, y: 0, cb: 11, ch: 20 }, 0, 0, samen).teken).toBe(teken);
      }
  });
  it('een halve strook wordt geweigerd', () => {
    expect(() => leesLetters({ ...een, px: een.px }, 15)).toThrow('voorbeeldletters');
  });
});

describe('alleen de veranderde stroken', () => {
  const [breed, hoog, stap] = [3, BAND * 2 + 1, 4];
  const strook = (banden: number[], waarde: number) => {
    const rijen = banden.reduce((n, b) => n + Math.min(BAND, hoog - b * BAND), 0);
    return { breed, hoog, stap, banden, ruw: new Uint8Array(rijen * stap).fill(waarde) };
  };
  it('zet ze op hun plek en laat het vorige beeld heel', () => {
    const een = werkBij(undefined, strook([0, 1, 2], 1));
    const twee = werkBij(een, strook([2], 9));
    expect([...twee.px]).toEqual([...Array<number>(BAND * 2 * breed).fill(1), 9, 9, 9]);
    expect(een.px.every((x) => x === 1)).toBe(true);
  });
  it('mist er iets, dan is het geen beeld', () => {
    const een = werkBij(undefined, strook([0, 1, 2], 1));
    expect(() => werkBij(undefined, strook([0, 2], 1))).toThrow('niet compleet');
    expect(() => werkBij({ ...een, breed: 4 }, strook([1], 1))).toThrow('niet compleet');
    expect(() => werkBij(een, { ...strook([1], 1), ruw: new Uint8Array(5) })).toThrow('niet compleet');
    expect(() => werkBij(een, { ...strook([], 1), banden: [3] })).toThrow('niet compleet');
  });
});
