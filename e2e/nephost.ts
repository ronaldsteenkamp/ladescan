/** Speelt in een gewone browser het Windows-programma met een nagemaakt Pharmacom, inclusief beelden. */
import type { Page } from '@playwright/test';
import { NepPharmacom, type NepArtikel } from '../src/pc/runner/nep';
import { nepLetters, nepVenster } from '../src/pc/runner/nepbeeld';
import type { Beeld } from '../src/pc/runner/schermlezer';

export async function zetNepHost(pc: Page, artikelen: NepArtikel[]): Promise<NepPharmacom & { fout?: string }> {
  const nep: NepPharmacom & { fout?: string } = new NepPharmacom(artikelen);
  const beeld = (b: Beeld) => `,"breed":${b.breed},"hoog":${b.hoog},"stap":${b.breed},"px":"${Buffer.from(b.px).toString('base64')}"`;
  await pc.exposeFunction('nepHost', async (s: string) => {
    const [, nr, wat, rest = ''] = /^runner (\d+) (\w+) ?(.*)$/.exec(s) ?? [];
    if (!nr) return '';
    if (nep.fout && wat !== 'profiel') return `{"runner":${nr},"ok":false,"fout":"${nep.fout}"}`;
    let extra = '';
    if (wat === 'profiel') extra = ',"profiel":""';
    if (wat === 'beeld') extra = beeld(nepVenster(await nep.scherm()));
    if (wat === 'letters') extra = beeld(nepLetters());
    if (wat === 'toets') await nep.toets(rest);
    return `{"runner":${nr},"ok":true${extra}}`;
  });
  await pc.addInitScript(() => {
    const doel = new EventTarget();
    const w = window as unknown as { chrome?: object; nepHost(s: string): Promise<string> };
    (w.chrome ??= {} as object) as { webview?: object };
    (w.chrome as { webview?: object }).webview = {
      postMessage: (s: string) => void w.nepHost(s).then((a) => a && doel.dispatchEvent(new MessageEvent('message', { data: a }))),
      addEventListener: doel.addEventListener.bind(doel),
      removeEventListener: doel.removeEventListener.bind(doel),
    };
  });
  return nep;
}
