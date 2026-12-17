import { describe, expect, it } from 'vitest';
import { excelDatum, isZip, leesXlsx } from './xlsx';
import { maakXlsx } from '../test/fixtures';

describe('xlsx lezen', () => {
  it('leest tekst (gedeeld), getallen, lege cellen en rijnummers zoals Excel ze schrijft', async () => {
    const bytes = await maakXlsx([['Naam', 'Aantal'], [], ['Café & co <test>', 12.5, null, 'D'], ['regel\nmet einde']]);
    expect(isZip(bytes)).toBe(true);
    const rijen = await leesXlsx(new Blob([bytes]));
    expect(rijen).toEqual([['Naam', 'Aantal'], [], ['Café & co <test>', '12.5', '', 'D'], ['regel\nmet einde']]);
  });

  it('weigert een bestand dat geen xlsx is', async () => {
    expect(isZip(new TextEncoder().encode('Artikelnummer;Naam'))).toBe(false);
    await expect(leesXlsx(new Blob(['Artikelnummer;Naam']))).rejects.toThrow(/geen Excel-bestand/);
    await expect(leesXlsx(new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0])]))).rejects.toThrow(/geen geldig Excel-bestand/);
  });

  it('zet een Excel-datum om naar dag en tijd', () => {
    expect(excelDatum('46373.5921028009')).toBe('17-12-2026 14:12');
    expect(excelDatum(45658)).toBe('01-01-2025 00:00');
    expect(excelDatum('')).toBeUndefined();
    expect(excelDatum('geen datum')).toBeUndefined();
  });
});
