/**
 * Vakfoto's uit een oudere versie die nooit zijn verwerkt: foto's die nog op "Lade klaar" wachtten (ladeFotos) en
 * foto's die nog naar de AI moesten (vaktaken in aiWachtrij). De app verwerkt ze niet meer. Ze blijven staan tot de
 * gebruiker bevestigt dat ze weg mogen; andere taken in de wachtrij blijven altijd staan.
 */
import { dataChanged, getDb } from './db';
import { leesVakNaam } from './lade';
import { getInstellingen } from './settings';

export interface OnverwerkteVakfotos {
  /** waar de foto's bij horen, zonder dubbele: "Lade A-02" of de naam van een los vak */
  lades: string[];
  /** precies deze foto's worden opgeruimd na bevestigen */
  ladeFotos: string[];
  taken: string[];
}

export async function onverwerkteVakfotos(): Promise<OnverwerkteVakfotos | undefined> {
  const db = await getDb();
  // eerst alleen tellen: bijna altijd leeg, en de foto's zelf zijn groot
  const [nLade, nTaken] = await Promise.all([db.count('ladeFotos'), db.count('aiWachtrij')]);
  if (!nLade && !nTaken) return undefined;
  const fotos = nLade ? await db.getAll('ladeFotos') : [];
  const taken = (nTaken ? await db.getAll('aiWachtrij') : []).filter((t) => t.soort === 'vak');
  if (!fotos.length && !taken.length) return undefined;

  const actief = getInstellingen().actieveTellingId;
  const lades = new Set<string>();
  for (const f of [...fotos, ...taken]) {
    const vak = await db.get('vakken', f.vakId);
    const naam = vak?.naam ?? ('naam' in f ? f.naam : undefined);
    if (!naam) {
      lades.add('Een vak dat al is gewist');
      continue;
    }
    const lade = leesVakNaam(naam)?.lade;
    const telling = f.tellingId === actief ? undefined : await db.get('tellingen', f.tellingId);
    lades.add(`${lade ? `Lade ${lade}` : naam}${telling ? ` (${telling.naam})` : ''}`);
  }
  return {
    lades: [...lades].sort((a, b) => a.localeCompare(b, 'nl', { numeric: true })),
    ladeFotos: fotos.map((f) => f.vakId),
    taken: taken.map((t) => t.id),
  };
}

/** Pas na bevestiging: verwijdert alleen de foto's uit de melding. Doosjes en tellingen blijven zoals ze zijn. */
export async function ruimVakfotosOp(o: OnverwerkteVakfotos): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['ladeFotos', 'aiWachtrij'], 'readwrite');
  for (const id of o.ladeFotos) void tx.objectStore('ladeFotos').delete(id);
  for (const id of o.taken) void tx.objectStore('aiWachtrij').delete(id);
  await tx.done;
  dataChanged();
}
