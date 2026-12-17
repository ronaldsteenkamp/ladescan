/**
 * Updates van de app (service worker).
 *
 * Een nieuwe versie wordt op de achtergrond gedownload maar pas actief als de gebruiker op
 * "Bijwerken" tikt. Zo herlaadt de app nooit midden in een scan.
 * De app kijkt bij het starten, elk uur en bij terugkeer naar de app; onder Diagnose kan het ook met de hand.
 */
type Luisteraar = (beschikbaar: boolean) => void;

let beschikbaar = false;
let bijwerkenFn: (() => Promise<void>) | null = null;
const luisteraars = new Set<Luisteraar>();

export function meldUpdateBeschikbaar(bijwerken: () => Promise<void>): void {
  bijwerkenFn = bijwerken;
  beschikbaar = true;
  luisteraars.forEach((f) => f(true));
}

export function updateBeschikbaar(): boolean {
  return beschikbaar;
}

export function onUpdate(f: Luisteraar): () => void {
  luisteraars.add(f);
  f(beschikbaar);
  return () => luisteraars.delete(f);
}

/** Activeert de nieuwe versie; de pagina herlaadt daarna. */
export async function werkBij(): Promise<void> {
  if (bijwerkenFn) await bijwerkenFn();
}

/** Het deel van de service-worker-registratie dat de updatecontrole nodig heeft. */
export interface Registratie {
  update(): Promise<unknown>;
  installing: { state: string; addEventListener(t: 'statechange', f: () => void): void } | null;
  waiting: unknown;
}

let registratie: Registratie | undefined;

/** Alleen voor tests: terug naar de begintoestand. */
export function resetUpdateVoorTests(): void {
  beschikbaar = false;
  bijwerkenFn = null;
  registratie = undefined;
}

/** Alleen voor tests en voor startUpdates: de registratie om op updates te controleren. */
export function zetRegistratie(r: Registratie | undefined): void {
  registratie = r;
}

export type ZoekUitslag = 'nieuw' | 'actueel' | 'niet_beschikbaar' | 'fout';

/** Wacht tot een nieuwe versie die nu downloadt klaar is (of mislukt), maximaal `max` ms. */
function wachtOpInstallatie(w: NonNullable<Registratie['installing']>, max: number): Promise<void> {
  return new Promise((klaar) => {
    const t = setTimeout(klaar, max);
    const kijk = () => {
      if (w.state !== 'installing') {
        clearTimeout(t);
        klaar();
      }
    };
    w.addEventListener('statechange', kijk);
    kijk();
  });
}

/** Kijkt nu of er een nieuwe versie is (knop "Zoeken naar updates"). */
export async function zoekUpdate(max = 30_000): Promise<ZoekUitslag> {
  if (beschikbaar) return 'nieuw';
  if (!registratie) return 'niet_beschikbaar';
  try {
    await registratie.update();
  } catch {
    return 'fout';
  }
  if (registratie.installing) await wachtOpInstallatie(registratie.installing, max);
  // onNeedRefresh komt kort na het installeren; de wachtende versie telt ook
  return beschikbaar || registratie.waiting ? 'nieuw' : 'actueel';
}

/** Registreert de service worker (alleen in de gebouwde app). */
export async function startUpdates(): Promise<void> {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  const { registerSW } = await import('virtual:pwa-register');
  const werk = registerSW({
    onNeedRefresh: () => meldUpdateBeschikbaar(() => werk(true)),
    onRegisteredSW: (_url, reg) => {
      if (!reg) return;
      zetRegistratie(reg);
      const kijk = () => void reg.update().catch(() => undefined);
      // elk uur, en elke keer dat de app weer op het scherm komt (een geïnstalleerde app wordt zelden opnieuw geladen)
      setInterval(kijk, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') kijk();
      });
    },
  });
}
