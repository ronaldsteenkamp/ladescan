import { describe, expect, it } from 'vitest';
import { boxKey, formatExpiry, GS, isValidGtin, normalizeRaw, parseCode, parseGs1Date } from './gs1';

const REF = new Date('2026-12-10T12:00:00Z');

function ok(raw: string) {
  const r = parseCode(raw, REF);
  if (!r.ok) throw new Error(`Verwacht geldig, kreeg: ${r.reason}`);
  return r.data;
}

describe('GTIN-controlecijfer', () => {
  it('accepteert geldige GTIN-14 en EAN-13', () => {
    expect(isValidGtin('08712755205976')).toBe(true);
    expect(isValidGtin('8712755205976')).toBe(true);
    expect(isValidGtin('4006381333931')).toBe(true); // bekend EAN-13 voorbeeld
    expect(isValidGtin('96385074')).toBe(true); // EAN-8
  });
  it('weigert een fout controlecijfer', () => {
    expect(isValidGtin('08712755205977')).toBe(false);
    expect(isValidGtin('4006381333932')).toBe(false);
  });
});

describe('Vervaldatum', () => {
  it('dag 00 = laatste dag van de maand', () => {
    expect(parseGs1Date('310600', REF)).toBe('2031-06-30');
    expect(parseGs1Date('280200', REF)).toBe('2028-02-29'); // schrikkeljaar
    expect(parseGs1Date('270200', REF)).toBe('2027-02-28');
    expect(parseGs1Date('261200', REF)).toBe('2026-12-31');
  });
  it('gewone datum', () => {
    expect(parseGs1Date('310630', REF)).toBe('2031-06-30');
    expect(parseGs1Date('270115', REF)).toBe('2027-01-15');
  });
  it('eeuw volgens glijdend venster', () => {
    expect(parseGs1Date('990101', REF)).toBe('1999-01-01');
    expect(parseGs1Date('760101', REF)).toBe('2076-01-01');
    expect(parseGs1Date('770101', REF)).toBe('1977-01-01');
  });
  it('ongeldige maand of dag', () => {
    expect(parseGs1Date('311300', REF)).toBeUndefined();
    expect(parseGs1Date('270231', REF)).toBeUndefined();
  });
  it('Nederlandse weergave', () => {
    expect(formatExpiry('2031-06-30')).toBe('06-2031');
    expect(formatExpiry('2031-06-30', true)).toBe('30-06-2031');
    expect(formatExpiry(undefined)).toBe('onbekend');
  });
});

describe('FMD DataMatrix', () => {
  // Typische FMD-volgorde: 01 GTIN, 21 SN <GS>, 10 lot <GS>, 17 vervaldatum
  const fmd = `0108712755205976` + `21A1B2C3D4E5F6G7` + GS + `103801417` + GS + `17310600`;

  it('leest GTIN, serienummer, lot en vervaldatum', () => {
    const d = ok(fmd);
    expect(d.type).toBe('gs1');
    expect(d.gtin).toBe('08712755205976');
    expect(d.serial).toBe('A1B2C3D4E5F6G7');
    expect(d.lot).toBe('3801417');
    expect(d.expiry).toBe('2031-06-30');
    expect(d.expiryRaw).toBe('310600');
    expect(d.warnings).toEqual([]);
  });

  it('met ]d2-prefix en voorloop-FNC1', () => {
    const d = ok(']d2' + GS + fmd);
    expect(d.gtin).toBe('08712755205976');
    expect(d.lot).toBe('3801417');
  });

  it('AI\'s in andere volgorde (vaste velden eerst, variabele los)', () => {
    const raw = `17310600` + `0108712755205976` + `103801417` + GS + `21XYZ9876543210`;
    const d = ok(raw);
    expect(d.gtin).toBe('08712755205976');
    expect(d.expiry).toBe('2031-06-30');
    expect(d.lot).toBe('3801417');
    expect(d.serial).toBe('XYZ9876543210');
  });

  it('variabel veld als laatste heeft geen GS nodig', () => {
    const d = ok(`0108712755205976` + `17310600` + `103801417` + GS + `2112345ABCDE`);
    expect(d.serial).toBe('12345ABCDE');
  });

  it('tekstuele GS-weergave <GS> en {GS}', () => {
    expect(ok(`010871275520597621SN001<GS>103801417<GS>17310600`).lot).toBe('3801417');
    expect(ok(`010871275520597621SN001{GS}103801417{GS}17310600`).serial).toBe('SN001');
  });

  it('haakjesnotatie', () => {
    const d = ok('(01)08712755205976(21)SN42(10)3801417(17)310600');
    expect(d.gtin).toBe('08712755205976');
    expect(d.serial).toBe('SN42');
    expect(d.lot).toBe('3801417');
    expect(d.expiry).toBe('2031-06-30');
  });

  it('serienummer met letters, cijfers en tekens', () => {
    const d = ok(`0108712755205976` + `21Ab-7/x.9` + GS + `17280831` + `10L-23A`);
    expect(d.serial).toBe('Ab-7/x.9');
    expect(d.expiry).toBe('2028-08-31');
    expect(d.lot).toBe('L-23A');
  });

  it('leest NHRN (AI 710–714)', () => {
    const d = ok(`0104150123456782` + `71012345678` + GS + `21SN1` + GS + `10LOT1` + GS + `17270300`);
    expect(d.nhrn).toEqual({ ai: '710', value: '12345678' });
    expect(d.gtin).toBe('04150123456782');
  });

  it('negeert codes met fout GTIN-controlecijfer', () => {
    const r = parseCode(`0108712755205977` + `21SN1`, REF);
    expect(r.ok).toBe(false);
  });

  it('weigert codes zonder GTIN', () => {
    expect(parseCode(`21SN1` + GS + `10LOT`, REF).ok).toBe(false);
  });

  it('weigert onbekende AI\'s', () => {
    expect(parseCode(`0108712755205976` + `88ABC`, REF).ok).toBe(false);
  });

  it('weigert een te korte GTIN', () => {
    expect(parseCode(`01087127552059`, REF).ok).toBe(false);
  });

  it('waarschuwt bij ongeldige vervaldatum maar leest de rest', () => {
    const d = ok(`0108712755205976` + `17311399` + `21SN1`);
    expect(d.expiry).toBeUndefined();
    expect(d.warnings.length).toBe(1);
    expect(d.serial).toBe('SN1');
  });

  it('kapt een te lang serienummer af met waarschuwing', () => {
    const d = ok(`0108712755205976` + `21` + 'A'.repeat(25));
    expect(d.serial).toBe('A'.repeat(20));
    expect(d.warnings.length).toBeGreaterThan(0);
  });
});

describe('EAN-13 zonder serienummer', () => {
  it('leest een EAN-13 als GTIN-14', () => {
    const d = ok('8712755205976');
    expect(d.type).toBe('ean');
    expect(d.gtin).toBe('08712755205976');
    expect(d.serial).toBeUndefined();
    expect(boxKey(d)).toBeUndefined();
  });
  it('leest EAN-8 en UPC-A', () => {
    expect(ok('96385074').gtin).toBe('00000096385074');
    expect(ok('036000291452').gtin).toBe('00036000291452');
  });
  it('weigert EAN-13 met fout controlecijfer', () => {
    expect(parseCode('8712755205977', REF).ok).toBe(false);
  });
});

describe('Hulpfuncties', () => {
  it('normalizeRaw haalt prefixen weg', () => {
    expect(normalizeRaw(']d2' + GS + '0108712755205976' + GS)).toBe('0108712755205976');
    expect(normalizeRaw(']C10108712755205976')).toBe('0108712755205976');
  });
  it('boxKey = GTIN|SN', () => {
    expect(boxKey({ gtin: '08712755205976', serial: 'SN1' })).toBe('08712755205976|SN1');
  });
});
