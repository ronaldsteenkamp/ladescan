/**
 * Zuivere beslisregels van het scanscherm, los testbaar (geen DOM, geen database).
 */

/** Zo lang moet een EAN uit beeld zijn geweest voordat hij opnieuw "+1?" mag vragen */
export const EAN_WEG_MS = 800;

/** Per EAN (GTIN zonder serienummer): tot wanneer niet vragen, wanneer laatst gezien, en of hij sindsdien uit beeld is geweest */
export interface EanStand {
  tot: number;
  gezien: number;
  weg: boolean;
}

/**
 * Moet voor deze EAN nu "+1?" worden gevraagd? Werkt `stand` bij (gezien/weg).
 * Opnieuw vragen pas na de wachttijd én als de code even uit beeld is geweest; nooit als er al een vraag open staat.
 * `nu` = performance-klok (beeld), `klok` = Date.now() (wachttijd).
 */
export function eanMoetVragen(stand: EanStand | undefined, nu: number, klok: number, dialoogOpen: boolean): boolean {
  if (stand && nu - stand.gezien > EAN_WEG_MS) stand.weg = true;
  if (stand) stand.gezien = nu;
  if (dialoogOpen) return false;
  return !stand || (stand.weg && stand.tot < klok);
}

/** gemiddeld pixelverschil (0–255) waaronder het beeld als stil geldt */
export const STIL = 5;
/** zo veel verschil met de vakfoto en het beeld geldt als "ander beeld" */
export const ANDER_BEELD = 14;

export interface VakfotoInvoer {
  nu: number;
  stilSinds?: number;
  laatsteFoto: number;
  /** codes die nu in beeld zijn */
  zichtbaar: string[];
  /** codes die al in een vakfoto zaten */
  geanalyseerd: Set<string>;
  /** de gebruiker tikte op de fotoknop */
  handmatig: boolean;
  /** AI staat aan en het beeld wijkt af van de vorige vakfoto */
  nieuwBeeld: boolean;
}

/**
 * Automatische vakfoto: als het beeld ~1 s stil is en er nieuwe codes in beeld zijn (niet vaker dan elke 2,5 s),
 * of — voor doosjes op hun kant zonder leesbare code — als het beeld 1,5 s stil is en anders dan de vorige vakfoto (hooguit elke 4 s).
 */
export function moetVakfotoMaken(i: VakfotoInvoer): boolean {
  if (i.handmatig) return true;
  const stilMs = i.stilSinds === undefined ? 0 : i.nu - i.stilSinds;
  const nieuw = i.zichtbaar.some((t) => !i.geanalyseerd.has(t));
  if (nieuw && i.stilSinds !== undefined && stilMs >= 1000 && i.nu - i.laatsteFoto > 2500) return true;
  return i.nieuwBeeld && i.stilSinds !== undefined && stilMs >= 1500 && i.nu - i.laatsteFoto > 4000;
}

/**
 * Na "Vak klaar" wisselt de app meteen naar het volgende vak, terwijl de telefoon vaak nog boven het vorige vak hangt.
 * Codes uit dat vorige vak worden dan stil genegeerd (geen vraag "Al gescand in ander vak"), zolang het beeld
 * nog ongeveer hetzelfde is als op het moment van wisselen. `verschil` = pixelverschil met de momentopname van toen.
 */
export function vorigVakNegeren(vorigVakId: string | undefined, vakVanDoos: string, verschil: number): boolean {
  return !!vorigVakId && vorigVakId === vakVanDoos && verschil <= ANDER_BEELD;
}
