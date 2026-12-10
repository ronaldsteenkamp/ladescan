/** Gedeelde datatypes. Alles staat lokaal in IndexedDB; geen patiëntgegevens. */

export interface Product {
  gtin: string; // GTIN-14
  naam: string;
  zi?: string;
  rvg?: string;
  hpk?: string;
  /** verpakkingsgrootte in stuks */
  verpakking?: number;
}

/** Handmatige aanvulling/correctie op een product; gaat vóór de importgegevens. */
export interface ProductEdit extends Partial<Product> {
  gtin: string;
  bijgewerkt: number;
}

export interface Telling {
  id: string;
  naam: string;
  gemaakt: number;
  /** Fase 2: id van een geïmporteerde Pharmacom-voorraadstand om mee te vergelijken */
  voorraadImportId?: string;
}

export interface Vak {
  id: string;
  tellingId: string;
  naam: string;
  volgorde: number;
  gemaakt: number;
}

/** vol/aangebroken-status van een doosje */
export type DoosStatus = 'nieuw' | 'vol' | 'aangebroken' | 'twijfel' | 'onbekend';

/** status van de tabletentelling bij aangebroken doosjes */
export type TelStatus = 'niet_nodig' | 'wachtrij' | 'geteld' | 'twijfel' | 'niet_te_tellen';

export interface Doos {
  id: string;
  tellingId: string;
  vakId: string;
  /** 'gs1' = DataMatrix met SN, 'ean' = zonder SN, 'zonder_code' = door AI gevonden zonder leesbare code */
  soort: 'gs1' | 'ean' | 'zonder_code';
  gtin?: string;
  serial?: string;
  lot?: string;
  expiry?: string;
  /** GTIN|SN, alleen bij soort 'gs1'; uniek binnen een telling */
  sleutel?: string;
  status: DoosStatus;
  statusZekerheid?: number;
  /** getelde resterende stuks (aangebroken doosjes) */
  aantal?: number;
  telStatus: TelStatus;
  gescand: number;
  raw?: string;
  /** zonder-code: wat de AI van de doos las */
  gelezen?: { naam?: string; sterkte?: string; verpakking?: string; rvg?: string };
  fotoIds?: string[];
}

export interface Foto {
  id: string;
  tellingId: string;
  vakId: string;
  gemaakt: number;
  soort: 'vak' | 'strips';
  blob: Blob;
}

/** Fase 2: geïmporteerde voorraadstand uit Pharmacom (per ZI-nummer) */
export interface VoorraadRegel {
  importId: string;
  zi: string;
  naam?: string;
  aantal: number;
}

/** Fase 2: trainingsvoorbeeld (gecorrigeerde foto met het juiste antwoord) */
export interface TrainingVoorbeeld {
  id: string;
  taak: 'elastiek' | 'zonder_code' | 'kuipjes';
  gemaakt: number;
  blob: Blob;
  antwoord: unknown;
}
