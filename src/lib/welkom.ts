/**
 * Eerste start: de app vraagt om het wachtwoord van de apotheek en haalt daarmee meteen het gedeelde assortiment op.
 * Dit is gemak, geen beveiliging van de app zelf: het assortiment zit achter het wachtwoord in de Worker.
 */
import { getDb, getMeta } from './db';
import { tokenWerkt } from './ai';
import { getInstellingen, setInstellingen } from './settings';
import { haalTeamAssortiment } from './teamassortiment';

/** Alleen bij een lege app: wie al een kast, telling, productlijst, assortiment of toegangstoken heeft, krijgt de vraag niet. */
export async function isEersteStart(): Promise<boolean> {
  const s = getInstellingen();
  if (s.welkomKlaar) return false;
  let inGebruik = !!s.token;
  if (!inGebruik) {
    const db = await getDb();
    const [kasten, tellingen, producten, pharmacom, brocacef] = await Promise.all([
      db.count('kasten'),
      db.count('tellingen'),
      db.count('producten'),
      getMeta('laatsteAssortiment'),
      getMeta('laatsteBrocacef'),
    ]);
    inGebruik = kasten + tellingen + producten > 0 || !!pharmacom || !!brocacef;
  }
  if (inGebruik) setInstellingen({ welkomKlaar: true });
  return !inGebruik;
}

export type WelkomUitslag =
  | { staat: 'klaar'; aantal: number; analyse: boolean }
  | { staat: 'wachtwoord' }
  /** de Worker is niet bereikbaar of geeft een storing: dan mag je zonder assortiment verder */
  | { staat: 'storing'; fout: string };

/**
 * Het toegangstoken en het wachtwoord van de beheerder halen allebei het assortiment op. Is het het toegangstoken, dan wordt
 * het bewaard zoals bij Instellingen, zodat de analyse ook meteen aan staat. Het beheerderswachtwoord wordt nooit bewaard.
 */
export async function startMetWachtwoord(wachtwoord: string): Promise<WelkomUitslag> {
  const u = await haalTeamAssortiment(wachtwoord);
  if (u.staat === 'fout') return u.code === 'token' ? { staat: 'wachtwoord' } : { staat: 'storing', fout: u.fout };
  const analyse = await tokenWerkt(wachtwoord);
  setInstellingen({ welkomKlaar: true, ...(analyse && { token: wachtwoord }) });
  return { staat: 'klaar', aantal: u.staat === 'bijgewerkt' ? u.aantal : 0, analyse };
}
