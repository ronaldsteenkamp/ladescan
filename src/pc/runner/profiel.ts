/**
 * Toetsen, wachttijden en de stappen van een boeking. Staan apart van de logica: in pharmacom.json, en op een pc te
 * vervangen door %LOCALAPPDATA%\Ladescan\pharmacom.json.
 *
 * De stappen van HI en VV zijn op 24-12-2026 scherm voor scherm bekeken in het echte Pharmacom. `boeken.bekend` op false zet
 * echt boeken uit; er is geen grens aan het aantal regels
 * (akkoord van 28-12-2026), tenzij `boeken.maxRegels` in het bestand staat.
 */
import { z } from 'zod';
import standaard from './pharmacom.json';

/** Wat het Windows-programma hooguit mag intoetsen; dezelfde lijst staat in pc/Runner.ahk. */
export const TOETS = /^(\+\{F2\}|\{F8\}|\{F10\}|\{W\}|\{ENTER\}|\{ESC\}|[0-9A-Z]{1,6})$/;
/** F10 (Stamgegevens) en {W} (wijzigen) horen alleen bij de ronde voor Gewenste voorraad; {W} mag alleen direct na F10. */
const ALLEEN_STAM = ['{F10}', '{W}', 'W'];
/** Voor de Print- en filemanager van Pharmacom Nieuw; ook deze lijst staat in pc/Runner.ahk. */
export const TOETS_NIEUW = /^(\{F1\}|\{F8\}|\{ENTER\}|\{DOWN\}|D|J)$/;
const toets = z
  .string()
  .regex(TOETS)
  .refine((t) => !ALLEEN_STAM.includes(t));
const toetsNieuw = z.string().regex(TOETS_NIEUW);
const regex = z.string().refine((s) => {
  try {
    new RegExp(s.replaceAll(/<\w+>/g, 'x'));
    return true;
  } catch {
    return false;
  }
});
/**
 * <verp> en <los> zijn de aantallen zoals getypt, <verpakking> is de verpakkingstekst op het scherm. Na Enter staat een aantal
 * er anders: 0 wordt leeg. Daarvoor zijn <verpna> en <losna>.
 */
const stap = z.object({ toets: z.union([toets, z.enum(['<verp>', '<los>'])]), wacht: regex.min(1) });
/** klaar: alles wat er vlak voor het opslaan op het scherm moet staan; vraag: precies de tekst onderin */
const boeking = z.object({
  stappen: z.array(stap),
  /** alleen als Pharmacom na de laatste stap eerst om charge-nummer, verval-datum en groothandel vraagt: die blijven leeg */
  herkomst: z.array(stap).min(1).optional(),
  klaar: z.array(regex.min(1)),
  vraag: regex,
  opslaan: toets,
});
const schema = z
  .object({
    lettertype: z.string().regex(/^[\w ]{1,40}$/),
    peiling: z.number().min(20).max(2000),
    uiterlijk: z.number().min(500).max(60_000),
    toetsen: z.object({ terug: toets, muteren: toets }),
    /** van een dicht Pharmacom naar het zoekscherm; bekeken op 24-12-2026. Tussen inlog en menu gaat de code van de gebruiker */
    starten: z.object({
      inlog: regex.min(1),
      menu: regex.min(1),
      stappen: z.array(z.object({ toets, wacht: regex.min(1) })).min(1),
    }),
    /** menus: waar `toets` ook mag, naast het zoekscherm, het hoofdmenu en het inlogscherm */
    afsluiten: z.object({ toets, menus: z.array(regex.min(1)), vraag: regex.min(1) }),
    /** het Inventarisatie-overzicht laten maken en ophalen; bekeken op 28-12-2026. Begint op het hoofdmenu */
    overzicht: z.object({
      stappen: z.array(z.object({ toets, wacht: regex.min(1) })).min(1),
      /** alles wat er vlak voor `akkoord` op het scherm moet staan */
      klaar: z.array(regex.min(1)).min(1),
      vraag: regex.min(1),
      akkoord: toets,
      na: regex.min(1),
      nieuw: z.object({
        /** letterhoogte en grondlijn in beeldpunten; vakje: breedte en hoogte van een teken */
        letter: z.object({
          naam: z.string().regex(/^[\w ]{1,40}$/),
          maat: z.number().int().min(8).max(99),
          grondlijn: z.number().int().min(8).max(99),
          vakje: z.tuple([z.number().int(), z.number().int()]),
        }),
        toetsen: z.object({
          kies: toetsNieuw,
          blader: toetsNieuw,
          omlaag: toetsNieuw,
          download: toetsNieuw,
          ja: toetsNieuw,
          sluit: toetsNieuw,
        }),
        soorten: regex.min(1),
        lijst: regex.min(1),
        vraag: regex.min(1),
      }),
    }),
    /** Stamgegevens lezen en wijzigen; bekeken op 28-12-2026. Ontbreekt in een ouder eigen bestand: dan staat het uit */
    parameters: z
      .object({
        bekend: z.boolean(),
        maxRegels: z.number().int().min(1).optional(),
        toetsen: z.object({
          stam: z.literal('{F10}'),
          lezen: toets,
          /** alleen op de vraag na F10 */
          wijzig: z.literal('{W}'),
          sluit: toets,
          bevestig: toets,
          opslaan: toets,
        }),
        /** onderste keuzeregel met de vraag lezen of wijzigen */
        funktie: regex.min(1),
        /** onderste twee regels als er wordt gelezen, en als er wordt gewijzigd */
        lezen: regex.min(1),
        wijzigen: regex.min(1),
        rubrieken: z.object({ minimum: z.literal('12'), wijze: z.literal('13'), hoeveelheid: z.literal('14') }),
        /** rubriek 10 (Assortiments-indik.) op uitlopend zetten; lezen mag ook als dit nog niet bekend is */
        uitlopend: z.object({ bekend: z.boolean(), rubriek: z.literal('10'), van: z.literal('J'), naar: z.literal('U') }).optional(),
      })
      .optional(),
    boeken: z.object({ bekend: z.boolean(), maxRegels: z.number().int().min(1).optional(), HI: boeking, VV: boeking }),
  })
  .refine((p) => !p.boeken.bekend || [p.boeken.HI, p.boeken.VV].every((b) => b.stappen.length > 0 && b.klaar.length > 0 && b.vraag), {
    message: 'boeken staat op bekend, maar de stappen zijn niet compleet',
  });
export type Profiel = z.infer<typeof schema>;

export const STANDAARD_PROFIEL: Profiel = schema.parse(standaard);
/** Gooit een fout bij een onbruikbaar bestand: dan geen ronde, en niet stil terug naar de standaard. */
export function leesProfiel(tekst: string): Profiel {
  try {
    return schema.parse(JSON.parse(tekst));
  } catch {
    throw new Error('Het instellingenbestand pharmacom.json klopt niet. Herstel het of haal het weg.');
  }
}
