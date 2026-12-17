import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  meldUpdateBeschikbaar,
  onUpdate,
  resetUpdateVoorTests,
  updateBeschikbaar,
  werkBij,
  zetRegistratie,
  zoekUpdate,
  type Registratie,
} from './update';

beforeEach(() => resetUpdateVoorTests());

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

/** Nep-installatie die na `update()` van "installing" naar "installed" gaat. */
function nepInstallatie() {
  const luisteraars: (() => void)[] = [];
  const w = {
    state: 'installing',
    addEventListener: (_t: 'statechange', f: () => void) => void luisteraars.push(f),
    klaar() {
      w.state = 'installed';
      luisteraars.forEach((f) => f());
    },
  };
  return w;
}

describe('zoeken naar updates', () => {
  it('zonder service worker (bijv. ontwikkelversie): niet beschikbaar', async () => {
    expect(await zoekUpdate()).toBe('niet_beschikbaar');
  });

  it('geen nieuwe versie: actueel', async () => {
    const reg: Registratie = { update: vi.fn(async () => undefined), installing: null, waiting: null };
    zetRegistratie(reg);
    expect(await zoekUpdate()).toBe('actueel');
    expect(reg.update).toHaveBeenCalledOnce();
  });

  it('nieuwe versie die nog downloadt: wacht tot hij klaar is', async () => {
    const w = nepInstallatie();
    const reg: Registratie = { update: async () => undefined, installing: w, waiting: null };
    zetRegistratie(reg);
    const uitslag = zoekUpdate();
    reg.waiting = {};
    w.klaar();
    expect(await uitslag).toBe('nieuw');
  });

  it('al gemeld: meteen nieuw, zonder opnieuw te zoeken', async () => {
    const reg: Registratie = { update: vi.fn(async () => undefined), installing: null, waiting: null };
    zetRegistratie(reg);
    meldUpdateBeschikbaar(async () => undefined);
    expect(await zoekUpdate()).toBe('nieuw');
    expect(reg.update).not.toHaveBeenCalled();
  });

  it('geen verbinding: fout', async () => {
    zetRegistratie({ update: async () => Promise.reject(new TypeError('offline')), installing: null, waiting: null });
    expect(await zoekUpdate()).toBe('fout');
  });
});
