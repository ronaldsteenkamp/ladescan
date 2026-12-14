/**
 * Opslag op het toestel: persistent maken, gebruik tonen en oude foto's/trainingsdata opruimen.
 */
import { dataChanged, getDb } from './db';
import { logRegel } from './fouten';

export interface OpslagStaat {
  /** undefined = browser ondersteunt het niet */
  persistent?: boolean;
  gebruikt?: number;
  beschikbaar?: number;
}

/** Vraagt de browser de gegevens niet automatisch weg te gooien bij ruimtegebrek. */
export async function vraagPersistent(): Promise<boolean | undefined> {
  const st = globalThis.navigator?.storage;
  if (!st?.persist) return undefined;
  try {
    if (await st.persisted()) return true;
    const ok = await st.persist();
    logRegel('info', `Persistente opslag aangevraagd: ${ok ? 'toegekend' : 'geweigerd'}`);
    return ok;
  } catch (e) {
    logRegel('waarschuwing', `Persistente opslag aanvragen mislukt: ${String(e)}`);
    return undefined;
  }
}

export async function opslagStaat(): Promise<OpslagStaat> {
  const st = globalThis.navigator?.storage;
  const uit: OpslagStaat = {};
  try {
    if (st?.persisted) uit.persistent = await st.persisted();
    if (st?.estimate) {
      const e = await st.estimate();
      uit.gebruikt = e.usage;
      uit.beschikbaar = e.quota;
    }
  } catch {
    /* niet beschikbaar (bijv. privévenster) */
  }
  return uit;
}

export interface FotoGebruik {
  fotos: { aantal: number; bytes: number };
  training: { aantal: number; bytes: number };
  wachtrij: { aantal: number; bytes: number };
}

export async function fotoGebruik(): Promise<FotoGebruik> {
  const db = await getDb();
  const som = (lijst: { blob?: Blob; beeld?: Blob }[]) => ({
    aantal: lijst.length,
    bytes: lijst.reduce((s, x) => s + (x.blob?.size ?? x.beeld?.size ?? 0), 0),
  });
  const [fotos, training, wachtrij] = await Promise.all([db.getAll('fotos'), db.getAll('training'), db.getAll('aiWachtrij')]);
  return { fotos: som(fotos), training: som(training), wachtrij: som(wachtrij) };
}

export interface OpruimKeuze {
  /** foto's van afgeronde tellingen */
  afgerondeTellingen: boolean;
  /** foto's ouder dan zoveel dagen (0 = niet op leeftijd) */
  ouderDanDagen: number;
  /** alle trainingsdata */
  training: boolean;
}

export interface OpruimPlan {
  fotoIds: string[];
  trainingIds: string[];
  bytes: number;
}

/** Berekent wat er weg kan, zonder iets te verwijderen (voor het overzicht vooraf). */
export async function maakOpruimPlan(k: OpruimKeuze, nu = Date.now()): Promise<OpruimPlan> {
  const db = await getDb();
  const afgerond = new Set((await db.getAll('tellingen')).filter((t) => t.afgerond).map((t) => t.id));
  const grens = k.ouderDanDagen > 0 ? nu - k.ouderDanDagen * 86_400_000 : -Infinity;
  // foto's die nog in de AI-wachtrij staan blijven altijd
  const inWachtrij = new Set((await db.getAll('aiWachtrij')).map((t) => t.fotoId));
  const plan: OpruimPlan = { fotoIds: [], trainingIds: [], bytes: 0 };
  for (const f of await db.getAll('fotos')) {
    if (inWachtrij.has(f.id)) continue;
    if ((k.afgerondeTellingen && afgerond.has(f.tellingId)) || f.gemaakt < grens) {
      plan.fotoIds.push(f.id);
      plan.bytes += f.blob.size;
    }
  }
  if (k.training) {
    for (const t of await db.getAll('training')) {
      plan.trainingIds.push(t.id);
      plan.bytes += t.blob.size;
    }
  }
  return plan;
}

/** Verwijdert de foto's en trainingsdata uit het plan; doosjes verwijzen daarna niet meer naar die foto's. */
export async function ruimOp(plan: OpruimPlan): Promise<void> {
  const db = await getDb();
  const weg = new Set(plan.fotoIds);
  const tx = db.transaction(['fotos', 'training', 'dozen'], 'readwrite');
  for (const id of plan.fotoIds) void tx.objectStore('fotos').delete(id);
  for (const id of plan.trainingIds) void tx.objectStore('training').delete(id);
  let cursor = await tx.objectStore('dozen').openCursor();
  while (cursor) {
    const d = cursor.value;
    if (d.fotoIds?.some((f) => weg.has(f))) await cursor.update({ ...d, fotoIds: d.fotoIds.filter((f) => !weg.has(f)) });
    cursor = await cursor.continue();
  }
  await tx.done;
  logRegel('info', `Opgeruimd: ${plan.fotoIds.length} foto's, ${plan.trainingIds.length} trainingsvoorbeelden (${plan.bytes} bytes)`);
  dataChanged();
}

export function mb(bytes: number | undefined): string {
  if (bytes === undefined) return '—';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / 1024 / 1024).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} MB`;
}
