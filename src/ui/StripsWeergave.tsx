import { useEffect, useState } from 'preact/hooks';
import type { StripsResultaat } from '../lib/stripsfoto';

/** Foto van de strips met per strip gevuld/totaal, losse tabletten, totaal en waarschuwingen. */
export function StripsWeergave({ res }: { res: StripsResultaat }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(res.beeld);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [res.beeld]);
  const a = res.antwoord, u = res.uitslag;
  return (
    <div class="strips-weergave">
      {url && <img src={url} alt="Foto van de strips" />}
      {a && u && (
        <>
          <p class={`strips-totaal ${u.telStatus}`}>
            <strong>{u.aantal}</strong> {u.aantal === 1 ? 'stuk' : 'stuks'} · {Math.round(u.zekerheid * 100)}% zeker
            {u.telStatus === 'twijfel' && <span> · twijfel</span>}
          </p>
          <ul class="strips-lijst">
            {a.strips.map((s, i) => (
              <li key={i}>
                <span>Strip {i + 1}</span>
                <span class="kuipjes" aria-hidden>{'●'.repeat(Math.min(s.gevuld, 40))}{'○'.repeat(Math.min(s.totaal_kuipjes - s.gevuld, 40))}</span>
                <span>{s.gevuld}/{s.totaal_kuipjes}</span>
              </li>
            ))}
            {a.los > 0 && <li><span>Los</span><span class="kuipjes" aria-hidden>{'●'.repeat(Math.min(a.los, 40))}</span><span>{a.los}</span></li>}
          </ul>
          {u.waarschuwingen.map((w) => <p key={w} class="waarschuwing">⚠ {w}</p>)}
        </>
      )}
      {res.melding && <p class="muted">{res.melding}</p>}
    </div>
  );
}
