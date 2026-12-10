import { useState } from 'preact/hooks';
import { testVerbinding } from '../lib/ai';
import { termijnTekst } from '../lib/expiry';
import { verwerkWachtrij, wachtrijLengte } from '../lib/vakfoto';
import { useQuery } from './common';
import { Installeer } from './Installeer';
import { KOLOMMEN } from '../lib/overzicht';
import { setInstellingen, useInstellingen, type TermijnEenheid } from '../lib/settings';

export function InstellingenScherm() {
  const s = useInstellingen();
  const [test, setTest] = useState<string>();
  const wachtrij = useQuery(wachtrijLengte, [], 0);
  return (
    <div class="page formulier">
      <h1>Instellingen</h1>
      <Installeer />

      <h2>Vervaldatum</h2>
      <label>Waarschuwen als een doosje verloopt binnen
        <div class="rij">
          <input type="number" min={0} inputMode="numeric" value={s.termijnWaarde}
            onInput={(e) => { const n = Number(e.currentTarget.value); if (n >= 0) setInstellingen({ termijnWaarde: n }); }} />
          <select value={s.termijnEenheid} onChange={(e) => setInstellingen({ termijnEenheid: e.currentTarget.value as TermijnEenheid })}>
            <option value="dagen">dagen</option>
            <option value="weken">weken</option>
            <option value="maanden">maanden</option>
          </select>
        </div>
      </label>
      <p class="muted klein">Nu: {termijnTekst(s.termijnWaarde, s.termijnEenheid)}. Alles wordt direct opnieuw berekend.</p>

      <h2>Scannen</h2>
      <label>Scanner
        <select value={s.scanner} onChange={(e) => setInstellingen({ scanner: e.currentTarget.value as typeof s.scanner })}>
          <option value="auto">Automatisch (systeemscanner als die DataMatrix kan, anders zxing)</option>
          <option value="zxing">Altijd zxing</option>
          <option value="native">Systeemscanner (BarcodeDetector)</option>
        </select>
      </label>
      <label class="vink"><input type="checkbox" checked={s.geluid} onChange={(e) => setInstellingen({ geluid: e.currentTarget.checked })} /> Piep bij scannen</label>
      <label class="vink"><input type="checkbox" checked={s.trillen} onChange={(e) => setInstellingen({ trillen: e.currentTarget.checked })} /> Trillen (niet op iPhone)</label>
      <label>Wachttijd na “+1?” voor dezelfde EAN (seconden)
        <input type="number" min={0} step={0.5} value={s.eanCooldownMs / 1000}
          onInput={(e) => setInstellingen({ eanCooldownMs: Math.max(0, Number(e.currentTarget.value) * 1000) })} />
      </label>

      <h2>Export</h2>
      <label>Scheidingsteken
        <select value={s.exportScheiding} onChange={(e) => setInstellingen({ exportScheiding: e.currentTarget.value as ';' | ',' | '	' })}>
          <option value=";">puntkomma ; (Nederlandse Excel)</option>
          <option value=",">komma ,</option>
          <option value={'	'}>tab</option>
        </select>
      </label>
      <fieldset class="kolommen">
        <legend>Kolommen in het overzicht</legend>
        {KOLOMMEN.map((k) => (
          <label key={k.id} class="vink">
            <input type="checkbox" checked={s.exportKolommen.includes(k.id)}
              onChange={(e) => setInstellingen({ exportKolommen: e.currentTarget.checked ? KOLOMMEN.map((x) => x.id).filter((id) => id === k.id || s.exportKolommen.includes(id)) : s.exportKolommen.filter((id) => id !== k.id) })} />
            {k.titel}{k.id === 'pharmacom' || k.id === 'verschil' ? ' (fase 2)' : ''}
          </label>
        ))}
      </fieldset>

      <h2>Beeldherkenning (AI)</h2>
      <p class="muted klein">Herkent aangebroken doosjes (elastiekje) en doosjes zonder leesbare code. Zonder Worker blijft scannen en tellen gewoon werken. Zie de README voor het opzetten van de Worker.</p>
      <label>Worker-adres
        <input type="url" placeholder="https://ladescan.<naam>.workers.dev" value={s.workerUrl} onInput={(e) => setInstellingen({ workerUrl: e.currentTarget.value.trim() })} />
      </label>
      <label>Toegangstoken
        <input type="password" autocomplete="off" value={s.token} onInput={(e) => setInstellingen({ token: e.currentTarget.value.trim() })} />
      </label>
      <div class="knoppen-rij">
        <button class="knop-klein" onClick={async () => { setTest('Bezig…'); setTest(await testVerbinding()); }}>Verbinding testen</button>
        <a class="knop-klein" href="#/test-vak" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Testpagina vakfoto</a>
        <a class="knop-klein" href="#/test-strips" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Testpagina strips</a>
      </div>
      {test && <p class="klein">{test}</p>}
      {wachtrij > 0 && (
        <p class="klein">{wachtrij} vakfoto's wachten op analyse. <button class="knop-klein" onClick={() => void verwerkWachtrij()}>Nu versturen</button></p>
      )}
      <label>Zekerheidsdrempel ({Math.round(s.drempel * 100)}%)
        <input type="range" min={0.3} max={0.95} step={0.05} value={s.drempel} onInput={(e) => setInstellingen({ drempel: Number(e.currentTarget.value) })} />
      </label>
      <label class="vink"><input type="checkbox" checked={s.omdraaien} onChange={(e) => setInstellingen({ omdraaien: e.currentTarget.checked })} /> Om omdraaien vragen bij doosjes zonder leesbare code</label>
      <label class="vink"><input type="checkbox" checked={s.fotosBewaren} onChange={(e) => setInstellingen({ fotosBewaren: e.currentTarget.checked })} /> Vakfoto's lokaal bewaren</label>
      <label class="vink"><input type="checkbox" checked={s.trainingsdata} onChange={(e) => setInstellingen({ trainingsdata: e.currentTarget.checked })} /> Gecorrigeerde foto's bewaren als trainingsdata (fase 2)</label>
      <p>API-verzoeken: <strong>{s.apiVerzoeken}</strong> <button class="knop-klein" onClick={() => setInstellingen({ apiVerzoeken: 0 })}>Op nul</button></p>

      <p class="muted klein">Ladescan · alle tellingen staan alleen op dit toestel.</p>
    </div>
  );
}
