/** Berichten aan het Windows-programma om het scherm heen (pc/Ladescan.ahk). In een gewone browser is dat er niet. */
type Bericht = 'klaar' | 'wissen' | 'internet aan' | 'internet uit';

/** Geeft false als er geen Windows-programma omheen zit. */
export function naarHost(b: Bericht): boolean {
  const w = (globalThis as unknown as { chrome?: { webview?: { postMessage(s: string): void } } }).chrome?.webview;
  w?.postMessage(b);
  return !!w;
}
