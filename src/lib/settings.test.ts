import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('instellingen laden', () => {
  it('gooit vervallen instellingen weg en houdt de rest', async () => {
    const bewaard = {
      termijnWaarde: 10,
      termijnEenheid: 'dagen',
      token: 'team-token',
      drempel: 0.3,
      omdraaien: false,
      trainingsdata: true,
      workerUrl: 'https://oud.example',
      scanner: 'zxing',
      exportScheiding: ',',
      eanCooldownMs: 0,
      actiefVakId: 'vak-van-toen',
      actieveLadeId: 'lade-van-toen',
    };
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(bewaard), setItem: () => undefined });
    vi.resetModules();
    const { getInstellingen, STANDAARD } = await import('./settings');
    // een eigen THT-termijn blijft staan: die zie je bovenaan Instellingen
    expect(getInstellingen()).toEqual({ ...STANDAARD, termijnWaarde: 10, termijnEenheid: 'dagen', token: 'team-token' });
  });
});
