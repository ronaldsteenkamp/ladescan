/**
 * Alle waarden om het gevoel van de lade bij te stellen, op één plek.
 *
 * Veren: hogere `stijfheid` = sneller; hogere `demping` = rustiger, lagere = meer uitloop; hogere `massa` = zwaarder.
 * Zonder uitloop: demping ≈ 2 × √(stijfheid × massa). Bij 260 en massa 1 is dat 32; met 30 loopt de lade net iets uit.
 */
export interface VeerWaarden {
  stijfheid: number;
  demping: number;
  massa: number;
}

export const LADE = {
  /** uitschuiven */
  veerOpen: { stijfheid: 260, demping: 30, massa: 1 } as VeerWaarden,
  /** terugschuiven: iets rustiger dan uitschuiven (zonder uitloop: 2 × √170 ≈ 26) */
  veerDicht: { stijfheid: 170, demping: 26, massa: 1 } as VeerWaarden,

  /** hoek (graden) waaronder je de lade in de kast ziet, en aan het eind van het uittrekken; 0 = bovenaanzicht */
  hoekInKast: 84,
  /** terugschuiven: de platte lade staat op deze hoek, zodat het front recht (niet achterover) de kast in gaat */
  hoekDicht: 90,
  hoekUitgetrokken: 80,
  /** uittrekken: zoveel groter wordt de lade, en zoveel px zakt hij */
  schaalUittrekken: 1.41,
  zakken: 36,
  /** de twee fasen als deel van de beweging (0–1); ze overlappen, zodat de lade nergens stilvalt */
  uittrekkenTot: 0.45,
  kantelenVanaf: 0.2,
  /**
   * terugschuiven gaat na elkaar: op dit punt ligt de lade helemaal plat achter zijn front, daarna pas de kast in.
   * Hoger = eerder plat; niet lager dan `uittrekkenTot`
   */
  platBij: 0.5,
  /** omkeren: in zoveel ms van het ene pad (openen) naar het andere (sluiten) */
  padWissel: 120,

  /** getallen per vak na het openen: start, tijd per vak, hoogstens samen, duur (ms) */
  tellingStart: 260,
  tellingStap: 25,
  tellingSpreiding: 200,
  tellingDuur: 220,

  /** tikken tijdens het uitschuiven keert om tot dit deel van de beweging; daarna werkt de tik gewoon op het vak */
  tikKeertOmTot: 0.9,

  /** terugschuiven: vanaf dit deel oogt de lade dicht en is het scherm weer van de kast */
  kastVanaf: 0.06,

  /** vegen: vanaf zoveel px is het slepen, sneller dan dit (px/ms) is het een veeg */
  sleepVanaf: 8,
  veegSnelheid: 0.35,
  /** loslaten sluit de lade als hij, doorgerekend over `veegVooruit` ms, voorbij dit deel van zijn hoogte komt */
  sluitVanaf: 0.3,
  veegVooruit: 150,
  /** rubberband voorbij de grens: hoogstens zoveel px meegeven */
  rek: 90,

  /** crossfade bij "Beweging verminderen" (ms) */
  crossfade: 150,
};
