/**
 * Uitlopende artikelen op de pc: een Excel-lijst met ZI-nummers lezen, elk artikel koppelen aan het artikel in Pharmacom, en
 * bijhouden wat er in rubriek 10 staat. Zuivere functies. Er wordt niets geraden: is niet zeker om welk artikel het gaat, dan
 * doet de regel niet mee, met de reden erbij.
 */
import { isGeldigZi } from '../lib/assortiment';
import type { AssortimentArtikel, InventarisRegel } from '../lib/types';
import type { UitlopendLog, UitlopendRegel } from './runner/uitlopend';

/** Eén artikel uit een lijst, of hier zelf toegevoegd. */
export interface UitlopendArtikel {
  /** het ZI-nummer, of `nr-` met het interne nummer */
  id: string;
  zi?: string;
  intnr?: string;
  /** zoals in de lijst */
  naam: string;
}
export interface UitlopendRecord extends UitlopendArtikel {
  toegevoegd: number;
  /** het laatst in Pharmacom gelezen; waarde leeg = het artikel heeft daar nog geen assortimentsgegevens */
  gelezen?: { op: number; intnr: string; waarde: string };
  /** de gebruiker vindt het goed dat deze letter een U wordt; geldt alleen zolang die er staat */
  akkoord?: { op: number; intnr: string; waarde: string };
  /** door Ladescan op U gezet */
  gezet?: { op: number; intnr: string };
  /** misschien opgeslagen, misschien niet: nooit vanzelf opnieuw proberen */
  onzeker?: { op: number };
  mislukt?: { op: number; tekst: string };
}

export interface LijstUitslag {
  artikelen: UitlopendArtikel[];
  /** regels zonder geldig ZI-nummer */
  ongeldig: number;
}

const kopCel = (s: string | undefined) => (s ?? '').replace(/[\s.-]+/g, '').toLowerCase();
const NAAMKOP = ['artikelomschrijving', 'artikelnaam', 'naam', 'omschrijving'];

/** Leest de kolom met ZI-nummers; elk nummer telt één keer. */
export function leesUitlopendLijst(rijen: string[][]): LijstUitslag {
  const rij = rijen.slice(0, 40).findIndex((r) => r.some((c) => /^zi(nr|nummer)?$/.test(kopCel(c))));
  if (rij < 0) throw new Error('In deze lijst staat geen kolom ZI-nummer. Kies een Excel-bestand met zo’n kolom op het eerste blad.');
  const kop = rijen[rij].map(kopCel);
  const zi = kop.findIndex((c) => /^zi(nr|nummer)?$/.test(c));
  const naam = NAAMKOP.map((n) => kop.indexOf(n)).find((n) => n >= 0);
  const uit = new Map<string, UitlopendArtikel>();
  let ongeldig = 0;
  for (const r of rijen.slice(rij + 1)) {
    if (!r.some((c) => c.trim())) continue;
    const ruw = (r[zi] ?? '').trim();
    // Excel laat bij een getal de nullen vooraan weg
    const nr = /^\d{5,7}$/.test(ruw) ? ruw.padStart(8, '0') : ruw;
    if (!isGeldigZi(nr)) ongeldig++;
    else if (!uit.has(nr)) uit.set(nr, { id: nr, zi: nr, naam: (naam === undefined ? '' : (r[naam] ?? '')).trim() });
  }
  if (!uit.size) throw new Error('Er staan geen geldige ZI-nummers in deze lijst.');
  return { artikelen: [...uit.values()], ongeldig };
}

export const UITLOPEND_STATUS = {
  klaar: 'Kan op uitlopend',
  controleren: 'Nog te controleren',
  handmatig: 'Handmatig bekijken',
  uitlopend: 'Uitlopend',
  onbekend: 'Niet in assortiment',
} as const;
export type UitlopendStatus = keyof typeof UITLOPEND_STATUS;

export interface UitlopendRij {
  record: UitlopendRecord;
  status: UitlopendStatus;
  naam: string;
  /** alleen als zeker is om welk artikel het gaat */
  artikel?: Omit<UitlopendRegel, 'regelnummer' | 'id'>;
  verpakking?: string;
  reden?: string;
  /** mag de autorunner het artikel lezen? */
  leesbaar: boolean;
  /** er staat een andere letter dan J of U in rubriek 10: de gebruiker mag beslissen dat die U wordt */
  goedTeKeuren?: boolean;
  goedgekeurd?: boolean;
}

export interface UitlopendGegevens {
  inventaris: InventarisRegel[];
  assortiment: AssortimentArtikel[];
  opiaten: Set<string>;
}

const heeftAkkoord = (r: UitlopendRecord, intnr: string): boolean =>
  !!r.akkoord && r.akkoord.intnr === intnr && r.gelezen?.intnr === intnr && r.akkoord.waarde === r.gelezen.waarde;
const gewoon = (waarde: string | undefined) => waarde === undefined || waarde === '' || waarde === 'J' || waarde === 'U';
/** Goedkeuren kan alleen als zeker is wat er staat: gelezen, en niets mislukt of onzeker. */
export const isUitlopendGoedTeKeuren = (r: UitlopendRecord | undefined, intnr: string): boolean =>
  !!r && !r.onzeker && !r.mislukt && r.gelezen?.intnr === intnr && !gewoon(r.gelezen.waarde) && !!r.gelezen.waarde.trim();

export function uitlopendRijen(records: UitlopendRecord[], g: UitlopendGegevens): UitlopendRij[] {
  const perZi = new Map(g.assortiment.map((a) => [a.zi, a]));
  const ziPerNr = new Map<string, number>();
  for (const a of g.assortiment) if (a.intnr) ziPerNr.set(a.intnr, (ziPerNr.get(a.intnr) ?? 0) + 1);
  const perNr = new Map<string, InventarisRegel>();
  for (const r of g.inventaris) if (!perNr.has(r.intnr)) perNr.set(r.intnr, r);
  const nrVan = (r: UitlopendRecord) => r.intnr ?? (r.zi ? perZi.get(r.zi)?.intnr : undefined);
  const aantal = new Map<string, number>();
  for (const r of records) {
    const nr = nrVan(r);
    if (nr) aantal.set(nr, (aantal.get(nr) ?? 0) + 1);
  }

  return records
    .map((record): UitlopendRij => {
      const intnr = nrVan(record);
      const inv = intnr ? perNr.get(intnr) : undefined;
      const art = record.zi ? perZi.get(record.zi) : undefined;
      const naam = inv?.naam ?? art?.naam ?? (record.naam || record.id);
      if (!intnr)
        return {
          record,
          naam,
          status: 'onbekend',
          leesbaar: false,
          reden: g.assortiment.length ? undefined : 'er is nog geen assortiment ingelezen',
        };
      const bron = inv ?? art;
      const artikel = bron?.verpakking
        ? {
            internNummer: intnr,
            naam,
            verpakking: bron.verpakking,
            eenheid: bron.eenheid,
            ...(inv?.verpakkingTekst && { verpakkingTekst: inv.verpakkingTekst }),
          }
        : undefined;
      const vast = g.opiaten.has(intnr)
        ? 'opiaat: zelf doen in Pharmacom'
        : aantal.get(intnr)! > 1
          ? 'staat twee keer in de lijst'
          : record.zi && ziPerNr.get(intnr)! > 1
            ? `intern nummer ${intnr} hoort in het assortiment bij meer artikelen`
            : !artikel
              ? 'de verpakking is niet bekend'
              : undefined;
      const waarde = record.gelezen?.intnr === intnr ? record.gelezen.waarde : undefined;
      const goedgekeurd = !vast && heeftAkkoord(record, intnr);
      const reden =
        vast ??
        (record.onzeker
          ? 'niet zeker of dit is opgeslagen; kijk het na met Alleen controleren'
          : record.mislukt?.tekst.replace(/\.$/, '')) ??
        (gewoon(waarde) || goedgekeurd ? undefined : `rubriek 10 staat op "${waarde!.trim()}"`);
      return {
        record,
        naam,
        artikel,
        verpakking: inv?.verpakkingTekst ?? (art?.verpakking ? `${art.verpakking} ${art.eenheid ?? ''}`.trim() : undefined),
        reden,
        leesbaar: !vast,
        goedTeKeuren: !vast && !goedgekeurd && isUitlopendGoedTeKeuren(record, intnr),
        goedgekeurd,
        status: reden ? 'handmatig' : waarde === 'U' ? 'uitlopend' : waarde === undefined ? 'controleren' : 'klaar',
      };
    })
    .sort((a, b) => a.naam.localeCompare(b.naam, 'nl') || (a.record.id < b.record.id ? -1 : 1));
}

/** Pas te zetten nadat hij is gelezen en er J stond, een goedgekeurde letter, of niets; en dat ook zo in de opdracht staat. */
export const magOpUitlopend = (r: UitlopendRecord | undefined, regel: Pick<UitlopendRegel, 'internNummer' | 'nieuw' | 'van'>): boolean =>
  !!r &&
  !r.onzeker &&
  !r.mislukt &&
  r.gelezen?.intnr === regel.internNummer &&
  r.gelezen.waarde === (regel.nieuw ? '' : (regel.van ?? 'J')) &&
  (!regel.van || heeftAkkoord(r, regel.internNummer));

/** Wat een logboekregel voor het artikel in de lijst betekent. Vlak voor het opslaan wordt het onzeker, tot het is teruggelezen. */
export function pasUitlopendToe(r: UitlopendRecord, l: UitlopendLog, regel: Pick<UitlopendRegel, 'internNummer'>): UitlopendRecord {
  const { op, uitslag, oud } = l;
  const intnr = regel.internNummer;
  if (l.soort === 'opslaan') return { ...r, onzeker: { op } };
  if (l.soort !== 'regel' || uitslag === 'overgeslagen') return r;
  if (uitslag === 'handmatig') return { ...r, mislukt: { op, tekst: l.tekst! } };
  const { onzeker, mislukt: _, ...basis } = r;
  if (uitslag === 'gezet') delete basis.akkoord;
  if (uitslag === 'gezet') return { ...basis, gelezen: { op, intnr, waarde: 'U' }, gezet: { op, intnr } };
  return { ...basis, gelezen: { op, intnr, waarde: oud! }, ...(onzeker && oud === 'U' && { gezet: { op, intnr } }) };
}
