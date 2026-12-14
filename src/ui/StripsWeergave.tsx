import { useEffect, useState } from 'preact/hooks';
import type { StripsResultaat } from '../lib/stripsfoto';
import { Melding, StatusLabel } from './ds';

/** Foto van de strips met per strip gevuld/totaal, losse tabletten, totaal en waarschuwingen. */
export function StripsWeergave({ res }: { res: StripsResultaat }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(res.beeld);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [res.beeld]);
  const a = res.antwoord,
    u = res.uitslag;
  return (
    <div class="strips-weergave">
      {url && <img src={url} alt="Foto van de strips" />}
      {a && u && (
        <>
          <p class="strips-totaal">
            <span class="aantal-n aantal-groot">{u.aantal}</span> <span class="tekst-2">{u.aantal === 1 ? 'stuk' : 'stuks'}</span>
            {u.telStatus === 'twijfel' && <StatusLabel s="twijfel">lage zekerheid</StatusLabel>}
          </p>
          <ul class="strips-lijst">
            {a.strips.map((s, i) => (
              <li key={i}>
                <span>Strip {i + 1}</span>
                <span class="kuipjes" aria-hidden>
                  {'●'.repeat(Math.min(s.gevuld, 40))}
                  <span class="leeg-kuipje">{'○'.repeat(Math.min(s.totaal_kuipjes - s.gevuld, 40))}</span>
                </span>
                <span class="mono">
                  {s.gevuld}/{s.totaal_kuipjes}
                </span>
              </li>
            ))}
            {a.los > 0 && (
              <li>
                <span>Los</span>
                <span class="kuipjes" aria-hidden>
                  {'●'.repeat(Math.min(a.los, 40))}
                </span>
                <span class="mono">{a.los}</span>
              </li>
            )}
          </ul>
          {u.waarschuwingen.map((w) => (
            <Melding key={w} soort="twijfel">
              {w}
            </Melding>
          ))}
        </>
      )}
      {res.melding && <p class="hint">{res.melding}</p>}
    </div>
  );
}
