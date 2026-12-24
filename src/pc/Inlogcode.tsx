/** De eigen code voor Pharmacom. Het Windows-programma bewaart hem versleuteld; dit scherm kan hem niet teruglezen. */
import { useEffect, useState } from 'preact/hooks';
import { meldFout } from '../lib/fouten';
import { bevestig, Sectie } from '../ui/ds';
import { heeftHost } from './host';
import { bewaarCode, CODE, heeftCode, wisCode } from './runner/machine';

export const CODE_GEWIJZIGD = 'ladescan-code-gewijzigd';

export function Inlogcode() {
  const [er, setEr] = useState(false);
  const [code, setCode] = useState('');
  useEffect(() => void heeftCode().then(setEr, () => {}), []);
  if (!heeftHost()) return null;

  async function doe(f: () => Promise<void>, tekst: string, nu: boolean) {
    try {
      await f();
      setCode('');
      setEr(nu);
      dispatchEvent(new Event(CODE_GEWIJZIGD));
      bevestig(tekst);
    } catch (e) {
      meldFout('het bewaren van de code', e, { bewaard: false });
    }
  }
  return (
    <Sectie
      titel="Inloggen in Pharmacom Classic"
      voet="Staat Pharmacom dicht als je op Proefronde of Start klikt, dan opent Ladescan het, logt in en sluit het na de ronde weer af. De code staat versleuteld op deze pc, alleen voor jouw Windows-account. Wie onder jouw account werkt, kan zo onder jouw naam boeken."
    >
      <form
        class="pc-ophalen"
        onSubmit={(e) => {
          e.preventDefault();
          void doe(() => bewaarCode(code), 'Code bewaard', true);
        }}
      >
        <label for="pc-code">
          {er
            ? 'Er is een code bewaard. Nieuwe code (2 tekens, let op hoofdletters)'
            : 'Jouw code in Pharmacom (2 tekens, let op hoofdletters)'}
        </label>
        <input id="pc-code" type="password" autocomplete="off" maxLength={2} value={code} onInput={(e) => setCode(e.currentTarget.value)} />
        <div class="knoppen">
          <button class="knop" disabled={!CODE.test(code)}>
            Code bewaren
          </button>
          {er && (
            <button type="button" class="knop-tweede" onClick={() => void doe(wisCode, 'Code gewist', false)}>
              Code wissen
            </button>
          )}
        </div>
      </form>
    </Sectie>
  );
}
