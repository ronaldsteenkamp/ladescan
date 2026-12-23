/**
 * Telling vergelijken met de voorraadstand uit een Pharmacom-inventarisatie-overzicht. Zuivere functies.
 *
 * Koppelen van een Pharmacom-artikel aan een productregel van de telling, in deze volgorde:
 *  1. intern nummer → ZI-nummer uit het ingelezen Pharmacom-assortiment (exact);
 *  2. kontrolenummer als RVG-nummer + verpakkingsgrootte (alleen als er precies één regel past);
 *  3. exacte naam + verpakkingsgrootte (alleen als er precies één regel past).
 *
 * Alleen de gekozen lokaties tellen mee (de telling dekt bijv. alleen de ladekast). Staat een getelde product
 * in Pharmacom op een andere lokatie, dan staat dat erbij als "elders".
 *
 * Het verschil en de doelstand komen uit rekenregel.ts ("op recept" verkleint alleen een overschot). Is er twijfel,
 * dan krijgt de regel redenen en hoort hij bij "Handmatig bekijken". Is de som zelf onbetrouwbaar (verpakking onbekend
 * of anders, meerdere interne nummers of lokaties), dan is er ook geen berekening en dus geen doelstand.
 */
import { openTekst } from './openpunten';
import type { ProductRegel } from './overzicht';
import { berekenVerschil, getalTekst, hoeveelheidTekst, type Berekening } from './rekenregel';
import type { InventarisRegel } from './types';

export type Koppeling = 'intnr' | 'rvg' | 'naam';

/** Stand in Pharmacom voor één productregel van de telling (som over de gekozen lokaties). */
export interface PharmacomStand {
  /** volle verpakkingen */
  vol: number;
  /** losse eenheden in aangebroken verpakkingen */
  los: number;
  opRecept: number;
  /** de gekoppelde Pharmacom-artikelen */
  artikelen: { intnr: string; naam: string; koppeling: Koppeling }[];
  /** gekozen lokaties waar deze artikelen op staan */
  lokaties: string[];
  /** voorraad op lokaties die niet zijn gekozen */
  elders: { lokatie: string; vol: number; los: number }[];
  /** verschil en doelstand; ontbreekt als die niet betrouwbaar te berekenen zijn */
  berekening?: Berekening;
  /** waarom iemand deze regel zelf moet bekijken; leeg = geen twijfel */
  redenen: string[];
}

/** Een Pharmacom-artikel met voorraad op de gekozen lokaties dat niet in de telling voorkomt. */
export interface NietGeteld {
  intnr: string;
  naam: string;
  verpakkingTekst?: string;
  lokaties: string[];
  vol: number;
  los: number;
  opRecept: number;
}

export interface Vergelijking {
  /** per sleutel van de productregel */
  stand: Map<string, PharmacomStand>;
  nietGeteld: NietGeteld[];
  /** niet geteld, geen voorraad, wel op recept: in bestelling of klaargelegd, geen verschil */
  alleenOpRecept: NietGeteld[];
  /** productregels die met geen enkel Pharmacom-artikel te koppelen zijn */
  nietGevonden: string[];
}

/** RVG-sleutel: het eerste getal zonder voorloopnullen ("RVG 012345//67" → "12345"); EU-nummers tellen niet. */
export function rvgSleutel(s?: string): string | undefined {
  if (!s || /^\s*EU/i.test(s)) return undefined;
  const m = /\d+/.exec(s);
  const n = m?.[0].replace(/^0+/, '');
  return n || undefined;
}

function naamSleutel(s: string): string {
  return s.toUpperCase().replace(/\s+/g, ' ').trim();
}

/** Kontrolenummer als RVG-nummer: alleen als het alleen cijfers zijn en niet gewoon het interne nummer. */
function kontrAlsRvg(r: InventarisRegel): string | undefined {
  return r.kontr && /^\d+$/.test(r.kontr) && r.kontr !== r.intnr ? rvgSleutel(r.kontr) : undefined;
}

/** Zelfde verpakkingsgrootte; onbekend aan de kant van de telling telt als passend. */
function zelfdeVerpakking(regel: ProductRegel, art: InventarisRegel): boolean {
  return regel.verpakking === undefined || art.verpakking === undefined || regel.verpakking === art.verpakking;
}

/** Lokaties die de telling waarschijnlijk dekt: waar minstens 10 % van de gekoppelde artikelen ligt (minimaal de grootste). */
export function voorgesteldeLokaties(gekoppeld: InventarisRegel[]): string[] {
  const n = new Map<string, number>();
  for (const r of gekoppeld) n.set(r.lokatie, (n.get(r.lokatie) ?? 0) + 1);
  if (!n.size) return [];
  const max = Math.max(...n.values());
  return [...n]
    .filter(([, k]) => k === max || k >= gekoppeld.length * 0.1)
    .map(([l]) => l)
    .sort();
}

/** Koppelt elk Pharmacom-artikel (intern nummer) aan hoogstens één productregel. */
export function koppel(
  regels: ProductRegel[],
  inventaris: InventarisRegel[],
  intnrNaarZi: Map<string, string>,
): Map<string, { sleutel: string; koppeling: Koppeling }> {
  const perZi = new Map<string, ProductRegel>();
  const perRvg = new Map<string, ProductRegel[]>();
  const perNaam = new Map<string, ProductRegel[]>();
  for (const r of regels) {
    if (r.zi) perZi.set(r.zi, r);
    const rvg = rvgSleutel(r.rvg);
    if (rvg) perRvg.set(rvg, [...(perRvg.get(rvg) ?? []), r]);
    const nm = naamSleutel(r.naam);
    perNaam.set(nm, [...(perNaam.get(nm) ?? []), r]);
  }
  const uniek = (l: ProductRegel[] | undefined, art: InventarisRegel) => {
    const passend = (l ?? []).filter((r) => zelfdeVerpakking(r, art));
    return passend.length === 1 ? passend[0] : undefined;
  };
  const uit = new Map<string, { sleutel: string; koppeling: Koppeling }>();
  for (const art of inventaris) {
    if (uit.has(art.intnr)) continue;
    const zi = intnrNaarZi.get(art.intnr);
    const viaZi = zi ? perZi.get(zi) : undefined;
    if (viaZi) {
      uit.set(art.intnr, { sleutel: viaZi.sleutel, koppeling: 'intnr' });
      continue;
    }
    // met een bekend ZI dat niet in de telling zit, niet alsnog op RVG of naam gokken
    if (zi) continue;
    const rvg = kontrAlsRvg(art);
    const viaRvg = rvg ? uniek(perRvg.get(rvg), art) : undefined;
    if (viaRvg) {
      uit.set(art.intnr, { sleutel: viaRvg.sleutel, koppeling: 'rvg' });
      continue;
    }
    const viaNaam = uniek(perNaam.get(naamSleutel(art.naam)), art);
    if (viaNaam) uit.set(art.intnr, { sleutel: viaNaam.sleutel, koppeling: 'naam' });
  }
  return uit;
}

/** Telling (na omrekenen naar volle verpakkingen + los) vergelijken met de Pharmacom-stand op de gekozen lokaties. */
export function vergelijk(
  regels: ProductRegel[],
  inventaris: InventarisRegel[],
  intnrNaarZi: Map<string, string>,
  lokaties: string[],
): Vergelijking {
  const gekozen = new Set(lokaties);
  const koppelingen = koppel(regels, inventaris, intnrNaarZi);
  const stand = new Map<string, PharmacomStand>();
  /** per productregel de gekoppelde artikelregels op de gekozen lokaties */
  const opGekozenPer = new Map<string, InventarisRegel[]>();
  const artikelenPer = new Map<string, InventarisRegel[]>();
  const nietGeteldPer = new Map<string, NietGeteld>();

  for (const art of inventaris) {
    const k = koppelingen.get(art.intnr);
    const opGekozen = gekozen.has(art.lokatie);
    if (!k) {
      if (opGekozen && (art.vol || art.los || art.opRecept)) {
        const n = nietGeteldPer.get(art.intnr) ?? {
          intnr: art.intnr,
          naam: art.naam,
          verpakkingTekst: art.verpakkingTekst,
          lokaties: [],
          vol: 0,
          los: 0,
          opRecept: 0,
        };
        n.vol += art.vol;
        n.los += art.los;
        n.opRecept += art.opRecept;
        if (!n.lokaties.includes(art.lokatie)) n.lokaties.push(art.lokatie);
        nietGeteldPer.set(art.intnr, n);
      }
      continue;
    }
    const s = stand.get(k.sleutel) ?? { vol: 0, los: 0, opRecept: 0, artikelen: [], lokaties: [], elders: [], redenen: [] };
    if (!s.artikelen.some((a) => a.intnr === art.intnr)) s.artikelen.push({ intnr: art.intnr, naam: art.naam, koppeling: k.koppeling });
    artikelenPer.set(k.sleutel, [...(artikelenPer.get(k.sleutel) ?? []), art]);
    if (opGekozen) {
      opGekozenPer.set(k.sleutel, [...(opGekozenPer.get(k.sleutel) ?? []), art]);
      s.vol += art.vol;
      s.los += art.los;
      s.opRecept += art.opRecept;
    } else if (art.vol || art.los) {
      s.elders.push({ lokatie: art.lokatie, vol: art.vol, los: art.los });
    }
    stand.set(k.sleutel, s);
  }

  const nietGevonden: string[] = [];
  for (const r of regels) {
    const s = stand.get(r.sleutel);
    if (!s) {
      nietGevonden.push(r.sleutel);
      continue;
    }
    beoordeel(r, s, artikelenPer.get(r.sleutel) ?? [], opGekozenPer.get(r.sleutel) ?? []);
  }

  const rest = [...nietGeteldPer.values()].sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  return {
    stand,
    nietGeteld: rest.filter((n) => n.vol || n.los),
    alleenOpRecept: rest.filter((n) => !n.vol && !n.los),
    nietGevonden,
  };
}

/** Vult de berekening en de redenen voor "Handmatig bekijken" in. */
function beoordeel(r: ProductRegel, s: PharmacomStand, artikelen: InventarisRegel[], opGekozen: InventarisRegel[]): void {
  // 1. twijfel aan de som zelf: niet rekenen
  if (s.artikelen.length > 1) s.redenen.push(`meerdere interne nummers (${s.artikelen.map((a) => a.intnr).join(', ')})`);
  const lokaties = [...new Set(opGekozen.map((a) => a.lokatie))];
  s.lokaties = lokaties;
  if (lokaties.length > 1) s.redenen.push(`op meerdere lokaties (${lokaties.join(', ')})`);
  // de doelstand zou anders op een lokatie terechtkomen die niet is geteld
  if (!lokaties.length) s.redenen.push(`staat in Pharmacom alleen op ${[...new Set(artikelen.map((a) => a.lokatie))].join(', ')}`);
  const groottes = [...new Set(artikelen.map((a) => a.verpakking))];
  const grootte = groottes.length === 1 ? groottes[0] : undefined;
  if (groottes.length > 1) s.redenen.push('verpakking verschilt binnen Pharmacom');
  else if (grootte === undefined) s.redenen.push('verpakkingsgrootte onbekend in Pharmacom');
  else if (r.verpakking !== undefined && r.verpakking !== grootte)
    s.redenen.push(`verpakking verschilt (telling ${r.verpakking}, Pharmacom ${grootte})`);
  const eenheid = artikelen.find((a) => a.eenheid)?.eenheid;
  if (r.eenheid && eenheid && r.eenheid !== eenheid) s.redenen.push(`eenheid verschilt (telling ${r.eenheid}, Pharmacom ${eenheid})`);

  if (!s.redenen.length && grootte !== undefined) {
    const b = berekenVerschil({
      verpakking: grootte,
      geteldVol: r.vol + r.vervallen.vol,
      geteldLos: r.stuksAangebroken + r.vervallen.los,
      vervallen: r.vervallen.vol * grootte + r.vervallen.los,
      pharmacomVol: s.vol,
      pharmacomLos: s.los,
      opRecept: s.opRecept,
    });
    // niet te zien welk doosje voor het recept klaarligt: het vervallen of een goed doosje
    const ongeteld = r.dozen.some((d) => r.vervallenIds.has(d.id) && d.status === 'aangebroken' && d.telStatus !== 'geteld');
    if ((b.vervallen && b.verrekend) || (ongeteld && s.opRecept > 0))
      s.redenen.push('vervallen doosje, en er ligt iets klaar voor een recept');
    // het overschot kan het vervallen doosje zelf zijn: afgeboekt, maar nog niet weggegooid
    else if (b.vervallen && b.verschil + b.vervallen > 0) s.redenen.push('vervallen doosje is misschien al afgeboekt');
    else if (b.doelstand < 0) s.redenen.push('negatieve voorraad in Pharmacom');
    if (b.doelstand >= 0) s.berekening = b;
  }

  // 2. de som klopt, maar de koppeling of de telling is nog niet zeker
  if (s.artikelen.some((a) => a.koppeling === 'rvg')) s.redenen.push('gekoppeld via RVG, niet via intern nummer');
  if (s.artikelen.some((a) => a.koppeling === 'naam')) s.redenen.push('gekoppeld via naam, niet via intern nummer');
  s.redenen.push(...openTekst(r.open));
  // telt als 0 losse stuks, maar er zit wel iets in het doosje
  const nietTeTellen = r.dozen.filter(
    (d) => d.status === 'aangebroken' && d.telStatus === 'niet_te_tellen' && !r.vervallenIds.has(d.id),
  ).length;
  if (nietTeTellen) s.redenen.push(`${nietTeTellen} niet te tellen`);
}

/** Moet iemand deze regel zelf bekijken? Ook als het getelde product niet in Pharmacom is gevonden. */
export function isHandmatig(s: PharmacomStand | undefined): boolean {
  return !s || s.redenen.length > 0;
}

/** Heeft deze regel een verschil met Pharmacom dat na verrekening overblijft? */
export function heeftVerschil(s: PharmacomStand | undefined): boolean {
  return !!s?.berekening && s.berekening.verschil !== 0;
}

/** Is een overschot (deels) weggestreept tegen "op recept"? Er kan een echt overschot achter schuilgaan. */
export function isVerrekend(s: PharmacomStand | undefined): boolean {
  return !!s?.berekening && s.berekening.verrekend > 0;
}

/** "+1 verp. · −12 los", "gelijk", of "niet berekend" als de som niet betrouwbaar is */
export function verschilTekst(s: PharmacomStand): string {
  const b = s.berekening;
  if (!b) return 'niet berekend';
  return b.verschil ? hoeveelheidTekst(b.verschil, b.verpakking, true) : 'gelijk';
}

/** Wat er met "op recept" is gebeurd: ["1 verp. ligt klaar voor recept", "2 verp. in bestelling"] */
export function receptTekst(s: PharmacomStand): string[] {
  const b = s.berekening;
  if (!b) return s.opRecept > 0 ? [`${getalTekst(s.opRecept)} op recept`] : [];
  const t: string[] = [];
  if (b.verrekend) t.push(`${hoeveelheidTekst(b.verrekend, b.verpakking)} ligt klaar voor recept`);
  if (b.inBestelling) t.push(`${hoeveelheidTekst(b.inBestelling, b.verpakking)} in bestelling`);
  return t;
}

/** "1 verp. vervallen, afboeken": dit deel van het verschil komt door de vervaldatum */
export function afboekTekst(s: PharmacomStand): string[] {
  const b = s.berekening;
  return b?.vervallen ? [`${hoeveelheidTekst(b.vervallen, b.verpakking)} vervallen`] : [];
}

/** Productregels met hun Pharmacom-stand erbij. */
export function metStand(regels: ProductRegel[], v: Vergelijking | undefined): ProductRegel[] {
  return v ? regels.map((r) => ({ ...r, pharmacom: v.stand.get(r.sleutel) })) : regels;
}
