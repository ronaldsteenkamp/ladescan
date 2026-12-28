/**
 * Back-up: alle tellingen (met vakken en doosjes), instellingen en handmatige productaanvullingen in één JSON-bestand.
 * - NOOIT het API-token (en geen foto's: die zijn groot en alleen nodig om terug te kijken).
 * - Terugzetten controleert het bestand eerst met zod en toont een voorbeeld; daarna worden tellingen en
 *   handmatige aanvullingen vervangen door die uit de back-up.
 */
import { z } from 'zod';
import { dataChanged, getDb, getMeta, zetMeta } from './db';
import { DB_VERSIE } from './migraties';
import { getInstellingen, setInstellingen, STANDAARD, type Instellingen } from './settings';
import type { Doos, ProductEdit, Telling, Vak } from './types';
import { APP_VERSIE } from './versie';
import { voegWensenSamen, WensSchema, type Wens } from './wensen';

export const BACKUP_FORMAAT = 'ladescan-backup';
export const BACKUP_VERSIE = 1;

/** Instellingen die nooit in een back-up mogen */
const GEHEIM: (keyof Instellingen)[] = ['token'];
/** Instellingen die bij dit toestel horen en niet worden teruggezet */
const TOESTEL: (keyof Instellingen)[] = ['camera', 'actieveTellingId', 'apiVerzoeken', 'welkomKlaar'];

const getal = z.number().finite();
const DoosStatus = z.enum(['nieuw', 'vol', 'aangebroken', 'twijfel', 'onbekend']);
const TelStatus = z.enum(['niet_nodig', 'wachtrij', 'geteld', 'twijfel', 'niet_te_tellen']);

const TellingS = z.looseObject({
  id: z.string().min(1),
  naam: z.string(),
  gemaakt: getal,
  verwerkt: z.record(z.string(), z.object({ op: getal, vol: getal, stuks: getal })).optional(),
  afgerond: getal.optional(),
  historie: z.array(z.object({ op: getal, actie: z.enum(['afgerond', 'heropend']) })).optional(),
  vergelijkLokaties: z.array(z.string()).optional(),
});
const VakS = z.looseObject({
  id: z.string().min(1),
  tellingId: z.string().min(1),
  naam: z.string(),
  volgorde: getal,
  gemaakt: getal,
  label: z.string().optional(),
});
const DoosS = z.looseObject({
  id: z.string().min(1),
  tellingId: z.string().min(1),
  vakId: z.string().min(1),
  soort: z.enum(['gs1', 'ean', 'zonder_code']),
  gtin: z.string().optional(),
  serial: z.string().optional(),
  sleutel: z.string().optional(),
  status: DoosStatus,
  telStatus: TelStatus,
  gescand: getal,
  aantal: getal.optional(),
});
const ProductEditS = z.looseObject({
  gtin: z.string().regex(/^\d{8,14}$/),
  bijgewerkt: getal,
  naam: z.string().optional(),
  zi: z.string().optional(),
  rvg: z.string().optional(),
  hpk: z.string().optional(),
  prk: z.string().optional(),
  verpakking: getal.optional(),
  eenheid: z.enum(['stuks', 'ml', 'g']).optional(),
  uitHandel: z.string().optional(),
});

export const BackupSchema = z
  .object({
    formaat: z.literal(BACKUP_FORMAAT),
    versie: z.literal(BACKUP_VERSIE),
    gemaakt: getal,
    appVersie: z.string(),
    dbVersie: z.number().int(),
    instellingen: z.record(z.string(), z.unknown()),
    tellingen: z.array(TellingS),
    vakken: z.array(VakS),
    dozen: z.array(DoosS),
    productEdits: z.array(ProductEditS),
    /** ontbreekt in een back-up van voor de gewenste voorraad */
    wensen: z.array(WensSchema).optional(),
  })
  .superRefine((b, ctx) => {
    const tellingIds = new Set(b.tellingen.map((t) => t.id));
    const vakIds = new Set(b.vakken.map((v) => v.id));
    b.vakken.forEach((v, i) => {
      if (!tellingIds.has(v.tellingId))
        ctx.addIssue({ code: 'custom', path: ['vakken', i], message: 'vak hoort bij een onbekende telling' });
    });
    b.dozen.forEach((d, i) => {
      if (!vakIds.has(d.vakId)) ctx.addIssue({ code: 'custom', path: ['dozen', i], message: 'doosje hoort bij een onbekend vak' });
    });
  });

export interface Backup {
  formaat: typeof BACKUP_FORMAAT;
  versie: typeof BACKUP_VERSIE;
  gemaakt: number;
  appVersie: string;
  dbVersie: number;
  instellingen: Partial<Instellingen>;
  tellingen: Telling[];
  vakken: Vak[];
  dozen: Doos[];
  productEdits: ProductEdit[];
  /** alleen nummers, geen artikelnamen */
  wensen?: Wens[];
}

export function veiligeInstellingen(s: Instellingen): Partial<Instellingen> {
  const uit: Partial<Instellingen> = { ...s };
  for (const k of [...GEHEIM, ...TOESTEL]) delete uit[k];
  return uit;
}

export async function maakBackup(nu = Date.now()): Promise<Backup> {
  const db = await getDb();
  const tx = db.transaction(['tellingen', 'vakken', 'dozen', 'productEdits', 'wensen'], 'readonly');
  const [tellingen, vakken, dozen, productEdits, wensen] = await Promise.all([
    tx.objectStore('tellingen').getAll(),
    tx.objectStore('vakken').getAll(),
    tx.objectStore('dozen').getAll(),
    tx.objectStore('productEdits').getAll(),
    tx.objectStore('wensen').getAll(),
  ]);
  // verwijzingen naar foto's gaan niet mee: de foto's zelf zitten niet in de back-up
  const dozenZonderFoto = dozen.map(({ fotoIds: _f, ...d }) => d as Doos);
  return {
    formaat: BACKUP_FORMAAT,
    versie: BACKUP_VERSIE,
    gemaakt: nu,
    appVersie: APP_VERSIE,
    dbVersie: DB_VERSIE,
    instellingen: veiligeInstellingen(getInstellingen()),
    tellingen,
    vakken,
    dozen: dozenZonderFoto,
    productEdits,
    wensen,
  };
}

export function backupBestandsnaam(nu = new Date()): string {
  const d = `${nu.getFullYear()}-${String(nu.getMonth() + 1).padStart(2, '0')}-${String(nu.getDate()).padStart(2, '0')}`;
  return `ladescan-backup-${d}.json`;
}

/** Maakt het back-upbestand en onthoudt het moment (voor de herinnering). */
export async function exporteerBackup(): Promise<File> {
  const b = await maakBackup();
  await zetMeta('laatsteBackup', b.gemaakt);
  dataChanged();
  return new File([JSON.stringify(b, null, 1)], backupBestandsnaam(), { type: 'application/json' });
}

export type BackupLezen = { ok: true; backup: Backup } | { ok: false; fout: string };

export function leesBackup(tekst: string): BackupLezen {
  let json: unknown;
  try {
    json = JSON.parse(tekst);
  } catch {
    return { ok: false, fout: 'Dit is geen geldig back-upbestand (geen JSON).' };
  }
  if ((json as { formaat?: unknown })?.formaat !== BACKUP_FORMAAT) return { ok: false, fout: 'Dit is geen back-up van Ladescan.' };
  if ((json as { versie?: unknown }).versie !== BACKUP_VERSIE)
    return { ok: false, fout: 'Deze back-up is gemaakt met een nieuwere versie van Ladescan. Werk de app eerst bij.' };
  const r = BackupSchema.safeParse(json);
  if (!r.success) {
    const i = r.error.issues[0];
    return { ok: false, fout: `Back-up is beschadigd of onvolledig (${i.path.join('.')}: ${i.message}).` };
  }
  return { ok: true, backup: r.data as unknown as Backup };
}

export interface BackupVoorbeeld {
  gemaakt: number;
  appVersie: string;
  tellingen: { naam: string; gemaakt: number; doosjes: number; afgerond: boolean }[];
  productEdits: number;
  /** wat er nu op het toestel staat en vervangen wordt */
  huidig: { tellingen: number; doosjes: number; productEdits: number };
}

export async function voorbeeld(b: Backup): Promise<BackupVoorbeeld> {
  const db = await getDb();
  const perTelling = new Map<string, number>();
  for (const d of b.dozen) perTelling.set(d.tellingId, (perTelling.get(d.tellingId) ?? 0) + 1);
  return {
    gemaakt: b.gemaakt,
    appVersie: b.appVersie,
    tellingen: b.tellingen
      .map((t) => ({ naam: t.naam, gemaakt: t.gemaakt, doosjes: perTelling.get(t.id) ?? 0, afgerond: !!t.afgerond }))
      .sort((x, y) => y.gemaakt - x.gemaakt),
    productEdits: b.productEdits.length,
    huidig: { tellingen: await db.count('tellingen'), doosjes: await db.count('dozen'), productEdits: await db.count('productEdits') },
  };
}

/**
 * Zet een back-up terug. Tellingen, vakken, doosjes en handmatige aanvullingen worden vervangen (in één transactie:
 * lukt het niet, dan blijft alles zoals het was). Foto's van tellingen (en wachtende ladefoto's van vakken) die niet in de
 * back-up staan worden verwijderd. Wensen worden samengevoegd: de nieuwste per artikel blijft, dus een wens die na de back-up is
 * gewijzigd of ingetrokken verandert niet.
 * Het token en toestelinstellingen (camera) blijven zoals ze zijn.
 */
export async function zetBackupTerug(b: Backup): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['tellingen', 'vakken', 'dozen', 'productEdits', 'fotos', 'aiWachtrij', 'ladeFotos', 'wensen'], 'readwrite');
  const tellingIds = new Set(b.tellingen.map((t) => t.id));
  const vakIds = new Set(b.vakken.map((v) => v.id));
  for (const f of await tx.objectStore('ladeFotos').getAll()) if (!vakIds.has(f.vakId)) void tx.objectStore('ladeFotos').delete(f.vakId);
  await Promise.all([
    tx.objectStore('tellingen').clear(),
    tx.objectStore('vakken').clear(),
    tx.objectStore('dozen').clear(),
    tx.objectStore('productEdits').clear(),
  ]);
  for (const f of await tx.objectStore('fotos').getAll()) if (!tellingIds.has(f.tellingId)) void tx.objectStore('fotos').delete(f.id);
  for (const t of await tx.objectStore('aiWachtrij').getAll())
    if (!tellingIds.has(t.tellingId)) void tx.objectStore('aiWachtrij').delete(t.id);
  for (const t of b.tellingen) void tx.objectStore('tellingen').put(t);
  for (const v of b.vakken) void tx.objectStore('vakken').put(v);
  for (const d of b.dozen) void tx.objectStore('dozen').put(d);
  for (const e of b.productEdits) void tx.objectStore('productEdits').put(e);
  if (b.wensen) for (const w of voegWensenSamen(await tx.objectStore('wensen').getAll(), b.wensen)) void tx.objectStore('wensen').put(w);
  await tx.done;

  const inst = { ...STANDAARD, ...b.instellingen } as Instellingen;
  const patch: Partial<Instellingen> = {};
  for (const k of Object.keys(STANDAARD) as (keyof Instellingen)[]) {
    if (GEHEIM.includes(k) || TOESTEL.includes(k)) continue;
    (patch as Record<string, unknown>)[k] = inst[k];
  }
  const actief = getInstellingen().actieveTellingId;
  setInstellingen({
    ...patch,
    ...(actief && tellingIds.has(actief) ? {} : { actieveTellingId: b.tellingen[0]?.id }),
  });
  dataChanged();
}

/** Afgeronde telling die nog niet in een back-up zit: herinnering tonen. */
export async function backupNodig(): Promise<{ nodig: boolean; laatste?: number; telling?: string }> {
  const laatste = await getMeta('laatsteBackup');
  const tellingen = await (await getDb()).getAll('tellingen');
  const open = tellingen.filter((t) => t.afgerond && (!laatste || t.afgerond > laatste)).sort((a, b) => b.afgerond! - a.afgerond!);
  return { nodig: open.length > 0, laatste, telling: open[0]?.naam };
}
