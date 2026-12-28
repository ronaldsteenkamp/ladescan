/**
 * De terugknop gaat naar het scherm waar je vandaan kwam, nooit naar iets dat je al hebt gesloten.
 *
 * Elk scherm heeft een eigen adres, en de browser onthoudt ze allemaal: lade → vak → (gesloten) lade. De terugknop zou het
 * vak dan weer openen. Daarom: ga je naar een scherm dat al eerder op je weg lag, dan gaat de app in de geschiedenis terug
 * naar dat punt, in plaats van er een stap bij te zetten. De weg tot en met dit scherm staat in history.state.
 */
interface Stand {
  weg?: string[];
}

let weg: string[] = [];
/** het adres, met alles na het vraagteken, dat na het teruggaan moet blijven staan */
let adres: string | undefined;

/** Wat achter het vraagteken staat, hoort niet bij het scherm zelf. */
const schermVan = (hash: string) => hash.split('?')[0].replace(/^#?\/?$/, '#/kast');
const bewaard = () => (history.state as Stand | null)?.weg;

function volg(): void {
  const oud = bewaard();
  if (oud) {
    // de terugknop, of net zelf teruggegaan
    weg = oud;
    if (adres !== undefined) history.replaceState({ weg }, '', adres);
    adres = undefined;
    return;
  }
  const hier = schermVan(location.hash);
  const eerder = weg.lastIndexOf(hier);
  if (eerder < 0) {
    weg = [...weg, hier];
    history.replaceState({ weg }, '');
  } else if (adres === undefined) {
    adres = location.hash;
    history.go(eerder - weg.length);
  }
}

/** Vóór het eerste scherm aanroepen: dan staat de weg al goed als de schermen op het nieuwe adres reageren. */
export function startTerug(): void {
  weg = bewaard() ?? [schermVan(location.hash)];
  history.replaceState({ weg }, '');
  addEventListener('popstate', () => bewaard() && volg());
  addEventListener('hashchange', volg);
}

/** Een ander scherm in plaats van dit, zonder extra stap voor de terugknop. */
export function vervang(hash: string): void {
  weg = [...weg.slice(0, -1), schermVan(hash)];
  history.replaceState({ weg }, '', hash);
  dispatchEvent(new HashChangeEvent('hashchange'));
}
