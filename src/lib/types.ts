/** Gedeelde datatypes. Alles staat lokaal in IndexedDB; geen patiëntgegevens. */

export interface Product {
  gtin: string; // GTIN-14
  naam: string;
  zi?: string;
  rvg?: string;
  /** handelsproduct (G-Standaard HPK); meerdere ZI-nummers/GTIN's, o.a. parallelimport, delen één HPK */
  hpk?: string;
  /** voorschrijfproduct (G-Standaard PRK) */
  prk?: string;
  /** verpakkingsgrootte (in `eenheid`; standaard stuks) */
  verpakking?: number;
  /** eenheid van de verpakkingsgrootte */
  eenheid?: Eenheid;
  /** G-Standaard "datum uit de handel" (JJJJ-MM-DD); kan in de toekomst liggen */
  uitHandel?: string;
}

export type Eenheid = 'stuks' | 'ml' | 'g';

/** Handmatige aanvulling/correctie op een product; gaat vóór de importgegevens. */
export interface ProductEdit extends Partial<Product> {
  gtin: string;
  bijgewerkt: number;
  /**
   * Importgegevens op het moment dat de gebruiker bij een conflict koos voor de eigen gegevens.
   * Verandert de import daarna opnieuw, dan komt het conflict terug.
   */
  importStand?: Partial<Product>;
  /** 'ai': automatisch gekoppeld aan de hand van de opdruk op een foto (zichtbaar en terug te draaien) */
  bron?: 'ai';
  /** wat de AI van de opdruk las (bij `bron: 'ai'`) */
  aiGelezen?: GelezenOpdruk;
}

/** Wat de AI van de opdruk van een doosje las */
export interface GelezenOpdruk {
  naam?: string;
  sterkte?: string;
  verpakking?: string;
  rvg?: string;
}

/** Voorstel om een onbekende GTIN aan een middel uit het assortiment te koppelen (twijfelgeval, wacht op bevestiging) */
export interface GtinVoorstel {
  gtin: string;
  gelezen: GelezenOpdruk;
  /** product_zekerheid van de AI (0–1) */
  zekerheid: number;
  /** ZI-nummers van de beste kandidaten uit het assortiment, beste eerst (kan leeg zijn) */
  kandidaten: string[];
  /** hoe vaak dit doosje op een foto stond */
  keer: number;
  laatst: number;
}

/** Rapport van een productimport (bewaard als laatste import in de meta-store) */
export interface ImportRapport {
  /** importprofiel, bijv. 'csv' (flexibele CSV) */
  profiel: string;
  bestand: string;
  datum: number;
  /** datarregels in het bestand (zonder kopregel) */
  regels: number;
  ingelezen: number;
  nieuw: number;
  gewijzigd: number;
  ongewijzigd: number;
  /** stonden in de vorige import, niet meer in deze (alleen bij vervangen verwijderd) */
  vervallen: number;
  ongeldigeGtin: number;
  dubbeleGtin: number;
  /** overige overgeslagen regels (geen naam, Excel-notatie) */
  overgeslagen: number;
  vervangen: boolean;
  /** eerste voorbeelden van problemen, voor het scherm */
  voorbeelden: { regel: number; reden: string }[];
  /** false zolang het wegschrijven nog bezig is (of is afgebroken) */
  volledig: boolean;
}

/** Stand van een productregel op het moment dat die als verwerkt is afgevinkt */
export interface VerwerktStand {
  op: number;
  vol: number;
  stuks: number;
}

export interface Telling {
  id: string;
  naam: string;
  gemaakt: number;
  /** Fase 2: id van een geïmporteerde Pharmacom-voorraadstand om mee te vergelijken (niet gebruikt) */
  voorraadImportId?: string;
  /** lokaties uit het Pharmacom-inventarisatie-overzicht die deze telling dekt (bijv. ["LK"]) */
  vergelijkLokaties?: string[];
  /** per productregel (sleutel): verwerkt in Pharmacom, met de stand op dat moment */
  verwerkt?: Record<string, VerwerktStand>;
  /** tijdstip van afronden; een afgeronde telling is alleen-lezen (verwerkt-vinkjes mogen nog) */
  afgerond?: number;
  /** wanneer de telling is afgerond en heropend */
  historie?: { op: number; actie: 'afgerond' | 'heropend' }[];
}

export interface Vak {
  id: string;
  tellingId: string;
  naam: string;
  volgorde: number;
  gemaakt: number;
  /** inhoud van de code of tekst op het vaklabel (voorkant van het vak) */
  label?: string;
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
  /** laatste oordeel van de AI over het elastiekje */
  elastiek?: boolean;
  /** status is met de hand gezet; de AI overschrijft die niet meer */
  handmatig?: boolean;
  /** zonder-code: positie [x, y, b, h] in procenten van de vakfoto */
  box?: number[];
  /** getelde resterende stuks (aangebroken doosjes) */
  aantal?: number;
  /** zekerheid van de AI-telling (0–1) */
  aantalZekerheid?: number;
  /** wat de AI telde, als de gebruiker het aantal heeft aangepast */
  aantalAi?: number;
  /** aantal is met de hand ingevuld of bevestigd */
  aantalHandmatig?: boolean;
  /** opmerking of waarschuwing bij de telling */
  telOpmerking?: string;
  telStatus: TelStatus;
  gescand: number;
  raw?: string;
  /** zonder-code: product herkend aan de opdruk (naam, sterkte, verpakking); hoeft niet omgedraaid */
  herkendAanOpdruk?: boolean;
  /** zonder-code: wat de AI van de doos las */
  gelezen?: { naam?: string; sterkte?: string; verpakking?: string; rvg?: string };
  fotoIds?: string[];
  /** plek in de lade volgens de schotjes op de vakfoto */
  plek?: DoosPlek;
  /** zonder unieke code toegevoegd bij het filmen van een kolom (`ladeId:kolom`); opnieuw filmen vervangt ze */
  live?: string;
  /** met de hand in dit vak van de lade gezet (id van het LadeVak) */
  ladeVak?: string;
}

/** Tussen welke schotjes een doosje ligt, afgeleid uit een vakfoto. */
export interface DoosPlek {
  /** nummer van de vakfoto in de lade (1 = foto van het eerste vak) */
  foto: number;
  /** volgnummer van het vak tussen de schotjes op die foto */
  schotvak: number;
  /** linker- of rechterhelft van de lade; leeg als de vakken over de hele breedte lopen */
  kolom?: 0 | 1;
  /** midden van dat vak in procenten van de foto */
  x: number;
  y: number;
  /** gefilmd: tijdstip van opslaan; y is dan 0 (achterin) tot 100 (voorin) langs de gefilmde kolom */
  film?: number;
  /** wel in deze kolom, maar waar precies is niet gezien */
  onbekend?: boolean;
}

export interface Foto {
  id: string;
  tellingId: string;
  vakId: string;
  gemaakt: number;
  soort: 'vak' | 'strips' | 'label';
  blob: Blob;
  breedte?: number;
  hoogte?: number;
  /** genummerde codes op de foto, positie in procenten */
  nummers?: { nr: number; doosId?: string; x: number; y: number }[];
  /** AI-antwoord (vak: VakAntwoord) */
  analyse?: unknown;
  aiStatus?: 'wacht' | 'klaar' | 'fout' | 'geen_ai';
  aiFout?: string;
}

/** Vakfoto van een lade die nog wacht op "Lade klaar" (per vak één; een nieuwe foto vervangt de vorige). */
export interface LadeFoto {
  vakId: string;
  tellingId: string;
  /** vaknaam op het moment van de foto ("Lade A–C – vak 2") */
  naam: string;
  gemaakt: number;
  /** JPEG als ArrayBuffer: WebKit (Safari) kan een Blob niet altijd in IndexedDB opslaan */
  data: ArrayBuffer;
  type: string;
}

/** Vakfoto die nog naar de AI moet (offline gemaakt of tijdelijke fout) */
export interface AiTaak {
  id: string;
  gemaakt: number;
  soort: 'vak';
  fotoId: string;
  tellingId: string;
  vakId: string;
  /** geannoteerde JPEG zoals die naar de Worker gaat */
  beeld: Blob;
  context: { nummers: { nr: number; naam?: string; lezen?: boolean }[] };
  nrNaarDoos: Record<number, string>;
  /** GTIN per nummer, om onbekende GTIN's na de analyse te koppelen */
  nrNaarGtin?: Record<number, string>;
  /** plek van de code per nummer, in procenten van de foto */
  nrPlek?: Record<number, FotoPunt>;
  pogingen: number;
  /** 'wacht' (standaard) of 'mislukt' na het maximum aantal pogingen */
  status?: 'wacht' | 'mislukt';
  /** niet eerder opnieuw proberen dan dit tijdstip (exponentiële back-off) */
  volgendePoging?: number;
  laatsteFout?: string;
}

/** Fase 2: geïmporteerde voorraadstand uit Pharmacom (per ZI-nummer) */
export interface VoorraadRegel {
  importId: string;
  zi: string;
  naam?: string;
  aantal: number;
}

/** Eén artikelregel uit het Pharmacom-inventarisatie-overzicht (voorraad op één lokatie). */
export interface InventarisRegel {
  lokatie: string;
  /** intern artikelnummer in Pharmacom (5 tekens) */
  intnr: string;
  /** kontrolenummer: meestal het RVG-nummer, anders weer het interne nummer */
  kontr?: string;
  naam: string;
  verpakking?: number;
  eenheid?: Eenheid;
  /** zoals in het rapport, bijv. "168ST" */
  verpakkingTekst?: string;
  /** AANW. VOOR: volle verpakkingen */
  vol: number;
  /** AANGEBROKEN: losse eenheden in een aangebroken verpakking */
  los: number;
  /** OP RECEPT */
  opRecept: number;
  minVoorraad: number;
  /** BEST WIJZE, zoals hij er staat: H = vaste hoeveelheid, A = aanvullen tot. Ontbreekt in een eerder bewaard overzicht */
  bestelwijze?: string;
  /** het getal achter de bestelwijze, in verpakkingen: rubriek 14 (bij A aanvullen tot, bij H het aantal per bestelling) */
  bestelhoeveelheid?: number;
}

/** Fase 2: trainingsvoorbeeld (gecorrigeerde foto met het juiste antwoord) */
export interface TrainingVoorbeeld {
  id: string;
  taak: 'elastiek' | 'zonder_code' | 'kuipjes';
  gemaakt: number;
  blob: Blob;
  antwoord: unknown;
}

/**
 * Artikel uit een Pharmacom-rapport ("Apotheek assortiment" of "Overzicht taxebestand").
 * Zonder GTIN: dient om onbekende doosjes op naam te koppelen aan een ZI-nummer.
 * Valt onder de licentie van Z-Index: alleen op het toestel, nooit in back-ups of de repo.
 */
export interface AssortimentArtikel {
  /** sleutel: ZI-nummer (8 cijfers) */
  zi: string;
  hpk?: string;
  rvg?: string;
  naam: string;
  etiketnaam?: string;
  verpakking?: number;
  eenheid?: Eenheid;
  /** intern artikelnummer in Pharmacom */
  intnr?: string;
  /** "Datum uit": vervallen in de taxe */
  vervallen?: string;
  /** GTIN-14 uit een lijst met GTIN: een gescand doosje met deze GTIN is direct dit artikel */
  gtin?: string;
  /** 'brocacef': uit het "Lokaal assortiment" van Brocacef; leeg: uit een Pharmacom-rapport */
  bron?: 'brocacef';
}

/* ---------- Ladekast (BENU-ontwerp) ---------- */

/** Een ladekast: een raster van laden (rijen × kolommen), genummerd A-01, A-02, … */
export interface Kast {
  id: string;
  /** "Ladekast A" */
  naam: string;
  /** de gebruiker koos de naam zelf: de app past hem niet meer aan */
  eigenNaam?: boolean;
  /** letter van de ladenummers ("A" → A-01); bij nummering 'letter' de letter van de eerste kolom */
  letter: string;
  bron: 'foto' | 'handmatig';
  /** rechtgetrokken foto van de kast (JPEG als ArrayBuffer, zoals LadeFoto) */
  foto?: ArrayBuffer;
  fotoType?: string;
  fotoDatum?: number;
  rijen: number;
  kolommen: number;
  /**
   * 'letter': elke kolom een eigen letter (A links), cijfers van boven naar beneden: A-01, A-02, … rechts ernaast B-01.
   * 'rij' en 'kolom': één letter voor de hele kast, doorgeteld per rij of per kolom.
   */
  nummering: 'letter' | 'rij' | 'kolom';
  gemaakt: number;
}

/** Hoekpunt in procenten (0–100) van de foto */
export interface FotoPunt {
  x: number;
  y: number;
}

/** Een lade in de kast, met de vaste vakindeling (één keer vastgelegd, daarna hergebruikt). */
export interface Lade {
  /** vaste sleutel: `${kastId}:${rij}:${kolom}` */
  id: string;
  kastId: string;
  /** ladenummer zoals op de kast: "A-14" (bij de scan-vakken: "Lade A-14 – vak 1") */
  nummer: string;
  /** alfabetisch bereik, bijv. "Mel–Ome"; leeg = afgeleid uit de indeling */
  bereik: string;
  rij: number;
  kolom: number;
  /** alleen bij een kast met foto: 4 hoekpunten (lb, rb, ro, lo) in procenten van de rechtgetrokken foto */
  kaderInFoto?: [FotoPunt, FotoPunt, FotoPunt, FotoPunt];
  /** altijd precies 2 */
  kolommen: [Kolom, Kolom];
  /** per kolom de telling waarin hij is gefilmd (tot en met 1.1 ook: als leeg is aangemerkt) */
  geteldIn?: [string | null, string | null];
}

export interface Kolom {
  vakken: LadeVak[];
}

/** Vak in de vaste indeling: precies één middel + sterkte van één merk. */
export interface LadeVak {
  id: string;
  volgorde: number;
  middel: string;
  sterkte: string;
  merk: string;
  /** GTIN's die in dit vak horen (geleerd bij het scannen) */
  gtins: string[];
  zi?: string;
  hpk?: string;
  /** kolom en volgorde zijn gemeten bij het filmen */
  gemeten?: boolean;
  /** telling waarin de voorraad met de hand op 0 is gezet (leeg, dus niet "nog niet geteld") */
  leegIn?: string;
}
