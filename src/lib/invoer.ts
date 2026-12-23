/** Aantallen die al zijn ingevuld maar nog niet opgeslagen; ze blijven staan als het venster per ongeluk dichtgaat. */
const SLEUTEL = 'ladescan.invoer';
const BEWAAR_MS = 7 * 24 * 3600 * 1000;

type Alles = Record<string, { waarde: unknown; op: number }>;

function alles(): Alles {
  try {
    const a = JSON.parse(localStorage.getItem(SLEUTEL) ?? '{}') as Alles;
    return Object.fromEntries(Object.entries(a).filter(([, x]) => Date.now() - x.op < BEWAAR_MS));
  } catch {
    return {};
  }
}

export function leesInvoer<T>(wat: string): T | undefined {
  return alles()[wat]?.waarde as T | undefined;
}

/** `undefined`: opgeslagen of geannuleerd. */
export function bewaarInvoer(wat: string, waarde: unknown): void {
  const a = alles();
  if (waarde === undefined) delete a[wat];
  else a[wat] = { waarde, op: Date.now() };
  try {
    localStorage.setItem(SLEUTEL, JSON.stringify(a));
  } catch {
    // opslag vol: het venster werkt gewoon door, alleen zonder vangnet
  }
}

/** Resterend aantal van een aangebroken doosje. */
export const doosInvoer = (doosId: string) => `doos:${doosId}`;
