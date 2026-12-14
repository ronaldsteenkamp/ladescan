/**
 * Productimport vanuit de UI: ontleden in een Web Worker (UI bevriest niet), wegschrijven in batches.
 */
import { getDb } from '../lib/db';
import { schrijfImport } from '../lib/products';
import type { Koppeling } from '../lib/csv';
import type { ImportRapport } from '../lib/types';
import { ImportVerwerker, type ImportAntwoord, type ImportVoorbeeld, type ImportVraag } from './verwerking';

type Verdeel<T> = T extends unknown ? Omit<T, 'id'> : never;

export class ImportSessie {
  private worker?: Worker;
  private lokaal?: ImportVerwerker;
  private volgnr = 0;
  private wachtend = new Map<number, { ok: (a: ImportAntwoord) => void; fout: (e: Error) => void }>();

  constructor() {
    if (typeof Worker === 'undefined') {
      this.lokaal = new ImportVerwerker();
      return;
    }
    this.worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<ImportAntwoord>) => {
      const w = this.wachtend.get(e.data.id);
      this.wachtend.delete(e.data.id);
      w?.ok(e.data);
    };
    this.worker.onerror = (e) => {
      e.preventDefault();
      const fout = new Error(`Importverwerking gestopt: ${e.message || 'onbekende fout'}`);
      for (const w of this.wachtend.values()) w.fout(fout);
      this.wachtend.clear();
      this.worker?.terminate();
      this.worker = undefined;
      // val terug op verwerken in de hoofdthread
      this.lokaal = new ImportVerwerker();
    };
  }

  private vraag(v: Verdeel<ImportVraag>, transfer: Transferable[] = []): Promise<ImportAntwoord> {
    const id = ++this.volgnr;
    const bericht = { ...v, id } as ImportVraag;
    if (this.lokaal || !this.worker) return Promise.resolve((this.lokaal ??= new ImportVerwerker()).verwerk(bericht));
    return new Promise((ok, fout) => {
      this.wachtend.set(id, { ok, fout });
      this.worker!.postMessage(bericht, transfer);
    });
  }

  async analyseer(bestand: File): Promise<ImportVoorbeeld> {
    const bytes = await bestand.arrayBuffer();
    const a = await this.vraag({ soort: 'analyseer', bytes, bestand: bestand.name }, [bytes]);
    if (a.soort === 'fout') throw new Error(a.fout);
    if (a.soort !== 'voorbeeld') throw new Error('Onverwacht antwoord van de importverwerking');
    return a.voorbeeld;
  }

  async importeer(
    koppeling: Koppeling,
    opties: { vervangen: boolean; profiel?: string; onVoortgang?: (klaar: number, totaal: number) => void },
  ): Promise<ImportRapport> {
    const oud = await (await getDb()).getAll('producten');
    const a = await this.vraag({ soort: 'maak', koppeling, oud, vervangen: opties.vervangen, profiel: opties.profiel ?? 'csv' });
    if (a.soort === 'fout') throw new Error(a.fout);
    if (a.soort !== 'klaar') throw new Error('Onverwacht antwoord van de importverwerking');
    return schrijfImport(a.vergelijking, a.rapport, { vervangen: opties.vervangen, onVoortgang: opties.onVoortgang });
  }

  stop(): void {
    this.worker?.terminate();
    this.worker = undefined;
  }
}

export const PROFIELNAMEN: Record<string, string> = { csv: 'Flexibele CSV' };
