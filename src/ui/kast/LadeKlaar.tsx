/** "Lade klaar": kort succesmoment, THT-waarschuwingen en door naar de volgende lade. Daarna schuift de lade terug in de kast. */
import { useEffect } from 'preact/hooks';
import { Check } from 'lucide-preact';
import { meldFout } from '../../lib/fouten';
import { setInstellingen } from '../../lib/settings';
import type { Lade } from '../../lib/types';
import { I } from '../ds';
import { haptiek } from './beweging';
import { KopKaart, Pil, StatusChip } from './onderdelen';
import { formatTht, ladeKlaarTekst } from './tekst';
import { startLadeScan, type KastGegevens } from './useKast';

export function LadeKlaar(props: { lade: Lade; gegevens: KastGegevens }) {
  const { lade, gegevens } = props;
  const stand = gegevens.standen.get(lade.id);
  const vakken = stand ? [...stand.kolommen[0], ...stand.kolommen[1]] : [];
  const ladeUrl = `#/kast/lade/${encodeURIComponent(lade.nummer)}`;
  // ook doosjes zonder vak: bij de eerste scan is er nog geen vakindeling
  const tht = [
    ...vakken.map((v) => ({ ...v, delen: v.vak, url: `${ladeUrl}/vak/${encodeURIComponent(v.vak.id)}` })),
    ...(stand?.voorstellen ?? []).map((v) => ({ ...v, url: ladeUrl })),
  ].filter((v) => v.thtWaarschuwing);
  const volgorde = [...gegevens.laden].sort((a, b) => a.nummer.localeCompare(b.nummer, 'nl', { numeric: true }));
  const volgende = volgorde[volgorde.findIndex((l) => l.id === lade.id) + 1];

  useEffect(() => {
    setInstellingen({ actieveLadeId: undefined });
    haptiek(tht.length ? 'waarschuwing' : 'succes');
  }, []);

  const terugNaarKast = () => (location.hash = `${ladeUrl}?terug=1`);

  return (
    <div class="benu-scherm lade-klaar">
      <KopKaart titel={`Lade ${lade.nummer} klaar`} sub={`${stand?.aantalDozen ?? 0} dozen geteld`} />
      <div class="benu-kaart klaar-kaart">
        <span class="klaar-vink" aria-hidden="true">
          <I als={Check} maat={40} />
        </span>
        <h2>Lade geteld</h2>
        <p>{ladeKlaarTekst(vakken.filter((v) => v.dozen.length).length, vakken.length, stand?.voorstellen.length ?? 0)}</p>
      </div>
      {tht.length > 0 && (
        <div class="benu-kaart klaar-tht">
          <h2>
            {tht.length} {tht.length === 1 ? 'waarschuwing' : 'waarschuwingen'} voor de vervaldatum
          </h2>
          <ul>
            {tht.map((v) => (
              <li key={`${v.url}|${v.delen.middel}|${v.delen.sterkte}|${v.delen.merk}`}>
                <span>
                  <strong>
                    {v.delen.middel} {v.delen.sterkte}
                  </strong>{' '}
                  {v.delen.merk}
                </span>
                <StatusChip
                  soort={v.thtNiveau ?? 'binnenkort'}
                >{`${v.thtNiveau === 'verlopen' ? 'Verlopen' : 'Vervalt'} ${v.tht ? formatTht(v.tht) : ''}`}</StatusChip>
                <a class="benu-link" href={v.url}>
                  Bekijk
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div class="benu-actie benu-stapel-knoppen">
        {volgende && (
          <Pil breed onClick={() => void startLadeScan(volgende).catch((e) => meldFout('het starten van de volgende lade', e))}>
            Volgende lade: {volgende.nummer}
          </Pil>
        )}
        <Pil breed soort="zacht" onClick={terugNaarKast}>
          Terug naar de kast
        </Pil>
      </div>
    </div>
  );
}
