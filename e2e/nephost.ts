/** Speelt in een gewone browser het Windows-programma met een nagemaakt Pharmacom, inclusief beelden. */
import type { Page } from '@playwright/test';
import { NepNieuw, NepPharmacom, type NepArtikel } from '../src/pc/runner/nep';
import { nepLetters, nepVenster, nepVensterNieuw } from '../src/pc/runner/nepbeeld';
import { BAND } from '../src/pc/runner/machine';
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
  // net als het Windows-programma: alleen de stroken die anders zijn dan in het vorige beeld
  let laatste: { nr: number; b: Beeld } | undefined;
  let teller = 0;
  const stroken = (b: Beeld, rest: string, kleur: boolean) => {
    const v = laatste && Number(rest.split(' ')[0]) === laatste.nr ? laatste.b : undefined;
    const rij = (x: Beeld, n: number) => Buffer.from(x.px.subarray(n * BAND * x.breed, (n + 1) * BAND * x.breed));
    const banden = Array.from({ length: Math.ceil(b.hoog / BAND) }, (_, n) => n).filter((n) => !v || !rij(v, n).equals(rij(b, n)));
    if (banden.length) laatste = { nr: ++teller, b };
    const px = new Uint8Array(Buffer.concat(banden.map((n) => rij(b, n))));
    const deel = { breed: b.breed, hoog: b.hoog, px };
    return `${kleur ? inKleur(deel) : beeld(deel)},"nr":${teller},"banden":[${banden.join()}]`;
  };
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
    if (wat === 'beeld') extra = stroken(nepVenster(await nep.scherm()), rest, false);
    if (wat === 'beeldkleur') extra = stroken(nepVenster(await nep.scherm()), rest, true);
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
