/** Eenmalige melding: vakfoto's uit een oudere versie die nooit zijn verwerkt. Blijft staan tot de gebruiker bevestigt. */
import { useState } from 'preact/hooks';
import { meldFout } from '../../lib/fouten';
import { onverwerkteVakfotos, ruimVakfotosOp } from '../../lib/onverwerkt';
import { useQuery } from '../common';
import { Pil } from './onderdelen';

export function OnverwerkteFotos() {
  const open = useQuery(onverwerkteVakfotos, [], undefined);
  const [bezig, setBezig] = useState(false);
  if (!open) return null;
  return (
    <section class="benu-kaart onverwerkt" role="status" aria-labelledby="onverwerkt-kop">
      <h2 id="onverwerkt-kop">Deze vakfoto’s zijn niet verwerkt. Film deze lades opnieuw.</h2>
      <ul>
        {open.lades.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <p>Wat al geteld is, blijft staan. Alleen de foto’s gaan weg.</p>
      <Pil
        breed
        disabled={bezig}
        onClick={() => {
          setBezig(true);
          void ruimVakfotosOp(open)
            .catch((e) => meldFout('het opruimen van de vakfoto’s', e))
            .finally(() => setBezig(false));
        }}
      >
        Begrepen, foto’s verwijderen
      </Pil>
    </section>
  );
}
