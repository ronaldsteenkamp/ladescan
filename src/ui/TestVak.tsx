import { useState } from 'preact/hooks';
import { aiStaat, aiStaatTekst, TijdelijkeFout, vraagAnalyse } from '../lib/ai';
import type { LabelAntwoord } from '../lib/aiSchema';
import { middelpunt, verkleind } from '../lib/beeld';
import { parseCode } from '../lib/gs1';
import { normLadeBereik } from '../lib/lade';
import { schoneVakken } from '../lib/schotjes';
import { DREMPEL, useInstellingen } from '../lib/settings';
import { analyseerVakfoto, werkbeeld, type VakfotoResultaat } from '../lib/vakfoto';
import { oordeelNaarStatus } from '../lib/vakanalyse';
import { Scanner } from '../scan/scanner';
import { FotoMetKaders } from './FotoBekijker';

/**
 * Testpagina (#/test-vak): een bestaande foto uploaden en de herkenning beoordelen.
 * Er wordt niets opgeslagen in de telling.
 */
export function TestVak() {
  const inst = useInstellingen();
  const [taak, setTaak] = useState<'vak' | 'label'>('vak');
  const [res, setRes] = useState<VakfotoResultaat>();
  const [label, setLabel] = useState<{ antwoord?: LabelAntwoord; codes: string[]; fout?: string; ms: number }>();
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string>();
  const [metAi, setMetAi] = useState(true);
  const staat = aiStaat();

  async function kies(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    (e.currentTarget as HTMLInputElement).value = '';
    if (!f) return;
    setBezig(true);
    setFout(undefined);
    setRes(undefined);
    setLabel(undefined);
    const scanner = await Scanner.maak('zxing');
    try {
      const bm = await createImageBitmap(f);
      if (taak === 'vak') {
        setRes(await analyseerVakfoto(bm, scanner, { metAi }));
      } else {
        const t0 = performance.now();
        const beeld = await werkbeeld(bm);
        const codes = (await scanner.leesBeeld(beeld, ['DataMatrix', 'QRCode', 'Code128', 'Code39', 'EAN13', 'EAN8', 'UPCA', 'ITF'])).map(
          (c) => `${c.format}: ${c.text}`,
        );
        let antwoord: LabelAntwoord | undefined, lf: string | undefined;
        if (metAi && staat === 'aan') {
          const r = await vraagAnalyse('label', await verkleind(beeld, 1600, 0.85));
          if (r.ok) antwoord = r.antwoord as LabelAntwoord;
          else lf = r.fout;
        }
        setLabel({ antwoord, codes, fout: lf, ms: performance.now() - t0 });
      }
    } catch (err) {
      setFout(err instanceof TijdelijkeFout ? err.message : String(err));
    } finally {
      scanner.stop();
      setBezig(false);
    }
  }

  const drempel = DREMPEL;
  const schotvakken = schoneVakken(res?.antwoord?.vakken);
  return (
    <div class="page">
      <h1>Testpagina herkenning</h1>
      <p class="muted">Upload een bestaande foto om de herkenning te beoordelen. Er wordt niets opgeslagen in je telling.</p>
      <p>
        <span class={`ai-pil ${staat === 'aan' ? 'aan' : ''}`}>{aiStaatTekst(staat)}</span> · API-verzoeken: {inst.apiVerzoeken}
      </p>
      <div class="knoppen-rij">
        <label class="vink-rij">
          <input type="radio" name="taak" checked={taak === 'vak'} onChange={() => setTaak('vak')} /> Vakfoto (elastiek + zonder code)
        </label>
        <label class="vink-rij">
          <input type="radio" name="taak" checked={taak === 'label'} onChange={() => setTaak('label')} /> Ladevoorkant / vaklabel
        </label>
      </div>
      <label class="vink-rij">
        <input type="checkbox" checked={metAi} onChange={(e) => setMetAi(e.currentTarget.checked)} /> Laten analyseren (kost een
        API-verzoek)
      </label>
      <label class="knop bestand-knop">
        Foto kiezen
        <input type="file" accept="image/*" onChange={kies} hidden />
      </label>
      {bezig && <p>Bezig… (codes lezen{metAi && staat === 'aan' ? ', analyse' : ''})</p>}
      {fout && <p class="fout">{fout}</p>}

      {res && (
        <section>
          <h2>Resultaat</h2>
          <p>
            {res.codes.length} codes gelezen · {res.zonderCode.length} {res.zonderCode.length === 1 ? 'doosje' : 'doosjes'} zonder code ·{' '}
            {Math.round(res.duurMs)} ms
            {res.pogingen ? ` · ${res.pogingen} ${res.pogingen === 1 ? 'poging' : 'pogingen'}` : ''}
          </p>
          {res.melding && <p class="muted">{res.melding}</p>}
          {res.zonderCode.length > 0 && (
            <p class="banner banner-omdraaien" style={{ position: 'static' }}>
              <strong>
                ⟲ {res.zonderCode.length} {res.zonderCode.length === 1 ? 'doosje' : 'doosjes'} zonder leesbare code
              </strong>
              <span>Draai ze om zodat de code naar boven wijst</span>
            </p>
          )}
          <FotoMetKaders
            blob={res.beeld}
            nummers={res.codes.map((c) => {
              const m = middelpunt(c.hoeken);
              const o = res.antwoord?.doosjes_met_nummer.find((x) => x.nr === c.nr);
              return {
                nr: c.nr,
                x: (m.x / res.breedte) * 100,
                y: (m.y / res.hoogte) * 100,
                status: o ? oordeelNaarStatus(o, drempel) : undefined,
              };
            })}
            kaders={res.zonderCode.map((z) => ({
              box: z.box,
              label: `${z.naam} (${Math.round(z.zekerheid * 100)}%)`,
              elastiek: z.elastiek,
            }))}
          />
          {res.antwoord && (
            <>
              <h3>Schotjes</h3>
              {res.antwoord.vakken === undefined ? (
                <p class="muted">De Worker geeft nog geen schotjes terug (oudere versie).</p>
              ) : schotvakken.length ? (
                <FotoMetKaders blob={res.beeld} nummers={[]} kaders={schotvakken.map((box, i) => ({ box, label: `Vak ${i + 1}` }))} />
              ) : (
                <p class="muted">Geen schotjes gezien op deze foto.</p>
              )}
            </>
          )}
          <table class="tabel">
            <thead>
              <tr>
                <th>Nr</th>
                <th>Product / code</th>
                <th>Elastiek</th>
                <th>Zekerheid</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {res.codes.map((c) => {
                const o = res.antwoord?.doosjes_met_nummer.find((x) => x.nr === c.nr);
                const p = parseCode(c.text);
                return (
                  <tr key={c.nr}>
                    <td>{c.nr}</td>
                    <td>{c.naam ?? (p.ok ? `GTIN ${p.data.gtin}${p.data.serial ? ` · SN ${p.data.serial}` : ''}` : c.text)}</td>
                    <td>{o ? (o.elastiek ? 'ja' : 'nee') : '—'}</td>
                    <td>{o ? `${Math.round(o.zekerheid * 100)}%` : '—'}</td>
                    <td>{o ? oordeelNaarStatus(o, drempel) : 'onbekend'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {res.zonderCode.length > 0 && (
            <table class="tabel">
              <thead>
                <tr>
                  <th>Zonder code</th>
                  <th>Elastiek</th>
                  <th>Zekerheid</th>
                </tr>
              </thead>
              <tbody>
                {res.antwoord?.doosjes_zonder_code.map((z, i) => (
                  <tr key={i}>
                    <td>
                      {[z.naam, z.sterkte, z.verpakking].filter(Boolean).join(' · ') || 'onleesbaar'}
                      {z.rvg ? ` · RVG ${z.rvg}` : ''}
                    </td>
                    <td>{z.elastiek ? 'ja' : 'nee'}</td>
                    <td>{Math.round(z.zekerheid * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {res.antwoord && (
            <details>
              <summary>Ruwe JSON</summary>
              <pre class="json">{JSON.stringify(res.antwoord, null, 2)}</pre>
            </details>
          )}
        </section>
      )}

      {label && (
        <section class="kaart">
          <h2>Vaklabel</h2>
          <p>Codes: {label.codes.length ? label.codes.join(', ') : 'geen'}</p>
          {label.antwoord && (
            <dl class="fields">
              <dt>Lade</dt>
              <dd>
                {label.antwoord.lade || '—'}
                {normLadeBereik(label.antwoord.lade) ? ` → ladenaam "Lade ${normLadeBereik(label.antwoord.lade)}"` : ''}
              </dd>
              <dt>Vak</dt>
              <dd>{label.antwoord.vak || '—'}</dd>
              <dt>Product</dt>
              <dd>{label.antwoord.product || '—'}</dd>
              <dt>Tekst</dt>
              <dd>{label.antwoord.tekst || '—'}</dd>
              <dt>Zekerheid</dt>
              <dd>{Math.round(label.antwoord.zekerheid * 100)}%</dd>
            </dl>
          )}
          {label.fout && <p class="fout">{label.fout}</p>}
          <p class="muted klein">{Math.round(label.ms)} ms</p>
        </section>
      )}
    </div>
  );
}
