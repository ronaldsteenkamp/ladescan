import { useState } from 'preact/hooks';
import { Search } from 'lucide-preact';
import { analyseer, decodeer, maakProducten, VELDEN, type CsvAnalyse, type ImportResultaat, type Koppeling, type Veld } from '../lib/csv';
import { dozenInTelling } from '../lib/counting';
import { aantalProducten, alleProducten, getProduct, importeerProducten, type ProductInfo } from '../lib/products';
import { useInstellingen } from '../lib/settings';
import { TweeTikKnop, useQuery } from './common';
import { I, Kop, Melding, Rij, Schakelaar, Sectie } from './ds';
import { ProductFormulier } from './product';
import { wisProducten } from '../lib/products';

/** Productbestand (onder Instellingen): CSV importeren, onbekende producten aanvullen, zoeken. */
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
    <div class="page met-actiebalk">
      <Kop terug={{ href: '#/instellingen', tekst: 'Instellingen' }} titel="Productbestand"
        meta={<span class="getallen">{aantal.import} uit import · {aantal.handmatig} handmatig aangevuld</span>} />

      {analyse && (
        <Sectie titel={<span class="mono">{analyse.bestand}</span>}
          voet={<>{analyse.regels.length} regels · scheidingsteken {analyse.scheiding === '\t' ? 'tab' : `“${analyse.scheiding}”`}{!analyse.heeftKop && ' · geen kopregel gevonden'}</>}>
          {VELDEN.map(({ veld, label, verplicht }) => (
            <Rij key={veld} label={`${label}${verplicht ? ' *' : ''}`} for={`k-${veld}`} stapel>
              <select id={`k-${veld}`} value={koppeling[veld] ?? ''} onChange={(e) => {
                const v = e.currentTarget.value;
                setKoppeling({ ...koppeling, [veld]: v === '' ? undefined : Number(v) } as Record<Veld, number>);
              }}>
                <option value="">niet gebruiken</option>
                {analyse.kop.map((k, i) => <option key={i} value={i}>{k} {analyse.regels[0]?.[i] ? `(bijv. ${analyse.regels[0][i].slice(0, 24)})` : ''}</option>)}
              </select>
            </Rij>
          ))}
          <Rij label="Bestaande lijst vervangen">
            <Schakelaar label="Bestaande lijst vervangen" aan={vervangen} onWissel={setVervangen} />
          </Rij>
        </Sectie>
      )}
      {analyse && !klaar && <Melding soort="fout">Koppel minstens GTIN en productnaam.</Melding>}

      {resultaat && (
        <Melding soort="info" role="status">
          <strong>{resultaat.producten.length} producten ingelezen</strong> uit <span class="mono">{resultaat.bestand}</span>.
          {resultaat.overgeslagen.length > 0 && (
            <details class="uitklap-tekst">
              <summary>{resultaat.overgeslagen.length} {resultaat.overgeslagen.length === 1 ? 'regel' : 'regels'} overgeslagen</summary>
              <ul class="hint">{resultaat.overgeslagen.slice(0, 100).map((o) => <li key={o.regel}>Regel {o.regel}: {o.reden}</li>)}</ul>
            </details>
          )}
        </Melding>
      )}

      {onbekend.length > 0 && (
        <Sectie titel={<>Onbekend in deze telling <span class="sectie-n">{onbekend.length}</span></>} voet="Vul naam, ZI-nummer en verpakkingsgrootte aan; dat wordt onthouden.">
          {onbekend.map((p) => <Rij key={p.gtin} label={<span class="mono">GTIN {p.gtin}</span>} sub="Aanvullen" onKlik={() => setEdit(p)} />)}
        </Sectie>
      )}

      <Sectie titel="Zoeken">
        <div class="rij rij-vol">
          <label class="zoekveld zoekveld-plat">
            <I als={Search} maat={18} />
            <input type="search" placeholder="Naam, ZI, RVG of GTIN" aria-label="Zoeken op naam, ZI, RVG of GTIN" value={zoek} onInput={(e) => setZoek(e.currentTarget.value)} />
          </label>
        </div>
        {gevonden.map((p) => (
          <Rij key={p.gtin} label={p.naam} onKlik={() => setEdit(p)}
            sub={<span class="mono">ZI {p.zi ?? '—'} · RVG {p.rvg ?? '—'} · {p.gtin}</span>}>
            <span class="mono">{p.verpakking ? `${p.verpakking} st` : '—'}</span>
          </Rij>
        ))}
        {zoek.trim().length >= 2 && gevonden.length === 0 && <div class="rij"><span class="rij-sub">Geen producten gevonden.</span></div>}
      </Sectie>

      {aantal.import > 0 && (
        <div class="knoppen knoppen-tekst">
          <TweeTikKnop class="knop-tekst gevaar" label="Productlijst wissen" bevestig="Wissen (handmatige gegevens blijven)" onBevestig={wisProducten} />
        </div>
      )}

      <div class="actiebalk">
        {analyse
          ? <button class="knop" disabled={!klaar} onClick={importeer}>Producten importeren</button>
          : (
            <label class="knop bestand-knop">
              CSV kiezen
              <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={kiesBestand} hidden />
            </label>
          )}
      </div>
      <p class="hint pagina-hint">Kolommen: GTIN, productnaam, ZI-nummer, RVG/EU-nummer, HPK, verpakkingsgrootte. Alleen GTIN en naam zijn verplicht.</p>
      {edit && <ProductFormulier product={edit} onKlaar={() => setEdit(undefined)} />}
    </div>
  );
}
