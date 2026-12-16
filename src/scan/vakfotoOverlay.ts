/**
 * Rekenwerk tussen de laatste vakfoto en het live camerabeeld, los van het scanscherm zodat het te testen is.
 * Alle coördinaten van "zonder code"-doosjes in de vakfoto zijn procenten (0–100) van de fotobreedte/-hoogte.
 */
import { middelpunt, pasToe, type Afbeelding, type Punt } from '../lib/beeld';
import type { Doos } from '../lib/types';
import { moetOmdraaien } from '../lib/vakanalyse';
import type { VakfotoResultaat } from '../lib/vakfoto';
import type { OverlayItem } from './overlay';

/** De laatst gemaakte vakfoto, met de afbeelding foto → video en een momentopname om "zelfde beeld" te herkennen. */
export interface LaatsteFoto {
  res: VakfotoResultaat;
  afb: Afbeelding;
  ref?: Uint8ClampedArray;
}

/** Positie (procent) in de vakfoto van een punt in het videobeeld (inverse van de geschatte afbeelding). */
export function videoNaarFotoProcent(f: LaatsteFoto, p: Punt): Punt {
  return {
    x: ((p.x - f.afb.tx) / f.afb.sx / f.res.breedte) * 100,
    y: ((p.y - f.afb.ty) / f.afb.sy / f.res.hoogte) * 100,
  };
}

/** Positie (procent) in de vakfoto van een code met deze hoeken in het videobeeld. */
export function codeInFoto(f: LaatsteFoto, hoeken: Punt[]): Punt {
  return videoNaarFotoProcent(f, middelpunt(hoeken));
}

/**
 * Overlay-kaders in het videobeeld voor doosjes zonder (leesbare) code uit de laatste vakfoto.
 * Een doosje dat intussen is verwijderd of omgedraaid en gescand (doosId bestaat niet meer), krijgt geen kader.
 * Aan de opdruk herkend → kader in de statuskleur; anders "zonder_code" (omdraaien).
 */
export function zonderCodeItems(f: LaatsteFoto, dozen: Map<string, Doos>): OverlayItem[] {
  const items: OverlayItem[] = [];
  for (const z of f.res.zonderCode) {
    const d = z.doosId ? dozen.get(z.doosId) : undefined;
    if (z.doosId && !d) continue;
    const [x, y, b, h] = z.box.map((v, i) => (v / 100) * (i % 2 === 0 ? f.res.breedte : f.res.hoogte));
    const hoeken = [
      { x, y },
      { x: x + b, y },
      { x: x + b, y: y + h },
      { x, y: y + h },
    ].map((q) => pasToe(f.afb, q));
    const herkend = d ? !moetOmdraaien(d) : !!z.herkend;
    items.push({ hoeken, status: herkend ? (d?.status ?? 'nieuw') : 'zonder_code' });
  }
  return items;
}

/** Genummerde codes in de vakfoto voor de fotobekijker (posities in procenten). */
export function fotoNummers(f: LaatsteFoto, statusVan: (doosId?: string) => Doos['status'] | undefined) {
  return f.res.codes.map((c) => {
    const m = middelpunt(c.hoeken);
    return {
      nr: c.nr,
      x: (m.x / f.res.breedte) * 100,
      y: (m.y / f.res.hoogte) * 100,
      status: statusVan(c.doosId),
      tekst: c.naam,
    };
  });
}

/** Kaders van doosjes zonder code voor de fotobekijker; doosjes die niet meer in het vak liggen, vallen weg. */
export function fotoKaders(f: LaatsteFoto, vakDozen: Pick<Doos, 'id'>[]) {
  return f.res.zonderCode
    .filter((z) => !z.doosId || vakDozen.some((d) => d.id === z.doosId))
    .map((z) => ({ box: z.box, label: z.naam, elastiek: z.elastiek }));
}
