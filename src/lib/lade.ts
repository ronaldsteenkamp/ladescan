/** Namen van de vakken in een telling: "Lade A-02 – vak 1" hoort bij lade A-02 (oude tellingen: "Lade A–C – vak 1"). */

export function vakNaam(lade: string, nr: number): string {
  return `Lade ${lade} – vak ${nr}`;
}

/** Ladedeel en vaknummer uit een vaknaam als "Lade A–C – vak 3". */
export function leesVakNaam(naam: string): { lade: string; nr: number } | undefined {
  const m = naam.match(/^Lade\s+(.+?)\s+[–-]\s+vak\s+(\d+)\s*$/i);
  return m ? { lade: m[1], nr: Number(m[2]) } : undefined;
}
