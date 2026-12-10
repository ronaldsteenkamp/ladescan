import { useState } from 'preact/hooks';
import { analyseer, decodeer, maakProducten, VELDEN, type CsvAnalyse, type ImportResultaat, type Koppeling, type Veld } from '../lib/csv';
import { dozenInTelling } from '../lib/counting';
import { aantalProducten, alleProducten, getProduct, importeerProducten, type ProductInfo } from '../lib/products';
import { useInstellingen } from '../lib/settings';
import { TweeTikKnop, useQuery } from './common';
import { ProductFormulier } from './product';
import { wisProducten } from '../lib/products';

export function ProductenScherm() {
  const inst = useInstellingen();
  const aantal = useQuery(aantalProducten, [], { import: 0, handmatig: 0 });
  const [analyse, setAnalyse] = useState<CsvAnalyse & { bestand: string }>();
  const [koppeling, setKoppeling] = useState<Koppeling>({});
  const [vervangen, setVervangen] = useState(true);
  const [resultaat, setResultaat] = useState<ImportResultaat & { bestand: string }>();
  const [zoek, setZoek] = useState('');
  const [edit, setEdit] = useState<ProductInfo>();

  const onbekend = useQuery(async () => {
    if (!inst.actieveTellingId) return [];
    const gtins = new Set((await dozenInTelling(inst.actieveTellingId)).map((d) => d.gtin).filter(Boolean) as string[]);
    const out: ProductInfo[] = [];
    for (const g of gtins) { const p = await getProduct(g); if (p.onbekend) out.push(p); }
    return out;
  }, [inst.actieveTellingId], [] as ProductInfo[]);

  const gevonden = useQuery(async () => {
    const q = zoek.trim().toLowerCase();
    if (q.length < 2) return [];
    const alle = await alleProducten();
    return [...alle.values()].filter((p) =>
      p.naam.toLowerCase().includes(q) || p.zi?.includes(q) || p.rvg?.toLowerCase().includes(q) || p.gtin.includes(q),
    ).slice(0, 50);
  }, [zoek], [] as ProductInfo[]);

  async function kiesBestand(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!f) return;
    const a = analyseer(decodeer(await f.arrayBuffer()));
    setAnalyse({ ...a, bestand: f.name });
    setKoppeling(a.koppeling);
    setResultaat(undefined);
    (e.currentTarget as HTMLInputElement).value = '';
  }

  async function importeer() {
    if (!analyse) return;
    const r = maakProducten(analyse, koppeling);
    await importeerProducten(r.producten, vervangen);
    setResultaat({ ...r, bestand: analyse.bestand });
    setAnalyse(undefined);
  }

  const klaar = koppeling.gtin !== undefined && koppeling.naam !== undefined;

  return (
    <div class="page">
      <h1>Producten</h1>
      <p class="muted">{aantal.import} producten uit import · {aantal.handmatig} handmatig aangevuld</p>

      <label class="knop-groot bestand-knop">
        CSV importeren
        <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={kiesBestand} hidden />
      </label>
      <p class="muted klein">Kolommen: GTIN, productnaam, ZI-nummer, RVG/EU-nummer, HPK, verpakkingsgrootte. Alleen GTIN en naam zijn verplicht.</p>

      {analyse && (
        <section class="kaart">
          <h2>{analyse.bestand}</h2>
          <p class="muted">{analyse.regels.length} regels · scheidingsteken “{analyse.scheiding === '\t' ? 'tab' : analyse.scheiding}”
            {!analyse.heeftKop && ' · geen kopregel gevonden'}</p>
          <div class="koppel-tabel">
            {VELDEN.map(({ veld, label, verplicht }) => (
              <label key={veld}>
                {label}{verplicht && ' *'}
                <select value={koppeling[veld] ?? ''} onChange={(e) => {
                  const v = e.currentTarget.value;
                  setKoppeling({ ...koppeling, [veld]: v === '' ? undefined : Number(v) } as Record<Veld, number>);
                }}>
                  <option value="">— niet gebruiken —</option>
                  {analyse.kop.map((k, i) => <option key={i} value={i}>{k} {analyse.regels[0]?.[i] ? `(bijv. ${analyse.regels[0][i].slice(0, 24)})` : ''}</option>)}
                </select>
              </label>
            ))}
          </div>
          <label class="vink"><input type="checkbox" checked={vervangen} onChange={(e) => setVervangen(e.currentTarget.checked)} /> Bestaande productlijst vervangen</label>
          <button class="knop-groot" disabled={!klaar} onClick={importeer}>Importeren</button>
          {!klaar && <p class="fout">Koppel minstens GTIN en productnaam.</p>}
        </section>
      )}

      {resultaat && (
        <section class="kaart">
          <h2>Import klaar</h2>
          <p>{resultaat.producten.length} producten ingelezen uit {resultaat.bestand}.</p>
          {resultaat.overgeslagen.length > 0 && (
            <details>
              <summary>{resultaat.overgeslagen.length} {resultaat.overgeslagen.length === 1 ? 'regel' : 'regels'} overgeslagen</summary>
              <ul class="klein">{resultaat.overgeslagen.slice(0, 100).map((o) => <li key={o.regel}>Regel {o.regel}: {o.reden}</li>)}</ul>
            </details>
          )}
        </section>
      )}

      {onbekend.length > 0 && (
        <section class="kaart">
          <h2>Onbekend in deze telling ({onbekend.length})</h2>
          <ul class="keuze-lijst">
            {onbekend.map((p) => <li key={p.gtin}><button onClick={() => setEdit(p)}>GTIN {p.gtin} — aanvullen</button></li>)}
          </ul>
        </section>
      )}

      <h2>Zoeken</h2>
      <input class="zoek" type="search" placeholder="Naam, ZI, RVG of GTIN" value={zoek} onInput={(e) => setZoek(e.currentTarget.value)} />
      <ul class="keuze-lijst">
        {gevonden.map((p) => (
          <li key={p.gtin}>
            <button onClick={() => setEdit(p)}>
              {p.naam}<br /><small class="muted">ZI {p.zi ?? '—'} · RVG {p.rvg ?? '—'} · {p.verpakking ? `${p.verpakking} st` : 'grootte onbekend'} · {p.gtin}</small>
            </button>
          </li>
        ))}
      </ul>

      {aantal.import > 0 && <TweeTikKnop class="knop-tweede" label="Productlijst wissen" bevestig="Zeker? (handmatige gegevens blijven)" onBevestig={wisProducten} />}
      {edit && <ProductFormulier product={edit} onKlaar={() => setEdit(undefined)} />}
    </div>
  );
}
