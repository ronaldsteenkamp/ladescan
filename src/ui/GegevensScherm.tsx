import { useState } from 'preact/hooks';
import { exporteerBackup, leesBackup, voorbeeld, zetBackupTerug, type Backup, type BackupVoorbeeld } from '../lib/backup';
import { deel, download, kanDelen } from '../lib/delen';
import { getMeta } from '../lib/db';
import { meldFout } from '../lib/fouten';
import { fotoGebruik, maakOpruimPlan, mb, opslagStaat, ruimOp, vraagPersistent, type OpruimKeuze, type OpruimPlan } from '../lib/opslag';
import { useQuery } from './common';
import { Kop, Melding, Rij, Schakelaar, Sectie } from './ds';

const datum = (t: number) => new Date(t).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' });

/** Instellingen → Gegevens: opslag, back-up maken en terugzetten, opruimen. */
export function GegevensScherm() {
  const [ververs, setVervers] = useState(0);
  const opslag = useQuery(opslagStaat, [ververs], {});
  const gebruik = useQuery(fotoGebruik, [ververs], undefined);
  const laatste = useQuery(() => getMeta('laatsteBackup'), [], undefined);
  const [terug, setTerug] = useState<{ backup: Backup; voorbeeld: BackupVoorbeeld; bestand: string }>();
  const [melding, setMelding] = useState<{ soort: 'info' | 'fout'; tekst: string }>();
  const [keuze, setKeuze] = useState<OpruimKeuze>({ afgerondeTellingen: true, ouderDanDagen: 90, training: false });
  const plan = useQuery<OpruimPlan | undefined>(
    () => maakOpruimPlan(keuze),
    [keuze.afgerondeTellingen, keuze.ouderDanDagen, keuze.training, ververs],
    undefined,
  );

  async function maak() {
    try {
      const f = await exporteerBackup();
      if (kanDelen(f)) await deel(f, 'Ladescan back-up');
      else download(f);
      setMelding({
        soort: 'info',
        tekst: `Back-up gemaakt: ${f.name}. Bewaar het bestand op een veilige plek (niet alleen op deze telefoon).`,
      });
    } catch (e) {
      meldFout('het maken van de back-up', e);
    }
  }

  async function kies(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    setMelding(undefined);
    const r = leesBackup(await f.text());
    if (!r.ok) {
      setMelding({ soort: 'fout', tekst: r.fout });
      return;
    }
    setTerug({ backup: r.backup, voorbeeld: await voorbeeld(r.backup), bestand: f.name });
  }

  async function bevestigTerugzetten() {
    if (!terug) return;
    try {
      await zetBackupTerug(terug.backup);
      setMelding({ soort: 'info', tekst: `Back-up van ${datum(terug.backup.gemaakt)} teruggezet.` });
      setTerug(undefined);
      setVervers((n) => n + 1);
    } catch (e) {
      meldFout('het terugzetten van de back-up', e, { bewaard: false });
    }
  }

  async function persistent() {
    const ok = await vraagPersistent();
    setMelding(
      ok
        ? { soort: 'info', tekst: 'Opslag staat nu vast.' }
        : {
            soort: 'fout',
            tekst: 'De browser staat vaste opslag (nog) niet toe. Installeer de app op het beginscherm en probeer het opnieuw.',
          },
    );
    setVervers((n) => n + 1);
  }

  return (
    <div class="page">
      <Kop terug={{ href: '#/instellingen', tekst: 'Instellingen' }} titel="Gegevens" meta="Alles staat alleen op dit toestel." />

      {melding && (
        <Melding soort={melding.soort} role={melding.soort === 'fout' ? 'alert' : 'status'}>
          {melding.tekst}
        </Melding>
      )}

      <Sectie titel="Opslag" voet="Vaste opslag voorkomt dat de browser je tellingen weggooit als de telefoon vol raakt.">
        <Rij
          label="Vaste opslag"
          sub={opslag.persistent === undefined ? 'Niet bekend in deze browser' : opslag.persistent ? 'Aan' : 'Uit — tik om aan te vragen'}
          onKlik={opslag.persistent ? undefined : persistent}
        />
        <Rij label="In gebruik" sub={opslag.beschikbaar ? `van ${mb(opslag.beschikbaar)} beschikbaar` : undefined}>
          <span class="mono">{mb(opslag.gebruikt)}</span>
        </Rij>
        {gebruik && (
          <Rij
            label="Waarvan foto’s"
            sub={`${gebruik.fotos.aantal} vakfoto’s en stripfoto’s${gebruik.training.aantal ? ` · ${gebruik.training.aantal} trainingsvoorbeelden` : ''}${gebruik.wachtrij.aantal ? ` · ${gebruik.wachtrij.aantal} niet verwerkt` : ''}`}
          >
            <span class="mono">{mb(gebruik.fotos.bytes + gebruik.training.bytes + gebruik.wachtrij.bytes)}</span>
          </Rij>
        )}
      </Sectie>

      <Sectie
        titel="Back-up"
        voet="Eén bestand met alle tellingen, instellingen en zelf aangevulde productgegevens. Zonder foto’s en zonder toegangstoken."
      >
        <Rij label="Back-up maken" sub={laatste ? `Laatste: ${datum(laatste)}` : 'Nog nooit gemaakt'} onKlik={maak} />
        <label class="rij rij-tik">
          <span class="rij-tekst">
            <span class="rij-label">Back-up terugzetten</span>
            <span class="rij-sub">Kies een eerder gemaakt bestand; je ziet eerst wat er verandert</span>
          </span>
          <input type="file" accept=".json,application/json" onChange={kies} class="verborgen-invoer" aria-label="Back-upbestand kiezen" />
        </label>
      </Sectie>

      {terug && (
        <Sectie
          titel="Terugzetten?"
          class="terugzetten"
          voet="Tellingen en zelf aangevulde productgegevens op dit toestel worden vervangen door die uit de back-up. Het productbestand (import) en het toegangstoken blijven staan."
        >
          <div class="rij rij-stapel">
            <span class="rij-label">
              Back-up van {datum(terug.voorbeeld.gemaakt)}{' '}
              <span class="hint">
                (versie {terug.voorbeeld.appVersie}, <span class="mono">{terug.bestand}</span>)
              </span>
            </span>
            <ul class="hint rapport-lijst">
              {terug.voorbeeld.tellingen.map((t, i) => (
                <li key={i}>
                  {t.naam} · {new Date(t.gemaakt).toLocaleDateString('nl-NL')} · <span class="mono">{t.doosjes}</span> doosjes
                  {t.afgerond ? ' · afgerond' : ''}
                </li>
              ))}
              <li>
                <span class="mono">{terug.voorbeeld.productEdits}</span> zelf aangevulde producten
              </li>
            </ul>
            <Melding soort="binnenkort">
              Nu op dit toestel: <span class="mono">{terug.voorbeeld.huidig.tellingen}</span> tellingen,{' '}
              <span class="mono">{terug.voorbeeld.huidig.doosjes}</span> doosjes,{' '}
              <span class="mono">{terug.voorbeeld.huidig.productEdits}</span> aangevulde producten. Die worden overschreven.
            </Melding>
            <div class="knoppen">
              <button class="knop-tweede" onClick={() => setTerug(undefined)}>
                Annuleren
              </button>
              <button class="knop gevaar" onClick={bevestigTerugzetten}>
                Overschrijven
              </button>
            </div>
          </div>
        </Sectie>
      )}

      <Sectie
        titel="Opruimen"
        voet="Doosjes en aantallen blijven staan; alleen de foto’s verdwijnen. Foto’s die nog naar de analyse moeten blijven altijd."
      >
        <Rij label="Foto’s van afgeronde tellingen">
          <Schakelaar
            label="Foto’s van afgeronde tellingen"
            aan={keuze.afgerondeTellingen}
            onWissel={(v) => setKeuze({ ...keuze, afgerondeTellingen: v })}
          />
        </Rij>
        <Rij label="Foto’s ouder dan" for="ouder">
          <select
            id="ouder"
            class="select-kort"
            value={keuze.ouderDanDagen}
            onChange={(e) => setKeuze({ ...keuze, ouderDanDagen: Number(e.currentTarget.value) })}
          >
            <option value={0}>niet op leeftijd</option>
            <option value={30}>30 dagen</option>
            <option value={90}>90 dagen</option>
            <option value={180}>180 dagen</option>
          </select>
        </Rij>
        {!!gebruik?.training.aantal && (
          <Rij label="Alle trainingsdata" sub="Uit een eerdere versie; de app gebruikt ze niet">
            <Schakelaar label="Alle trainingsdata" aan={keuze.training} onWissel={(v) => setKeuze({ ...keuze, training: v })} />
          </Rij>
        )}
        <Rij
          label={plan && (plan.fotoIds.length || plan.trainingIds.length) ? `Opruimen: ${mb(plan.bytes)} vrij` : 'Niets op te ruimen'}
          sub={
            plan
              ? `${plan.fotoIds.length} foto’s${plan.trainingIds.length ? ` · ${plan.trainingIds.length} trainingsvoorbeelden` : ''}`
              : undefined
          }
          onKlik={
            plan && (plan.fotoIds.length || plan.trainingIds.length)
              ? async () => {
                  try {
                    await ruimOp(plan);
                    setMelding({ soort: 'info', tekst: `${mb(plan.bytes)} vrijgemaakt.` });
                    setVervers((n) => n + 1);
                  } catch (e) {
                    meldFout('het opruimen', e);
                  }
                }
              : undefined
          }
        />
      </Sectie>
    </div>
  );
}
