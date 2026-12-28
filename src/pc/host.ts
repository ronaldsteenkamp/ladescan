/** Berichten aan en van het Windows-programma om het scherm heen (pc/Ladescan.ahk). In een gewone browser is dat er niet. */
type Bericht =
  'klaar' | 'wissen' | 'internet aan' | 'internet uit' | 'overzicht kiezen' | `programma ${'staat' | 'zoek' | 'bijwerken' | 'installeer'}`;
interface WebView {
  postMessage(s: string): void;
  addEventListener(t: 'message', f: (e: { data: unknown }) => void): void;
  removeEventListener(t: 'message', f: (e: { data: unknown }) => void): void;
}
const webview = () => (globalThis as unknown as { chrome?: { webview?: WebView } }).chrome?.webview;

export const heeftHost = () => !!webview();
/** Geeft false als er geen Windows-programma omheen zit. */
export function naarHost(b: Bericht): boolean {
  webview()?.postMessage(b);
  return heeftHost();
}
/** Opdracht aan de autorunner (zie pc/Runner.ahk), of de uitslag van de proef daarmee. */
export const vraagHost = (s: `runner ${string}` | `uitslag ${string}`) => webview()?.postMessage(s);
export function vanHost(f: (tekst: string) => void): () => void {
  const w = webview();
  const g = (e: { data: unknown }) => {
    if (typeof e.data === 'string') f(e.data);
  };
  w?.addEventListener('message', g);
  return () => w?.removeEventListener('message', g);
}
