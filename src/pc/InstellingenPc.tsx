/** Instellingen van Ladescan voor pc: grenzen, opiaten, bewaren, geen internet en alles wissen. */
import { useState } from 'preact/hooks';
import type { MetaWaarden } from '../lib/db';
import { importeerRapportBestand } from '../lib/assortiment';
import { meldFout } from '../lib/fouten';
import type { InventarisRegel } from '../lib/types';
import { Sheet } from '../ui/common';
import { Contact } from '../ui/Contact';
import { bevestig, Melding, Rij, Schakelaar, Sectie } from '../ui/ds';
import { naarHost } from './host';
import { leesPcInstellingen, zetPcInstellingen, type PcInstellingen } from './instellingen';
import { geenInternet, zetGeenInternet } from './internet';
import { leesNummers, verwijderOpiaat, voegOpiatenToe, wisDatabases, type OpiaatRecord } from './opslag';
import type { ProgrammaStand } from './programma';
import { ProgrammaVak } from './ProgrammaMelding';
import { Inlogcode } from './Inlogcode';
import { useRonde } from './runner/ronde';

interface Props {
  inst: PcInstellingen;
  meta: MetaWaarden['laatsteInventarisatie'] | undefined;
  lijst: OpiaatRecord[];
  inventaris: InventarisRegel[];
  ontkoppel: () => Promise<void>;
  programma: ProgrammaStand;
}

export function InstellingenPc(p: Props) {
  const [wissen, setWissen] = useState(false);
  const dicht = geenInternet();
  return (
    <details class="pc-instellingen">
      <summary>Instellingen</summary>
      <Sectie titel="Controleren">
        <Getal
          inst={p.inst}
          veld="rapportUren"
          label="Waarschuwen als het overzicht ouder is dan"
          eenheid="uur"
          stap={0.5}
          min={0.5}
          max={72}
        />
        <Getal inst={p.inst} veld="opdrachtUren" label="Een opdracht niet meer uitvoeren na" eenheid="uur" stap={0.5} min={0.5} max={24} />
        <Getal
          inst={p.inst}
          veld="grootVanaf"
          label="Extra bevestigen bij een verschil van meer dan"
          eenheid="verpakkingen"
          stap={1}
          min={0}
          max={1000}
        />
      </Sectie>
      <Opiaten {...p} />
      <Inlogcode />
      <Sectie
        titel="Gegevens op deze pc"
        voet="Alles staat in de map van Ladescan in je eigen Windows-account. Tellingen, het overzicht en opdrachten worden na de bewaartermijn gewist; het assortiment en je opiatenlijst blijven."
      >
        <Getal inst={p.inst} veld="bewaarDagen" label="Bewaren" eenheid="dagen" stap={1} min={1} max={365} />
        <Rij label="Geen internet" sub="Ladescan voor pc gebruikt dan geen internet. De telling zet je over met een telbestand.">
          <Schakelaar
            label="Geen internet"
            aan={dicht}
            onWissel={(aan) => {
              // eerst netjes ontkoppelen, zodat het doorgeefpunt meteen gewist wordt
              void p.ontkoppel().finally(() => zetGeenInternet(aan));
            }}
          />
        </Rij>
        <label class="knop-tekst bestand-knop">
          Assortiment uit een bestand inlezen
          <input type="file" hidden aria-label="Assortimentbestand kiezen" onChange={(e) => void leesAssortiment(e.currentTarget)} />
        </label>
        <Rij label="Alles wissen" sub="Overzicht, assortiment, tellingen, opdrachten en instellingen" onKlik={() => setWissen(true)} />
      </Sectie>
      <ProgrammaVak p={p.programma} />
      <Contact />
      {wissen && <AllesWissen ontkoppel={p.ontkoppel} onSluit={() => setWissen(false)} />}
    </details>
  );
}

/** Voor wie geen gedeelde lijst heeft of zonder internet werkt. */
async function leesAssortiment(veld: HTMLInputElement) {
  const f = veld.files?.[0];
  veld.value = '';
  if (!f) return;
  try {
    await importeerRapportBestand(f);
    bevestig('Assortiment ingelezen');
  } catch (e) {
    meldFout('het lezen van het assortiment', e, { bewaard: false });
  }
}

function Getal(p: {
  inst: PcInstellingen;
  veld: 'rapportUren' | 'opdrachtUren' | 'grootVanaf' | 'bewaarDagen';
  label: string;
  eenheid: string;
  stap: number;
  min: number;
  max: number;
}) {
  const id = `pc-${p.veld}`;
  return (
    <Rij label={p.label} for={id}>
      <span class="pc-getal">
        <input
          id={id}
          type="number"
          value={p.inst[p.veld]}
          step={p.stap}
          min={p.min}
          max={p.max}
          onChange={(e) => {
            const veld = e.currentTarget;
            const n = veld.valueAsNumber;
            if (n >= p.min && n <= p.max) zetPcInstellingen({ [p.veld]: n });
            else veld.value = String(leesPcInstellingen()[p.veld]);
          }}
        />
        {p.eenheid}
      </span>
    </Rij>
  );
}

function Opiaten({ inst, meta, lijst, inventaris }: Props) {
  const [tekst, setTekst] = useState('');
  const [fout, setFout] = useState<string>();
  const naam = (n: string) => inventaris.find((r) => r.intnr === n)?.naam;
  // ook een eerder aangewezen lokatie die in dit overzicht ontbreekt, anders is die niet meer uit te zetten
  const codes = [...new Set([...(meta?.lokaties.map((l) => l.code) ?? []), ...inst.opiaatLokaties])].sort();
  async function voegToe(e: Event) {
    e.preventDefault();
    const { goed, fout: mis } = leesNummers(tekst);
    setFout(mis.length ? `Geen intern nummer van 5 tekens: ${mis.slice(0, 10).join(', ')}` : undefined);
    try {
      await voegOpiatenToe(goed);
      setTekst(mis.join('\n'));
    } catch (x) {
      meldFout('het bewaren van de opiatenlijst', x, { bewaard: false });
    }
  }
  return (
    <Sectie
      titel="Opiaten"
      voet="Ladescan raadt niet op naam. OW, de opiumkast, staat vanzelf aan. Wijs andere lokaties aan waar opiaten op staan, of vul de interne nummers in. Zonder een van beide kun je geen opdracht maken."
    >
      <fieldset class="pc-lokaties">
        <legend>Lokaties met opiaten</legend>
        {!codes.length && <span class="hint">Lees eerst een overzicht in.</span>}
        {codes.map((c) => {
          const l = meta?.lokaties.find((x) => x.code === c);
          return (
            <label key={c}>
              <input
                type="checkbox"
                checked={inst.opiaatLokaties.includes(c)}
                onChange={(e) =>
                  zetPcInstellingen({
                    opiaatLokaties: e.currentTarget.checked ? [...inst.opiaatLokaties, c] : inst.opiaatLokaties.filter((x) => x !== c),
                  })
                }
              />
              {c} {l ? l.naam !== c && l.naam : '(niet in dit overzicht)'}
            </label>
          );
        })}
      </fieldset>
      <form class="pc-ophalen" onSubmit={(e) => void voegToe(e)}>
        <label for="pc-opiaten">Interne nummers van opiaten toevoegen</label>
        <textarea id="pc-opiaten" rows={3} value={tekst} onInput={(e) => setTekst(e.currentTarget.value)} />
        <div class="knoppen">
          <button class="knop-tweede" disabled={!tekst.trim()}>
            Toevoegen
          </button>
        </div>
        {fout && (
          <Melding soort="fout" role="alert">
            {fout}
          </Melding>
        )}
      </form>
      {lijst.length > 0 && (
        <ul class="pc-lijst" aria-label="Eigen opiatenlijst">
          {lijst.map((o) => (
            <li key={o.intnr}>
              {o.intnr} {naam(o.intnr) ?? '(niet in dit overzicht)'}
              <button
                type="button"
                class="knop-tekst"
                aria-label={`${o.intnr} van de lijst halen`}
                onClick={() =>
                  void verwijderOpiaat(o.intnr).catch((e: unknown) => meldFout('het wijzigen van de opiatenlijst', e, { bewaard: false }))
                }
              >
                Verwijderen
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sectie>
  );
}

function AllesWissen(p: { ontkoppel: () => Promise<void>; onSluit: () => void }) {
  const [bezig, setBezig] = useState(false);
  const ronde = useRonde();
  async function wis() {
    setBezig(true);
    try {
      await p.ontkoppel();
      await wisDatabases();
      const dicht = geenInternet();
      localStorage.clear();
      // het programma sluit de browser, gooit de hele map met gegevens weg en start opnieuw
      if (naarHost('wissen')) return;
      if (dicht)
        zetGeenInternet(true); // wie Geen internet had gekozen, houdt dat
      else location.reload();
    } catch (e) {
      setBezig(false);
      meldFout('het wissen', e, { bewaard: false });
    }
  }
  return (
    <Sheet titel="Alles wissen?" onSluit={p.onSluit}>
      <p class="sheet-tekst">
        Je overzicht, assortiment, tellingen, goedkeuringen, opdrachten, logboek, opiatenlijst en instellingen verdwijnen van deze pc. Dit
        kan niet ongedaan worden gemaakt. De telling op de telefoon blijft staan.
      </p>
      <div class="knoppen">
        <button type="button" class="knop-tweede" onClick={p.onSluit}>
          Annuleren
        </button>
        <button type="button" class="knop" disabled={bezig || ronde?.bezig} onClick={() => void wis()}>
          Alles wissen
        </button>
      </div>
    </Sheet>
  );
}
