import { useEffect, useState } from 'preact/hooks';
import { ChevronDown, Minus, Plus } from 'lucide-preact';
import { aiStaat, testVerbinding, type AiStaat } from '../lib/ai';
import { termijnTekst } from '../lib/expiry';
import { aantalProducten, laatsteImport } from '../lib/products';
import { backupNodig } from '../lib/backup';
import { importLeeftijdDagen, importVerouderd, TAXE_MAX_DAGEN } from '../lib/productimport';
import { PROFIELNAMEN } from '../import/client';
import { verwerkWachtrij, wachtrijLengte } from '../lib/aiwachtrij';
import { useQuery } from './common';
import { I, Rij, Schakelaar, Sectie, Segment } from './ds';
import { Installeer } from './Installeer';
import { cameraLijst } from '../scan/camera';
import { KOLOMMEN } from '../lib/overzicht';
import { APP_VERSIE, BUILD_DATUM } from '../lib/versie';
import { setInstellingen, useInstellingen, type TermijnEenheid } from '../lib/settings';

/** Vaste stappen voor de THT-termijn; opgeslagen als waarde + eenheid zoals altijd. */
const STAPPEN: [number, TermijnEenheid][] = [
  [1, 'weken'],
  [2, 'weken'],
  [1, 'maanden'],
  [2, 'maanden'],
  [3, 'maanden'],
  [4, 'maanden'],
  [6, 'maanden'],
  [9, 'maanden'],
  [12, 'maanden'],
];
const DAGEN: Record<TermijnEenheid, number> = { dagen: 1, weken: 7, maanden: 30.4 };
const inDagen = (w: number, e: TermijnEenheid) => w * DAGEN[e];

/** AI-status in gewone taal; volgt online/offline. */
function useAiStaat(): AiStaat {
  useInstellingen(); // opnieuw tekenen als Worker-adres of token verandert
  const [, setTik] = useState(0);
  useEffect(() => {
    const f = () => setTik((n) => n + 1);
    window.addEventListener('online', f);
    window.addEventListener('offline', f);
    return () => {
      window.removeEventListener('online', f);
      window.removeEventListener('offline', f);
    };
  }, []);
  return aiStaat();
}

export function InstellingenScherm() {
  const s = useInstellingen();
  const cameras = useQuery(cameraLijst, [], [] as { id: string; naam: string }[]);
  const [test, setTest] = useState<string>();
  const wachtrij = useQuery(wachtrijLengte, [], 0);
  const aantal = useQuery(aantalProducten, [], { import: 0, handmatig: 0 });
  const imp = useQuery(laatsteImport, [], undefined);
  const backup = useQuery(backupNodig, [], { nodig: false });
  const ai = useAiStaat();
  /** bij het openen nog niet ingesteld: de koppelvelden bovenaan houden zolang dit scherm open is */
  const [koppelBoven] = useState(ai === 'geen_instelling');
  const nu = inDagen(s.termijnWaarde, s.termijnEenheid);
  const lager = [...STAPPEN].reverse().find(([w, e]) => inDagen(w, e) < nu - 0.5);
  const hoger = STAPPEN.find(([w, e]) => inDagen(w, e) > nu + 0.5);
  const zet = (st?: [number, TermijnEenheid]) => st && setInstellingen({ termijnWaarde: st[0], termijnEenheid: st[1] });

  return (
    <div class="page instellingen">
      <header class="kop">
        <div class="kop-rij">
          <h1>Instellingen</h1>
        </div>
      </header>

      <Installeer />

      <Sectie
        titel="Vervaldatum"
        voet="Doosjes die binnen deze termijn verlopen krijgen een THT-waarschuwing. Alles wordt direct opnieuw berekend."
      >
        <div class="rij stepper-rij">
          <span class="rij-label">Waarschuwen binnen</span>
          <div class="stepper" role="group" aria-label="THT-termijn">
            <button type="button" class="stepper-knop" onClick={() => zet(lager)} disabled={!lager} aria-label="Kortere termijn">
              <I als={Minus} />
            </button>
            <output class="stepper-waarde" aria-live="polite">
              {termijnTekst(s.termijnWaarde, s.termijnEenheid)}
            </output>
            <button type="button" class="stepper-knop" onClick={() => zet(hoger)} disabled={!hoger} aria-label="Langere termijn">
              <I als={Plus} />
            </button>
          </div>
        </div>
      </Sectie>

      <Sectie titel="Scannen">
        <Rij label="Geluid bij scannen" sub="Kort tikje per doosje, drie tonen bij verlopen">
          <Schakelaar label="Geluid bij scannen" aan={s.geluid} onWissel={(v) => setInstellingen({ geluid: v })} />
        </Rij>
        <Rij label="Trillen" sub="Niet op iPhone">
          <Schakelaar label="Trillen" aan={s.trillen} onWissel={(v) => setInstellingen({ trillen: v })} />
        </Rij>
      </Sectie>

      <Sectie
        titel="Productbestand"
        voet={
          importVerouderd(imp) ? (
            <span class="tekst-binnenkort">
              De productgegevens zijn {importLeeftijdDagen(imp!)} dagen oud (meer dan {TAXE_MAX_DAGEN}). Importeer een nieuwe taxe.
            </span>
          ) : undefined
        }
      >
        <Rij
          label="Producten"
          sub={
            <span class="getallen">
              {aantal.import} uit import · {aantal.handmatig} handmatig
            </span>
          }
          href="#/producten"
        />
        <Rij
          label="Laatste import"
          sub={
            imp ? (
              <>
                {new Date(imp.datum).toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric' })} ·{' '}
                {PROFIELNAMEN[imp.profiel] ?? imp.profiel} · <span class="mono">{imp.bestand}</span>
                {imp.volledig ? '' : ' · niet afgemaakt'}
              </>
            ) : (
              'Nog geen import met rapport'
            )
          }
        />
      </Sectie>

      <Sectie titel="Gegevens">
        <Rij label="Diagnose" sub="Versie, foutenlogboek en AI-wachtrij" href="#/diagnose" />
        <Rij
          label="Opslag, back-up en opruimen"
          sub={backup.nodig ? <span class="tekst-binnenkort">Maak een back-up: “{backup.telling}” is afgerond</span> : undefined}
          href="#/gegevens"
        />
      </Sectie>

      <Sectie
        titel="AI-hulp"
        voet="Herkent aangebroken doosjes (elastiekje) en doosjes zonder leesbare code. Zonder AI-hulp werkt scannen en tellen gewoon."
      >
        <Rij
          label="Status"
          sub={
            ai === 'aan'
              ? 'Vakfoto’s worden geanalyseerd.'
              : ai === 'offline'
                ? 'Geen internet. Vakfoto’s wachten en gaan vanzelf mee zodra er verbinding is.'
                : 'Vul hieronder het Worker-adres en het toegangstoken in.'
          }
        >
          <span class={`ai-staat ai-${ai}`}>{ai === 'aan' ? 'Aan' : ai === 'offline' ? 'Offline' : 'Niet ingesteld'}</span>
        </Rij>
        {koppelBoven && (
          <>
            <Rij label="Worker-adres" for="worker" stapel>
              <input
                id="worker"
                class="mono"
                type="url"
                placeholder="https://ladescan.<naam>.workers.dev"
                value={s.workerUrl}
                onInput={(e) => setInstellingen({ workerUrl: e.currentTarget.value.trim() })}
              />
            </Rij>
            <Rij label="Toegangstoken" for="token" stapel>
              <input
                id="token"
                class="mono"
                type="password"
                autocomplete="off"
                value={s.token}
                onInput={(e) => setInstellingen({ token: e.currentTarget.value.trim() })}
              />
            </Rij>
            <Rij
              label="Verbinding testen"
              sub={test}
              onKlik={async () => {
                setTest('Bezig…');
                setTest(await testVerbinding());
              }}
            />
          </>
        )}
        {wachtrij > 0 && (
          <Rij label="Wachtende vakfoto's" sub="Worden verstuurd zodra er verbinding is" onKlik={() => void verwerkWachtrij()}>
            <span class="mono">{wachtrij}</span>
          </Rij>
        )}
        <Rij label="Om omdraaien vragen" sub="Bij doosjes zonder leesbare code">
          <Schakelaar label="Om omdraaien vragen" aan={s.omdraaien} onWissel={(v) => setInstellingen({ omdraaien: v })} />
        </Rij>
        <Rij label="Vakfoto's bewaren" sub="Alleen op dit toestel">
          <Schakelaar label="Vakfoto's bewaren" aan={s.fotosBewaren} onWissel={(v) => setInstellingen({ fotosBewaren: v })} />
        </Rij>
        <Rij label="Correcties bewaren als trainingsdata" sub="Fase 2">
          <Schakelaar
            label="Correcties bewaren als trainingsdata"
            aan={s.trainingsdata}
            onWissel={(v) => setInstellingen({ trainingsdata: v })}
          />
        </Rij>
      </Sectie>

      <details class="geavanceerd">
        <summary>
          Geavanceerd <I als={ChevronDown} maat={18} class="geavanceerd-pijl" />
        </summary>
        <p class="hint">Scanner, camera, export, AI-koppeling en testpagina’s. Meestal hoef je hier niets te veranderen.</p>
        <Sectie titel="Eigen THT-termijn" voet="Voor een termijn die niet in de stappen staat.">
          <Rij label="Waarschuwen binnen" for="termijn">
            <input
              id="termijn"
              class="getal-veld mono"
              type="number"
              min={0}
              inputMode="numeric"
              value={s.termijnWaarde}
              onInput={(e) => {
                const n = Number(e.currentTarget.value);
                if (n >= 0) setInstellingen({ termijnWaarde: n });
              }}
            />
          </Rij>
          <div class="rij rij-vol">
            <Segment
              label="Eenheid"
              class="segment-breed"
              waarde={s.termijnEenheid}
              onKies={(w: TermijnEenheid) => setInstellingen({ termijnEenheid: w })}
              opties={[
                ['dagen', 'Dagen'],
                ['weken', 'Weken'],
                ['maanden', 'Maanden'],
              ]}
            />
          </div>
        </Sectie>

        <Sectie titel="Scanner en camera">
          <Rij label="Scanner" sub="Automatisch: systeemscanner als die DataMatrix leest, anders zxing" for="scanner">
            <select
              id="scanner"
              class="select-kort"
              value={s.scanner}
              onChange={(e) => setInstellingen({ scanner: e.currentTarget.value as typeof s.scanner })}
            >
              <option value="auto">Automatisch</option>
              <option value="zxing">Altijd zxing</option>
              <option value="native">Systeemscanner</option>
            </select>
          </Rij>
          <Rij label="Camera" sub="Automatisch = achtercamera, volledig uitgezoomd. Kies hier eventueel de groothoekcamera." for="camera">
            <select id="camera" class="select-kort" value={s.camera} onChange={(e) => setInstellingen({ camera: e.currentTarget.value })}>
              <option value="">Automatisch</option>
              {cameras.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.naam}
                </option>
              ))}
            </select>
          </Rij>
          <Rij label="Wachttijd na “+1?”" sub="Seconden voordat dezelfde EAN opnieuw vraagt" for="ean-wacht">
            <input
              id="ean-wacht"
              class="getal-veld mono"
              type="number"
              min={0}
              step={0.5}
              value={s.eanCooldownMs / 1000}
              onInput={(e) => setInstellingen({ eanCooldownMs: Math.max(0, Number(e.currentTarget.value) * 1000) })}
            />
          </Rij>
        </Sectie>
        <Sectie titel="Export">
          <Rij label="Scheidingsteken" for="scheiding">
            <select
              id="scheiding"
              class="select-kort"
              value={s.exportScheiding}
              onChange={(e) => setInstellingen({ exportScheiding: e.currentTarget.value as ';' | ',' | '	' })}
            >
              <option value=";">puntkomma ;</option>
              <option value=",">komma ,</option>
              <option value={'	'}>tab</option>
            </select>
          </Rij>
        </Sectie>
        <Sectie titel="Kolommen in het overzicht" voet="Puntkomma past bij Nederlandse Excel.">
          {KOLOMMEN.map((k) => (
            <Rij
              key={k.id}
              label={k.titel}
              sub={
                ['pharmacom', 'pharmacom_los', 'op_recept', 'verschil'].includes(k.id)
                  ? 'Alleen met een ingelezen inventarisatie'
                  : undefined
              }
            >
              <Schakelaar
                label={k.titel}
                aan={s.exportKolommen.includes(k.id)}
                onWissel={(aan) =>
                  setInstellingen({
                    exportKolommen: aan
                      ? KOLOMMEN.map((x) => x.id).filter((id) => id === k.id || s.exportKolommen.includes(id))
                      : s.exportKolommen.filter((id) => id !== k.id),
                  })
                }
              />
            </Rij>
          ))}
        </Sectie>

        <Sectie titel="AI-koppeling">
          {!koppelBoven && (
            <>
              <Rij label="Worker-adres" for="worker" stapel>
                <input
                  id="worker"
                  class="mono"
                  type="url"
                  placeholder="https://ladescan.<naam>.workers.dev"
                  value={s.workerUrl}
                  onInput={(e) => setInstellingen({ workerUrl: e.currentTarget.value.trim() })}
                />
              </Rij>
              <Rij label="Toegangstoken" for="token" stapel>
                <input
                  id="token"
                  class="mono"
                  type="password"
                  autocomplete="off"
                  value={s.token}
                  onInput={(e) => setInstellingen({ token: e.currentTarget.value.trim() })}
                />
              </Rij>
              <Rij
                label="Verbinding testen"
                sub={test}
                onKlik={async () => {
                  setTest('Bezig…');
                  setTest(await testVerbinding());
                }}
              />
            </>
          )}
          <Rij
            label="Beheertoken"
            sub="Alleen voor de beheerder. Ingevuld? Dan deelt de app elk ingelezen assortiment (Pharmacom of Brocacef) met het team."
            for="beheertoken"
            stapel
          >
            <input
              id="beheertoken"
              class="mono"
              type="password"
              autocomplete="off"
              value={s.beheerToken}
              onInput={(e) => setInstellingen({ beheerToken: e.currentTarget.value.trim() })}
            />
          </Rij>
          <Rij label="Zekerheidsdrempel" sub="Daaronder komt een doosje bij Waarschuwingen" for="drempel" stapel>
            <span class="bereik">
              <input
                id="drempel"
                type="range"
                min={0.3}
                max={0.95}
                step={0.05}
                value={s.drempel}
                onInput={(e) => setInstellingen({ drempel: Number(e.currentTarget.value) })}
              />
              <span class="mono">{Math.round(s.drempel * 100)}%</span>
            </span>
          </Rij>
          <Rij label="Verzoeken verstuurd" sub="Tik om op nul te zetten" onKlik={() => setInstellingen({ apiVerzoeken: 0 })}>
            <span class="mono">{s.apiVerzoeken}</span>
          </Rij>
        </Sectie>
        <Sectie titel="Testen">
          <Rij label="Vakfoto" href="#/test-vak" />
          <Rij label="Strips" href="#/test-strips" />
          <Rij label="GS1-code ontleden" href="#/gs1" />
          <Rij label="Stijlgids" href="#/stijlgids" />
        </Sectie>
      </details>

      <footer class="colofon">
        <span class="woordmerk">Ladescan</span>
        <span class="mono">Alle tellingen staan alleen op dit toestel.</span>
        <span class="mono">
          Versie {APP_VERSIE}
          {BUILD_DATUM && ` · ${new Date(BUILD_DATUM).toLocaleDateString('nl-NL')}`}
        </span>
      </footer>
    </div>
  );
}
