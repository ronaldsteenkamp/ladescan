/**
 * Telling vergelijken met de voorraadstand uit een Pharmacom-inventarisatie-overzicht. Zuivere functies.
 *
 * Koppelen van een Pharmacom-artikel aan een productregel van de telling, in deze volgorde:
 *  1. intern nummer → ZI-nummer uit het ingelezen Pharmacom-assortiment (exact);
 *  2. kontrolenummer als RVG-nummer + verpakkingsgrootte (alleen als er precies één regel past);
 *  3. exacte naam + verpakkingsgrootte (alleen als er precies één regel past).
 *
 * Alleen de gekozen lokaties tellen mee (de telling dekt bijv. alleen de ladekast). Staat een getelde product
 * in Pharmacom op een andere lokatie, dan staat dat erbij als "elders". OP RECEPT telt niet mee in het verschil.
 */
import type { ProductRegel } from './overzicht';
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
  /** voorraad op lokaties die niet zijn gekozen */
  elders: { lokatie: string; vol: number; los: number }[];
  /** verschil telling − Pharmacom, in volle verpakkingen en losse eenheden (na omrekenen) */
  verschilVerp: number;
  verschilLos: number;
  /** verschil in eenheden (stuks, ml, g), als de verpakkingsgrootte bekend is */
  verschilEenheden?: number;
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
  const nietGeteldPer = new Map<string, NietGeteld>();

  for (const art of inventaris) {
    const k = koppelingen.get(art.intnr);
    const opGekozen = gekozen.has(art.lokatie);
    if (!k) {
      if (opGekozen && (art.vol > 0 || art.los > 0)) {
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
    const s = stand.get(k.sleutel) ?? { vol: 0, los: 0, opRecept: 0, artikelen: [], elders: [], verschilVerp: 0, verschilLos: 0 };
    if (!s.artikelen.some((a) => a.intnr === art.intnr)) s.artikelen.push({ intnr: art.intnr, naam: art.naam, koppeling: k.koppeling });
    if (opGekozen) {
      s.vol += art.vol;
      s.los += art.los;
      s.opRecept += art.opRecept;
    } else if (art.vol > 0 || art.los > 0) {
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
    const v = r.verpakking;
    if (v) {
      // in eenheden rekenen en het verschil weer uitdrukken als volle verpakkingen + los (zelfde teken)
      const d = r.invoerVerp * v + r.invoerLos - (s.vol * v + s.los);
      const teken = Math.sign(d);
      s.verschilEenheden = d;
      s.verschilVerp = teken * Math.floor(Math.abs(d) / v) || 0;
      s.verschilLos = teken * (Math.abs(d) % v) || 0;
    } else {
      s.verschilVerp = r.invoerVerp - s.vol;
      s.verschilLos = r.invoerLos - s.los;
    }
  }

  const nietGeteld = [...nietGeteldPer.values()].sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  return { stand, nietGeteld, nietGevonden };
}

/** Heeft deze regel een verschil met Pharmacom? */
export function heeftVerschil(s: PharmacomStand | undefined): boolean {
  return !!s && (s.verschilVerp !== 0 || s.verschilLos !== 0);
}

/** "+1 verp. · −12 los", "gelijk" */
export function verschilTekst(s: PharmacomStand): string {
  const t = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
  const delen: string[] = [];
  if (s.verschilVerp) delen.push(`${t(s.verschilVerp)} verp.`);
  if (s.verschilLos) delen.push(`${t(s.verschilLos)} los`);
  return delen.length ? delen.join(' · ') : 'gelijk';
}

/** Productregels met hun Pharmacom-stand erbij. */
export function metStand(regels: ProductRegel[], v: Vergelijking | undefined): ProductRegel[] {
  return v ? regels.map((r) => ({ ...r, pharmacom: v.stand.get(r.sleutel) })) : regels;
}
