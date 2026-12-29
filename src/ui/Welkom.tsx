/** Eerste start: wachtwoord invullen, assortiment ophalen, beginnen. Daarna komt dit scherm niet meer terug. */
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Check } from 'lucide-preact';
import { foutTekst, logRegel } from '../lib/fouten';
import { getInstellingen } from '../lib/settings';
import { isEersteStart, startMetWachtwoord, type WelkomUitslag } from '../lib/welkom';
import { Badge } from './Contact';
import { I } from './ds';
import { KopKaart, Pil } from './kast/onderdelen';

/** Toont de app, of bij de eerste start eerst het welkomstscherm. */
export function MetWelkom(props: { children: ComponentChildren }) {
  const [eerste, setEerste] = useState<boolean | undefined>(() => (getInstellingen().welkomKlaar ? false : undefined));
  useEffect(() => {
    if (eerste !== undefined) return;
    isEersteStart()
      .then(setEerste)
      .catch((e) => {
        logRegel('fout', `Eerste start: ${foutTekst(e)}`);
        setEerste(false);
      });
  }, []);
  if (eerste === undefined) return null;
  return eerste ? <Welkom onKlaar={() => setEerste(false)} /> : <>{props.children}</>;
}

function Welkom(props: { onKlaar: () => void }) {
  const [wachtwoord, setWachtwoord] = useState('');
  const [bezig, setBezig] = useState(false);
  const [uitslag, setUitslag] = useState<WelkomUitslag>();

  async function ophalen(e: Event) {
    e.preventDefault();
    const ww = wachtwoord.trim();
    if (!ww || bezig) return;
    setBezig(true);
    setUitslag(undefined);
    try {
      setUitslag(await startMetWachtwoord(ww));
    } catch (err) {
      logRegel('fout', `Assortiment ophalen bij de eerste start: ${foutTekst(err)}`);
      setUitslag({ staat: 'storing', fout: 'Het assortiment kon niet worden bewaard' });
    } finally {
      setBezig(false);
    }
  }

  return (
    <div class="app scherm-kast">
      <main class="inhoud">
        <div class="benu-scherm">
          <KopKaart titel="Welkom bij Ladescan" sub="Lade voor lade tellen" />
          {uitslag?.staat === 'klaar' ? (
            <div class="benu-kaart klaar-kaart welkom-klaar" role="status">
              <span class="klaar-vink" aria-hidden="true">
                <I als={Check} maat={40} />
              </span>
              <h2>{uitslag.aantal ? 'Assortiment opgehaald' : 'Het wachtwoord klopt'}</h2>
              <p>
                {uitslag.aantal
                  ? `${uitslag.aantal.toLocaleString('nl-NL')} artikelen staan klaar.`
                  : 'Er is nog geen assortiment gedeeld. Je kunt gewoon beginnen en het later ophalen bij Instellingen → Producten.'}
                {uitslag.analyse && ' De AI-hulp staat ook aan.'}
              </p>
              <Pil breed onClick={props.onKlaar}>
                Beginnen
              </Pil>
            </div>
          ) : (
            <form class="benu-kaart welkom-kaart" onSubmit={(e) => void ophalen(e)}>
              <h2>Vul het wachtwoord in</h2>
              <p>Je krijgt het van de beheerder. De app haalt daarna meteen het assortiment van de apotheek op.</p>
              <label class="veld" for="welkom-wachtwoord">
                Wachtwoord
              </label>
              <input
                id="welkom-wachtwoord"
                type="password"
                autocomplete="off"
                value={wachtwoord}
                disabled={bezig}
                aria-invalid={uitslag?.staat === 'wachtwoord'}
                aria-describedby={uitslag ? 'welkom-fout' : undefined}
                onInput={(e) => setWachtwoord(e.currentTarget.value)}
              />
              {uitslag && (
                <p id="welkom-fout" class="fout" role="alert">
                  {uitslag.staat === 'wachtwoord'
                    ? 'Dit wachtwoord klopt niet. Controleer het en probeer het opnieuw.'
                    : `Ophalen lukt nu niet: ${uitslag.fout}.`}
                </p>
              )}
              <button type="submit" class="pil pil-hoofd pil-breed" disabled={!wachtwoord.trim() || bezig}>
                <span>{bezig ? 'Assortiment ophalen…' : 'Assortiment ophalen'}</span>
              </button>
              {uitslag?.staat === 'storing' && (
                <Pil breed soort="zacht" onClick={props.onKlaar}>
                  Verder zonder assortiment
                </Pil>
              )}
            </form>
          )}
          <Badge mail />
        </div>
      </main>
    </div>
  );
}
