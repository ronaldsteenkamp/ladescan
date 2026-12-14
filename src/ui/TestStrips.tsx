import { useState } from 'preact/hooks';
import { aiStaat, aiStaatTekst } from '../lib/ai';
import { useInstellingen } from '../lib/settings';
import { telStrips, type StripsResultaat } from '../lib/stripsfoto';
import { StripsWeergave } from './StripsWeergave';

/** Testpagina (#/test-strips): een bestaande stripfoto uploaden en de telling beoordelen. Er wordt niets opgeslagen. */
export function TestStrips() {
  const inst = useInstellingen();
  const [naam, setNaam] = useState('');
  const [verpakking, setVerpakking] = useState('');
  const [juist, setJuist] = useState('');
  const [res, setRes] = useState<StripsResultaat>();
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string>();
  const staat = aiStaat();

  async function kies(e: Event) {
    const inp = e.currentTarget as HTMLInputElement;
    const f = inp.files?.[0];
    inp.value = '';
    if (!f) return;
    setBezig(true);
    setFout(undefined);
    setRes(undefined);
    try {
      const v = Number(verpakking);
      setRes(
        await telStrips(await createImageBitmap(f), { context: { naam: naam.trim() || undefined, verpakking: v > 0 ? v : undefined } }),
      );
    } catch (err) {
      setFout(String(err));
    } finally {
      setBezig(false);
    }
  }

  const j = Number(juist);
  return (
    <div class="page formulier">
      <h1>Testpagina strips tellen</h1>
      <p class="muted">Upload een foto van de strips uit één doosje. Er wordt niets opgeslagen in je telling.</p>
      <p>
        <span class={`ai-pil ${staat === 'aan' ? 'aan' : ''}`}>{aiStaatTekst(staat)}</span> · API-verzoeken: {inst.apiVerzoeken}
      </p>
      <label>
        Product (optioneel, helpt de analyse)
        <input value={naam} onInput={(e) => setNaam(e.currentTarget.value)} placeholder="bijv. Omeprazol 20 mg" />
      </label>
      <label>
        Volle verpakking (stuks, optioneel)
        <input type="number" inputMode="numeric" min={0} value={verpakking} onInput={(e) => setVerpakking(e.currentTarget.value)} />
      </label>
      <label>
        Werkelijk aantal (optioneel, om de analyse te beoordelen)
        <input type="number" inputMode="numeric" min={0} value={juist} onInput={(e) => setJuist(e.currentTarget.value)} />
      </label>
      <label class="knop bestand-knop">
        Foto kiezen
        <input type="file" accept="image/*" onChange={kies} hidden />
      </label>
      {bezig && <p>Bezig met tellen…</p>}
      {fout && <p class="fout">{fout}</p>}
      {res && (
        <section>
          <h2>Resultaat</h2>
          <p class="muted klein">{Math.round(res.duurMs)} ms</p>
          {res.uitslag && juist !== '' && (
            <p class={res.uitslag.aantal === j ? 'goed' : 'fout'}>
              {res.uitslag.aantal === j
                ? `Klopt (${j})`
                : `Analyse telde ${res.uitslag.aantal}, werkelijk ${j} (verschil ${res.uitslag.aantal - j > 0 ? '+' : ''}${res.uitslag.aantal - j})`}
            </p>
          )}
          <StripsWeergave res={res} />
          {res.antwoord && (
            <details>
              <summary>Ruwe JSON</summary>
              <pre class="json">{JSON.stringify(res.antwoord, null, 2)}</pre>
            </details>
          )}
        </section>
      )}
    </div>
  );
}
