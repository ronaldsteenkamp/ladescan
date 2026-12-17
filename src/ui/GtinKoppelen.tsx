import { useRef, useState } from 'preact/hooks';
import { aiStaat, aiStaatTekst } from '../lib/ai';
import { assortimentAantal } from '../lib/assortiment';
import { meldFout } from '../lib/fouten';
import {
  aiKoppelingen,
  artikelenBij,
  bevestigVoorstel,
  gtinVoorstellen,
  maakAiKoppelingOngedaan,
  negeerVoorstel,
} from '../lib/gtinkoppeling';
import { getProduct, type ProductInfo } from '../lib/products';
import type { AssortimentArtikel, GtinVoorstel, ProductEdit } from '../lib/types';
import { analyseerVakfoto } from '../lib/vakfoto';
import { Scanner } from '../scan/scanner';
import { useQuery } from './common';
import { Melding, Rij, Sectie } from './ds';
import { ProductFormulier } from './product';

interface Voortgang {
  foto: number;
  fotos: number;
  codes: number;
  onbekend: number;
  gekoppeld: number;
  voorstellen: number;
  mislukt: number;
  klaar: boolean;
  melding?: string;
}

const vp = (a: { verpakking?: number; eenheid?: string }) =>
  a.verpakking ? `${a.verpakking} ${a.eenheid && a.eenheid !== 'stuks' ? a.eenheid : 'st'}` : '';

function gelezenTekst(g: GtinVoorstel['gelezen']): string {
  const rvg = g.rvg?.trim().replace(/^RVG\s*/i, '');
  const rvgTekst = rvg ? (/^EU/i.test(rvg) ? rvg : `RVG ${rvg}`) : '';
  return [g.naam, g.sterkte, g.verpakking, rvgTekst].filter((x) => x?.trim()).join(' · ') || 'niets leesbaar';
}

/**
 * Koppelen met foto's: veel foto's van doosjes (of lades) laten analyseren. De AI leest de opdruk van doosjes met
 * een onbekende GTIN; eenduidige treffers in het assortiment worden vanzelf gekoppeld, de rest wordt een voorstel.
 * Hetzelfde gebeurt tijdens het tellen bij elke vakfoto.
 */
export function GtinKoppelen() {
  const assortiment = useQuery(assortimentAantal, [], 0);
  const [voortgang, setVoortgang] = useState<Voortgang>();
  const [zelf, setZelf] = useState<{ product: ProductInfo; rvg?: string }>();
  const stop = useRef(false);
  const staat = aiStaat();
  const bezig = !!voortgang && !voortgang.klaar;
  const kan = assortiment > 0 && staat === 'aan' && !bezig;

  async function verwerk(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const bestanden = [...(input.files ?? [])];
    input.value = '';
    if (!bestanden.length) return;
    stop.current = false;
    const v: Voortgang = {
      foto: 0,
      fotos: bestanden.length,
      codes: 0,
      onbekend: 0,
      gekoppeld: 0,
      voorstellen: 0,
      mislukt: 0,
      klaar: false,
    };
    setVoortgang({ ...v });
    const scanner = await Scanner.maak('zxing');
    try {
      for (const f of bestanden) {
        if (stop.current) {
          v.melding = 'Gestopt.';
          break;
        }
        if (aiStaat() !== 'aan') {
          v.melding = `Gestopt: ${aiStaatTekst(aiStaat())}`;
          break;
        }
        v.foto++;
        setVoortgang({ ...v });
        try {
          const bm = await createImageBitmap(f);
          const r = await analyseerVakfoto(bm, scanner, { koppelen: true, alleenBijOnbekend: true });
          bm.close();
          v.codes += r.codes.length;
          v.onbekend += r.codes.filter((c) => c.lezen).length;
          v.gekoppeld += r.koppeling?.gekoppeld ?? 0;
          v.voorstellen += r.koppeling?.voorstellen ?? 0;
          if (r.aiStatus === 'fout' || r.aiStatus === 'wacht') v.mislukt++;
        } catch (err) {
          v.mislukt++;
          meldFout(`het analyseren van foto ${f.name}`, err);
        }
        setVoortgang({ ...v });
      }
    } finally {
      scanner.stop();
      v.klaar = true;
      setVoortgang({ ...v });
    }
  }

  return (
    <>
      <Sectie
        titel="Koppelen met foto's"
        voet="Fotografeer doosjes of een open lade, met de DataMatrix-code én de opdruk (naam, sterkte, verpakking, RVG) in beeld. Kies daarna alle foto's tegelijk. De AI leest de opdruk van doosjes die de app nog niet kent en zoekt het middel op in het assortiment. Kloppen RVG-nummer en verpakking, dan wordt de GTIN vanzelf gekoppeld; anders komt er een voorstel. Dit gebeurt ook tijdens het tellen."
      >
        {assortiment === 0 && (
          <Melding soort="binnenkort">
            Lees eerst het assortiment in (hieronder: Pharmacom-rapport of Brocacef-Excel): daarin zoekt de app het middel op.
          </Melding>
        )}
        {assortiment > 0 && staat !== 'aan' && <Melding soort="binnenkort">{aiStaatTekst(staat)}</Melding>}
        <div class="knoppen">
          <label class={`knop bestand-knop ${kan ? '' : 'uit'}`}>
            Foto maken
            <input
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="Foto maken om te koppelen"
              onChange={verwerk}
              disabled={!kan}
              hidden
            />
          </label>
          <label class={`knop-tweede bestand-knop ${kan ? '' : 'uit'}`}>
            Foto's kiezen
            <input
              type="file"
              accept="image/*"
              multiple
              aria-label="Foto's kiezen om te koppelen"
              onChange={verwerk}
              disabled={!kan}
              hidden
            />
          </label>
        </div>
        {voortgang && (
          <Melding soort="info" role="status" class="koppel-voortgang">
            {voortgang.klaar ? 'Klaar' : 'Bezig'}: foto{' '}
            <span class="mono">
              {voortgang.foto} / {voortgang.fotos}
            </span>
            . {voortgang.codes} codes gelezen, {voortgang.onbekend} onbekend · <strong>{voortgang.gekoppeld} gekoppeld</strong> ·{' '}
            {voortgang.voorstellen} {voortgang.voorstellen === 1 ? 'voorstel' : 'voorstellen'}
            {voortgang.mislukt > 0 && ` · ${voortgang.mislukt} niet gelukt`}
            {voortgang.melding && ` ${voortgang.melding}`}
            {!voortgang.klaar && (
              <>
                <progress max={voortgang.fotos} value={voortgang.foto} aria-label="Voortgang van het koppelen" />
                <button class="knop-tekst" onClick={() => (stop.current = true)}>
                  Stoppen
                </button>
              </>
            )}
          </Melding>
        )}
      </Sectie>

      <Voorstellen onZelf={(product, rvg) => setZelf({ product, rvg })} />
      <AutomatischGekoppeld />

      {zelf && (
        <ProductFormulier
          product={zelf.product}
          rvgSuggestie={zelf.rvg}
          onKlaar={() => {
            const gtin = zelf.product.gtin;
            setZelf(undefined);
            // zelf aangevuld met een ZI-nummer: het voorstel is afgehandeld
            void getProduct(gtin).then((p) => (p.zi ? negeerVoorstel(gtin) : undefined));
          }}
        />
      )}
    </>
  );
}

async function laadVoorstellen(): Promise<{ lijst: GtinVoorstel[]; artikelen: Map<string, AssortimentArtikel> }> {
  const lijst: GtinVoorstel[] = [];
  for (const v of await gtinVoorstellen()) {
    // intussen elders gekoppeld (bijv. via de productimport): niet meer tonen
    if ((await getProduct(v.gtin)).zi) await negeerVoorstel(v.gtin);
    else lijst.push(v);
  }
  return { lijst, artikelen: await artikelenBij(lijst.flatMap((v) => v.kandidaten)) };
}

function Voorstellen(props: { onZelf: (p: ProductInfo, rvg?: string) => void }) {
  const { lijst, artikelen } = useQuery(laadVoorstellen, [], { lijst: [], artikelen: new Map() });
  const [keuze, setKeuze] = useState<Record<string, string>>({});
  if (!lijst.length) return null;
  return (
    <Sectie
      titel={
        <>
          Voorstellen om te koppelen <span class="sectie-n">{lijst.length}</span>
        </>
      }
      voet="De AI las de opdruk, maar het middel was niet eenduidig te vinden. Kies het juiste artikel en tik op Koppelen."
    >
      {lijst.map((v) => {
        const kandidaten = v.kandidaten.map((zi) => artikelen.get(zi)).filter((a): a is AssortimentArtikel => !!a);
        const gekozen = keuze[v.gtin] ?? kandidaten[0]?.zi;
        return (
          <div key={v.gtin} class="rij rij-stapel koppel-voorstel">
            <span class="rij-label">
              Op de doos: <strong>{gelezenTekst(v.gelezen)}</strong>
            </span>
            <span class="rij-sub mono">
              GTIN {v.gtin}
              {v.keer > 1 ? ` · ${v.keer}× gezien` : ''}
            </span>
            {kandidaten.length > 0 ? (
              <fieldset class="koppel-kandidaten">
                <legend class="sr-only">Artikel kiezen voor GTIN {v.gtin}</legend>
                {kandidaten.map((a) => (
                  <label key={a.zi} class="koppel-kandidaat">
                    <input
                      type="radio"
                      name={`k-${v.gtin}`}
                      value={a.zi}
                      checked={gekozen === a.zi}
                      onChange={() => setKeuze({ ...keuze, [v.gtin]: a.zi })}
                    />
                    <span>
                      {a.naam}
                      <span class="mono treffer-codes">
                        {' '}
                        ZI {a.zi}
                        {vp(a) ? ` · ${vp(a)}` : ''}
                        {a.rvg ? ` · RVG ${a.rvg}` : ''}
                        {a.vervallen ? ` · vervallen ${a.vervallen}` : ''}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <span class="hint">Niets gevonden in het assortiment.</span>
            )}
            <div class="knoppen knoppen-tekst">
              {gekozen && (
                <button
                  class="knop-tekst"
                  onClick={() => bevestigVoorstel(v.gtin, gekozen).catch((e) => meldFout('het koppelen van een product', e))}
                >
                  Koppelen
                </button>
              )}
              <button class="knop-tekst" onClick={async () => props.onZelf(await getProduct(v.gtin), v.gelezen.rvg || undefined)}>
                Zelf zoeken
              </button>
              <button class="knop-tekst" onClick={() => negeerVoorstel(v.gtin)}>
                Negeren
              </button>
            </div>
          </div>
        );
      })}
    </Sectie>
  );
}

function AutomatischGekoppeld() {
  const lijst = useQuery(aiKoppelingen, [], [] as ProductEdit[]);
  const [alles, setAlles] = useState(false);
  if (!lijst.length) return null;
  const zichtbaar = alles ? lijst : lijst.slice(0, 10);
  return (
    <Sectie
      titel={
        <>
          Automatisch gekoppeld <span class="sectie-n">{lijst.length}</span>
        </>
      }
      voet="Gekoppeld aan de hand van de opdruk (RVG-nummer en verpakking klopten). Klopt er een niet, tik dan op Ongedaan: dan wordt het weer een voorstel."
    >
      {zichtbaar.map((e) => (
        <Rij
          key={e.gtin}
          label={e.naam ?? `ZI ${e.zi}`}
          sub={
            <span class="mono">
              ZI {e.zi} · GTIN {e.gtin}
              {e.aiGelezen ? ` · gelezen: ${gelezenTekst(e.aiGelezen)}` : ''}
            </span>
          }
        >
          <button
            class="knop-tekst"
            onClick={() => maakAiKoppelingOngedaan(e.gtin).catch((err) => meldFout('het ongedaan maken van een koppeling', err))}
          >
            Ongedaan
          </button>
        </Rij>
      ))}
      {lijst.length > zichtbaar.length && (
        <div class="knoppen knoppen-tekst">
          <button class="knop-tekst" onClick={() => setAlles(true)}>
            Alle {lijst.length} tonen
          </button>
        </div>
      )}
    </Sectie>
  );
}
