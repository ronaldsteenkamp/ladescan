/** Speelt in een gewone browser het Windows-programma met een nagemaakt Pharmacom, inclusief beelden. */
import type { Page } from '@playwright/test';
import { NepNieuw, NepPharmacom, type NepArtikel } from '../src/pc/runner/nep';
import { nepLetters, nepVenster, nepVensterNieuw } from '../src/pc/runner/nepbeeld';
import type { Beeld } from '../src/pc/runner/schermlezer';

/** profiel: inhoud van een eigen pharmacom.json op de pc */
type NepHost = NepPharmacom & {
  fout?: string;
  profiel?: string;
  overzicht?: Buffer;
  code?: string;
  nieuw: NepNieuw;
  nieuwFout?: string;
  programma?: Record<string, object>;
  gevraagd: string[];
};

export async function zetNepHost(pc: Page, artikelen: NepArtikel[]): Promise<NepHost> {
  const nep: NepHost = Object.assign(new NepPharmacom(artikelen), { nieuw: new NepNieuw(), gevraagd: [] as string[] });
  const beeld = (b: Beeld) => `,"breed":${b.breed},"hoog":${b.hoog},"stap":${b.breed},"px":"${Buffer.from(b.px).toString('base64')}"`;
  // zoals het Windows-programma het in kleur stuurt: 4 bytes per beeldpunt
  const inKleur = (b: Beeld) =>
    `,"breed":${b.breed},"hoog":${b.hoog},"stap":${b.breed * 4},"kleur":true,"px":"${Buffer.from(Uint8Array.from({ length: b.px.length * 4 }, (_, i) => b.px[i >> 2])).toString('base64')}"`;
  await pc.exposeFunction('nepHost', async (s: string) => {
    if (s === 'overzicht kiezen') return nep.overzicht ? `{"overzicht":"${nep.overzicht.toString('base64')}","naam":"LOG123"}` : '';
    if (s.startsWith('programma ')) {
      nep.gevraagd.push(s.slice(10));
      const a = nep.programma?.[s.slice(10)];
      return a ? JSON.stringify({ programma: a }) : '';
    }
    const [, nr, wat, rest = ''] = /^runner (\d+) (\w+) ?(.*)$/.exec(s) ?? [];
    if (!nr) return '';
    if (nep.fout && wat === 'begin') return `{"runner":${nr},"ok":false,"fout":"${nep.fout}"}`;
    let extra = '';
    if (wat === 'profiel') extra = `,"profiel":"${Buffer.from(nep.profiel ?? '').toString('base64')}"`;
    if (wat === 'beeld') extra = beeld(nepVenster(await nep.scherm()));
    if (wat === 'beeldkleur') extra = inKleur(nepVenster(await nep.scherm()));
    if (wat === 'letterskleur') extra = inKleur(nepLetters());
    if (wat === 'letters') extra = beeld(nepLetters());
    if (wat === 'codebewaar') nep.code = rest;
    if (wat === 'codewis') nep.code = undefined;
    if (wat === 'codestaat') extra = `,"code":${!!nep.code}`;
    if (wat === 'begin') {
      if (nep.dicht && !nep.code) return `{"runner":${nr},"ok":false,"fout":"geen_venster"}`;
      extra = `,"gestart":${await nep.begin()}`;
    }
    if (wat === 'inlog') await nep.inlog();
    if (wat === 'sluit') await nep.sluit();
    if (wat === 'toets') await nep.toets(rest);
    if (wat === 'overzichtbegin') await nep.nieuw.begin();
    if (wat === 'nieuwopen') {
      if (nep.nieuwFout) return `{"runner":${nr},"ok":false,"fout":"${nep.nieuwFout}"}`;
      await nep.nieuw.open();
    }
    if (wat === 'nieuwbeeld') extra = beeld(nepVensterNieuw(await nep.nieuw.scherm()));
    if (wat === 'nieuwletters') extra = beeld(nepLetters([13, 30]));
    if (wat === 'nieuwtoets') await nep.nieuw.toets(rest);
    if (wat === 'nieuwdicht') await nep.nieuw.dicht();
    if (wat === 'overzichtklaar') {
      const b = await nep.nieuw.bestand();
      if (b) extra = `,"naam":"${b.naam}","inhoud":"${Buffer.from(b.inhoud).toString('base64')}"`;
    }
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
