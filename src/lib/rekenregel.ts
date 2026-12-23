/**
 * De rekenregel voor het verschil met Pharmacom, inclusief "op recept". Eén module zonder afhankelijkheden,
 * zodat de telefoon en Ladescan voor pc altijd hetzelfde uitrekenen. Alles in eenheden (stuks, ml, g).
 *
 * "Aanwezige voorraad" in Pharmacom is exclusief wat op recept staat: bij het aanslaan van een recept gaat de
 * voorraad meteen omlaag. Ligt zo'n doosje nog in de lade, dan telt het wel mee en lijkt het een overschot.
 * Daarom verkleint "op recept" alleen een overschot; een tekort wordt er nooit groter of kleiner van.
 * Wat er niet ligt, staat in bestelling.
 *
 * Vervallen doosjes liggen er wel, maar moeten worden afgeboekt. Ze gaan daarom pas na het verrekenen van "op recept"
 * van de stand af; anders zou een doosje dat klaarligt voor een recept de afboeking verbergen.
 */
export interface RekenInvoer {
  /** verpakkingsgrootte in eenheden, groter dan 0 */
  verpakking: number;
  /** alles wat er ligt, ook wat vervallen is */
  geteldVol: number;
  geteldLos: number;
  /** deel van het getelde dat vervallen is, in eenheden */
  vervallen?: number;
  pharmacomVol: number;
  pharmacomLos: number;
  opRecept: number;
}

/** Uitkomst in eenheden. */
export interface Berekening {
  verpakking: number;
  geteld: number;
  pharmacom: number;
  opRecept: number;
  /** deel van het overschot dat klaarligt voor een recept */
  verrekend: number;
  /** op recept, maar niet in de lade */
  inBestelling: number;
  /** ligt er, maar is over de datum: afboeken */
  vervallen: number;
  verschil: number;
  /** de stand die in Pharmacom hoort te staan (niet het getelde aantal) */
  doelstand: number;
}

/** Afronden op 4 decimalen, tegen rekenruis bij ml en g (0,1 + 0,2). */
function rond(n: number): number {
  return Math.round(n * 1e4) / 1e4 || 0;
}

export function berekenVerschil(i: RekenInvoer): Berekening {
  const geteld = rond(i.geteldVol * i.verpakking + i.geteldLos);
  const pharmacom = rond(i.pharmacomVol * i.verpakking + i.pharmacomLos);
  const opRecept = Math.max(i.opRecept, 0);
  const bruto = rond(geteld - pharmacom);
  const verrekend = Math.min(Math.max(bruto, 0), opRecept);
  const vervallen = rond(i.vervallen ?? 0);
  const verschil = rond(bruto - verrekend - vervallen);
  return {
    verpakking: i.verpakking,
    geteld,
    pharmacom,
    opRecept,
    verrekend,
    inBestelling: rond(opRecept - verrekend),
    vervallen,
    verschil,
    doelstand: rond(pharmacom + verschil),
  };
}

/** Eenheden als volle verpakkingen + losse eenheden, allebei met het teken van n. */
export function splits(n: number, verpakking: number): { verp: number; los: number } {
  const abs = Math.abs(n);
  const verp = Math.floor(rond(abs / verpakking));
  const teken = Math.sign(n);
  return { verp: teken * verp || 0, los: teken * rond(abs - verp * verpakking) || 0 };
}

/** Getal zoals het in Pharmacom staat: komma als decimaalteken, gewoon minteken. */
export function getalTekst(n: number): string {
  return String(n).replace('.', ',');
}

/** "1 verp. + 16 los", "16 los", "0 verp."; met `teken` een verschil: "+1 verp. · +16 los" */
export function hoeveelheidTekst(n: number, verpakking: number, teken = false): string {
  const { verp, los } = splits(n, verpakking);
  const t = (x: number) => (x < 0 ? '−' : teken ? '+' : '') + getalTekst(Math.abs(x));
  const delen: string[] = [];
  if (verp) delen.push(`${t(verp)} verp.`);
  if (los) delen.push(`${t(los)} los`);
  return delen.join(teken ? ' · ' : ' + ') || '0 verp.';
}
