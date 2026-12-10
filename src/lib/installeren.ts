/** "App installeren": Android/Chrome via beforeinstallprompt, iPhone via uitleg (Deel → Zet op beginscherm). */
import { useEffect, useState } from 'preact/hooks';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let uitgesteld: InstallPrompt | undefined;
const luisteraars = new Set<() => void>();
const meld = () => luisteraars.forEach((f) => f());

export function startInstalleren(): void {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    uitgesteld = e as InstallPrompt;
    meld();
  });
  addEventListener('appinstalled', () => {
    uitgesteld = undefined;
    meld();
  });
}

export function isGeinstalleerd(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function useInstalleren() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    luisteraars.add(f);
    return () => void luisteraars.delete(f);
  }, []);
  return {
    geinstalleerd: isGeinstalleerd(),
    kan: !!uitgesteld,
    ios: isIos(),
    async installeer(): Promise<boolean> {
      if (!uitgesteld) return false;
      await uitgesteld.prompt();
      const { outcome } = await uitgesteld.userChoice;
      uitgesteld = undefined;
      meld();
      return outcome === 'accepted';
    },
  };
}
