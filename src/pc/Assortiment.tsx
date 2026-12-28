/**
 * Het assortiment op de pc is de lijst die de apotheek deelt. De pc haalt hem zelf op met het toegangstoken dat de
 * telefoon bij het koppelen versleuteld meegeeft. Dat token mag alleen ophalen, niet delen of wissen. Heeft de telefoon
 * geen token, dan kan het met het wachtwoord; dat wordt niet bewaard.
 */
import { useEffect, useState } from 'preact/hooks';
import { getMeta } from '../lib/db';
import { getInstellingen, setInstellingen, useInstellingen } from '../lib/settings';
import { haalTeamAssortiment, type OphaalUitslag } from '../lib/teamassortiment';
import { useQuery } from '../ui/common';
import { bevestig, Melding } from '../ui/ds';

const UUR = 3_600_000;

export function neemToegangOver(token: string): void {
  if (getInstellingen().token !== token) setInstellingen({ token });
}

const leeg = (r: OphaalUitslag) => r.staat === 'geen_opslag' || (r.staat === 'bijgewerkt' && !r.aantal);

export function Assortiment({ nummers, dicht }: { nummers: number; dicht: boolean }) {
  const { token } = useInstellingen();
  const team = useQuery(() => getMeta('teamAssortiment'), [], undefined);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string>();
  useEffect(() => {
    if (dicht || !token) return;
    let weg = false;
    const haal = async () => {
      setBezig(true);
      const r = await haalTeamAssortiment().catch((): OphaalUitslag => ({ staat: 'fout', fout: 'Ophalen is niet gelukt' }));
      if (weg) return;
      setBezig(false);
      setFout(r.staat === 'fout' ? r.fout : leeg(r) ? 'Er is nog geen assortiment gedeeld' : undefined);
    };
    void haal();
    const t = setInterval(() => void haal(), UUR);
    return () => {
      weg = true;
      clearInterval(t);
    };
  }, [token, dicht]);

  const datum = team && new Date(team.opgehaald).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' });
  return (
    <>
      <p class="hint" role="status">
        {nummers
          ? `Assortiment: ${nummers} interne nummers${datum ? ` · gedeelde lijst van ${datum}` : ''}`
          : bezig
            ? 'Het gedeelde assortiment wordt opgehaald…'
            : dicht
              ? 'Nog geen assortiment. Lees het in bij Instellingen, of zet Geen internet even uit.'
              : token
                ? 'Nog geen assortiment.'
                : 'Het assortiment dat je deelt, komt vanzelf mee zodra je de telefoon koppelt. Deel je niets, lees dan bij Instellingen een bestand in.'}
      </p>
      {fout && !dicht && (
        <p class="hint" role="alert">
          {fout}.{nummers > 0 && ' De lijst die er al was, blijft staan.'}
        </p>
      )}
      {!dicht && (!token || !!fout) && <MetWachtwoord />}
    </>
  );
}

function MetWachtwoord() {
  const [open, setOpen] = useState(false);
  const [ww, setWw] = useState('');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState<string>();
  if (!open)
    return (
      <button type="button" class="knop-tekst" onClick={() => setOpen(true)}>
        Assortiment ophalen met wachtwoord
      </button>
    );
  async function haal(e: Event) {
    e.preventDefault();
    setBezig(true);
    setFout(undefined);
    const r = await haalTeamAssortiment(ww).catch((): OphaalUitslag => ({ staat: 'fout', fout: 'Ophalen is niet gelukt' }));
    setBezig(false);
    if (r.staat === 'fout') return setFout(`${r.fout}.`);
    if (leeg(r)) return setFout('Er is nog geen assortiment gedeeld.');
    setWw('');
    setOpen(false);
    bevestig('Assortiment opgehaald');
  }
  return (
    <form class="pc-ophalen" onSubmit={(e) => void haal(e)}>
      <label for="pc-ww">Wachtwoord van het assortiment</label>
      <input id="pc-ww" type="password" autocomplete="off" value={ww} onInput={(e) => setWw(e.currentTarget.value)} />
      <div class="knoppen">
        <button class="knop" disabled={!ww || bezig}>
          Ophalen
        </button>
        <button type="button" class="knop-tweede" onClick={() => setOpen(false)}>
          Annuleren
        </button>
      </div>
      <p class="hint">Dit haalt de lijst op via internet. Er wordt niets van deze pc verstuurd, behalve het wachtwoord.</p>
      {fout && (
        <Melding soort="fout" role="alert">
          {fout}
        </Melding>
      )}
    </form>
  );
}
