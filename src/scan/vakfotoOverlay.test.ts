import { describe, expect, it } from 'vitest';
import type { Doos } from '../lib/types';
import { codeInFoto, fotoKaders, fotoNummers, videoNaarFotoProcent, zonderCodeItems, type LaatsteFoto } from './vakfotoOverlay';

function foto(zonderCode: LaatsteFoto['res']['zonderCode'] = [], codes: LaatsteFoto['res']['codes'] = []): LaatsteFoto {
  return {
    res: { breedte: 1000, hoogte: 500, codes, zonderCode, aiStatus: 'klaar', beeld: new Blob(), duurMs: 0 },
    // foto → video: x * 0,5 + 10, y * 0,5 + 20
    afb: { sx: 0.5, tx: 10, sy: 0.5, ty: 20 },
  };
}

function doos(id: string, extra: Partial<Doos> = {}): Doos {
  return { id, tellingId: 't', vakId: 'v', soort: 'zonder_code', status: 'vol', telStatus: 'geen', gescand: 0, ...extra } as Doos;
}

const zc = (box: number[], extra: object = {}) => ({ box, naam: 'Paracetamol', elastiek: false, zekerheid: 0.9, ...extra });

describe('vakfoto ↔ videobeeld', () => {
  it('rekent een videopunt terug naar procenten van de foto', () => {
    const f = foto();
    // foto (500, 250) → video (260, 145) → 50 %, 50 %
    expect(videoNaarFotoProcent(f, { x: 260, y: 145 })).toEqual({ x: 50, y: 50 });
  });
  it('gebruikt het middelpunt van de codehoeken', () => {
    const hoeken = [
      { x: 250, y: 135 },
      { x: 270, y: 135 },
      { x: 270, y: 155 },
      { x: 250, y: 155 },
    ];
    expect(codeInFoto(foto(), hoeken)).toEqual({ x: 50, y: 50 });
  });
});

describe('kaders voor doosjes zonder code', () => {
  it('zet het kader uit de foto om naar videocoördinaten', () => {
    const [item] = zonderCodeItems(foto([zc([10, 20, 10, 20])]), new Map());
    expect(item.status).toBe('zonder_code');
    expect(item.hoeken[0]).toEqual({ x: 60, y: 70 });
    expect(item.hoeken[2]).toEqual({ x: 110, y: 120 });
  });
  it('slaat doosjes over die intussen verwijderd of omgedraaid zijn', () => {
    expect(zonderCodeItems(foto([zc([0, 0, 1, 1], { doosId: 'weg' })]), new Map())).toEqual([]);
  });
  it('aan de opdruk herkend: statuskleur van het doosje', () => {
    const dozen = new Map([['d', doos('d', { herkendAanOpdruk: true, status: 'aangebroken' })]]);
    expect(zonderCodeItems(foto([zc([0, 0, 1, 1], { doosId: 'd' })]), dozen)[0].status).toBe('aangebroken');
    expect(zonderCodeItems(foto([zc([0, 0, 1, 1], { herkend: 'X' })]), new Map())[0].status).toBe('nieuw');
  });
  it('niet herkend doosje in het vak: omdraaien', () => {
    const dozen = new Map([['d', doos('d')]]);
    expect(zonderCodeItems(foto([zc([0, 0, 1, 1], { doosId: 'd' })]), dozen)[0].status).toBe('zonder_code');
  });
});

describe('fotobekijker', () => {
  it('nummers in procenten met de status van het doosje', () => {
    const f = foto(
      [],
      [
        {
          nr: 1,
          text: 'x',
          doosId: 'd',
          naam: 'A',
          hoeken: [
            { x: 100, y: 100 },
            { x: 300, y: 300 },
          ],
        },
      ],
    );
    expect(fotoNummers(f, (id) => (id === 'd' ? 'vol' : undefined))).toEqual([{ nr: 1, x: 20, y: 40, status: 'vol', tekst: 'A' }]);
  });
  it('kaders alleen voor doosjes die nog in het vak liggen', () => {
    const f = foto([zc([1, 2, 3, 4], { doosId: 'a' }), zc([5, 6, 7, 8], { doosId: 'b' }), zc([9, 9, 9, 9])]);
    expect(fotoKaders(f, [{ id: 'a' }]).map((k) => k.box)).toEqual([
      [1, 2, 3, 4],
      [9, 9, 9, 9],
    ]);
  });
});
