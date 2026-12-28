/**
 * Een kolom (halve lade) live gefilmd: de gevolgde doosjes verdelen over de vakken, en opslaan in de telling.
 * Alles gebeurt op het toestel; er gaan geen beelden naar de Worker.
 */
import { afstand, langs, VAN_BOVEN, type LiveDoos, type Richting } from '../herkenning/volger';
import { nieuweDoos, TellingAfgerondFout } from './counting';
import { legTellingVast, zetAantal } from './stripsfoto';
import { dataChanged, getDb, uid } from './db';
import { boxKey, type Gs1Data } from './gs1';
import { delenVan, metGeteld, scanVakkenVan, vindVak, type DoosProduct } from './kast';
import { vakNaam } from './lade';
import { middelSleutel, type MiddelDelen } from './middelnaam';
import type { Doos, DoosPlek, DoosStatus, Lade, LadeVak } from './types';

export type ProductVan = (d: Pick<Doos, 'gtin'>) => DoosProduct | undefined;

export interface LiveGroep {
  sleutel: string;
  /** vak in de indeling; leeg bij een product dat nog geen vak heeft */
  vak?: LadeVak;
  delen: MiddelDelen;
  dozen: LiveDoos[];
  vol: number;
  aangebroken: number;
  twijfel: number;
  /** er is van minstens één doosje de code gelezen */
  bevestigd: boolean;
  /** vroegste vervaldatum van de gescande doosjes */
  vroegste?: string;
}

export const KOLOMNAAM = ['linkerkolom', 'rechterkolom'] as const;

const alleVakken = (l: Lade) => [...l.kolommen[0].vakken, ...l.kolommen[1].vakken];

export function vakVan(lade: Lade, gtin: string | undefined, productVan: ProductVan): LadeVak | undefined {
  return gtin ? vindVak(alleVakken(lade), { gtin } as Doos, productVan({ gtin })) : undefined;
}

/** Ligt dit product volgens de indeling in de andere kolom? Dan hoort het niet bij deze opname. */
export function inAndereKolom(lade: Lade, kolom: 0 | 1, gtin: string | undefined, productVan: ProductVan): boolean {
  const v = vakVan(lade, gtin, productVan);
  return !!v && !lade.kolommen[kolom].vakken.some((x) => x.id === v.id);
}

/**
 * Telt deze code niet mee in deze opname, omdat het doosje bij de andere kolom hoort?
 * Alleen als bij het filmen is gemeten dat het vak daar ligt; een indeling op alfabet zegt niets over de echte plek.
 * Een product kan in beide kolommen liggen, terwijl de indeling er één vak voor heeft. Is de andere kolom in deze telling al
 * gescand, dan telt alleen niet mee wat daar al geteld is; een nieuw doosje wel. Zonder serienummer is dat niet te zien.
 * `inLade`: de doosjes van deze lade in de telling.
 */
export function teltInAndereKolom(lade: Lade, kolom: 0 | 1, data: Gs1Data, productVan: ProductVan, inLade: Doos[]): boolean {
  if (!inAndereKolom(lade, kolom, data.gtin, productVan)) return false;
  const daar = inLade.filter((d) => d.plek?.kolom === (kolom ? 0 : 1));
  const sleutel = boxKey(data);
  if (!vakVan(lade, data.gtin, productVan)?.gemeten) return !!sleutel && daar.some((d) => d.sleutel === sleutel);
  return !sleutel || !daar.length || daar.some((d) => d.sleutel === sleutel);
}

/**
 * Een doosje zonder leesbare code krijgt het product van het dichtstbijzijnde doosje met code: in een vak ligt één product.
 * Ligt dat te ver weg (meer dan ± 10 cm) of staat er een schotje tussen (`grenzen`: kolomhoogtes), dan blijft het onbekend.
 */
export function vulProductAan(d: LiveDoos, dozen: LiveDoos[], grenzen: number[] = []): void {
  if (d.gtin) return;
  const vak = vakNr(d.plek.y, grenzen);
  const buur = dozen
    .filter((x) => x.soort === 'code' && x.gtin && x.maat && vakNr(x.plek.y, grenzen) === vak)
    .map((x) => ({ x, a: afstand(x.plek, d.plek) / x.maat }))
    .sort((p, q) => p.a - q.a)[0];
  if (buur && buur.a <= 8) d.gtin = buur.x.gtin;
}

/** Tussen welke schotjes deze hoogte ligt: 0 boven het eerste schotje. */
export const vakNr = (y: number, grenzen: number[]): number => grenzen.filter((g) => g < y).length;

/** De tellende doosjes per vak: eerst de vakken van de kolom in volgorde, daarna producten zonder vak op hun plek in de kolom. */
export function groepeer(dozen: LiveDoos[], lade: Lade, kolom: 0 | 1, productVan: ProductVan): LiveGroep[] {
  const groepen = new Map<string, LiveGroep>();
  const leeg = (sleutel: string, delen: MiddelDelen, vak?: LadeVak): LiveGroep => ({
    sleutel,
    vak,
    delen,
    dozen: [],
    vol: 0,
    aangebroken: 0,
    twijfel: 0,
    bevestigd: false,
  });
  for (const v of [...lade.kolommen[kolom].vakken].sort((a, b) => a.volgorde - b.volgorde))
    groepen.set(v.id, leeg(v.id, { middel: v.middel, sterkte: v.sterkte, merk: v.merk }, v));

  for (const d of dozen.filter((x) => x.telt).sort((a, b) => a.plek.y - b.plek.y)) {
    const vak = vakVan(lade, d.gtin, productVan);
    const delen = delenVan({ gtin: d.gtin } as Doos, d.gtin ? productVan({ gtin: d.gtin }) : undefined);
    const sleutel = vak?.id ?? `nieuw:${middelSleutel(delen)}`;
    const g = groepen.get(sleutel) ?? leeg(sleutel, vak ? { middel: vak.middel, sterkte: vak.sterkte, merk: vak.merk } : delen, vak);
    g.dozen.push(d);
    g[d.status]++;
    if (d.soort !== 'los') g.bevestigd = true;
    const e = d.data?.expiry;
    if (e && (!g.vroegste || e < g.vroegste)) g.vroegste = e;
    groepen.set(sleutel, g);
  }
  return [...groepen.values()];
}

/** De groepen zoals ze in de lade liggen, van achter naar voren; wat niet gefilmd is achteraan. */
export function opPlek(groepen: LiveGroep[], richting: Richting): LiveGroep[] {
  const midden = (g: LiveGroep) => {
    const l = g.dozen
      .filter((d) => !d.zonderPlek)
      .map((d) => langs(d.plek, richting))
      .sort((a, b) => a - b);
    return l[Math.floor(l.length / 2)];
  };
  const met = groepen.map((g) => ({ g, m: midden(g) }));
  return [...met.filter((x) => x.m !== undefined).sort((a, b) => a.m - b.m), ...met.filter((x) => x.m === undefined)].map((x) => x.g);
}

export interface TelGroep {
  sleutel: string;
  delen: MiddelDelen;
  dozen: Doos[];
}

/** De aangebroken doosjes van een opgeslagen kolom per product, op hun plek in de kolom (stap 3 van de volledige telling). */
export function telGroepen(dozen: Doos[], kolom: 0 | 1, productVan: (d: Doos) => DoosProduct | undefined): TelGroep[] {
  const groepen = new Map<string, TelGroep>();
  const open = dozen.filter((d) => d.status === 'aangebroken' && d.plek?.kolom === kolom);
  for (const d of open.sort((a, b) => (a.plek!.y ?? 0) - (b.plek!.y ?? 0))) {
    const delen = delenVan(d, productVan(d));
    const sleutel = middelSleutel(delen);
    const g = groepen.get(sleutel) ?? { sleutel, delen, dozen: [] };
    g.dozen.push(d);
    groepen.set(sleutel, g);
  }
  return [...groepen.values()];
}

/** Moet er van dit aangebroken doosje nog een aantal komen? */
export const nogTellen = (d: Doos): boolean => d.telStatus === 'wachtrij' || d.telStatus === 'twijfel';

export type TelScan =
  /** dit is het doosje dat nu geteld wordt */
  | { soort: 'zelfde' }
  /** een ander aangebroken doosje uit deze kolom */
  | { soort: 'ander'; doosId: string }
  /** een doosje waarvan de code bij het filmen niet leesbaar was, heeft die nu */
  | { soort: 'gekoppeld'; doosId: string }
  /** staat al ergens anders in de telling (vol, of in een andere lade) */
  | { soort: 'elders' }
  | { soort: 'vreemd' };

/**
 * Code van een opgepakt aangebroken doosje. Hoort hij bij een doosje dat zonder code was geteld, dan krijgt dat doosje de code,
 * met lot en vervaldatum; er komt nooit een doosje bij. `ids`: de aangebroken doosjes van deze kolom.
 */
export async function scanBijTellen(data: Gs1Data, doosId: string, ids: string[]): Promise<TelScan> {
  const db = await getDb();
  const tx = db.transaction(['tellingen', 'dozen'], 'readwrite');
  const store = tx.objectStore('dozen');
  const uit = await (async (): Promise<TelScan> => {
    const huidig = await store.get(doosId);
    if (!huidig) return { soort: 'vreemd' };
    const sleutel = boxKey(data);
    // zonder serienummer is een doosje niet uniek: dan zegt de code alleen welk product het is
    if (!sleutel) return { soort: huidig.gtin === data.gtin ? 'zelfde' : 'vreemd' };
    const bekend = await store.index('sleutel').get([huidig.tellingId, sleutel]);
    if (bekend)
      return bekend.id === doosId
        ? { soort: 'zelfde' }
        : ids.includes(bekend.id)
          ? { soort: 'ander', doosId: bekend.id }
          : { soort: 'elders' };
    const open = [huidig];
    for (const id of ids) {
      const d = id === doosId ? undefined : await store.get(id);
      if (d) open.push(d);
    }
    const los = open.filter((d) => !d.sleutel);
    // liefst hetzelfde product; anders was het product van dit doosje alleen afgeleid van zijn buur en telt de code
    const doel = los.find((d) => d.gtin === data.gtin) ?? los.find((d) => d.id === doosId);
    if (!doel) return { soort: 'vreemd' };
    if ((await tx.objectStore('tellingen').get(doel.tellingId))?.afgerond) throw new TellingAfgerondFout();
    const { live: _live, herkendAanOpdruk: _opdruk, ...rest } = doel;
    const n: Doos = { ...rest, soort: 'gs1', gtin: data.gtin, serial: data.serial, sleutel, raw: data.raw };
    if (data.lot) n.lot = data.lot;
    if (data.expiry) n.expiry = data.expiry;
    await store.put(n);
    return { soort: 'gekoppeld', doosId: doel.id };
  })();
  await tx.done;
  if (uit.soort === 'gekoppeld') dataChanged();
  return uit;
}

/** "2027-03-31" → "03-2027" */
export function maandJaar(iso: string): string {
  const [j, m] = iso.split('-');
  return `${m}-${j}`;
}

export interface BewaarUitkomst {
  nieuw: number;
  bijgewerkt: number;
  /** doosjes die eerder in een andere lade waren geteld en nu hier liggen */
  verplaatst: number;
  /** opgeslagen doosje per gefilmd doosje (id → id) */
  doosVan: Map<string, string>;
}

const telStatus = (status: DoosStatus, d?: Doos): Doos['telStatus'] =>
  status === 'aangebroken' ? (d && d.telStatus !== 'niet_nodig' ? d.telStatus : 'wachtrij') : 'niet_nodig';

/**
 * Kolom opslaan in de telling, in één transactie. Opnieuw filmen telt niet dubbel:
 * - doosjes met een serienummer zijn uniek;
 * - doosjes zonder code vullen per product aan tot het aantal dat nu gezien is; wat er al stond (ook van een vakfoto) telt mee.
 */
export async function bewaarKolom(
  lade: Lade,
  kolom: 0 | 1,
  tellingId: string,
  live: LiveDoos[],
  nu: number = Date.now(),
  /** gefilmde schotjes (kolomhoogtes): het vak tussen de schotjes wordt de plek van het doosje */
  grenzen: number[] = [],
  richting: Richting = VAN_BOVEN,
): Promise<BewaarUitkomst> {
  const uit: Omit<BewaarUitkomst, 'doosVan'> = { nieuw: 0, bijgewerkt: 0, verplaatst: 0 };
  const doosVan = new Map<string, string>();
  const merk = `${lade.id}:${kolom}`;
  const dozen = live
    .filter((d) => d.telt)
    .sort((a, b) => Number(!!a.zonderPlek) - Number(!!b.zonderPlek) || langs(a.plek, richting) - langs(b.plek, richting));
  const db = await getDb();
  const tx = db.transaction(['tellingen', 'vakken', 'dozen', 'laden'], 'readwrite');
  if ((await tx.objectStore('tellingen').get(tellingId))?.afgerond) {
    tx.abort();
    await tx.done.catch(() => {});
    throw new TellingAfgerondFout();
  }
  const store = tx.objectStore('dozen');

  const inTelling = await tx.objectStore('vakken').index('telling').getAll(tellingId);
  const scanVakken = scanVakkenVan(inTelling, lade.nummer).sort((a, b) => a.volgorde - b.volgorde);
  if (!scanVakken.length) {
    const v = { id: uid(), tellingId, naam: vakNaam(lade.nummer, 1), volgorde: inTelling.length, gemaakt: nu };
    await tx.objectStore('vakken').put(v);
    scanVakken.push(v);
  }
  const vakId = scanVakken[0].id;
  const inLade = new Set(scanVakken.map((v) => v.id));

  // plek in de kolom: daarmee volgt de vakindeling de echte volgorde in de lade. Zonder schotjes is elk product een vak.
  const volgorde: string[] = [];
  const hoogtes = dozen.filter((d) => !d.zonderPlek).map((d) => langs(d.plek, richting));
  const boven = Math.min(...hoogtes),
    lengte = Math.max(...hoogtes) - boven || 1;
  const plekVan = (d: LiveDoos): DoosPlek => {
    // niet gezien, alleen opgepakt: dan ligt het bij de andere doosjes van dat product
    const bron = d.zonderPlek ? dozen.find((x) => !x.zonderPlek && x.gtin && x.gtin === d.gtin) : d;
    const k = d.gtin ?? '';
    if (!volgorde.includes(k)) volgorde.push(k);
    // de schotjes worden als liggende streep gezocht; wie van opzij filmt, ziet ze staand
    const vak = grenzen.length && richting.as === 'y' && !richting.om ? vakNr(bron?.plek.y ?? Infinity, grenzen) : volgorde.indexOf(k);
    const plek: DoosPlek = { foto: 1, schotvak: kolom * 100 + vak + 1, kolom, x: kolom ? 75 : 25, y: 100, film: nu };
    return bron ? { ...plek, y: ((langs(bron.plek, richting) - boven) / lengte) * 100 } : { ...plek, onbekend: true };
  };

  const gezien = new Set<string>();
  const los: { d: LiveDoos; plek: DoosPlek }[] = [];
  for (const d of dozen) {
    const plek = plekVan(d);
    const sleutel = d.data && boxKey(d.data);
    if (!d.data || !sleutel) {
      los.push({ d, plek });
      continue;
    }
    const oud = await store.index('sleutel').get([tellingId, sleutel]);
    if (!oud) {
      const n: Doos = { ...nieuweDoos(d.data, tellingId, vakId, d.status), plek, gescand: nu, telStatus: telStatus(d.status) };
      if (d.handmatig) n.handmatig = true;
      await store.put(n);
      gezien.add(n.id);
      doosVan.set(d.id, n.id);
      uit.nieuw++;
      continue;
    }
    const hier = inLade.has(oud.vakId);
    if (!hier) uit.verplaatst++;
    // wat eerder met de hand is gekozen of zeker was, wijkt niet voor een twijfel van nu
    const houd = !d.handmatig && (oud.handmatig || (d.status === 'twijfel' && (oud.status === 'vol' || oud.status === 'aangebroken')));
    const status = houd ? oud.status : d.status;
    await store.put({
      ...oud,
      vakId: hier ? oud.vakId : vakId,
      status,
      handmatig: oud.handmatig || d.handmatig,
      telStatus: telStatus(status, oud),
      plek: plek.onbekend && oud.plek?.kolom === kolom ? oud.plek : plek,
      gescand: nu,
    });
    gezien.add(oud.id);
    doosVan.set(d.id, oud.id);
    uit.bijgewerkt++;
  }

  const bestaand = (await store.index('telling').getAll(tellingId)).filter((d) => inLade.has(d.vakId) && !gezien.has(d.id));
  const perProduct = new Map<string, typeof los>();
  for (const l of los) perProduct.set(l.d.gtin ?? '', [...(perProduct.get(l.d.gtin ?? '') ?? []), l]);
  // ook producten waarvan eerder doosjes zonder code zijn toegevoegd en die er nu niet meer zijn
  for (const d of bestaand) if (d.live === merk && !perProduct.has(d.gtin ?? '')) perProduct.set(d.gtin ?? '', []);
  for (const [gtin, nuLos] of perProduct) {
    // zonder product is alleen te vergelijken met wat deze kolom eerder zelf toevoegde
    const al = bestaand.filter((d) => (gtin ? d.gtin === gtin : !d.gtin && d.live === merk));
    const tekort = nuLos.length - al.length;
    if (tekort < 0) {
      // een al geteld aangebroken doosje (met tabletten) gooit de app nooit vanzelf weg
      const weg = al.filter((d) => d.live === merk && d.aantal === undefined).slice(0, -tekort);
      for (const d of weg) await store.delete(d.id);
      continue;
    }
    // aangebroken doosjes die er al stonden niet nog eens toevoegen
    let alOpen = al.filter((d) => d.status === 'aangebroken').length;
    const kandidaten = nuLos.filter((l) => !(l.d.status === 'aangebroken' && alOpen-- > 0));
    kandidaten.sort((a, b) => Number(b.d.status === 'aangebroken') - Number(a.d.status === 'aangebroken'));
    for (const { d, plek } of kandidaten.slice(0, tekort)) {
      const n: Doos = {
        id: uid(),
        tellingId,
        vakId,
        soort: d.soort === 'ean' ? 'ean' : 'zonder_code',
        status: d.status,
        handmatig: true,
        telStatus: telStatus(d.status),
        gescand: nu,
        plek,
        live: merk,
      };
      if (gtin) {
        n.gtin = gtin;
        n.herkendAanOpdruk = true; // product is bekend: hoeft niet omgedraaid
      }
      if (d.data) n.raw = d.data.raw;
      await store.put(n);
      doosVan.set(d.id, n.id);
      uit.nieuw++;
    }
  }
  // ook als alle doosjes al bekend waren: deze kolom is nu geteld
  const l = await tx.objectStore('laden').get(lade.id);
  if (l) await tx.objectStore('laden').put(metGeteld(l, kolom, tellingId));
  await tx.done;
  await bewaarStrips(
    live.filter((d) => d.telt && d.status === 'aangebroken'),
    doosVan,
  );
  dataChanged();
  return { ...uit, doosVan };
}

/** De tabletten die bij het filmen al geteld zijn, bij de opgeslagen doosjes: eerst wat de AI telde (met de foto), dan het aantal. */
async function bewaarStrips(live: LiveDoos[], doosVan: Map<string, string>): Promise<void> {
  for (const d of live) {
    const id = doosVan.get(d.id);
    if (!d.strips || !id) continue;
    const doos = await (await getDb()).get('dozen', id);
    if (!doos) continue;
    if (d.strips.telling) await legTellingVast(doos, d.strips.telling);
    await zetAantal(id, d.strips.aantal);
  }
}
