import { describe, expect, it } from 'vitest';
import { plekVan, schoneVakken } from './schotjes';

const vier = [
  [0, 0, 50, 50],
  [50, 0, 50, 50],
  [0, 50, 50, 50],
  [50, 50, 50, 50],
];

describe('schotjes', () => {
  it('ongeldige kaders vallen weg; één vak is geen indeling; geen veld (oude Worker) is leeg', () => {
    expect(schoneVakken(undefined)).toEqual([]);
    expect(schoneVakken([{ box: [0, 0, 100, 100] }])).toEqual([]);
    expect(schoneVakken([{ box: [0, 0, 50, 50] }, { box: [1, 2] }, { box: [50, -5, 60, 55] }])).toEqual([
      [0, 0, 50, 50],
      [50, 0, 50, 50],
    ]);
  });
  it('bepaalt vak en kolom', () => {
    expect(plekVan({ x: 80, y: 60 }, vier, 1)).toEqual({ foto: 1, schotvak: 3, kolom: 1, x: 75, y: 75 });
    expect(plekVan({ x: 10, y: 10 }, vier, 2)).toMatchObject({ foto: 2, schotvak: 0, kolom: 0 });
  });
  it('alleen dwarsschotjes: geen linker- of rechterkolom', () => {
    const dwars = [
      [0, 0, 100, 50],
      [0, 50, 100, 50],
    ];
    expect(plekVan({ x: 10, y: 60 }, dwars, 1)).toEqual({ foto: 1, schotvak: 1, x: 50, y: 75 });
  });
  it('buiten alle vakken: onbekend', () => {
    expect(
      plekVan(
        { x: 10, y: 10 },
        [
          [20, 20, 30, 30],
          [60, 20, 30, 30],
        ],
        1,
      ),
    ).toBeUndefined();
  });
});
