import { importeerInventarisatieBestand, isInventarisatie } from '../lib/inventarisatie';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Search } from 'lucide-preact';
import { VELDEN, isUitHandel, type Koppeling, type Veld } from '../lib/csv';
import { dozenInTelling } from '../lib/counting';
import { aantalProducten, alleProducten, getProduct, losConflictOp, productConflicten, type ProductInfo } from '../lib/products';
import { csvBestand, download } from '../lib/delen';
import { productenCsv } from '../lib/overzicht';
import { EXPORT_SCHEIDING, useInstellingen } from '../lib/settings';
import type { ImportRapport } from '../lib/types';
import { ImportSessie } from '../import/client';
import type { ImportVoorbeeld } from '../import/verwerking';
import { meldFout } from '../lib/fouten';
import { TweeTikKnop, useQuery } from './common';
import { I, Kop, Melding, Rij, Schakelaar, Sectie } from './ds';
import { ProductFormulier } from './product';
import { GtinKoppelen } from './GtinKoppelen';
import { wisProducten } from '../lib/products';
import { ImportRapportWeergave } from './ImportRapportWeergave';
import {
  gtinKaart,
  importeerRapportBestand,
  isExcelBestand,
  isPharmacomRapport,
  leesTekst,
  laatsteAssortiment,
  laatsteBrocacef,
  laatsteGtinlijst,
  wisAssortiment,
} from '../lib/assortiment';
import { deelAssortiment, haalTeamAssortiment, laatsteTeamAssortiment, lijstenOmTeDelen } from '../lib/teamassortiment';

const VELDNAAM: Record<string, string> = {
  naam: 'naam',
  zi: 'ZI',
  rvg: 'RVG',
  hpk: 'HPK',
  prk: 'PRK',
  verpakking: 'verpakking',
  eenheid: 'eenheid',
  uitHandel: 'uit de handel',
};

async function exporteerProducten(): Promise<void> {
  try {
    const inhoud = productenCsv((await alleProducten()).values(), EXPORT_SCHEIDING);
    download(csvBestand(inhoud, `ladescan-producten-${new Date().toISOString().slice(0, 10)}.csv`));
  } catch (e) {
    meldFout('het exporteren van de productlijst', e);
  }
}

/** Productbestand (onder Instellingen): CSV importeren, onbekende producten aanvullen, zoeken. */
export function ProductenScherm() {
  const inst = useInstellingen();
  const aantal = useQuery(aantalProducten, [], { import: 0, handmatig: 0 });
  const [analyse, setAnalyse] = useState<ImportVoorbeeld>();
  const [koppeling, setKoppeling] = useState<Koppeling>({});
  const [vervangen, setVervangen] = useState(true);
  const [resultaat, setResultaat] = useState<ImportRapport>();
  const [voortgang, setVoortgang] = useState<{ klaar: number; totaal: number; fase: string }>();
  const sessie = useRef<ImportSessie | undefined>(undefined);
  useEffect(() => () => sessie.current?.stop(), []);
  const conflicten = useQuery(productConflicten, [], []);
  const [zoek, setZoek] = useState('');
  const [edit, setEdit] = useState<ProductInfo>();
  const assortiment = useQuery(laatsteAssortiment, [], undefined);
  const brocacef = useQuery(laatsteBrocacef, [], undefined);
  const gtinlijst = useQuery(laatsteGtinlijst, [], undefined);
  /** artikelen met GTIN, ook als de lijst via het team is opgehaald */
  const metGtin = useQuery(async () => (await gtinKaart()).size, [], 0);
  const [assortimentMelding, setAssortimentMelding] = useState<string>();
  const team = useQuery(laatsteTeamAssortiment, [], undefined);
  /** lijsten op dit toestel die je met het team kunt delen, ook lang na het inlezen */
  const teDelen = [assortiment, brocacef].filter((l) => !!l?.aantal).map((l) => l!.bestand);
  /** het wachtwoordformulier: voor ophalen of delen; het wachtwoord wordt nergens bewaard */
  const [wachtwoordVoor, setWachtwoordVoor] = useState<'ophalen' | 'delen'>();
  const [wachtwoord, setWachtwoord] = useState('');

  function sluitWachtwoord() {
    setWachtwoordVoor(undefined);
    setWachtwoord('');
  }

  async function metWachtwoord(e: Event) {
    e.preventDefault();
    const ww = wachtwoord.trim();
    const voor = wachtwoordVoor;
    if (!ww || !voor) return;
    sluitWachtwoord();
    setAssortimentMelding(undefined);
    try {
      if (voor === 'ophalen') {
        setVoortgang({ klaar: 0, totaal: 0, fase: 'Assortiment ophalen…' });
        const u = await haalTeamAssortiment(ww);
        setAssortimentMelding(
          u.staat === 'bijgewerkt'
            ? u.aantal
              ? `${u.aantal} artikelen opgehaald. Zoek ze op naam bij een onbekend doosje.`
              : 'Er is nog geen assortiment gedeeld.'
            : u.staat === 'geen_opslag'
              ? 'Er is nog geen assortiment gedeeld.'
              : u.staat === 'fout'
                ? `Ophalen mislukt: ${u.fout}`
                : 'Ophalen mislukt.',
        );
        return;
      }
      const lijsten = await lijstenOmTeDelen();
      const meldingen: string[] = [];
      for (const l of lijsten) {
        setVoortgang({ klaar: 0, totaal: 0, fase: `“${l.bestand}” delen…` });
        const d = await deelAssortiment(l.uitslag, l.bestand, ww);
        if (!d.ok) {
          setAssortimentMelding(`Delen mislukt: ${d.fout}`);
          return;
        }
        meldingen.push(`“${l.bestand}”`);
      }
      setAssortimentMelding(`Gedeeld: ${meldingen.join(' en ')}. Op andere telefoons tik je op Assortiment ophalen.`);
    } catch (err) {
      meldFout(voor === 'ophalen' ? 'het ophalen van het assortiment' : 'het delen van het assortiment', err, { bewaard: false });
    } finally {
      setVoortgang(undefined);
    }
  }

  const onbekend = useQuery(
    async () => {
      if (!inst.actieveTellingId) return [];
      const gtins = new Set((await dozenInTelling(inst.actieveTellingId)).map((d) => d.gtin).filter(Boolean) as string[]);
      const out: ProductInfo[] = [];
      for (const g of gtins) {
        const p = await getProduct(g);
        if (p.onbekend) out.push(p);
      }
      return out;
    },
    [inst.actieveTellingId],
    [] as ProductInfo[],
  );

  const gevonden = useQuery(
    async () => {
      const q = zoek.trim().toLowerCase();
      if (q.length < 2) return [];
      const alle = await alleProducten();
      return [...alle.values()]
        .filter((p) => p.naam.toLowerCase().includes(q) || p.zi?.includes(q) || p.rvg?.toLowerCase().includes(q) || p.gtin.includes(q))
        .slice(0, 50);
    },
    [zoek],
    [] as ProductInfo[],
  );

  async function kiesBestand(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    setResultaat(undefined);
    setAssortimentMelding(undefined);
    // Pharmacom-rapport (assortiment, taxe- of inventarisatie-overzicht) of Brocacef-assortiment (Excel)
    // in plaats van een CSV? Dan als rapport inlezen.
    if (await isExcelBestand(f)) return kiesRapport(f);
    const begin = await f.slice(0, 4000).text();
    if (isPharmacomRapport(begin) || isInventarisatie(begin)) return kiesRapport(f);
    setVoortgang({ klaar: 0, totaal: 0, fase: 'Bestand lezen…' });
    try {
      sessie.current ??= new ImportSessie();
      const a = await sessie.current.analyseer(f);
      setAnalyse(a);
      setKoppeling(a.koppeling);
    } catch (err) {
      meldFout('het lezen van het productbestand', err, { bewaard: false });
    } finally {
      setVoortgang(undefined);
    }
  }

  async function kiesRapportBestand(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (f) await kiesRapport(f);
  }

  async function kiesRapport(f: File) {
    setAssortimentMelding(undefined);
    const excel = await isExcelBestand(f);
    setVoortgang({ klaar: 0, totaal: 0, fase: excel ? 'Excel-bestand lezen…' : 'Pharmacom-rapport lezen…' });
    try {
      if (!excel && isInventarisatie(await leesTekst(f))) {
        const inv = await importeerInventarisatieBestand(f);
        setAssortimentMelding(
          `Dit is een inventarisatie-overzicht: ${inv.regels.length} artikelen ingelezen om de telling mee te vergelijken (Telling → Per product).`,
        );
        return;
      }
      const u = await importeerRapportBestand(f);
      if (u.soort === 'gtinlijst') {
        const metG = u.artikelen.length - (u.zonderGtin ?? 0);
        setAssortimentMelding(
          `${metG} artikelen met GTIN ingelezen uit “${f.name}”` +
            (u.alBekend ? ` · ${u.alBekend} stonden al in het assortiment` : '') +
            (u.nieuw ? ` · ${u.nieuw} nieuw` : '') +
            (u.zonderGtin ? ` · ${u.zonderGtin} zonder geldige GTIN` : '') +
            (u.zonderZi ? ` · ${u.zonderZi} zonder ZI-nummer overgeslagen` : '') +
            '. Een gescand doosje met deze GTIN herkent de app nu direct. Deel het assortiment om het op andere telefoons te gebruiken.',
        );
        return;
      }
      const tekst =
        `${u.opgeslagen} artikelen ingelezen uit “${f.name}”` +
        (u.alBekend ? ` · ${u.alBekend} stonden al in het Pharmacom-assortiment` : '') +
        (u.zonderZi ? ` · ${u.zonderZi} zonder ZI-nummer overgeslagen` : '') +
        '. Zoek ze op naam bij een onbekend doosje.';
      setAssortimentMelding(tekst);
    } catch (err) {
      meldFout(excel ? 'het lezen van het Excel-bestand' : 'het lezen van het Pharmacom-rapport', err, { bewaard: false });
    } finally {
      setVoortgang(undefined);
    }
  }

  async function importeer() {
    if (!analyse || !sessie.current) return;
    setVoortgang({ klaar: 0, totaal: 0, fase: 'Producten controleren…' });
    try {
      const r = await sessie.current.importeer(koppeling, {
        vervangen,
        onVoortgang: (klaar, totaal) => setVoortgang({ klaar, totaal, fase: 'Opslaan…' }),
      });
      setResultaat(r);
      setAnalyse(undefined);
    } catch (err) {
      meldFout('het importeren van de producten', err, { bewaard: false });
    } finally {
      setVoortgang(undefined);
    }
  }

  const klaar = koppeling.gtin !== undefined && koppeling.naam !== undefined;

  return (
    <div class="page met-actiebalk">
      <Kop
        terug={{ href: '#/instellingen', tekst: 'Instellingen' }}
        titel="Productbestand"
        meta={
          <span class="getallen">
            {aantal.import} uit import · {aantal.handmatig} handmatig aangevuld
          </span>
        }
      />

      {analyse && (
        <Sectie
          titel={<span class="mono">{analyse.bestand}</span>}
          voet={
            <>
              {analyse.regels} regels · scheidingsteken {analyse.scheiding === '\t' ? 'tab' : `“${analyse.scheiding}”`}
              {!analyse.heeftKop && ' · geen kopregel gevonden'}
            </>
          }
        >
          {VELDEN.map(({ veld, label, verplicht }) => (
            <Rij key={veld} label={`${label}${verplicht ? ' *' : ''}`} for={`k-${veld}`} stapel>
              <select
                id={`k-${veld}`}
                value={koppeling[veld] ?? ''}
                onChange={(e) => {
                  const v = e.currentTarget.value;
                  setKoppeling({ ...koppeling, [veld]: v === '' ? undefined : Number(v) } as Record<Veld, number>);
                }}
              >
                <option value="">niet gebruiken</option>
                {analyse.kop.map((k, i) => (
                  <option key={i} value={i}>
                    {k} {analyse.eerste[0]?.[i] ? `(bijv. ${analyse.eerste[0][i].slice(0, 24)})` : ''}
                  </option>
                ))}
              </select>
            </Rij>
          ))}
          <Rij label="Bestaande lijst vervangen">
            <Schakelaar label="Bestaande lijst vervangen" aan={vervangen} onWissel={setVervangen} />
          </Rij>
        </Sectie>
      )}
      {analyse && !klaar && <Melding soort="fout">Koppel minstens GTIN en productnaam.</Melding>}

      {voortgang && (
        <Melding soort="info" role="status">
          {voortgang.fase}
          {voortgang.totaal > 0 && (
            <>
              {' '}
              <span class="mono">
                {voortgang.klaar} / {voortgang.totaal}
              </span>
            </>
          )}
          <progress
            class="import-voortgang"
            max={voortgang.totaal || undefined}
            value={voortgang.totaal ? voortgang.klaar : undefined}
            aria-label="Voortgang van de import"
          />
        </Melding>
      )}

      {resultaat && <ImportRapportWeergave rapport={resultaat} />}

      {conflicten.length > 0 && (
        <Sectie
          titel={
            <>
              Taxe wijkt af van je aanvulling <span class="sectie-n">{conflicten.length}</span>
            </>
          }
          voet="Je hebt deze producten zelf aangevuld, maar de import heeft nu andere gegevens. Kies per product welke gegevens gelden."
        >
          {conflicten.slice(0, 50).map((c) => (
            <div key={c.gtin} class="rij rij-stapel conflict">
              <span class="rij-label mono">GTIN {c.gtin}</span>
              <ul class="hint conflict-velden">
                {c.velden.map((v) => (
                  <li key={v.veld}>
                    {VELDNAAM[v.veld]}: jij <strong>{String(v.handmatig)}</strong> · import <strong>{String(v.import)}</strong>
                  </li>
                ))}
              </ul>
              <div class="knoppen knoppen-tekst">
                <button class="knop-tekst" onClick={() => losConflictOp(c.gtin, 'import')}>
                  Import gebruiken
                </button>
                <button class="knop-tekst" onClick={() => losConflictOp(c.gtin, 'handmatig')}>
                  Mijn gegevens houden
                </button>
              </div>
            </div>
          ))}
        </Sectie>
      )}

      {onbekend.length > 0 && (
        <Sectie
          titel={
            <>
              Onbekend in deze telling <span class="sectie-n">{onbekend.length}</span>
            </>
          }
          voet="Vul naam, ZI-nummer en verpakkingsgrootte aan; dat wordt onthouden."
        >
          {onbekend.map((p) => (
            <Rij key={p.gtin} label={<span class="mono">GTIN {p.gtin}</span>} sub="Aanvullen" onKlik={() => setEdit(p)} />
          ))}
        </Sectie>
      )}

      <GtinKoppelen />

      <Sectie titel="Zoeken">
        <div class="rij rij-vol">
          <label class="zoekveld zoekveld-plat">
            <I als={Search} maat={18} />
            <input
              type="search"
              placeholder="Naam, ZI, RVG of GTIN"
              aria-label="Zoeken op naam, ZI, RVG of GTIN"
              value={zoek}
              onInput={(e) => setZoek(e.currentTarget.value)}
            />
          </label>
        </div>
        {gevonden.map((p) => (
          <Rij
            key={p.gtin}
            label={p.naam}
            onKlik={() => setEdit(p)}
            sub={
              <span class="mono">
                ZI {p.zi ?? '—'} · RVG {p.rvg ?? '—'} · {p.gtin}
                {p.uitHandel &&
                  ` · ${isUitHandel(p) ? 'uit de handel sinds' : 'uit de handel per'} ${p.uitHandel.split('-').reverse().join('-')}`}
              </span>
            }
          >
            <span class="mono">{p.verpakking ? `${p.verpakking} ${p.eenheid && p.eenheid !== 'stuks' ? p.eenheid : 'st'}` : '—'}</span>
          </Rij>
        ))}
        {zoek.trim().length >= 2 && gevonden.length === 0 && (
          <div class="rij">
            <span class="rij-sub">Geen producten gevonden.</span>
          </div>
        )}
      </Sectie>

      <Sectie
        titel="Assortiment"
        voet="Een rapport “Apotheek assortiment” of “Overzicht taxebestand” uit Pharmacom (tekstbestand), het “Lokaal assortiment” uit Brokis van Brocacef (Excel), of een Excel-lijst met de kolommen GTIN, ZI-nummer en naam. Met de rapporten koppel je een onbekend doosje op naam aan het juiste ZI-nummer; met de lijst met GTIN herkent de app een gescand doosje direct. Heeft de beheerder het assortiment gedeeld, dan haalt de app het met het toegangstoken vanzelf op."
      >
        {assortimentMelding && (
          <Melding soort="info" role="status">
            {assortimentMelding}
          </Melding>
        )}
        <Rij
          label={
            assortiment
              ? `${assortiment.aantal} artikelen uit Pharmacom`
              : brocacef
                ? 'Nog geen Pharmacom-rapport ingelezen'
                : 'Nog geen rapport ingelezen'
          }
          sub={
            assortiment ? (
              <span class="mono">
                {assortiment.bestand} · rapport {assortiment.rapportDatum ?? new Date(assortiment.datum).toLocaleDateString('nl-NL')}
              </span>
            ) : undefined
          }
        >
          <label class={`knop-tekst bestand-knop ${voortgang ? 'uit' : ''}`}>
            {assortiment ? 'Vervangen' : 'Rapport kiezen'}
            <input
              type="file"
              accept=".txt,.lst,.prn,text/plain,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              aria-label="Assortiment kiezen (Pharmacom-rapport, Brocacef-Excel of lijst met GTIN)"
              onChange={kiesRapportBestand}
              disabled={!!voortgang}
              hidden
            />
          </label>
        </Rij>
        {metGtin > 0 && (
          <Rij
            label={`${metGtin} artikelen met GTIN`}
            sub={
              gtinlijst ? (
                <span class="mono">
                  {gtinlijst.bestand} · {new Date(gtinlijst.datum).toLocaleDateString('nl-NL')}
                </span>
              ) : (
                'Uit het gedeelde assortiment'
              )
            }
          />
        )}
        {brocacef && (
          <Rij
            label={`${brocacef.aantal} artikelen uit Brocacef`}
            sub={
              <span class="mono">
                {brocacef.bestand} · {brocacef.rapportDatum ?? new Date(brocacef.datum).toLocaleDateString('nl-NL')}
                {brocacef.alBekend ? ` · ${brocacef.alBekend} al in Pharmacom` : ''}
              </span>
            }
          />
        )}
        <Rij
          label="Assortiment ophalen"
          sub={
            team
              ? `Laatst opgehaald of gedeeld op ${new Date(team.opgehaald).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' })}`
              : 'Het gedeelde assortiment, met het wachtwoord van de beheerder'
          }
        >
          <button type="button" class="knop-tekst" disabled={!!voortgang} onClick={() => setWachtwoordVoor('ophalen')}>
            Ophalen
          </button>
        </Rij>
        {teDelen.length > 0 && (
          <Rij label="Delen met het team" sub={teDelen.join(' · ')}>
            <button type="button" class="knop-tekst" disabled={!!voortgang} onClick={() => setWachtwoordVoor('delen')}>
              Delen
            </button>
          </Rij>
        )}
        {wachtwoordVoor && (
          <form class="rij rij-vol wachtwoord-formulier" onSubmit={(e) => void metWachtwoord(e)}>
            <label for="assortiment-wachtwoord">
              {wachtwoordVoor === 'ophalen' ? 'Wachtwoord om het assortiment op te halen' : 'Wachtwoord om het assortiment te delen'}
            </label>
            <input
              id="assortiment-wachtwoord"
              class="mono"
              type="password"
              autocomplete="off"
              autoFocus
              value={wachtwoord}
              onInput={(e) => setWachtwoord(e.currentTarget.value)}
            />
            <div class="knoppen knoppen-tekst">
              <button type="submit" class="knop-tekst" disabled={!wachtwoord.trim()}>
                {wachtwoordVoor === 'ophalen' ? 'Ophalen' : 'Delen'}
              </button>
              <button type="button" class="knop-tekst" onClick={sluitWachtwoord}>
                Annuleren
              </button>
            </div>
          </form>
        )}
        {(assortiment || brocacef) && (
          <div class="knoppen knoppen-tekst">
            <TweeTikKnop class="knop-tekst gevaar" label="Assortiment wissen" bevestig="Wissen" onBevestig={wisAssortiment} />
          </div>
        )}
      </Sectie>

      {aantal.import + aantal.handmatig > 0 && (
        <Sectie
          titel="Exporteren"
          voet="Alle producten met je eigen aanvullingen. Je kunt het bestand hier op een ander toestel weer importeren."
        >
          <Rij label="Productlijst als CSV" sub="Downloaden" onKlik={() => void exporteerProducten()} />
        </Sectie>
      )}

      {aantal.import > 0 && (
        <div class="knoppen knoppen-tekst">
          <TweeTikKnop
            class="knop-tekst gevaar"
            label="Productlijst wissen"
            bevestig="Wissen (handmatige gegevens blijven)"
            onBevestig={wisProducten}
          />
        </div>
      )}

      <div class="actiebalk">
        {analyse ? (
          <button class="knop" disabled={!klaar || !!voortgang} onClick={importeer}>
            {voortgang ? 'Bezig…' : 'Producten importeren'}
          </button>
        ) : (
          <label class={`knop bestand-knop ${voortgang ? 'uit' : ''}`}>
            CSV kiezen
            <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={kiesBestand} disabled={!!voortgang} hidden />
          </label>
        )}
      </div>
      <p class="hint pagina-hint">
        Kolommen: GTIN, productnaam, ZI-nummer, RVG/EU-nummer, HPK, PRK, verpakkingsgrootte, eenheid, datum uit de handel. Alleen GTIN en
        naam zijn verplicht.
      </p>
      {edit && <ProductFormulier product={edit} onKlaar={() => setEdit(undefined)} />}
    </div>
  );
}
