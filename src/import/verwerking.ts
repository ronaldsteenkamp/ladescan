/**
 * Het zware werk van een productimport: bytes decoderen, CSV ontleden, producten maken en vergelijken.
 * Draait in een Web Worker (`import.worker.ts`); zonder Worker (tests) rechtstreeks.
 */
import { analyseer, decodeer, maakProducten, type CsvAnalyse, type Koppeling } from '../lib/csv';
import { maakRapport, vergelijkImport, type ImportVergelijking } from '../lib/productimport';
import type { ImportRapport, Product } from '../lib/types';

export type ImportVraag =
  | { soort: 'analyseer'; id: number; bytes: ArrayBuffer; bestand: string }
  | { soort: 'maak'; id: number; koppeling: Koppeling; oud: Product[]; vervangen: boolean; profiel: string };

export interface ImportVoorbeeld {
  bestand: string;
  scheiding: string;
  heeftKop: boolean;
  kop: string[];
  /** eerste regels, om de koppeling te kunnen kiezen */
  eerste: string[][];
  regels: number;
  koppeling: Koppeling;
}

export type ImportAntwoord =
  | { soort: 'voorbeeld'; id: number; voorbeeld: ImportVoorbeeld }
  | { soort: 'klaar'; id: number; rapport: ImportRapport; vergelijking: ImportVergelijking }
  | { soort: 'fout'; id: number; fout: string };

export class ImportVerwerker {
  private analyse?: CsvAnalyse & { bestand: string };

  verwerk(v: ImportVraag): ImportAntwoord {
    try {
      if (v.soort === 'analyseer') {
        const a = analyseer(decodeer(v.bytes));
        this.analyse = { ...a, bestand: v.bestand };
        return {
          soort: 'voorbeeld',
          id: v.id,
          voorbeeld: {
            bestand: v.bestand,
            scheiding: a.scheiding,
            heeftKop: a.heeftKop,
            kop: a.kop,
            eerste: a.regels.slice(0, 3),
            regels: a.regels.length,
            koppeling: a.koppeling,
          },
        };
      }
      const a = this.analyse;
      if (!a) return { soort: 'fout', id: v.id, fout: 'Kies eerst een bestand' };
      const resultaat = maakProducten(a, v.koppeling);
      const vergelijking = vergelijkImport(v.oud, resultaat.producten);
      const rapport = maakRapport({
        profiel: v.profiel,
        bestand: a.bestand,
        regels: a.regels.length,
        resultaat,
        vergelijking,
        vervangen: v.vervangen,
      });
      return { soort: 'klaar', id: v.id, rapport, vergelijking };
    } catch (e) {
      return { soort: 'fout', id: v.id, fout: e instanceof Error ? e.message : String(e) };
    }
  }
}
