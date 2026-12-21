/**
 * Wanneer maakt de app tijdens het filmen een scherpe foto? Een code is in bewegend beeld vaak te wazig om te lezen, dus pas
 * als de telefoon even stil is. Zuiver rekenwerk: snelheid en plek komen van de bewegingsmeting.
 */
import type { Plek } from './volger';

/** beeldhoogtes per seconde: zo stil is de telefoon als je hem met opzet stilhoudt */
const STIL = 0.06;
const STIL_MS = 300;
/** een onvaste hand wordt nooit helemaal stil; dan duurt het iets langer */
const BIJNA_STIL = 0.15;
const BIJNA_STIL_MS = 900;
export const TE_SNEL = 1.1;
/** deel van het beeld dat opgeschoven moet zijn voor een volgende foto; de foto's overlappen dus ruim */
const VERDER = 0.35;
/** na zo'n vlotte beweging is de gemeten plek niet meer te vertrouwen */
const PLEK_KWIJT = 0.6;
/** opnieuw proberen als er niets gelezen is, of als er nog een doosje op twijfel staat */
const OPNIEUW_MS = 1500;
const OPNIEUW_KEER = 3;
/** zo lang geldt een foto in elk geval, zodat de app nooit aan één stuk door foto's maakt */
const MIN_GELDIG_MS = 1000;

export type FilmStand = 'bewegen' | 'snel' | 'foto' | 'klaar' | 'niets';

export class Stilstand {
  private snelheid = 0;
  private stilSinds?: number;
  private bijnaSinds?: number;
  private foto?: { plek: Plek; nu: number; keer: number; gelezen: number; piek: number };
  private bezig = false;

  /** Na elke bewegingsmeting. `beeld`: hoogte van het beeld, in dezelfde maat als `plek`. */
  meet(snelheid: number, plek: Plek, beeld: number, nu: number): void {
    this.snelheid = snelheid;
    this.stilSinds = snelheid < STIL ? (this.stilSinds ?? nu) : undefined;
    this.bijnaSinds = snelheid < BIJNA_STIL ? (this.bijnaSinds ?? nu) : undefined;
    const f = this.foto;
    if (!f || this.bezig) return;
    f.piek = Math.max(f.piek, snelheid);
    if (f.piek > PLEK_KWIJT || Math.hypot(plek.x - f.plek.x, plek.y - f.plek.y) > beeld * VERDER) this.foto = undefined;
  }

  /** Het beeld lijkt niet meer op dat van de laatste foto, al is er geen beweging gemeten: dit stuk is nog niet bekeken. */
  anderBeeld(nu: number): void {
    if (this.foto && !this.bezig && nu - this.foto.nu >= MIN_GELDIG_MS) this.foto = undefined;
  }

  /** Nu een foto maken? `twijfel`: er staat een doosje in beeld waarvan het elastiekje niet duidelijk is. */
  magFoto(nu: number, twijfel: boolean): boolean {
    if (this.bezig) return false;
    const stil =
      (this.stilSinds !== undefined && nu - this.stilSinds >= STIL_MS) ||
      (this.bijnaSinds !== undefined && nu - this.bijnaSinds >= BIJNA_STIL_MS);
    if (!stil) return false;
    const f = this.foto;
    if (!f) return true;
    if (f.gelezen && !twijfel) return false;
    // op dezelfde plek niet eindeloos doorgaan, tenzij er iets bewogen is (doosje gekanteld, telefoon dichterbij)
    return nu - f.nu >= OPNIEUW_MS && (f.keer < OPNIEUW_KEER || f.piek > BIJNA_STIL);
  }

  begin(): void {
    this.bezig = true;
  }

  /** Foto verwerkt; `plek` is waar de telefoon was toen hij gemaakt werd, `gelezen` het aantal codes erop. */
  klaar(plek: Plek, gelezen: number, nu: number): void {
    this.bezig = false;
    // is er intussen iets bewogen, dan is het een nieuwe poging
    const zelfde = this.foto && this.foto.piek <= BIJNA_STIL;
    this.foto = { plek, nu, keer: zelfde ? this.foto!.keer + 1 : 1, gelezen, piek: 0 };
  }

  mislukt(): void {
    this.bezig = false;
  }

  get stand(): FilmStand {
    if (this.bezig) return 'foto';
    if (this.snelheid > TE_SNEL) return 'snel';
    if (this.foto) return this.foto.gelezen ? 'klaar' : 'niets';
    return 'bewegen';
  }
}
