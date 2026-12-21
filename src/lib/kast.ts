/**
 * Ladekasten en laden met een vaste vakindeling.
 * De tellingen zelf blijven in de bestaande stores (tellingen/vakken/dozen): de scan-vakken van een lade heten
 * "Lade A-14 – vak N" (zie lade.ts). Deze module koppelt de gescande doosjes aan de vakken van de indeling.
 */
import { dataChanged, getDb, uid } from './db';
import { vervalStatus } from './expiry';
import { leesVakNaam } from './lade';
import { middelSleutel, splitsProductnaam, sterkteBotst, sterkteWaarde, type MiddelDelen } from './middelnaam';
import type { TermijnEenheid } from './settings';
import type { Doos, DoosPlek, Kast, Kolom, Lade, LadeVak, Vak } from './types';

export const MAX_RIJEN = 12;
export const MAX_KOLOMMEN = 8;

export type LadeStatus = 'nietGeteld' | 'geteld' | 'thtLetOp';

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
      const n = nummering === 'rij' ? r * kolommen + k + 1 : k * rijen + r + 1;
      uit.push({ nummer: `${letter}-${String(n).padStart(2, '0')}`, rij: r, kolom: k });
    }
  return uit;
}

export function ladeId(kastId: string, rij: number, kolom: number): string {
  return `${kastId}:${rij}:${kolom}`;
}

const legeKolommen = (): [Kolom, Kolom] => [{ vakken: [] }, { vakken: [] }];

/** Volgende vrije letter (A, B, …) voor een nieuwe kast. */
export function vrijeLetter(bestaand: string[]): string {
  for (let c = 65; c <= 90; c++) {
    const l = String.fromCharCode(c);
    if (!bestaand.includes(l)) return l;
  }
  return 'Z';
}

/* ---------------- Opslag ---------------- */

export async function alleKasten(): Promise<Kast[]> {
  const l = await (await getDb()).getAll('kasten');
  return l.sort((a, b) => a.letter.localeCompare(b.letter));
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
  const letter = vrijeLetter((await db.getAll('kasten')).map((x) => x.letter));
  const kast: Kast = {
    id: uid(),
    naam: `Ladekast ${letter}`,
    letter,
    bron: k.bron ?? 'handmatig',
    rijen: clamp(k.rijen, 1, MAX_RIJEN),
    kolommen: clamp(k.kolommen, 1, MAX_KOLOMMEN),
    nummering: k.nummering,
    gemaakt: Date.now(),
  };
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
 * lopende tellingen krijgen het nieuwe ladenummer, zodat de tellingen gekoppeld blijven.
 */
export async function wijzigRaster(kastId: string, rijen: number, kolommen: number, nummering: Kast['nummering']): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['kasten', 'laden', 'vakken'], 'readwrite');
  const kast = await tx.objectStore('kasten').get(kastId);
  if (!kast) return;
  const nieuw = { ...kast, rijen: clamp(rijen, 1, MAX_RIJEN), kolommen: clamp(kolommen, 1, MAX_KOLOMMEN), nummering };
  const oud = await tx.objectStore('laden').index('kast').getAll(kastId);
  const plekken = ladePlekken(nieuw.rijen, nieuw.kolommen, nummering, kast.letter);
  const hernoem = new Map<string, string>();
  for (const l of oud) if (l.rij >= nieuw.rijen || l.kolom >= nieuw.kolommen) await tx.objectStore('laden').delete(l.id);
  for (const p of plekken) {
    const id = ladeId(kastId, p.rij, p.kolom);
    const l = oud.find((x) => x.id === id);
    if (l && l.nummer !== p.nummer) hernoem.set(l.nummer, p.nummer);
    await tx
      .objectStore('laden')
      .put(
        l ? { ...l, nummer: p.nummer } : { id, kastId, nummer: p.nummer, bereik: '', rij: p.rij, kolom: p.kolom, kolommen: legeKolommen() },
      );
  }
  if (hernoem.size)
    for (const v of await tx.objectStore('vakken').getAll()) {
      const info = leesVakNaam(v.naam);
      const naar = info && hernoem.get(info.lade);
      if (naar) await tx.objectStore('vakken').put({ ...v, naam: `Lade ${naar} – vak ${info.nr}` });
    }
  await tx.objectStore('kasten').put(nieuw);
  await tx.done;
  dataChanged();
}

export async function bewaarKast(kast: Kast): Promise<void> {
  await (await getDb()).put('kasten', kast);
  dataChanged();
}

export async function bewaarLade(lade: Lade): Promise<void> {
  await (await getDb()).put('laden', lade);
  dataChanged();
}

export async function verwijderKast(kastId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['kasten', 'laden'], 'readwrite');
  for (const key of await tx.objectStore('laden').index('kast').getAllKeys(kastId)) await tx.objectStore('laden').delete(key);
  await tx.objectStore('kasten').delete(kastId);
  await tx.done;
  dataChanged();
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
 * Het vak in de indeling waar dit doosje hoort: GTIN, dan ZI, dan HPK, dan middel + sterkte + merk.
 * Een vak heeft één sterkte. Een vak dat eerder meerdere sterktes heeft geleerd, trekt die niet meer aan.
 */
export function vindVak(alle: LadeVak[], d: Doos, p?: DoosProduct): LadeVak | undefined {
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
}

export interface LadeStand {
  status: LadeStatus;
  kolommen: [VakStand[], VakStand[]];
  /** doosjes zonder vak in de indeling, gegroepeerd: voorstel voor nieuwe vakken */
  voorstellen: { delen: MiddelDelen; dozen: Doos[]; gtins: string[]; zi?: string; hpk?: string; tht?: string; thtWaarschuwing: boolean }[];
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
 * Stand van een lade: per vak de volle en aangebroken doosjes en de THT.
 * `geteld`: er zijn scan-vakken voor deze lade in de telling (een lege lade kan ook geteld zijn).
 */
export function ladeStand(
  lade: Lade,
  dozen: Doos[],
  productVan: (d: Doos) => DoosProduct | undefined,
  termijn: { waarde: number; eenheid: TermijnEenheid },
  geteld: boolean,
  now: Date = new Date(),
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
  let tht = false;
  const vroegsteTht = (dz: Doos[]) => {
    const vroegst = dz
      .map((d) => d.expiry)
      .filter((e): e is string => !!e)
      .sort()[0];
    const waarschuwing = !!vroegst && vervalStatus(vroegst, termijn, now) !== 'ok';
    if (waarschuwing) tht = true;
    return { tht: vroegst, thtWaarschuwing: waarschuwing };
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
        };
      }),
  ) as [VakStand[], VakStand[]];
  for (const g of los.values()) Object.assign(g, vroegsteTht(g.dozen));
  const laatst = dozen.reduce((m, d) => Math.max(m, d.gescand), 0);
  return {
    status: !geteld && !dozen.length ? 'nietGeteld' : tht ? 'thtLetOp' : 'geteld',
    kolommen,
    voorstellen: [...los.values()],
    laatstGeteld: laatst || undefined,
    aantalDozen: dozen.length,
  };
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
  return [...tel.values()].sort((a, b) => b.n - a.n || a.plek.foto - b.plek.foto || a.plek.schotvak - b.plek.schotvak)[0]?.plek;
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
