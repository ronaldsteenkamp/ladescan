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
import { I, Kop, Rij, Schakelaar, Sectie } from './ds';
import { Installeer } from './Installeer';
import { cameraLijst } from '../scan/camera';
import { APP_VERSIE, BUILD_DATUM } from '../lib/versie';
import { setInstellingen, useInstellingen, type TermijnEenheid } from '../lib/settings';
import { KastInstellingen } from './kast/KastInstellingen';

/** Vaste stappen voor de THT-termijn; opgeslagen als waarde + eenheid zoals altijd. */
const STAPPEN: [number, TermijnEenheid][] = [
  [1, 'weken'],
  [2, 'weken'],
  ...Array.from({ length: 12 }, (_, i): [number, TermijnEenheid] => [i + 1, 'maanden']),
];
const DAGEN: Record<TermijnEenheid, number> = { dagen: 1, weken: 7, maanden: 30.4 };
const inDagen = (w: number, e: TermijnEenheid) => w * DAGEN[e];

/** AI-status in gewone taal; volgt online/offline. */
function useAiStaat(): AiStaat {
  useInstellingen(); // opnieuw tekenen als het token verandert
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
  /** bij het openen nog niet ingesteld: het token bovenaan houden zolang dit scherm open is */
  const [koppelBoven] = useState(ai === 'geen_instelling');
  const nu = inDagen(s.termijnWaarde, s.termijnEenheid);
  const lager = [...STAPPEN].reverse().find(([w, e]) => inDagen(w, e) < nu - 0.5);
  const hoger = STAPPEN.find(([w, e]) => inDagen(w, e) > nu + 0.5);
  const zet = (st?: [number, TermijnEenheid]) => st && setInstellingen({ termijnWaarde: st[0], termijnEenheid: st[1] });

  const koppeling = (
    <>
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
  );

  return (
    <div class="page instellingen">
      <Kop terug={{ href: '#/kast', tekst: 'Ladekast' }} titel="Instellingen" />

      <Installeer />

      <Sectie
        titel="Vervaldatum"
        voet="Doosjes die binnen deze termijn vervallen, krijgen een waarschuwing voor de vervaldatum. Alles wordt direct opnieuw berekend."
      >
        <div class="rij stepper-rij">
          <span class="rij-label">Waarschuwen binnen</span>
          <div class="stepper" role="group" aria-label="Termijn vervaldatum">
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
        <Rij label="Geluid bij scannen" sub="Kort tikje per doosje, drie tonen bij vervallen">
          <Schakelaar label="Geluid bij scannen" aan={s.geluid} onWissel={(v) => setInstellingen({ geluid: v })} />
        </Rij>
        <Rij label="Haptiek" sub="Trillen bij tikken, scannen en waarschuwingen · niet op iPhone">
          <Schakelaar label="Haptiek" aan={s.trillen} onWissel={(v) => setInstellingen({ trillen: v })} />
        </Rij>
      </Sectie>

      <KastInstellingen />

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
        <Rij label="Koppelen met de pc" sub="Tellingen live naar Ladescan voor pc" href="#/koppel" />
        <Rij label="Diagnose" sub="Versie, foutenlogboek, AI-wachtrij en testpagina’s" href="#/diagnose" />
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
                : 'Vul hieronder het toegangstoken in.'
          }
        >
          <span class={`ai-staat ai-${ai}`}>{ai === 'aan' ? 'Aan' : ai === 'offline' ? 'Offline' : 'Niet ingesteld'}</span>
        </Rij>
        {koppelBoven && koppeling}
        {wachtrij > 0 && (
          <Rij label="Wachtende vakfoto's" sub="Worden verstuurd zodra er verbinding is" onKlik={() => void verwerkWachtrij()}>
            <span class="mono">{wachtrij}</span>
          </Rij>
        )}
        <Rij label="Vakfoto's bewaren" sub="Alleen op dit toestel">
          <Schakelaar label="Vakfoto's bewaren" aan={s.fotosBewaren} onWissel={(v) => setInstellingen({ fotosBewaren: v })} />
        </Rij>
      </Sectie>

      <details class="geavanceerd">
        <summary>
          Geavanceerd <I als={ChevronDown} maat={18} class="geavanceerd-pijl" />
        </summary>
        <Sectie titel="Camera">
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
        </Sectie>
        {!koppelBoven && <Sectie titel="AI-koppeling">{koppeling}</Sectie>}
      </details>

      <footer class="colofon">
        <span class="woordmerk">Ladescan</span>
        <span class="mono">Alle tellingen staan alleen op dit toestel.</span>
        <span class="mono">
          Versie {APP_VERSIE}
          {BUILD_DATUM && ` · build ${new Date(BUILD_DATUM).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' })}`}
        </span>
        <a class="mono" href="#/diagnose">
          Zoeken naar updates
        </a>
      </footer>
    </div>
  );
}
