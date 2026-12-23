/**
 * Overzicht per product (ZI-nummer) voor het verwerken in Pharmacom, en de export.
 * Zuivere functies: los te testen.
 */
import { VELDEN } from './csv';
import { vandaagIso } from './expiry';
import { formatExpiry } from './gs1';
import { sterkteSleutel, sterkteUit } from './middelnaam';
import { openTekst, type OpenPunten } from './openpunten';
import type { ProductInfo } from './products';
import { getalTekst, splits, type Berekening } from './rekenregel';
import type { Doos, Eenheid, Vak, VerwerktStand } from './types';
import { verschilTekst, type PharmacomStand } from './voorraadvergelijking';
import { moetOmdraaien } from './vakanalyse';

export { openTekst, type OpenPunten };

export interface ProductRegel {
  sleutel: string;
  naam: string;
  zi?: string;
  rvg?: string;
  verpakking?: number;
  /** eenheid van de verpakkingsgrootte, als de productlijst die noemt */
  eenheid?: Eenheid;
  gtins: string[];
  dozen: Doos[];
  /** volle verpakkingen die nog niet vervallen zijn (incl. nog niet beoordeeld en twijfel) — zo gaat het Pharmacom in */
  vol: number;
  /** aangebroken doosjes */
  aangebroken: number;
  /** losse stuks: getelde stuks in aangebroken doosjes — zo gaat het Pharmacom in */
  stuksAangebroken: number;
  /** over de datum en dus af te boeken; zit niet in vol, aangebroken, stuksAangebroken en totaal */
  vervallen: { vol: number; los: number };
  vervallenIds: Set<string>;
  /** voor Pharmacom: volle verpakkingen, inclusief losse stuks die samen een volle verpakking vormen */
  invoerVerp: number;
  /** voor Pharmacom: losse stuks die overblijven (minder dan één verpakking, als de grootte bekend is) */
  invoerLos: number;
  /** totaal in stuks (vol × verpakking + getelde stuks), als dat te berekenen is */
  totaal?: number;
  vroegsteVervaldatum?: string;
  vakken: string[];
  open: OpenPunten;
  aantalOpen: number;
  verwerkt?: VerwerktStand;
  /** afgevinkt, maar de telling is daarna veranderd */
  gewijzigd: boolean;
  /** stand in Pharmacom (inventarisatie-overzicht) en het verschil, als die is ingelezen en gekoppeld */
  pharmacom?: PharmacomStand;
}

export function regelSleutel(d: Doos, p?: ProductInfo): string {
  if (p?.zi) return `zi:${p.zi}`;
  if (d.gtin) return `gtin:${d.gtin}`;
  const n = `${d.gelezen?.naam ?? ''} ${d.gelezen?.naam && d.gelezen.sterkte ? sterkteSleutel(d.gelezen.sterkte) : ''}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return n ? `naam:${n}` : 'onbekend';
}

const ALS_VOL = new Set(['vol', 'nieuw', 'onbekend', 'twijfel']);
const aantalVol = (ds: Doos[]) => ds.filter((d) => ALS_VOL.has(d.status)).length;
const aantalStuks = (ds: Doos[]) =>
  ds.reduce((s, d) => s + (d.status === 'aangebroken' && (d.telStatus === 'geteld' || d.telStatus === 'twijfel') ? (d.aantal ?? 0) : 0), 0);

/** Peildatum voor vervallen: vandaag, of de dag van afronden, zodat een oude telling later niet verandert. */
export function peildatum(t: { afgerond?: number }): Date {
  return new Date(t.afgerond ?? Date.now());
}

export function maakOverzicht(
  dozen: Doos[],
  producten: Map<string, ProductInfo>,
  vakken: Vak[],
  verwerkt: Record<string, VerwerktStand> = {},
  nu: Date = new Date(),
): ProductRegel[] {
  const vakNaam = new Map(vakken.map((v) => [v.id, v]));
  const groepen = new Map<string, { p?: ProductInfo; dozen: Doos[] }>();
  for (const d of dozen) {
    const p = d.gtin ? producten.get(d.gtin) : undefined;
    const k = regelSleutel(d, p);
    const g = groepen.get(k) ?? { p, dozen: [] };
    if (!g.p && p) g.p = p;
    g.dozen.push(d);
    groepen.set(k, g);
  }
  const vandaag = vandaagIso(nu);
  const isVervallen = (d: Doos) => !!d.expiry && d.expiry < vandaag;
  const regels: ProductRegel[] = [];
  for (const [sleutel, { p, dozen: ds }] of groepen) {
    const verpakking = p?.verpakking ?? ds.map((d) => d.gtin && producten.get(d.gtin)?.verpakking).find((x): x is number => !!x);
    const goed = ds.filter((d) => !isVervallen(d));
    const slecht = ds.filter(isVervallen);
    const vol = aantalVol(goed);
    const aangebrokenD = goed.filter((d) => d.status === 'aangebroken');
    const stuks = aantalStuks(goed);
    const open: OpenPunten = {
      // wat vervallen is, gaat weg: vol of aangebroken maakt dan niet meer uit
      onbekend: goed.filter((d) => d.status === 'nieuw' || d.status === 'onbekend').length,
      twijfel: goed.filter((d) => d.status === 'twijfel').length,
      teTellen: aangebrokenD.filter((d) => d.telStatus === 'wachtrij' || d.telStatus === 'twijfel').length,
      zonderCode: ds.filter(moetOmdraaien).length,
      geenZi: !p?.zi,
    };
    const totaal = vol > 0 && !verpakking ? undefined : vol * (verpakking ?? 0) + stuks;
    const { verp: invoerVerp, los: invoerLos } = pharmacomInvoer(vol, stuks, verpakking);
    const exp = ds
      .map((d) => d.expiry)
      .filter((e): e is string => !!e)
      .sort()[0];
    const g = ds.find((d) => d.gelezen?.naam)?.gelezen;
    // de sterkte erbij, anders heten twee sterktes van hetzelfde middel gelijk
    const gelezenNaam = g?.naam && g.sterkte && !sterkteUit(g.naam) ? `${g.naam} ${g.sterkte}` : g?.naam;
    const naam = p && !p.onbekend ? p.naam : (gelezenNaam ?? p?.naam ?? 'Onbekend product');
    const v = verwerkt[sleutel];
    regels.push({
      sleutel,
      naam,
      zi: p?.zi,
      rvg: p?.rvg ?? ds.find((d) => d.gelezen?.rvg)?.gelezen?.rvg,
      verpakking,
      eenheid: p?.eenheid,
      gtins: [...new Set(ds.map((d) => d.gtin).filter((g): g is string => !!g))],
      dozen: ds,
      vol,
      aangebroken: aangebrokenD.length,
      stuksAangebroken: stuks,
      vervallen: { vol: aantalVol(slecht), los: aantalStuks(slecht) },
      vervallenIds: new Set(slecht.map((d) => d.id)),
      invoerVerp,
      invoerLos,
      totaal,
      vroegsteVervaldatum: exp,
      vakken: [...new Set(ds.map((d) => d.vakId))]
        .sort((a, b) => (vakNaam.get(a)?.volgorde ?? 0) - (vakNaam.get(b)?.volgorde ?? 0))
        .map((id) => vakNaam.get(id)?.naam ?? '?'),
      open,
      aantalOpen: open.onbekend + open.twijfel + open.teTellen + open.zonderCode + (open.geenZi ? 1 : 0),
      verwerkt: v,
      gewijzigd: !!v && (v.vol !== vol || v.stuks !== stuks),
    });
  }
  return regels.sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
}

/** Losse stuks omrekenen: elke volle verpakking aan losse stuks telt als extra verpakking. */
export function pharmacomInvoer(vol: number, los: number, verpakking?: number): { verp: number; los: number } {
  if (!verpakking || verpakking <= 0) return { verp: vol, los };
  return { verp: vol + Math.floor(los / verpakking), los: los % verpakking };
}

/** "2 verp. + 5 los vervallen"; leeg als er niets vervallen is */
export function vervallenTekst(v: ProductRegel['vervallen']): string {
  const t = [v.vol ? `${v.vol} verp.` : '', v.los ? `${getalTekst(v.los)} los` : ''].filter(Boolean).join(' + ');
  return t && `${t} vervallen`;
}

export function verwerktStand(r: ProductRegel): VerwerktStand {
  return { op: Date.now(), vol: r.vol, stuks: r.stuksAangebroken };
}

/** Een aantal eenheden uit de vergelijking, als volle verpakkingen en losse eenheden. */
function deel(r: ProductRegel, veld: keyof Berekening, soort: 'verp' | 'los'): string | undefined {
  const b = r.pharmacom?.berekening;
  return b && getalTekst(splits(b[veld], b.verpakking)[soort]);
}

// ---- Export ----------------------------------------------------------------------

const eenheden = (n?: number) => (n === undefined ? undefined : getalTekst(n));

export const KOLOMMEN: { id: string; titel: string; waarde: (r: ProductRegel) => string | number | undefined }[] = [
  { id: 'zi', titel: 'ZI-nummer', waarde: (r) => r.zi },
  { id: 'rvg', titel: 'RVG', waarde: (r) => r.rvg },
  { id: 'naam', titel: 'Naam', waarde: (r) => r.naam },
  { id: 'gtin', titel: 'GTIN', waarde: (r) => r.gtins.join(' ') },
  { id: 'verpakking', titel: 'Verpakking', waarde: (r) => r.verpakking },
  { id: 'vol', titel: 'Geteld volle verpakkingen', waarde: (r) => r.invoerVerp },
  { id: 'vol_doosjes', titel: 'Volle doosjes (geteld)', waarde: (r) => r.vol },
  { id: 'aangebroken', titel: 'Aangebroken doosjes', waarde: (r) => r.aangebroken },
  { id: 'stuks_aangebroken', titel: 'Geteld losse stuks', waarde: (r) => r.invoerLos },
  { id: 'totaal', titel: 'Totaal stuks (informatief)', waarde: (r) => r.totaal },
  {
    id: 'vervaldatum',
    titel: 'Vroegste vervaldatum',
    waarde: (r) => (r.vroegsteVervaldatum ? formatExpiry(r.vroegsteVervaldatum, true) : undefined),
  },
  { id: 'vervallen_verp', titel: 'Vervallen volle verpakkingen', waarde: (r) => r.vervallen.vol },
  { id: 'vervallen_los', titel: 'Vervallen losse stuks', waarde: (r) => r.vervallen.los },
  { id: 'vakken', titel: 'Vakken', waarde: (r) => r.vakken.join(', ') },
  { id: 'open', titel: 'Open punten', waarde: (r) => openTekst(r.open).join(', ') },
  { id: 'verwerkt', titel: 'Verwerkt', waarde: (r) => (r.verwerkt ? (r.gewijzigd ? 'gewijzigd' : 'ja') : 'nee') },
  { id: 'pharmacom', titel: 'Pharmacom volle verpakkingen', waarde: (r) => r.pharmacom?.vol },
  { id: 'pharmacom_los', titel: 'Pharmacom losse eenheden', waarde: (r) => eenheden(r.pharmacom?.los) },
  { id: 'op_recept', titel: 'Pharmacom op recept', waarde: (r) => eenheden(r.pharmacom?.opRecept) },
  { id: 'verrekend', titel: 'Verrekend met recept (eenheden)', waarde: (r) => eenheden(r.pharmacom?.berekening?.verrekend) },
  { id: 'in_bestelling', titel: 'In bestelling (eenheden)', waarde: (r) => eenheden(r.pharmacom?.berekening?.inBestelling) },
  { id: 'verschil', titel: 'Verschil met Pharmacom', waarde: (r) => (r.pharmacom ? verschilTekst(r.pharmacom) : undefined) },
  { id: 'doel_verp', titel: 'Doelstand volle verpakkingen', waarde: (r) => deel(r, 'doelstand', 'verp') },
  { id: 'doel_los', titel: 'Doelstand losse eenheden', waarde: (r) => deel(r, 'doelstand', 'los') },
  { id: 'handmatig', titel: 'Handmatig bekijken', waarde: (r) => r.pharmacom?.redenen.join(', ') },
];

export function csvVeld(v: string | number | undefined, scheiding: string): string {
  if (v === undefined || v === null) return '';
  const s = String(v);
  return s.includes(scheiding) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function naarCsv(kop: string[], rijen: (string | number | undefined)[][], scheiding: string): string {
  return [kop, ...rijen].map((r) => r.map((v) => csvVeld(v, scheiding)).join(scheiding)).join('\r\n') + '\r\n';
}

export function overzichtCsv(regels: ProductRegel[], kolommen: string[], scheiding: string): string {
  const k = KOLOMMEN.filter((c) => kolommen.includes(c.id));
  return naarCsv(
    k.map((c) => c.titel),
    regels.map((r) => k.map((c) => c.waarde(r))),
    scheiding,
  );
}

const STATUS_TEKST: Record<Doos['status'], string> = {
  nieuw: 'niet beoordeeld',
  vol: 'vol',
  aangebroken: 'aangebroken',
  twijfel: 'twijfel',
  onbekend: 'onbekend',
};
const TEL_TEKST: Record<Doos['telStatus'], string> = {
  niet_nodig: '',
  wachtrij: 'te tellen',
  geteld: 'geteld',
  twijfel: 'twijfel',
  niet_te_tellen: 'niet te tellen',
};

/** Producttabel met je eigen aanvullingen, in de kolommen die de import zelf weer herkent. */
export function productenCsv(producten: Iterable<ProductInfo>, scheiding: string): string {
  const rijen = [...producten]
    .filter((p) => !p.onbekend)
    .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'))
    .map((p) => VELDEN.map(({ veld }) => (typeof p[veld] === 'number' ? String(p[veld]).replace('.', ',') : p[veld])));
  return naarCsv(
    VELDEN.map((v) => v.label),
    rijen,
    scheiding,
  );
}

/** Detailexport: één regel per doosje. */
export function doosjesCsv(dozen: Doos[], producten: Map<string, ProductInfo>, vakken: Vak[], scheiding: string): string {
  const vak = new Map(vakken.map((v) => [v.id, v.naam]));
  const kop = [
    'Vak',
    'ZI-nummer',
    'RVG',
    'Naam',
    'GTIN',
    'Serienummer',
    'Lot',
    'Vervaldatum',
    'Soort',
    'Status',
    'Aantal (aangebroken)',
    'Telstatus',
  ];
  const rijen = dozen.map((d) => {
    const p = d.gtin ? producten.get(d.gtin) : undefined;
    return [
      vak.get(d.vakId),
      p?.zi,
      p?.rvg ?? d.gelezen?.rvg,
      p && !p.onbekend ? p.naam : (d.gelezen?.naam ?? p?.naam),
      d.gtin,
      d.serial,
      d.lot,
      d.expiry ? formatExpiry(d.expiry, true) : undefined,
      d.soort === 'gs1' ? 'DataMatrix' : d.soort === 'ean' ? 'EAN' : 'zonder code',
      STATUS_TEKST[d.status],
      d.aantal,
      TEL_TEKST[d.telStatus],
    ];
  });
  return naarCsv(kop, rijen, scheiding);
}
