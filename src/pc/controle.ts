/**
 * Controleren en goedkeuren op de pc. Zuivere functies. Het rekenen zelf zit in voorraadvergelijking.ts en rekenregel.ts.
 *
 * Alleen een regel met een zeker verschil is goed te keuren. Bij twijfel hoort hij bij "Handmatig bekijken". Wat in
 * Pharmacom staat maar niet is geteld, staat apart en krijgt nooit een doelstand: niet gescand is niet nul.
 */
import type { Stand } from '../koppel/bericht';
import { maakOverzicht, peildatum, type ProductRegel } from '../lib/overzicht';
import type { ProductInfo } from '../lib/products';
import { splits, type Berekening } from '../lib/rekenregel';
import { bezetteArtikelen, regelStand, type LogRegel } from './runner/logboek';
import type { InventarisRegel } from '../lib/types';
import {
  heeftVerschil,
  isHandmatig,
  isVerrekend,
  koppel,
  metStand,
  vergelijk,
  voorgesteldeLokaties,
  type Vergelijking,
} from '../lib/voorraadvergelijking';

export type Tab = 'verschillen' | 'gelijk' | 'verrekend' | 'niet_geteld' | 'handmatig' | 'verwerkt';

export interface Goedkeuring {
  op: number;
  /** alles waarop de goedkeuring is gebaseerd; verandert er iets, dan geldt hij niet meer */
  vinger: string;
  vervallen?: boolean;
}

/** Niet in een opdracht. Geldt alleen voor precies dit verschil: verandert er iets, dan beoordeelt de gebruiker het opnieuw. */
export type Afwijzing = Pick<Goedkeuring, 'op' | 'vinger'>;

/** Eén mutatie in Pharmacom, met de mutatiesoort die je daar intypt. In deze volgorde uitvoeren. */
export type Boeking =
  /** herinventarisatie: de nieuwe stand */
  | { soort: 'HI'; stand: { verp: number; los: number } }
  /** vervallen: het aantal dat eraf gaat; in Pharmacom volle verpakkingen, losse stuks en dan A van Af */
  | { soort: 'VV'; aantal: { verp: number; los: number } };

/** Eerst het telverschil, dan het vervallen deel. Samen komen ze altijd uit op de doelstand. */
export function boekingen(b: Berekening): Boeking[] {
  const uit: Boeking[] = [];
  const naTelling = b.doelstand + b.vervallen;
  if (Math.abs(naTelling - b.pharmacom) > 1e-6) uit.push({ soort: 'HI', stand: splits(naTelling, b.verpakking) });
  if (b.vervallen) uit.push({ soort: 'VV', aantal: splits(b.vervallen, b.verpakking) });
  return uit;
}

export interface OpdrachtRegel {
  regelnummer: string;
  internNummer: string;
  naam: string;
  /** zoals in het overzicht, bijv. "30ST" */
  verpakkingTekst?: string;
  /** verpakkingsgrootte; de aantallen hieronder zijn in dezelfde eenheid (stuks, ml, g) */
  verpakking: number;
  lokatie: string;
  /** laatste doosje van dit product gescand */
  geteldOp: number;
  verwacht: { verp: number; los: number };
  opRecept: number;
  geteld: number;
  vervallen: number;
  verschil: number;
  doelstand: { verp: number; los: number };
  /** ontbreekt in opdrachten van voor de aparte boeking van vervallen; die zijn niet uit te voeren */
  boekingen?: Boeking[];
  /** waar het is geteld; per plek, zodat later te zien is of alle plekken zijn geteld */
  plekken: { lade: string; vak: string; doosjes: number; geteldOp: number }[];
}
export interface Opdracht {
  nummer: string;
  gemaakt: number;
  rapportTijd: number;
  tellingId: string;
  tellingNaam: string;
  regels: OpdrachtRegel[];
  /** ingetrokken: nooit meer uitvoeren */
  ingetrokken?: number;
  /** uit de lijst gehaald, maar bewaard omdat er al iets van is verwerkt: zo wordt niets twee keer geboekt */
  verwijderd?: number;
}

export interface ControleRegel {
  regel: ProductRegel;
  /** 'verwerkt': dit verschil is al geboekt; het staat dan alleen nog bij Verwerkt */
  tab: Exclude<Tab, 'niet_geteld'>;
  vinger: string;
  groot: boolean;
  opiaat: boolean;
  /** nummer van een opdracht waar dit artikel al in staat */
  inOpdracht?: string;
  goedgekeurd: boolean;
  /** was goedgekeurd, maar daarna is er iets veranderd */
  goedkeuringVervallen: boolean;
  afgewezen: boolean;
  afwijzingVervallen: boolean;
}

/** "16-12-2026 17:11" → tijdstip */
export function rapportTijd(s?: string): number | undefined {
  const m = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(s ?? '');
  if (!m) return undefined;
  const [d, mnd, j, u, min] = m.slice(1).map(Number);
  const t = new Date(j, mnd - 1, d, u, min);
  return t.getMonth() === mnd - 1 && t.getDate() === d ? t.getTime() : undefined;
}

/** Eerste gescande doosje; zonder doosjes het moment waarop de telling is gemaakt. */
export function beginTelling(s: Stand): number {
  return s.dozen.reduce((t, d) => Math.min(t, d.gescand), s.dozen.length ? Infinity : s.telling.gemaakt);
}

export function rapportWaarschuwingen(tijd: number | undefined, begin: number, nu: number, maxUren: number): string[] {
  if (tijd === undefined) return ['Van dit overzicht is niet bekend wanneer het is gemaakt.'];
  const uit: string[] = [];
  // het rapport heeft alleen minuten: zelfde minuut telt niet als ouder
  if (tijd + 60_000 <= begin)
    uit.push('Dit overzicht is gemaakt voordat de telling begon. Wat daartussen is afgeleverd, lijkt nu een verschil.');
  if (tijd > nu + 60_000) uit.push('De tijd van dit overzicht ligt in de toekomst. Controleer de klok van deze pc.');
  if (nu - tijd > maxUren * 3_600_000) uit.push(`Dit overzicht is ouder dan ${String(maxUren).replace('.', ',')} uur.`);
  return uit;
}

// ---- opiaten --------------------------------------------------------------------------------

export interface Opiaten {
  /** false = er is geen betrouwbaar gegeven; dan mag er geen opdracht gemaakt worden */
  bekend: boolean;
  intnrs: Set<string>;
}
/**
 * Alleen uit wat de gebruiker heeft aangewezen: opiaatlokaties in dit overzicht, en de eigen lijst. Nooit op naam.
 * Een aangewezen lokatie die in dit overzicht ontbreekt, zegt niets: dan is het gegeven er niet.
 */
export function opiaten(inventaris: InventarisRegel[], lokaties: string[], lijst: string[]): Opiaten {
  const op = inventaris.filter((r) => lokaties.includes(r.lokatie));
  const alleLokaties = lokaties.length > 0 && lokaties.every((l) => op.some((r) => r.lokatie === l));
  const bekend = lokaties.length ? alleLokaties : lijst.length > 0;
  return { bekend, intnrs: new Set([...lijst, ...op.map((r) => r.intnr)]) };
}

// ---- regels ---------------------------------------------------------------------------------

function vingerafdruk(r: ProductRegel, b: Berekening | undefined): string {
  return JSON.stringify([
    r.pharmacom?.artikelen.map((a) => a.intnr),
    r.pharmacom?.lokaties,
    b && [b.verpakking, b.geteld, b.pharmacom, b.opRecept, b.vervallen, b.verschil, b.doelstand],
    r.dozen
      .map((d) => [d.id, d.vakId, d.status, d.telStatus, d.aantal ?? null, d.expiry ?? null])
      .sort((x, y) => (String(x[0]) < String(y[0]) ? -1 : 1)),
  ]);
}

/** Het vervallen aantal krijgt een eigen boeking (VV) en moet dus vaststaan; op de telefoon hoeft dat niet. */
function metVervallenTwijfel(r: ProductRegel): ProductRegel {
  const onzeker = r.dozen.some(
    (d) => r.vervallenIds.has(d.id) && d.status !== 'vol' && !(d.status === 'aangebroken' && d.telStatus === 'geteld'),
  );
  if (!onzeker || !r.pharmacom) return r;
  const redenen = [...r.pharmacom.redenen, 'vervallen doosje: nog niet zeker hoeveel erin zit'];
  return { ...r, pharmacom: { ...r.pharmacom, redenen } };
}

/**
 * Is precies dit verschil al geboekt? Alleen als de aantallen nog dezelfde zijn en het overzicht van voor de boeking is.
 * Komt er een doosje bij, of blijkt uit een nieuw overzicht weer een verschil, dan blijft de regel bij Verschillen staan.
 */
function isVerwerkt(r: ProductRegel, opdrachten: Opdracht[], log: LogRegel[], tellingId: string, tijd: number | undefined): boolean {
  const s = r.pharmacom;
  const b = s?.berekening;
  if (!s || !b || tijd === undefined) return false;
  const doel = splits(b.doelstand, b.verpakking);
  return opdrachten
    .filter((o) => o.tellingId === tellingId)
    .flatMap((o) => o.regels)
    .some((x) => {
      if (!s.artikelen.some((a) => a.intnr === x.internNummer) || !s.lokaties.includes(x.lokatie)) return false;
      if (x.geteld !== b.geteld || x.vervallen !== b.vervallen || x.doelstand.verp !== doel.verp || x.doelstand.los !== doel.los)
        return false;
      const stand = regelStand(log, x.regelnummer);
      return stand.staat === 'verwerkt' && tijd <= stand.op!;
    });
}

const artikelSleutel = (intnr: string, lokatie: string) => `${intnr}|${lokatie}`;

export interface Controle {
  regels: ControleRegel[];
  vergelijking: Vergelijking;
  lokaties: string[];
  /** niet meegenomen lokaties waar getelde producten uitsluitend op staan, met het aantal producten */
  alleenOp: Map<string, number>;
}

export function controleer(i: {
  stand: Stand;
  inventaris: InventarisRegel[];
  assortiment: Map<string, string>;
  /** leeg = de lokaties die bij de telling lijken te horen */
  lokaties?: string[];
  goedkeuringen: Record<string, Goedkeuring>;
  afwijzingen?: Record<string, Afwijzing>;
  opiaten: Opiaten;
  opdrachten: Opdracht[];
  /** van de autorunner */
  log?: LogRegel[];
  rapportTijd?: number;
  grootVanaf: number;
}): Controle {
  const { telling, dozen, vakken, producten } = i.stand;
  const basis = maakOverzicht(
    dozen.map((d) => ({ ...d, tellingId: telling.id })),
    new Map<string, ProductInfo>(producten.map((p) => [p.gtin, { ...p, handmatig: false }])),
    vakken.map((v) => ({ ...v, tellingId: telling.id })),
    {},
    peildatum(telling),
  );
  let lokaties = i.lokaties;
  if (!lokaties) {
    const k = koppel(basis, i.inventaris, i.assortiment);
    lokaties = voorgesteldeLokaties(i.inventaris.filter((r) => k.has(r.intnr)));
  }
  const vergelijking = vergelijk(basis, i.inventaris, i.assortiment, lokaties);
  const inOpdracht = bezetteArtikelen(i.opdrachten, i.log ?? [], telling.id, i.rapportTijd);
  const regels = metStand(basis, vergelijking)
    .map(metVervallenTwijfel)
    .map((regel): ControleRegel => {
      const s = regel.pharmacom;
      const b = s?.berekening;
      const verschil = () => (isVerwerkt(regel, i.opdrachten, i.log ?? [], telling.id, i.rapportTijd) ? 'verwerkt' : 'verschillen');
      const tab = isHandmatig(s) ? 'handmatig' : heeftVerschil(s) ? verschil() : isVerrekend(s) ? 'verrekend' : 'gelijk';
      const vinger = vingerafdruk(regel, b);
      const g = i.goedkeuringen[regel.sleutel];
      const opiaat = !!s?.artikelen.some((a) => i.opiaten.intnrs.has(a.intnr));
      const nr = s?.artikelen.flatMap((a) => s.lokaties.map((l) => inOpdracht.get(artikelSleutel(a.intnr, l)))).find(Boolean);
      const teBeoordelen = tab === 'verschillen' && !opiaat && !nr;
      const af = i.afwijzingen?.[regel.sleutel];
      const afgewezen = !!af && af.vinger === vinger && teBeoordelen;
      const geldig = !!g && !g.vervallen && g.vinger === vinger && teBeoordelen && !afgewezen;
      return {
        regel,
        tab,
        vinger,
        groot: !!b && Math.max(Math.abs(b.verschil + b.vervallen), Math.abs(b.verschil)) > i.grootVanaf * b.verpakking,
        opiaat,
        inOpdracht: nr,
        goedgekeurd: geldig,
        goedkeuringVervallen: !!g && !geldig && !nr,
        afgewezen,
        afwijzingVervallen: !!af && !afgewezen && teBeoordelen,
      };
    });
  const alleenOp = new Map<string, number>();
  for (const { regel } of regels) {
    const s = regel.pharmacom;
    if (!s || s.lokaties.length) continue;
    const nrs = new Set(s.artikelen.map((a) => a.intnr));
    for (const l of new Set(i.inventaris.filter((a) => nrs.has(a.intnr)).map((a) => a.lokatie)))
      alleenOp.set(l, (alleenOp.get(l) ?? 0) + 1);
  }
  return { regels, vergelijking, lokaties, alleenOp };
}

export const isGoedTeKeuren = (r: ControleRegel) => r.tab === 'verschillen' && !r.opiaat && !r.inOpdracht && !r.goedgekeurd && !r.afgewezen;

/** Goedkeuringen die niet meer kloppen. Ze blijven vervallen, ook als het aantal later weer hetzelfde wordt. */
export function verlopenGoedkeuringen(regels: ControleRegel[], goedkeuringen: Record<string, Goedkeuring>): string[] {
  const per = new Map(regels.map((r) => [r.regel.sleutel, r]));
  return Object.entries(goedkeuringen)
    .filter(([k, g]) => !g.vervallen && !per.get(k)?.goedgekeurd && !per.get(k)?.inOpdracht)
    .map(([k]) => k);
}

// ---- opdracht -------------------------------------------------------------------------------

export function opdrachtNummer(nu: number, willekeurig = crypto.getRandomValues(new Uint8Array(3))): string {
  const d = new Date(nu);
  const t = (n: number) => String(n).padStart(2, '0');
  const staart = [...willekeurig]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `${d.getFullYear()}${t(d.getMonth() + 1)}${t(d.getDate())}-${t(d.getHours())}${t(d.getMinutes())}-${staart}`;
}

/** Legt de goedgekeurde regels vast. Gooit een fout zodra er iets ontbreekt: nooit een halve opdracht. */
export function maakOpdracht(i: {
  stand: Stand;
  regels: ControleRegel[];
  inventaris: InventarisRegel[];
  opiaten: Opiaten;
  rapportTijd: number | undefined;
  nu: number;
}): Opdracht {
  if (!i.opiaten.bekend) throw new Error('Geef eerst aan welke artikelen opiaten zijn.');
  if (i.rapportTijd === undefined) throw new Error('Van het overzicht is niet bekend wanneer het is gemaakt.');
  const goed = i.regels.filter((r) => r.goedgekeurd);
  if (!goed.length) throw new Error('Er zijn geen goedgekeurde regels.');
  const nummer = opdrachtNummer(i.nu);
  const vakNaam = new Map(i.stand.vakken.map((v) => [v.id, v.naam]));
  const regels = goed.map(({ regel, opiaat, tab }, n): OpdrachtRegel => {
    const s = regel.pharmacom;
    const b = s?.berekening;
    if (!s || !b || opiaat || tab !== 'verschillen' || s.artikelen.length !== 1 || s.lokaties.length !== 1)
      throw new Error(`${regel.naam} kan niet in een opdracht.`);
    const [{ intnr, naam }] = s.artikelen;
    const [lokatie] = s.lokaties;
    const plekken = new Map<string, OpdrachtRegel['plekken'][number]>();
    for (const d of regel.dozen) {
      const vak = vakNaam.get(d.vakId) ?? '?';
      const p = plekken.get(d.vakId) ?? { lade: /^Lade (.+?) – vak/.exec(vak)?.[1] ?? vak, vak, doosjes: 0, geteldOp: 0 };
      p.doosjes++;
      p.geteldOp = Math.max(p.geteldOp, d.gescand);
      plekken.set(d.vakId, p);
    }
    return {
      regelnummer: `${nummer}-${String(n + 1).padStart(3, '0')}`,
      internNummer: intnr,
      naam,
      verpakkingTekst: i.inventaris.find((a) => a.intnr === intnr && a.lokatie === lokatie)?.verpakkingTekst,
      verpakking: b.verpakking,
      lokatie,
      geteldOp: Math.max(...regel.dozen.map((d) => d.gescand)),
      verwacht: { verp: s.vol, los: s.los },
      opRecept: b.opRecept,
      geteld: b.geteld,
      vervallen: b.vervallen,
      verschil: b.verschil,
      doelstand: splits(b.doelstand, b.verpakking),
      boekingen: boekingen(b),
      plekken: [...plekken.values()],
    };
  });
  return { nummer, gemaakt: i.nu, rapportTijd: i.rapportTijd, tellingId: i.stand.telling.id, tellingNaam: i.stand.telling.naam, regels };
}

/** Volgorde op voorraad in Pharmacom; zonder keuze blijft het op naam. */
export type Volgorde = 'hoog' | 'laag' | undefined;

/** Volle verpakkingen eerst, dan losse stuks. Wat niet in Pharmacom is gevonden staat altijd onderaan: onbekend is niet nul. */
export function opVoorraad<T>(rijen: T[], volgorde: Volgorde, stand: (r: T) => { vol: number; los: number } | undefined): T[] {
  if (!volgorde) return rijen;
  const kant = volgorde === 'hoog' ? -1 : 1;
  return [...rijen].sort((x, y) => {
    const [a, b] = [stand(x), stand(y)];
    if (!a || !b) return Number(!a) - Number(!b);
    return kant * (a.vol - b.vol || a.los - b.los);
  });
}
