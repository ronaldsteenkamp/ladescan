/**
 * Updates van de app (service worker).
 *
 * Een nieuwe versie wordt op de achtergrond gedownload maar pas actief als de gebruiker op
 * "Bijwerken" tikt. Zo herlaadt de app nooit midden in een scan.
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

/** Registreert de service worker (alleen in de gebouwde app). */
export async function startUpdates(): Promise<void> {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  const { registerSW } = await import('virtual:pwa-register');
  const werk = registerSW({
    onNeedRefresh: () => meldUpdateBeschikbaar(() => werk(true)),
    onRegisteredSW: (_url, reg) => {
      // elk uur even kijken of er een nieuwe versie is
      if (reg) setInterval(() => void reg.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });
}
