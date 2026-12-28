/**
 * Gewenste voorraad op de pc: bij welk Pharmacom-artikel hoort een wens, welke status heeft hij, en is hij daarna door
 * Pharmacom overschreven? Zuivere functies. Alles wat we moeten onthouden staat bij de wens zelf: het overzicht wordt
 * steeds vervangen, en opdrachten en logboek verdwijnen na de bewaartermijn.
 *
 * Er wordt niets geraden. Is niet zeker om welk artikel het gaat, dan is de status "Handmatig bekijken", met de reden.
 */
import type { AssortimentArtikel, InventarisRegel } from '../lib/types';
import { huidigeInstelling, zekerIntnr, type HuidigeInstelling } from '../lib/wensartikel';
import type { Wens } from '../lib/wensen';
import type { ParameterLog, ParameterRegel } from './runner/parameters';

/** De drie waarden zoals ze in Pharmacom staan of moeten komen (rubriek 12, 13 en 14). */
export interface Instelling {
  minimum: number;
  wijze: 'A' | 'H';
  hoeveelheid: number;
}
export interface WensRecord {
  /** het id van de wens */
  id: string;
  wens: Wens;
  /** alles waarop de goedkeuring is gebaseerd; verandert er iets, dan geldt hij niet meer */
  goedkeuring?: { op: number; vinger: string };
  /** geldt zolang de wens niet wordt gewijzigd */
  afgewezen?: { op: number; gewijzigd: number };
  /** nummer van de lopende opdracht waar deze wens in staat */
  opdracht?: string;
  /** misschien opgeslagen, misschien niet: nooit vanzelf opnieuw proberen */
  onzeker?: { op: number; oud?: HuidigeInstelling };
  /** de autorunner kon het niet doen; geldt tot de wens wordt gewijzigd of iemand het opnieuw wil proberen */
  mislukt?: { op: number; tekst: string; gewijzigd: number };
  /** het laatst door de autorunner in Pharmacom gelezen */
  gelezen?: { op: number; intnr: string; waarde: Instelling };
  /** de laatste keer dat dit in Pharmacom is ingesteld */
  ingesteld?: { op: number; intnr: string; oud?: HuidigeInstelling; nieuw: Instelling; door: 'zelf' | 'autorunner' | 'stond_al' };
  /** daarna stond er iets anders in Pharmacom. `actief`: nu nog; `aantal`: hoe vaak dat al is gebeurd */
  overschreven?: { aantal: number; op: number; waarde: HuidigeInstelling; actief: boolean };
  /** tijd van het nieuwste overzicht waarmee is vergeleken */
  bekekenTot?: number;
  /** laatste keer dat iemand zei dat de wens nog klopt */
  nogGewenst?: number;
}

export const WENS_STATUS = {
  nieuw: 'Nieuw',
  goedgekeurd: 'Goedgekeurd',
  in_opdracht: 'In opdracht',
  ingesteld: 'Ingesteld',
  overschreven: 'Overschreven',
  handmatig: 'Handmatig bekijken',
  afgewezen: 'Afgewezen',
} as const;
export type WensStatus = keyof typeof WENS_STATUS;

export interface WensRegel {
  record: WensRecord;
  wens: Wens;
  status: WensStatus;
  naam: string;
  verpakkingTekst?: string;
  verpakking?: number;
  /** alleen als het zeker is */
  intnr?: string;
  /** uit het ingelezen overzicht, of nieuwer: door de autorunner gelezen */
  huidig?: HuidigeInstelling;
  /** wanneer de autorunner `huidig` las; undefined = uit het overzicht */
  huidigGelezen?: number;
  /** goedgekeurd, en sindsdien niet veranderd */
  goedgekeurd: boolean;
  /** waarom iemand dit zelf moet bekijken */
  redenen: string[];
  opiaat: boolean;
  /** was goedgekeurd, maar daarna is er iets veranderd */
  goedkeuringVervallen: boolean;
  /** al een half jaar niet gewijzigd of bevestigd */
  oud: boolean;
}

/** De drie waarden, of undefined zolang er nog iets ontbreekt. */
export const volledig = (w: Wens): Instelling | undefined =>
  w.hoeveelheid === undefined ? undefined : { minimum: w.minimum, wijze: w.wijze, hoeveelheid: w.hoeveelheid };

/** Staat het zo in Pharmacom? 'onbekend' als het overzicht niet alle waarden geeft en de rest wel klopt. */
export function vergelijkInstelling(nu: HuidigeInstelling | undefined, w: Instelling): 'gelijk' | 'anders' | 'onbekend' {
  if (!nu) return 'onbekend';
  if (nu.minimum !== w.minimum || (nu.wijze !== undefined && nu.wijze !== w.wijze)) return 'anders';
  if (nu.hoeveelheid !== undefined && nu.hoeveelheid !== w.hoeveelheid) return 'anders';
  return nu.wijze === undefined || nu.hoeveelheid === undefined ? 'onbekend' : 'gelijk';
}

/** "minimum 1, vaste hoeveelheid 2" */
export function instellingTekst(h: HuidigeInstelling): string {
  const n = h.hoeveelheid ?? '?';
  const wijze =
    h.wijze === 'A' ? `aanvullen tot ${n}` : h.wijze === 'H' ? `vaste hoeveelheid ${n}` : `bestelwijze ${h.wijze ?? 'onbekend'}`;
  return `minimum ${h.minimum}, ${wijze}`;
}

export const wensVinger = (w: Wens, intnr: string): string =>
  JSON.stringify([intnr, w.minimum, w.wijze, w.hoeveelheid, w.reden ?? null, w.gewijzigd]);

export const zelfdeInstelling = (a: Instelling, b: Instelling | undefined) =>
  !!b && a.minimum === b.minimum && a.wijze === b.wijze && a.hoeveelheid === b.hoeveelheid;

function halfJaarNa(t: number): number {
  const d = new Date(t);
  d.setMonth(d.getMonth() + 6);
  return d.getTime();
}

export interface WensGegevens {
  inventaris: InventarisRegel[];
  assortiment: Pick<AssortimentArtikel, 'zi' | 'intnr' | 'naam'>[];
  /** producten uit de ontvangen tellingen */
  producten: { gtin: string; naam: string; zi?: string; prk?: string; onbekend: boolean }[];
  opiaten: Set<string>;
  /** wanneer het ingelezen overzicht is gemaakt */
  overzichtTijd?: number;
  nu: number;
}

/** Alle geldende wensen met hun status. Ingetrokken wensen staan er niet bij. */
export function wensRegels(records: WensRecord[], g: WensGegevens): WensRegel[] {
  const intnrZi = new Map<string, string>();
  for (const a of g.assortiment) if (a.intnr && !intnrZi.has(a.intnr)) intnrZi.set(a.intnr, a.zi);
  const perIntnr = new Map<string, InventarisRegel>();
  for (const r of g.inventaris) if (!perIntnr.has(r.intnr)) perIntnr.set(r.intnr, r);
  const perZi = new Map(g.assortiment.map((a) => [a.zi, a]));
  const bekend = g.producten.filter((p) => !p.onbekend);

  const isAfgewezen = (r: WensRecord) => r.afgewezen?.gewijzigd === r.wens.gewijzigd;
  const basis = records
    .filter((r) => r.wens.ingetrokken === undefined)
    .map((record) => {
      const { wens } = record;
      const product = bekend.find((p) => (wens.gtin && p.gtin === wens.gtin) || (wens.zi && p.zi === wens.zi));
      const zi = wens.zi ?? product?.zi;
      const volgensLijst = zekerIntnr(zi, intnrZi);
      const redenen: string[] = [];
      let intnr = wens.intnr ?? volgensLijst;
      const ziVanNr = wens.intnr && intnrZi.get(wens.intnr);
      if (wens.intnr && zi && ((ziVanNr && ziVanNr !== zi) || (volgensLijst && volgensLijst !== wens.intnr))) {
        redenen.push(`intern nummer ${wens.intnr} hoort in het assortiment bij een ander artikel`);
        intnr = undefined;
      } else if (!intnr)
        redenen.push(g.assortiment.length ? 'geen intern nummer gevonden in het assortiment' : 'er is nog geen assortiment ingelezen');
      const art = intnr ? perIntnr.get(intnr) : undefined;
      const naam = art?.naam ?? (zi && perZi.get(zi)?.naam) ?? product?.naam ?? `Onbekend artikel (${zi ?? wens.gtin ?? wens.intnr})`;
      return { record, wens, intnr, redenen, naam, verpakkingTekst: art?.verpakkingTekst, verpakking: art?.verpakking };
    });
  const aantal = new Map<string, number>();
  for (const b of basis) if (b.intnr && !isAfgewezen(b.record)) aantal.set(b.intnr, (aantal.get(b.intnr) ?? 0) + 1);

  return basis
    .map((b): WensRegel => {
      const { record: r, wens, intnr, redenen } = b;
      if (intnr && aantal.get(intnr)! > 1) redenen.push('er is nog een wens voor hetzelfde artikel');
      if (r.mislukt?.gewijzigd === wens.gewijzigd) redenen.push(r.mislukt.tekst.replace(/\.$/, ''));
      // tijdens de ronde staat er al even dat het onzeker is; dat is pas iets voor de gebruiker als hij klaar is
      if (r.onzeker && !r.opdracht) redenen.push('niet zeker of dit is opgeslagen; kijk het na met Alleen controleren');
      const doel = volledig(wens);
      const goed = !!intnr && !!doel && r.goedkeuring?.vinger === wensVinger(wens, intnr);
      // telt alleen zolang de wens nog dezelfde waarden heeft
      const klaar = !!r.ingesteld && r.ingesteld.intnr === intnr && zelfdeInstelling(r.ingesteld.nieuw, doel);
      const status: WensStatus = isAfgewezen(r)
        ? 'afgewezen'
        : redenen.length
          ? 'handmatig'
          : r.opdracht
            ? 'in_opdracht'
            : klaar
              ? r.overschreven?.actief
                ? 'overschreven'
                : 'ingesteld'
              : goed
                ? 'goedgekeurd'
                : 'nieuw';
      const gelezen = r.gelezen && r.gelezen.intnr === intnr && r.gelezen.op > (g.overzichtTijd ?? 0) ? r.gelezen : undefined;
      return {
        ...b,
        status,
        goedgekeurd: goed,
        huidig: gelezen?.waarde ?? huidigeInstelling(intnr, g.inventaris),
        huidigGelezen: gelezen?.op,
        opiaat: !!intnr && g.opiaten.has(intnr),
        goedkeuringVervallen: !!r.goedkeuring && !goed && status === 'nieuw',
        oud: status !== 'afgewezen' && g.nu >= halfJaarNa(Math.max(wens.gewijzigd, r.nogGewenst ?? 0)),
      };
    })
    .sort((x, y) => x.naam.localeCompare(y.naam, 'nl') || (x.record.id < y.record.id ? -1 : 1));
}

export const isWensGoedTeKeuren = (r: WensRegel): boolean => r.status === 'nieuw' && !!volledig(r.wens);

/** Vergelijkt met een overzicht van `tijd`. Een overzicht van vóór het instellen, of een ouder dan het vorige, telt niet. */
export function bewaak(r: WensRecord, inventaris: InventarisRegel[], tijd: number): WensRecord {
  const { ingesteld: i, wens } = r;
  if (!i || wens.ingetrokken !== undefined || !zelfdeInstelling(i.nieuw, volledig(wens))) return r;
  if (tijd <= i.op || tijd <= (r.bekekenTot ?? 0)) return r;
  return beoordeel(r, i.nieuw, huidigeInstelling(i.intnr, inventaris), tijd);
}

function beoordeel(r: WensRecord, doel: Instelling, nu: HuidigeInstelling | undefined, tijd: number): WensRecord {
  const uitslag = vergelijkInstelling(nu, doel);
  if (!nu || uitslag === 'onbekend') return r;
  const vorige = r.overschreven;
  if (uitslag === 'gelijk') return { ...r, bekekenTot: tijd, ...(vorige && { overschreven: { ...vorige, actief: false } }) };
  return {
    ...r,
    bekekenTot: tijd,
    overschreven: vorige?.actief ? { ...vorige, waarde: nu } : { aantal: (vorige?.aantal ?? 0) + 1, op: tijd, waarde: nu, actief: true },
  };
}

/** Iemand heeft het zelf in Pharmacom gezet. Een volgend overzicht laat zien of het zo blijft. */
export function zelfIngesteld(r: WensRecord, intnr: string, oud: HuidigeInstelling | undefined, nu: number): WensRecord {
  const nieuw = volledig(r.wens);
  if (!nieuw) throw new Error('Vul eerst alle waarden in.');
  const { onzeker: _, mislukt: __, ...rest } = r;
  return {
    ...rest,
    ingesteld: { op: nu, intnr, nieuw, door: 'zelf', ...(oud && { oud }) },
    ...(r.overschreven && { overschreven: { ...r.overschreven, actief: false } }),
  };
}

/**
 * Wat een logboekregel van de autorunner voor de wens betekent. Vlak voor het opslaan wordt hij onzeker; dat gaat er pas af
 * als de waarden zijn teruggelezen. Valt de pc tussendoor uit, dan staat dat er dus al.
 */
export function pasLogToe(r: WensRecord, l: ParameterLog, regel: Pick<ParameterRegel, 'internNummer'>): WensRecord {
  const { op, oud, nieuw, uitslag } = l;
  const intnr = regel.internNummer;
  if (l.soort === 'opslaan') return { ...r, onzeker: { op, oud } };
  if (l.soort !== 'regel') return r;
  const { opdracht: _, ...vrij } = r;
  if (uitslag === 'overgeslagen') return vrij;
  if (uitslag === 'handmatig') return { ...vrij, mislukt: { op, tekst: l.tekst!, gewijzigd: r.wens.gewijzigd } };
  const { onzeker, mislukt: __, ...basis } = vrij;
  const rust = r.overschreven && { overschreven: { ...r.overschreven, actief: false } };
  if (uitslag === 'ingesteld')
    return {
      ...basis,
      ...rust,
      gelezen: { op, intnr, waarde: nieuw! },
      bekekenTot: op,
      ingesteld: { op, intnr, oud, nieuw: nieuw!, door: 'autorunner' },
    };
  const stand: WensRecord = { ...basis, gelezen: { op, intnr, waarde: oud! } };
  const { ingesteld: i } = r;
  const doel = volledig(r.wens);
  const gelijk = zelfdeInstelling(oud!, doel);
  if (onzeker) {
    // nu is duidelijk of het opslaan is gelukt; zo niet, dan geldt de goedkeuring nog
    if (!gelijk) return stand;
    return { ...stand, ...rust, bekekenTot: op, ingesteld: { op, intnr, oud: onzeker.oud, nieuw: oud!, door: 'autorunner' } };
  }
  if (i?.intnr === intnr && zelfdeInstelling(i.nieuw, doel)) return beoordeel(stand, i.nieuw, oud, op);
  if (uitslag === 'al_goed') return { ...stand, ...rust, bekekenTot: op, ingesteld: { op, intnr, nieuw: oud!, door: 'stond_al' } };
  return stand;
}

const plat = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Zoekt in het overzicht op naam (alle woorden) of intern nummer; elk artikel één keer, ook als het op meer lokaties staat. */
export function zoekInOverzicht(inventaris: InventarisRegel[], vraag: string, max = 20): InventarisRegel[] {
  const woorden = plat(vraag).split(/\s+/).filter(Boolean);
  if (woorden.join('').length < 2) return [];
  const uit = new Map<string, InventarisRegel>();
  for (const r of inventaris)
    if (!uit.has(r.intnr) && (plat(r.intnr) === woorden.join('') || woorden.every((w) => plat(r.naam).includes(w)))) uit.set(r.intnr, r);
  return [...uit.values()].sort((a, b) => a.naam.localeCompare(b.naam, 'nl')).slice(0, max);
}

/** Andere merken met dezelfde PRK. Alleen als die van beide bekend is: nooit op naam, en een HPK is per merk. */
export function andereMerken(r: WensRegel, g: WensGegevens): { intnr: string; naam: string; huidig?: HuidigeInstelling }[] {
  if (!r.intnr) return [];
  const prkVanZi = new Map(g.producten.flatMap((p) => (p.zi && p.prk && !p.onbekend ? [[p.zi, p.prk] as const] : [])));
  const prkVan = (intnr: string) => {
    const zi = g.assortiment.find((a) => a.intnr === intnr)?.zi;
    return zi ? prkVanZi.get(zi) : undefined;
  };
  const prk = prkVan(r.intnr);
  if (!prk) return [];
  return g.assortiment
    .filter((a) => a.intnr && a.intnr !== r.intnr && prkVanZi.get(a.zi) === prk)
    .map((a) => ({ intnr: a.intnr!, naam: a.naam, huidig: huidigeInstelling(a.intnr, g.inventaris) }))
    .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
}
