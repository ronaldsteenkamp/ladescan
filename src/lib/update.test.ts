import { describe, expect, it, vi } from 'vitest';
import { meldUpdateBeschikbaar, onUpdate, updateBeschikbaar, werkBij } from './update';

describe('update-melding', () => {
  it('meldt een nieuwe versie pas en werkt pas bij na "Bijwerken"', async () => {
    const gezien: boolean[] = [];
    const stop = onUpdate((b) => gezien.push(b));
    expect(updateBeschikbaar()).toBe(false);
    const bijwerken = vi.fn(async () => undefined);
    meldUpdateBeschikbaar(bijwerken);
    expect(updateBeschikbaar()).toBe(true);
    expect(gezien).toEqual([false, true]);
    expect(bijwerken).not.toHaveBeenCalled();
    await werkBij();
    expect(bijwerken).toHaveBeenCalledOnce();
    stop();
  });
});
