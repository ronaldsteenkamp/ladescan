/** Hulpmiddelen voor de e2e-tests: nagebootste camera, gemockte Worker en testdata. */
import { expect, type Page, type Route } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** Het vaste adres uit de app; alle verzoeken hierheen gaan naar de nep-Worker. */
export const WORKER = 'https://ladescan.ladescan-worker.workers.dev';
export const TOKEN = 'e2e-token';

export function beeld(naam: string): string {
  const svg = readFileSync(`testbeelden/e2e/${naam}.svg`, 'utf8');
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/**
 * Vervangt getUserMedia door een canvas-stream met een vooraf gemaakt beeld; `zetCamerabeeld` wisselt het beeld.
 *
 * Foto's: in Chromium haalt de app ze uit de video (zoals op een iPhone). In headless WebKit bleef de video van
 * het scanscherm soms seconden op een oud frame staan, waardoor de app het vorige beeld fotografeerde; daar krijgt
 * de app een nep-ImageCapture (zoals Chrome op Android heeft) die precies het ingestelde beeld als foto geeft.
 */
export async function nepCamera(page: Page, start: string): Promise<void> {
  const fotoUitBeeld = page.context().browser()?.browserType().name() === 'webkit';
  await page.addInitScript(
    ({ url, fotoUitBeeld }: { url: string; fotoUitBeeld: boolean }) => {
      const w = window as unknown as {
        __img: HTMLImageElement;
        __zetCamerabeeld: (u: string) => Promise<void>;
        __fotoUitBeeld?: boolean;
      };
      w.__img = new Image();
      w.__img.src = url;
      w.__zetCamerabeeld = async (u: string) => {
        const img = new Image();
        img.src = u;
        await img.decode();
        w.__img = img;
      };
      const bronVan = new WeakMap<object, HTMLCanvasElement>();
      if (fotoUitBeeld) {
        // De video van een canvas-stream blijft in headless WebKit soms op een oud beeld staan terwijl zijn tijd doorloopt
        // (gemeten met cameraStand). Wat de app uit de video tekent, komt daar daarom rechtstreeks van de nepcamera.
        const teken = CanvasRenderingContext2D.prototype.drawImage as (...a: unknown[]) => void;
        CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
          const bron = a[0] instanceof HTMLVideoElement && a[0].srcObject ? bronVan.get(a[0].srcObject) : undefined;
          return teken.apply(this, bron ? [bron, ...a.slice(1)] : a);
        } as never;
      }
      const nepGetUserMedia = async () => {
        (window as unknown as { __gumAangeroepen: number }).__gumAangeroepen =
          ((window as unknown as { __gumAangeroepen?: number }).__gumAangeroepen ?? 0) + 1;
        await w.__img.decode().catch(() => {});
        const c = document.createElement('canvas');
        c.width = 1280;
        c.height = 960;
        // In de pagina zetten (headless WebKit levert anders geen frames uit captureStream) en bovenop houden:
        // onder een scherm of dialoog van de app bleven de frames in WebKit vaker uit.
        c.style.cssText = 'position:fixed;right:0;bottom:0;width:4px;height:3px;opacity:0.01;pointer-events:none;z-index:2147483647';
        c.setAttribute('aria-hidden', 'true');
        document.documentElement.appendChild(c);
        const ctx = c.getContext('2d')!;
        // setInterval i.p.v. requestAnimationFrame: dat kan in headless WebKit stilvallen
        // met `filmNaar` kijkt de camera naar een deel van een hoog beeld en schuift hij daar langzaam langs
        const teken = () => {
          const k = (window as unknown as { __kijk?: { y: number; naar: number } }).__kijk;
          if (!k) return void ctx.drawImage(w.__img, 0, 0, 1280, 960);
          k.y += Math.max(-26, Math.min(26, k.naar - k.y));
          ctx.drawImage(w.__img, 0, k.y, 1280, 960, 0, 0, 1280, 960);
        };
        teken();
        setInterval(teken, 66);
        const stream = c.captureStream(15);
        (window as unknown as { __nepStream: MediaStream }).__nepStream = stream;
        bronVan.set(stream, c);
        return stream;
      };
      const nepApparaten = async () => [
        { kind: 'videoinput', deviceId: 'nep', label: 'Nepcamera', groupId: '', toJSON() {} } as MediaDeviceInfo,
      ];
      // Zowel op het prototype als op het object zelf: WebKit nam alleen een toewijzing aan het object niet over
      const proto = (window as unknown as { MediaDevices?: { prototype: MediaDevices } }).MediaDevices?.prototype;
      for (const doel of [proto, navigator.mediaDevices].filter(Boolean) as MediaDevices[]) {
        Object.defineProperty(doel, 'getUserMedia', { value: nepGetUserMedia, configurable: true, writable: true });
        Object.defineProperty(doel, 'enumerateDevices', { value: nepApparaten, configurable: true, writable: true });
      }
      if (!navigator.mediaDevices) {
        // headless WebKit kan mediaDevices helemaal missen; dan zelf aanbieden (op het object, anders op het prototype)
        const nep = { getUserMedia: nepGetUserMedia, enumerateDevices: nepApparaten };
        try {
          Object.defineProperty(navigator, 'mediaDevices', { value: nep, configurable: true });
        } catch {
          Object.defineProperty(Object.getPrototypeOf(navigator) as object, 'mediaDevices', { get: () => nep, configurable: true });
        }
      }
      // diagnose: mislukte play()-aanroepen onthouden
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        return play.call(this).catch((e: unknown) => {
          (window as unknown as { __playFout?: string }).__playFout = String(e);
          throw e;
        });
      };
      const venster = window as unknown as { ImageCapture?: unknown };
      if (fotoUitBeeld) {
        w.__fotoUitBeeld = true;
        venster.ImageCapture = class {
          takePhoto(): Promise<Blob> {
            const c = document.createElement('canvas');
            c.width = 1280;
            c.height = 960;
            const k = (window as unknown as { __kijk?: { y: number } }).__kijk;
            if (k) c.getContext('2d')!.drawImage(w.__img, 0, k.y, 1280, 960, 0, 0, 1280, 960);
            else c.getContext('2d')!.drawImage(w.__img, 0, 0, 1280, 960);
            return new Promise((ok, fout) => c.toBlob((b) => (b ? ok(b) : fout(new Error('geen foto'))), 'image/png'));
          }
        };
      } else {
        // foto's uit de video halen (de route van iOS Safari, dat geen ImageCapture heeft)
        delete venster.ImageCapture;
      }
    },
    { url: start, fotoUitBeeld },
  );
}

/**
 * Wisselt het camerabeeld en wacht tot de video in de app het nieuwe beeld echt laat zien
 * (in WebKit loopt de video soms ruim een halve seconde achter op de nepcamera).
 * Het videobeeld wijkt door de videocodering altijd wat af (bij fijne codes tot ~10 grijswaarden),
 * dus niet met een vaste drempel vergelijken: het beeld moet duidelijk dichter bij het nieuwe dan bij
 * het oude beeld liggen, twee keer achter elkaar. Lukt dat niet binnen 10 s, dan faalt de test hier.
 * `voor: 'foto'`: het beeld is alleen voor de volgende foto; met een nep-ImageCapture (WebKit) hoeft de video
 * dan niet bij te zijn.
 */
export async function zetCamerabeeld(page: Page, naam: string, voor: 'live' | 'foto' = 'live'): Promise<void> {
  await page.evaluate(
    async ({ u, voor }) => {
      const w = window as unknown as {
        __zetCamerabeeld: (u: string) => Promise<void>;
        __img: HTMLImageElement;
        __fotoUitBeeld?: boolean;
      };
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 12;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      // klein grijswaardenbeeld: fijne details (en codeerruis) vallen weg, de opbouw van het beeld blijft
      const pixels = (bron: CanvasImageSource) => {
        ctx.clearRect(0, 0, 16, 12);
        ctx.drawImage(bron, 0, 0, 16, 12);
        const d = ctx.getImageData(0, 0, 16, 12).data;
        const g: number[] = [];
        for (let k = 0; k < d.length; k += 4) g.push((d[k] + d[k + 1] + d[k + 2]) / 3);
        return g;
      };
      const verschil = (a: number[], b: number[]) => a.reduce((som, v, k) => som + Math.abs(v - b[k]), 0) / a.length;
      const oud = pixels(w.__img);
      await w.__zetCamerabeeld(u);
      if (voor === 'foto' && w.__fotoUitBeeld) return;
      const nieuw = pixels(w.__img);
      if (verschil(oud, nieuw) < 1) return; // hetzelfde beeld
      let goed = 0;
      let laatst = '';
      const tot = Date.now() + 10_000;
      while (Date.now() < tot) {
        const video = document.querySelector('video');
        if (video && video.readyState >= 2) {
          const nu = pixels(video);
          const dNieuw = verschil(nu, nieuw);
          const dOud = verschil(nu, oud);
          laatst = `nieuw ${dNieuw.toFixed(1)}, oud ${dOud.toFixed(1)}`;
          goed = dNieuw < dOud / 2 ? goed + 1 : 0;
          if (goed >= 2) return;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error(`De video toont het nieuwe camerabeeld niet (${laatst || 'geen videobeeld'})`);
    },
    { u: beeld(naam), voor },
  );
}

/** Camera boven een hoog beeld (kolom.svg) laten schuiven, van waar hij was naar `naar` (pixels); wacht tot hij er is. */
export async function filmNaar(page: Page, naar: number): Promise<void> {
  await page.evaluate((naar) => {
    const w = window as unknown as { __kijk?: { y: number; naar: number } };
    w.__kijk = { y: w.__kijk?.y ?? 0, naar };
  }, naar);
  await page.waitForFunction((naar) => (window as unknown as { __kijk: { y: number } }).__kijk.y === naar, naar, { timeout: 60_000 });
}

/**
 * Gemockte Worker: nummer 1 op een vakfoto heeft een elastiekje (aangebroken), de rest is vol;
 * een stripfoto heeft 7 gevulde kuipjes; op de ladevoorkant staat "A – C".
 * Met `opdruk`: bij nummers met een onbekende GTIN ("lezen") staat dit op de doos.
 */
export async function nepWorker(
  page: Page,
  opdruk?: { naam: string; sterkte: string; verpakking: string; rvg: string; product_zekerheid: number },
): Promise<string[]> {
  const verzoeken: string[] = [];
  await page.route(`${WORKER}/**`, async (route: Route) => {
    const req = route.request();
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (req.url().endsWith('/status')) return route.fulfill({ json: { ok: true, model: 'nepmodel', sleutel: true }, headers: cors });
    // geen gedeeld assortiment in de nep-Worker
    if (req.url().includes('/assortiment'))
      return route.fulfill({ status: 501, json: { ok: false, fout: 'Geen opslag', code: 'geen_opslag' }, headers: cors });
    const vraag = req.postDataJSON() as { taak: string; context?: { nummers?: { nr: number; lezen?: boolean }[] } };
    verzoeken.push(vraag.taak);
    // diagnose in CI: welke taak, en hoeveel genummerde codes de app op de foto vond
    console.log(`nep-Worker: ${vraag.taak}, ${vraag.context?.nummers?.length ?? '-'} nummers`);
    let antwoord: unknown;
    if (vraag.taak === 'vak') {
      antwoord = {
        doosjes_met_nummer: (vraag.context?.nummers ?? []).map((n) => ({
          nr: n.nr,
          elastiek: n.nr === 1,
          zekerheid: 0.95,
          ...(n.lezen && opdruk ? opdruk : {}),
        })),
        doosjes_zonder_code: [],
        lade_label: '',
        andere_ladelabels: [],
        opmerking: '',
      };
    } else if (vraag.taak === 'strips') {
      antwoord = { strips: [{ totaal_kuipjes: 10, gevuld: 7 }], los: 0, totaal_gevuld: 7, zekerheid: 0.95, opmerking: '' };
    } else if (vraag.taak === 'label') {
      // foto van de ladevoorkant: letters "A – C"
      antwoord = { lade: 'A – C', vak: '', product: '', tekst: 'A – C', zekerheid: 0.9 };
    } else {
      antwoord = { lade: '', vak: '', product: '', tekst: '', zekerheid: 0.5 };
    }
    return route.fulfill({ json: { ok: true, taak: vraag.taak, antwoord, model: 'nepmodel', pogingen: 1 }, headers: cors });
  });
  return verzoeken;
}

/**
 * Wacht tot alle eindige animaties en overgangen klaar zijn (bijv. een sheet die infadet), zodat axe
 * geen halfdoorzichtige tekst meet. Een vaste wachttijd was in WebKit op CI soms te kort. Wacht ook tot een
 * lade stilstaat: anders keert een tik op een knop in de lade hem om.
 */
export async function animatiesKlaar(page: Page): Promise<void> {
  // Een aangetikte lade staat een paar frames klaar (lade-wacht) voordat zijn animaties beginnen. Wie dan al verder gaat,
  // tikt tijdens het uitschuiven, en dat keert de lade om.
  await page.waitForFunction(() => !document.querySelector('.lade-laag.lade-beweegt'));
  await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const tot = performance.now() + 10_000;
    while (performance.now() < tot) {
      const lopend = document
        .getAnimations()
        .filter((a) => a.playState !== 'finished' && a.effect?.getComputedTiming().iterations !== Infinity);
      // een lade die nog klaarstaat of beweegt (tussen de tik en de eerste animatie zit een routewissel), of
      // stilstaat op zijn laatste keyframe tot de getallen er staan: een tik nu keert hem om
      const lade = document.querySelector('.lade-beweegt');
      if (!lopend.length && !lade) break;
      if (lopend.length) await Promise.all(lopend.map((a) => a.finished.catch(() => undefined)));
      else await frame();
    }
    // nog twee frames, zodat de eindstand ook getekend is
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

/** Verzonnen productbestand (zelfde producten als src/test/fixtures.ts). */
export function productCsv(): Buffer {
  const gtin14 = (b: string) => {
    const d = b.split('').map(Number);
    const som = d.reduce((s, x, i) => s + x * (i % 2 === 0 ? 3 : 1), 0);
    return b + ((10 - (som % 10)) % 10);
  };
  const regels = [
    'GTIN;Artikelomschrijving;ZI-nummer;RVG-nummer;HPK;Verpakkingsgrootte;Eenheid',
    `${gtin14('0871000000001')};Testamol 500 mg 30 tabletten;90000011;99001;9100001;30;ST`,
    `${gtin14('0871000000002')};Fictivastatine 20 mg 30 tabletten;90000028;99002;9100002;30;ST`,
    `${gtin14('0871000000004')};Proefsiroop 100 ml;90000042;99004;9100004;100;ML`,
  ];
  return Buffer.from(regels.join('\r\n'), 'utf8');
}

/**
 * Werkwijze per lade: van het huidige vak één foto (de app gaat dan naar het volgende vak), daarna "Lade klaar".
 * Wacht tot de analyse klaar is en sluit het overzicht; het actieve vak is dan weer het gefotografeerde vak.
 */
export async function fotografeerVakEnLadeKlaar(page: Page): Promise<void> {
  const naam = page.locator('.scan-vak-naam');
  await expect(naam).toHaveText(/vak \d+$/);
  const voor = await naam.textContent();
  await page.getByRole('button', { name: /^Foto vak \d+$/ }).click();
  await expect(naam).not.toHaveText(voor ?? '', { timeout: 30_000 });
  await page.getByRole('button', { name: /^Lade klaar/ }).click();
  const analyse = page.getByRole('dialog', { name: 'Lade analyseren' });
  // zonder toegangstoken vraagt de app eerst of de analyse aan moet
  const zonder = page.getByRole('button', { name: 'Zonder analyse verder' });
  await expect(analyse.or(zonder)).toBeVisible({ timeout: 30_000 });
  if (await zonder.isVisible()) await zonder.click();
  await expect(analyse).toContainText('geanalyseerd', { timeout: 60_000 });
  await analyse.getByRole('button', { name: 'Sluiten' }).click();
  await expect(naam).toHaveText(voor ?? '');
}

/** Bij een mislukte cameratest: wat toonden de camera, de video en de app? Als tekst voor in de foutmelding. */
export async function cameraStand(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const w = window as unknown as { __kijk?: { y: number; naar: number }; __img: HTMLImageElement; __gumAangeroepen?: number };
    const klein = (bron: CanvasImageSource, y?: number) => {
      const c = document.createElement('canvas');
      c.width = 32;
      c.height = 24;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      if (y === undefined) x.drawImage(bron, 0, 0, 32, 24);
      else x.drawImage(bron, 0, y, 1280, 960, 0, 0, 32, 24);
      const d = x.getImageData(0, 0, 32, 24).data;
      return Array.from({ length: 32 * 24 }, (_, i) => d[i * 4 + 1]);
    };
    const verschil = (a: number[], b: number[]) => (a.reduce((t, v, i) => t + Math.abs(v - b[i]), 0) / a.length).toFixed(1);
    const uit: string[] = [];
    for (const v of document.querySelectorAll('video')) {
      const t = v.currentTime,
        voor = klein(v);
      await new Promise((r) => setTimeout(r, 700));
      const nu = klein(v);
      const spoor = (v.srcObject as MediaStream | null)?.getVideoTracks()[0];
      uit.push(
        'video ' +
          v.videoWidth +
          'x' +
          v.videoHeight +
          ' tijd ' +
          t.toFixed(1) +
          '>' +
          v.currentTime.toFixed(1) +
          (v.paused ? ' gepauzeerd' : '') +
          ' spoor ' +
          spoor?.readyState +
          (spoor?.muted ? ' gedempt' : '') +
          ', verschil met camera ' +
          verschil(nu, klein(w.__img, w.__kijk?.y)) +
          ', met 0,7 s geleden ' +
          verschil(nu, voor),
      );
    }
    const tekst = (s: string) => [...document.querySelectorAll(s)].map((e) => e.textContent?.trim()).join(' / ');
    uit.push('kijk ' + JSON.stringify(w.__kijk) + ', camera ' + w.__gumAangeroepen + 'x gestart');
    uit.push(
      'film ' + document.querySelector('.film')?.getAttribute('data-stand') + ': ' + tekst('.film-tip') + ' | ' + tekst('.film-teller'),
    );
    uit.push('venster: ' + tekst('dialog h2, [role=dialog] h2') + ' | ' + tekst('.strips-code') + ' | ' + tekst('.cam-fout'));
    return uit.join('\n');
  });
}

/** Een lade uit de ladekast scannen met een foto per vak: het vak kies je in het scanscherm. */
export async function scanLadeMetFoto(page: Page, nummer: string): Promise<void> {
  await page.goto('#/scan');
  // zonder actief vak ligt het labelscherm over de vakknop heen; dat verschijnt net na het openen
  const zelf = page.getByRole('button', { name: 'Zelf kiezen' });
  await expect(zelf.or(page.locator('.scan-vak:not([aria-label^="Vak: geen"])')).first()).toBeVisible();
  if (await zelf.isVisible()) await zelf.click();
  else await page.locator('.scan-vak').click();
  const vak = `Lade ${nummer} – vak 1`;
  const kiezer = page.getByRole('dialog', { name: 'Vak kiezen' });
  // het venster opent pas als de vakken er zijn, dus dan staat ook de lijst er
  await expect(kiezer.getByLabel('Nieuw vak')).toBeVisible();
  const bestaand = kiezer.getByRole('button', { name: vak, exact: true });
  if (await bestaand.count()) await bestaand.click();
  else {
    await kiezer.getByLabel('Nieuw vak').fill(vak);
    await kiezer.getByRole('button', { name: 'Beginnen' }).click();
  }
  await expect(page.locator('.scan-lade-strook')).toContainText(`Lade ${nummer}`);
}

/** Terug naar een eerder scherm loopt via de geschiedenis van de browser; wie meteen herlaadt, breekt dat af. */
export async function opPlek(page: Page): Promise<void> {
  await page.waitForFunction(() => !!(history.state as { weg?: string[] } | null)?.weg);
}
