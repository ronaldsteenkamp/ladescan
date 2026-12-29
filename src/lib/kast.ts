/**
 * Ladekasten en laden met een vaste vakindeling.
 * De tellingen zelf blijven in de bestaande stores (tellingen/vakken/dozen): de scan-vakken van een lade heten
 * "Lade A-14 – vak N" (zie lade.ts). Deze module koppelt de gescande doosjes aan de vakken van de indeling.
 */
import { dataChanged, getDb, uid } from './db';
import { vervalStatus } from './expiry';
import { leesVakNaam, vakNaam } from './lade';
import { middelSleutel, splitsProductnaam, sterkteBotst, sterkteWaarde, type MiddelDelen } from './middelnaam';
import type { TermijnEenheid } from './settings';
import type { Doos, DoosPlek, Kast, Kolom, Lade, LadeVak, Vak } from './types';

export const MAX_RIJEN = 14;
/** A t/m Z; boven de 8 kolommen schuift de kast opzij */
export const MAX_KOLOMMEN = 26;

/** THT-waarschuwing: verlopen (rood) of binnen de ingestelde termijn (geel). */
export type ThtNiveau = 'verlopen' | 'binnenkort';
export type LadeStatus = 'nietGeteld' | 'half' | 'geteld' | 'thtBinnenkort' | 'thtVerlopen';

/* ---------------- Nummering ---------------- */

export interface LadePlek {
  nummer: string;
  rij: number;
  kolom: number;
}

/** Alle plekken van een kast, in leesvolgorde (rij voor rij), met het ladenummer volgens de gekozen nummering. */
export function ladePlekken(rijen: number, kolommen: number, nummering: Kast['nummering'], letter: string): LadePlek[] {
  const uit: LadePlek[] = [];
  for (let r = 0; r < rijen; r++)
    for (let k = 0; k < kolommen; k++) {
      const n = nummering === 'letter' ? r + 1 : nummering === 'rij' ? r * kolommen + k + 1 : k * rijen + r + 1;
      const l = nummering === 'letter' ? letterVan(letterNr(letter) + k) : letter;
      uit.push({ nummer: `${l}-${String(n).padStart(2, '0')}`, rij: r, kolom: k });
    }
  return uit;
}

export function ladeId(kastId: string, rij: number, kolom: number): string {
  return `${kastId}:${rij}:${kolom}`;
}

const legeKolommen = (): [Kolom, Kolom] => [{ vakken: [] }, { vakken: [] }];

/** A = 0, B = 1, …, Z = 25, AA = 26 */
export function letterNr(letter: string): number {
  return [...letter].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}

export function letterVan(nr: number): string {
  return (nr >= 26 ? letterVan(Math.floor(nr / 26) - 1) : '') + String.fromCharCode(65 + (nr % 26));
}

type Letters = Pick<Kast, 'letter' | 'nummering' | 'kolommen'>;
/** eerste letter ná deze kast */
const letterNa = (k: Letters) => letterNr(k.letter) + (k.nummering === 'letter' ? k.kolommen : 1);

/**
 * Eerste letter voor een nieuwe kast: na de letters van alle bestaande kasten. Tellingen horen bij een lade via het
 * ladenummer, dus twee kasten mogen nooit dezelfde nummers hebben.
 */
export function vrijeLetter(bestaand: Letters[]): string {
  return letterVan(Math.max(0, ...bestaand.map(letterNa)));
}

/** Nieuwe letters voor kasten die door een bredere kast ervoor overlappen; de rest blijft zoals hij was. */
function schuifLetters(kasten: Kast[]): Kast[] {
  let vrij = 0;
  return [...kasten]
    .sort((a, b) => letterNr(a.letter) - letterNr(b.letter) || a.gemaakt - b.gemaakt)
    .map((k, i) => {
      const letter = letterVan(Math.max(vrij, letterNr(k.letter)));
      const n = { ...k, letter };
      // alleen namen die de app zelf gaf
      if (!k.eigenNaam && /^Ladekast ([A-Z]+|\d+)$/.test(k.naam)) n.naam = kastNaam(n, i);
      vrij = letterNa(n);
      return n;
    });
}

/** Met een letter per kolom is "Ladekast A" verwarrend: dan krijgt de kast een cijfer. */
function kastNaam(k: Letters, index: number): string {
  return `Ladekast ${k.nummering === 'letter' ? index + 1 : k.letter}`;
}

/* ---------------- Opslag ---------------- */

export async function alleKasten(): Promise<Kast[]> {
  const l = await (await getDb()).getAll('kasten');
  return l.sort((a, b) => letterNr(a.letter) - letterNr(b.letter));
}

export async function getKast(id: string): Promise<Kast | undefined> {
  return (await getDb()).get('kasten', id);
}

export async function ladenVan(kastId: string): Promise<Lade[]> {
  const l = await (await getDb()).getAllFromIndex('laden', 'kast', kastId);
  return l.sort((a, b) => a.rij - b.rij || a.kolom - b.kolom);
}

export async function getLade(id: string): Promise<Lade | undefined> {
  return (await getDb()).get('laden', id);
}

export async function maakKast(k: { rijen: number; kolommen: number; nummering: Kast['nummering']; bron?: Kast['bron'] }): Promise<Kast> {
  const db = await getDb();
  const bestaand = await db.getAll('kasten');
  const letter = vrijeLetter(bestaand);
  const kast: Kast = {
    id: uid(),
    naam: '',
    letter,
    bron: k.bron ?? 'handmatig',
    rijen: clamp(k.rijen, 1, MAX_RIJEN),
    kolommen: clamp(k.kolommen, 1, MAX_KOLOMMEN),
    nummering: k.nummering,
    gemaakt: Date.now(),
  };
  kast.naam = kastNaam(kast, bestaand.length);
  const tx = db.transaction(['kasten', 'laden'], 'readwrite');
  await tx.objectStore('kasten').put(kast);
  for (const p of ladePlekken(kast.rijen, kast.kolommen, kast.nummering, letter))
    await tx.objectStore('laden').put({
      id: ladeId(kast.id, p.rij, p.kolom),
      kastId: kast.id,
      nummer: p.nummer,
      bereik: '',
      rij: p.rij,
      kolom: p.kolom,
      kolommen: legeKolommen(),
    });
  await tx.done;
  dataChanged();
  return kast;
}

/**
 * Raster of nummering wijzigen. Laden op een plek die blijft bestaan, houden hun indeling; scan-vakken in
 * lopende tellingen krijgen het nieuwe ladenummer, zodat de tellingen gekoppeld blijven. Heeft de kast meer letters
 * nodig, dan schuiven de kasten erna door.
 */
export async function wijzigRaster(kastId: string, rijen: number, kolommen: number, nummering: Kast['nummering']): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['kasten', 'laden', 'vakken'], 'readwrite');
  const kast = await tx.objectStore('kasten').get(kastId);
  if (!kast) return;
  const nieuw = { ...kast, rijen: clamp(rijen, 1, MAX_RIJEN), kolommen: clamp(kolommen, 1, MAX_KOLOMMEN), nummering };
  const hernoem = new Map<string, string>();
  const alle = (await tx.objectStore('kasten').getAll()).map((k) => (k.id === kastId ? nieuw : k));
  const oud = await tx.objectStore('laden').index('kast').getAll(kastId);
  for (const l of oud) if (l.rij >= nieuw.rijen || l.kolom >= nieuw.kolommen) await tx.objectStore('laden').delete(l.id);
  for (const k of schuifLetters(alle)) {
    const laden = new Map((await tx.objectStore('laden').index('kast').getAll(k.id)).map((l) => [l.id, l]));
    for (const p of ladePlekken(k.rijen, k.kolommen, k.nummering, k.letter)) {
      const id = ladeId(k.id, p.rij, p.kolom);
      const l = laden.get(id);
      if (l?.nummer === p.nummer) continue;
      if (l) hernoem.set(l.nummer, p.nummer);
      await tx
        .objectStore('laden')
        .put(
          l
            ? { ...l, nummer: p.nummer }
            : { id, kastId: k.id, nummer: p.nummer, bereik: '', rij: p.rij, kolom: p.kolom, kolommen: legeKolommen() },
        );
    }
    await tx.objectStore('kasten').put(k);
  }
  if (hernoem.size)
    for (const v of await tx.objectStore('vakken').getAll()) {
      const info = leesVakNaam(v.naam);
      const naar = info && hernoem.get(info.lade);
      if (naar) await tx.objectStore('vakken').put({ ...v, naam: `Lade ${naar} – vak ${info.nr}` });
    }
  await tx.done;
  dataChanged();
}

export const MAX_KASTNAAM = 40;

/**
 * Een kast een eigen naam geven; leeg = weer de naam van de app. Tellingen hangen aan het ladenummer, dus die merken er
 * niets van. Geeft de nieuwe naam terug, of een foutmelding als een andere kast al zo heet.
 */
export async function hernoemKast(kastId: string, invoer: string): Promise<{ ok: true; naam: string } | { ok: false; fout: string }> {
  const eigen = invoer.trim().replace(/\s+/g, ' ').slice(0, MAX_KASTNAAM).trim();
  const tx = (await getDb()).transaction('kasten', 'readwrite');
  const kasten = (await tx.store.getAll()).sort((a, b) => letterNr(a.letter) - letterNr(b.letter));
  const i = kasten.findIndex((k) => k.id === kastId);
  if (i < 0) return { ok: false, fout: 'Deze ladekast bestaat niet meer.' };
  const { eigenNaam: _eigen, ...kast } = kasten[i];
  const naam = eigen || kastNaam(kast, i);
  if (kasten.some((k) => k.id !== kastId && k.naam.toLowerCase() === naam.toLowerCase()))
    return { ok: false, fout: `Er is al een ladekast met de naam “${naam}”.` };
  await tx.store.put({ ...kast, naam, ...(eigen && { eigenNaam: true }) });
  await tx.done;
  dataChanged();
  return { ok: true, naam };
}

export async function bewaarKast(kast: Kast): Promise<void> {
  await (await getDb()).put('kasten', kast);
  dataChanged();
}

export async function bewaarLade(lade: Lade): Promise<void> {
  await (await getDb()).put('laden', lade);
  dataChanged();
}

/**
 * Ladekast met foto en vakindeling verwijderen; de tellingen blijven. Een lade hoort via het ladenummer bij een telling, en een
 * nieuwe kast kan dezelfde nummers krijgen. Daarom krijgen de scan-vakken "(oude kast)" achter het nummer: zo verschijnen de
 * oude aantallen niet in de nieuwe laden. Geeft de verwijderde laden en hernoemde vakken terug.
 */
export async function verwijderKast(kastId: string): Promise<{ laden: string[]; vakken: string[] }> {
  const db = await getDb();
  const tx = db.transaction(['kasten', 'laden', 'vakken'], 'readwrite');
  const laden = await tx.objectStore('laden').index('kast').getAll(kastId);
  const nummers = new Set(laden.map((l) => l.nummer.toLowerCase()));
  const hernoemd: string[] = [];
  for (const v of await tx.objectStore('vakken').getAll()) {
    const info = leesVakNaam(v.naam);
    if (!info || !nummers.has(info.lade.toLowerCase())) continue;
    await tx.objectStore('vakken').put({ ...v, naam: vakNaam(`${info.lade} (oude kast)`, info.nr) });
    hernoemd.push(v.id);
  }
  for (const l of laden) await tx.objectStore('laden').delete(l.id);
  await tx.objectStore('kasten').delete(kastId);
  await tx.done;
  dataChanged();
  return { laden: laden.map((l) => l.id), vakken: hernoemd };
}

/** Kaders van een foto koppelen aan de bestaande laden (op rij/kolom); de indeling en tellingen blijven. */
export async function koppelFoto(
  kastId: string,
  foto: { data: ArrayBuffer; type: string },
  kaders: Map<string, Lade['kaderInFoto']>,
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['kasten', 'laden'], 'readwrite');
  const kast = await tx.objectStore('kasten').get(kastId);
  if (!kast) return;
  await tx.objectStore('kasten').put({ ...kast, foto: foto.data, fotoType: foto.type, fotoDatum: Date.now(), bron: 'foto' });
  for (const l of await tx.objectStore('laden').index('kast').getAll(kastId)) {
    const k = kaders.get(`${l.rij}:${l.kolom}`);
    if (k) await tx.objectStore('laden').put({ ...l, kaderInFoto: k });
  }
  await tx.done;
  dataChanged();
}

/* ---------------- Doosjes koppelen aan vakken ---------------- */

/** Wat de app van één doosje weet om het in een vak te leggen. */
export interface DoosProduct {
  gtin?: string;
  zi?: string;
  hpk?: string;
  naam: string;
}

export function delenVan(d: Doos, p?: DoosProduct): MiddelDelen {
  if (p && !p.naam.startsWith('Onbekend')) return splitsProductnaam(p.naam);
  if (d.gelezen?.naam) return splitsProductnaam(d.gelezen.naam, { sterkte: d.gelezen.sterkte });
  return { middel: p?.naam ?? 'Onbekend doosje', sterkte: '', merk: '' };
}

/**
 * De naam zoals op de pc: voluit uit de productlijst. De doosjes die er liggen gaan voor; anders wat het vak eerder heeft geleerd.
 * Past geen productnaam bij het vak (onbekend, of zelf anders genoemd), dan middel en sterkte, met het merk apart.
 */
export function artikelNaam(
  g: { delen: MiddelDelen; dozen: { gtin?: string }[]; vak?: { gtins: string[] } },
  productVan: (d: Doos) => DoosProduct | undefined,
): { naam: string; merk: string } {
  const sleutel = middelSleutel(g.delen);
  const namen = (gtins: (string | undefined)[]) => {
    const l = gtins.map((gtin) => gtin && productVan({ gtin } as Doos)?.naam);
    return [...new Set(l.filter((n): n is string => !!n && !n.startsWith('Onbekend') && middelSleutel(splitsProductnaam(n)) === sleutel))];
  };
  const hier = namen(g.dozen.map((d) => d.gtin));
  const alle = hier.length ? hier : namen(g.vak?.gtins ?? []);
  if (alle.length) return { naam: alle.length > 1 ? `${alle[0]} (+${alle.length - 1})` : alle[0], merk: '' };
  return { naam: `${g.delen.middel} ${g.delen.sterkte}`.trim() || 'Middel?', merk: g.delen.merk || 'Merk onbekend' };
}

/**
 * Het vak in de indeling waar dit doosje hoort: GTIN, dan ZI, dan HPK, dan middel + sterkte + merk.
 * Een vak heeft één sterkte. Een vak dat eerder meerdere sterktes heeft geleerd, trekt die niet meer aan.
 */
/**
 * Een vak dat gemaakt is toen de GTIN nog onbekend was, heet "Onbekend (GTIN …)". Is het product intussen gekoppeld of met een nieuw
 * assortiment bekend geworden, dan krijgt het vak alsnog die naam. Zonder zulke vakken komt dezelfde lade terug.
 */
export function noemVakken(lade: Lade, productVan: (d: Doos) => (DoosProduct & { onbekend?: boolean }) | undefined): Lade {
  let anders = false;
  const kolommen = lade.kolommen.map((k) => ({
    ...k,
    vakken: k.vakken.map((v) => {
      if (!v.middel.startsWith('Onbekend')) return v;
      const p = v.gtins.map((gtin) => productVan({ gtin } as Doos)).find((x) => x && !x.onbekend && !x.naam.startsWith('Onbekend'));
      if (!p) return v;
      anders = true;
      return { ...v, ...splitsProductnaam(p.naam), ...(p.zi && { zi: p.zi }), ...(p.hpk && { hpk: p.hpk }) };
    }),
  })) as Lade['kolommen'];
  return anders ? { ...lade, kolommen } : lade;
}

export function vindVak(alle: LadeVak[], d: Doos, p?: DoosProduct): LadeVak | undefined {
  const gezet = d.ladeVak && alle.find((v) => v.id === d.ladeVak);
  if (gezet) return gezet;
  const delen = delenVan(d, p);
  const vakken = alle.filter((v) => (v.sterkte.trim() ? !sterkteBotst(v.sterkte, delen.sterkte) : !delen.sterkte || v.gtins.length <= 1));
  if (d.gtin) {
    const v = vakken.find((x) => x.gtins.includes(d.gtin!));
    if (v) return v;
  }
  if (p?.zi) {
    const v = vakken.find((x) => x.zi === p.zi);
    if (v) return v;
  }
  if (p?.hpk) {
    const v = vakken.find((x) => x.hpk === p.hpk);
    if (v) return v;
  }
  const s = middelSleutel(delen);
  return vakken.find((x) => middelSleutel(x) === s);
}

export interface VakStand {
  vak: LadeVak;
  kolom: 0 | 1;
  dozen: Doos[];
  vol: number;
  aangebroken: { doosId: string; geschatAantal?: number }[];
  /** vroegste THT (JJJJ-MM-DD) */
  tht?: string;
  thtWaarschuwing: boolean;
  /** het ergste van de doosjes in dit vak; leeg als niets binnen de termijn valt */
  thtNiveau?: ThtNiveau;
  /** in deze telling met de hand op 0 gezet, bijv. na Weggegooid */
  leeg?: boolean;
}

export interface LadeStand {
  status: LadeStatus;
  /** per kolom: geteld in deze telling? Een lade is pas geteld als het allebei zo is */
  helften: [boolean, boolean];
  /** per kolom: geteld, en er ligt niets in */
  leeg: [boolean, boolean];
  kolommen: [VakStand[], VakStand[]];
  /** doosjes zonder vak in de indeling, gegroepeerd: voorstel voor nieuwe vakken */
  voorstellen: {
    delen: MiddelDelen;
    dozen: Doos[];
    gtins: string[];
    zi?: string;
    hpk?: string;
    tht?: string;
    thtWaarschuwing: boolean;
    thtNiveau?: ThtNiveau;
  }[];
  laatstGeteld?: number;
  aantalDozen: number;
}

export function isAangebroken(d: Doos): boolean {
  return d.status === 'aangebroken';
}

/** Scan-vakken in een telling die bij dit ladenummer horen ("Lade A-14 – vak N"). */
export function scanVakkenVan(vakken: Vak[], nummer: string): Vak[] {
  return vakken.filter((v) => leesVakNaam(v.naam)?.lade.toLowerCase() === nummer.toLowerCase());
}

/**
 * De kolommen waar dit doosje voor meetelt. Een doosje uit een telling van vroeger (een foto van de hele lade) heeft geen kolom:
 * dat telt voor allebei.
 */
function kolommenVan(d: Doos): (0 | 1)[] {
  const live = d.live && /:([01])$/.exec(d.live)?.[1];
  const k = d.plek?.kolom ?? (live ? (Number(live) as 0 | 1) : undefined);
  return k === undefined ? [0, 1] : [k];
}

/** Deze kolom is geteld in deze telling. */
export function metGeteld(lade: Lade, kolom: 0 | 1, tellingId: string): Lade {
  const geteldIn: [string | null, string | null] = [...(lade.geteldIn ?? [null, null])];
  geteldIn[kolom] = tellingId;
  return { ...lade, geteldIn };
}

/**
 * Stand van een lade: per vak de volle en aangebroken doosjes en de THT.
 * Een lade is geteld als beide kolommen geteld zijn; is er één geteld, dan is de lade half geteld.
 */
export function ladeStand(
  lade: Lade,
  dozen: Doos[],
  productVan: (d: Doos) => DoosProduct | undefined,
  termijn: { waarde: number; eenheid: TermijnEenheid },
  now: Date = new Date(),
  tellingId?: string,
): LadeStand {
  const alle = [...lade.kolommen[0].vakken, ...lade.kolommen[1].vakken];
  const perVak = new Map<string, Doos[]>();
  const los = new Map<string, LadeStand['voorstellen'][number]>();
  for (const d of dozen) {
    const p = productVan(d);
    const v = vindVak(alle, d, p);
    if (v) {
      perVak.set(v.id, [...(perVak.get(v.id) ?? []), d]);
      continue;
    }
    const delen = delenVan(d, p);
    const k = middelSleutel(delen);
    const g = los.get(k) ?? { delen, dozen: [], gtins: [], zi: p?.zi, hpk: p?.hpk, thtWaarschuwing: false };
    g.dozen.push(d);
    if (d.gtin && !g.gtins.includes(d.gtin)) g.gtins.push(d.gtin);
    los.set(k, g);
  }
  const gemerkt = ([0, 1] as const).map((k) => !!tellingId && lade.geteldIn?.[k] === tellingId);
  const leeg = ([0, 1] as const).map((k) => gemerkt[k] && !dozen.some((d) => kolommenVan(d).includes(k))) as [boolean, boolean];
  let tht: ThtNiveau | undefined;
  const vroegsteTht = (dz: Doos[]) => {
    const vroegst = dz
      .map((d) => d.expiry)
      .filter((e): e is string => !!e)
      .sort()[0];
    const v = vroegst ? vervalStatus(vroegst, termijn, now) : 'ok';
    const niveau = v === 'verlopen' || v === 'binnenkort' ? v : undefined;
    if (niveau && tht !== 'verlopen') tht = niveau;
    return { tht: vroegst, thtWaarschuwing: !!niveau, thtNiveau: niveau };
  };
  const kolommen = lade.kolommen.map((kol, ki) =>
    [...kol.vakken]
      .sort((a, b) => a.volgorde - b.volgorde)
      .map((vak): VakStand => {
        const dz = perVak.get(vak.id) ?? [];
        return {
          vak,
          kolom: ki as 0 | 1,
          dozen: dz,
          vol: dz.filter((d) => !isAangebroken(d)).length,
          aangebroken: dz.filter(isAangebroken).map((d) => ({ doosId: d.id, geschatAantal: d.aantal })),
          ...vroegsteTht(dz),
          ...(!dz.length && (leeg[ki] || (tellingId && vak.leegIn === tellingId)) && { leeg: true }),
        };
      }),
  ) as [VakStand[], VakStand[]];
  for (const g of los.values()) Object.assign(g, vroegsteTht(g.dozen));
  // wat met de hand in een vak is gezet, zegt alleen iets over dat vak: de kolom is pas geteld als elk vak een stand heeft
  const gefilmd = dozen.filter((d) => d.plek || !d.live).flatMap(kolommenVan);
  const helften = ([0, 1] as const).map(
    (k) =>
      gemerkt[k] ||
      gefilmd.includes(k) ||
      (kolommen[k].length > 0 && kolommen[k].every((v) => v.leeg || v.dozen.some((d) => kolommenVan(d).includes(k)))),
  ) as [boolean, boolean];
  const laatst = dozen.reduce((m, d) => Math.max(m, d.gescand), 0);
  return {
    status:
      tht === 'verlopen'
        ? 'thtVerlopen'
        : tht
          ? 'thtBinnenkort'
          : helften[0] && helften[1]
            ? 'geteld'
            : helften[0] || helften[1] || dozen.length || kolommen.flat().some((v) => v.leeg)
              ? 'half'
              : 'nietGeteld',
    helften,
    leeg,
    kolommen,
    voorstellen: [...los.values()],
    laatstGeteld: laatst || undefined,
    aantalDozen: dozen.length,
  };
}

/** Hoeveel lades er geteld zijn: elke getelde kolom is een halve lade, dus vier halve maken er twee. */
export function geteldeLades(standen: (LadeStand | undefined)[]): number {
  return standen.reduce((n, s) => n + (s?.helften.filter(Boolean).length ?? 0), 0) / 2;
}

/** Plek van een groep doosjes: het vak tussen de schotjes waar de meeste liggen; eerdere foto's gaan voor. */
function plekVanGroep(dozen: Doos[]): DoosPlek | undefined {
  const tel = new Map<string, { plek: DoosPlek; n: number }>();
  for (const { plek } of dozen) {
    if (!plek) continue;
    const k = `${plek.foto}:${plek.schotvak}`;
    const t = tel.get(k) ?? { plek, n: 0 };
    t.n++;
    tel.set(k, t);
  }
  const beste = [...tel.values()].sort((a, b) => b.n - a.n || a.plek.foto - b.plek.foto || a.plek.schotvak - b.plek.schotvak)[0]?.plek;
  if (!beste) return undefined;
  const hoogtes = dozen
    .filter((d) => d.plek?.foto === beste.foto && d.plek.schotvak === beste.schotvak && !d.plek.onbekend)
    .map((d) => d.plek!.y)
    .sort((a, b) => a - b);
  return { ...beste, y: hoogtes[Math.floor(hoogtes.length / 2)] ?? beste.y };
}

/**
 * Indeling voorstellen uit de doosjes van een eerste scan: één vak per stofnaam/merknaam + sterkte + fabrikant.
 * Zijn op de foto's schotjes gezien, dan volgt de indeling de echte vakken; anders alfabetisch over 2 kolommen.
 */
export function voorstelIndeling(dozen: Doos[], productVan: (d: Doos) => DoosProduct | undefined): [Kolom, Kolom] {
  const groepen = new Map<string, LadeVak>();
  const perGroep = new Map<string, Doos[]>();
  for (const d of dozen) {
    const p = productVan(d);
    const delen = delenVan(d, p);
    const k = middelSleutel(delen);
    const v = groepen.get(k) ?? { id: uid(), volgorde: 0, ...delen, gtins: [], zi: p?.zi, hpk: p?.hpk };
    if (d.gtin && !v.gtins.includes(d.gtin)) v.gtins.push(d.gtin);
    groepen.set(k, v);
    perGroep.set(k, [...(perGroep.get(k) ?? []), d]);
  }
  const opNaam = (a: LadeVak, b: LadeVak) =>
    a.middel.localeCompare(b.middel, 'nl') || sterkteWaarde(a.sterkte) - sterkteWaarde(b.sterkte) || a.merk.localeCompare(b.merk, 'nl');
  const lijst = [...groepen.values()].sort(opNaam);

  const plekken = new Map([...groepen].map(([k, v]) => [v.id, plekVanGroep(perGroep.get(k)!)]));
  if (lijst.filter((v) => plekken.get(v.id)).length * 2 > lijst.length) {
    const rang = (v: LadeVak) => plekken.get(v.id) ?? { foto: Infinity, x: 0, y: 0 };
    // niet a - b: Infinity - Infinity is geen getal
    const verschil = (a: number, b: number) => (a === b ? 0 : a - b);
    lijst.sort((a, b) => {
      const p = rang(a),
        q = rang(b);
      return verschil(p.foto, q.foto) || p.y - q.y || p.x - q.x || opNaam(a, b);
    });
    if (lijst.some((v) => plekken.get(v.id)?.kolom !== undefined)) {
      const kol: [LadeVak[], LadeVak[]] = [[], []];
      for (const v of lijst) kol[plekken.get(v.id)?.kolom ?? (kol[0].length <= kol[1].length ? 0 : 1)].push(v);
      return kol.map((l) => ({ vakken: l.map((v, i) => ({ ...v, volgorde: i })) })) as [Kolom, Kolom];
    }
  }
  const helft = Math.ceil(lijst.length / 2);
  const k1 = lijst.slice(0, helft).map((v, i) => ({ ...v, volgorde: i }));
  const k2 = lijst.slice(helft).map((v, i) => ({ ...v, volgorde: i }));
  return [{ vakken: k1 }, { vakken: k2 }];
}

/** "Mel–Ome" uit de eerste en laatste middelnaam van de indeling. */
export function bereikUitIndeling(lade: Lade): string {
  const namen = [...lade.kolommen[0].vakken, ...lade.kolommen[1].vakken].map((v) => v.middel).filter(Boolean);
  if (!namen.length) return '';
  namen.sort((a, b) => a.localeCompare(b, 'nl'));
  const kort = (s: string) => s.slice(0, 3);
  const a = kort(namen[0]),
    b = kort(namen[namen.length - 1]);
  return a === b ? a : `${a}–${b}`;
}

export function bereikVan(lade: Lade): string {
  return lade.bereik || bereikUitIndeling(lade);
}

/** Nieuw leeg vak voor de editor. */
export function nieuwLadeVak(volgorde: number, delen?: Partial<MiddelDelen>): LadeVak {
  return { id: uid(), volgorde, middel: delen?.middel ?? '', sterkte: delen?.sterkte ?? '', merk: delen?.merk ?? '', gtins: [] };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}
