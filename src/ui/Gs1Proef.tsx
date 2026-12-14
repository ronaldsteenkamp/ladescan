import { useMemo, useState } from 'preact/hooks';
import { formatExpiry, GS, parseCode, type Gs1Result } from '../lib/gs1';
import { Scanner } from '../scan/scanner';

const VOORBEELD = `]d2${GS}0108712755205976` + `21A1B2C3D4E5F6G7${GS}103801417${GS}17310600`;

function Velden({ r }: { r: Gs1Result }) {
  if (!r.ok) return <p class="fout">Niet geldig: {r.reason}</p>;
  const d = r.data;
  return (
    <dl class="fields">
      <dt>Type</dt>
      <dd>{d.type === 'gs1' ? 'GS1 DataMatrix' : 'EAN (zonder serienummer)'}</dd>
      <dt>GTIN</dt>
      <dd>{d.gtin}</dd>
      <dt>Serienummer</dt>
      <dd>{d.serial ?? '—'}</dd>
      <dt>Lot</dt>
      <dd>{d.lot ?? '—'}</dd>
      <dt>Vervaldatum</dt>
      <dd>{formatExpiry(d.expiry, true)}</dd>
      {d.nhrn && (
        <>
          <dt>NHRN (AI {d.nhrn.ai})</dt>
          <dd>{d.nhrn.value}</dd>
        </>
      )}
      {d.warnings.length > 0 && (
        <>
          <dt>Let op</dt>
          <dd>{d.warnings.join('; ')}</dd>
        </>
      )}
    </dl>
  );
}

/** Proefpagina (#/gs1): code-inhoud plakken of codes uit een foto lezen. */
export function Gs1Proef() {
  const [input, setInput] = useState(VOORBEELD.replaceAll(GS, '<GS>'));
  const result = useMemo(() => parseCode(input), [input]);
  const [foto, setFoto] = useState<{ tekst: string; format: string }[]>();
  const [bezig, setBezig] = useState(false);

  async function leesFoto(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!f) return;
    setBezig(true);
    const s = await Scanner.maak('zxing');
    const res = await s.leesBeeld(await createImageBitmap(f));
    s.stop();
    setFoto(res.map((r) => ({ tekst: r.text, format: r.format })));
    setBezig(false);
  }

  return (
    <div class="page">
      <h1>GS1-proef</h1>
      <p class="muted">Plak de inhoud van een DataMatrix; schrijf het scheidingsteken als &lt;GS&gt;.</p>
      <textarea class="code-input" rows={3} value={input} onInput={(e) => setInput(e.currentTarget.value)} aria-label="Code-inhoud" />
      <Velden r={result} />

      <h2>Codes uit een foto</h2>
      <input type="file" accept="image/*" onChange={leesFoto} aria-label="Foto kiezen" />
      {bezig && <p>Bezig met lezen…</p>}
      {foto && <p>{foto.length} codes gevonden.</p>}
      {foto?.map((f, i) => (
        <div class="kaart" key={i}>
          <small class="muted">
            {f.format} · {f.tekst.replaceAll(GS, '<GS>')}
          </small>
          <Velden r={parseCode(f.tekst)} />
        </div>
      ))}
    </div>
  );
}
