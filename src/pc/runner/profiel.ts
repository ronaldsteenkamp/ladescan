/**
 * Toetsen, wachttijden en de stappen van een boeking. Staan apart van de logica: in pharmacom.json, en op een pc te
 * vervangen door %LOCALAPPDATA%\Ladescan\pharmacom.json.
 *
 * `boeken.bekend` is false zolang de laatste schermen van een boeking niet samen zijn bekeken. Dan kan alleen een proefronde.
 */
import { z } from 'zod';
import standaard from './pharmacom.json';

/** Wat het Windows-programma hooguit mag intoetsen; dezelfde lijst staat in pc/Runner.ahk. */
export const TOETS = /^(\+\{F1\}|\{ENTER\}|\{ESC\}|[0-9A-Z]{1,6})$/;
const toets = z.string().regex(TOETS);
const regex = z.string().refine((s) => {
  try {
    new RegExp(s.replaceAll(/<\w+>/g, 'x'));
    return true;
  } catch {
    return false;
  }
});
/** <verp> en <los> zijn de aantallen, <verpakking> is de verpakkingstekst van de regel */
const stap = z.object({ toets: z.union([toets, z.enum(['<verp>', '<los>'])]), wacht: regex.min(1) });
const boeking = z.object({ stappen: z.array(stap), vraag: regex, opslaan: toets });
const schema = z
  .object({
    lettertype: z.string().regex(/^[\w ]{1,40}$/),
    peiling: z.number().min(20).max(2000),
    uiterlijk: z.number().min(500).max(60_000),
    toetsen: z.object({ totalen: toets, sluiten: toets, terug: toets, muteren: toets }),
    boeken: z.object({ bekend: z.boolean(), HI: boeking, VV: boeking }),
  })
  .refine((p) => !p.boeken.bekend || [p.boeken.HI, p.boeken.VV].every((b) => b.stappen.length > 0 && b.vraag), {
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
