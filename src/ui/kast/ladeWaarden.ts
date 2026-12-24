/**
 * Alle waarden om het gevoel van de lade bij te stellen, op één plek. Tijden in ms; `uitTot`, `kantelVanaf`,
 * `tikKeertOmTot` en `kastVanaf` zijn een deel van de hele beweging (0 = in de kast, 1 = open).
 */
export const LADE = {
  /** hoe lang openen en sluiten duren: lager = sneller */
  duurOpen: 640,
  duurDicht: 600,
  /** het rukje waarmee de lade loskomt: hoger = directer reageren op de tik (0 = heel zacht beginnen) */
  rukje: 0.9,
  /** de lade is op dit punt helemaal uit de kast */
  uitTot: 0.56,
  /** vanaf dit punt kantelt het beeld naar het bovenaanzicht; lager dan `uitTot` = de twee lopen in elkaar over */
  kantelVanaf: 0.4,
  /** zoveel groter oogt het front als de lade helemaal uit is (1,42 = 42% groter); altijd meer dan 1 */
  dichterbij: 1.42,
  /** zoveel px zakt het front bij het uittrekken: hoger = je kijkt steiler in de bak */
  inkijk: 125,
  /** hoe ver de kast al dimt tijdens het uittrekken (0 = niet, 1 = helemaal weg) */
  dimUittrekken: 0.1,

  /** tikken tijdens het uitschuiven keert om tot dit deel van de beweging; daarna werkt de tik gewoon op het vak */
  tikKeertOmTot: 0.9,
  /** terugschuiven: vanaf dit deel oogt de lade dicht en is het scherm weer van de kast */
  kastVanaf: 0.015,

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
