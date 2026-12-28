import { useEffect, useState } from 'preact/hooks';
import { Archive, LayoutGrid, Settings, type LucideIcon } from 'lucide-preact';
import { KastScherm } from './ui/kast/KastScherm';
import { InstellingenScherm } from './ui/InstellingenScherm';
import { ProductenScherm } from './ui/ProductenScherm';
import { ScanScherm } from './ui/ScanScherm';
import { TellingScherm } from './ui/TellingScherm';
import { Gs1Proef } from './ui/Gs1Proef';
import { TestVak } from './ui/TestVak';
import { TestStrips } from './ui/TestStrips';
import { NogAfmakenScherm } from './ui/NogAfmaken';
import { Stijlgids } from './ui/Stijlgids';
import { GegevensScherm } from './ui/GegevensScherm';
import { KoppelScherm } from './ui/KoppelScherm';
import { useQuery } from './ui/common';
import { Bevestiging, I } from './ui/ds';
import { dozenInTelling } from './lib/counting';
import { aantalTeControleren } from './lib/nogafmaken';
import { useInstellingen } from './lib/settings';
import { zetActie } from './lib/fouten';
import { Toasts } from './ui/Toasts';
import { UpdateMelding } from './ui/UpdateMelding';
import { Foutgrens } from './ui/Foutgrens';
import { DiagnoseScherm } from './ui/DiagnoseScherm';

type Scherm =
  | 'kast'
  | 'scan'
  | 'overzicht'
  | 'afmaken'
  | 'instellingen'
  | 'producten'
  | 'gegevens'
  | 'diagnose'
  | 'koppel'
  | 'stijlgids'
  | 'gs1'
  | 'test-vak'
  | 'test-strips';
type Tab = 'kast' | 'overzicht' | 'instellingen';

/**
 * Lade kiezen en filmen, het resultaat, en de instellingen. Filmen start vanuit een lade en vult het hele scherm;
 * wat nog open staat, vind je bij Telling onder "Nog afmaken" en in de lade zelf.
 */
const TABS: { id: Tab; label: string; icoon: LucideIcon }[] = [
  { id: 'kast', label: 'Ladekast', icoon: LayoutGrid },
  { id: 'overzicht', label: 'Telling', icoon: Archive },
  { id: 'instellingen', label: 'Instellingen', icoon: Settings },
];

/** Oude adressen blijven werken. */
const OUD: Record<string, Scherm> = { telling: 'overzicht', tellen: 'afmaken', controleren: 'afmaken' };
const SCHERMEN: Scherm[] = [
  'kast',
  'scan',
  'overzicht',
  'afmaken',
  'instellingen',
  'producten',
  'gegevens',
  'diagnose',
  'koppel',
  'stijlgids',
  'gs1',
  'test-vak',
  'test-strips',
];

const SCHERMNAAM: Record<Scherm, string> = {
  kast: 'Ladekast',
  scan: 'Scannen',
  overzicht: 'Telling',
  afmaken: 'Nog afmaken',
  instellingen: 'Instellingen',
  producten: 'Productbestand',
  gegevens: 'Gegevens',
  diagnose: 'Diagnose',
  koppel: 'Koppelen met de pc',
  stijlgids: 'Stijlgids',
  gs1: 'GS1-code',
  'test-vak': 'Testpagina vakfoto',
  'test-strips': 'Testpagina strips',
};

function uitHash(): Scherm {
  const h = location.hash.replace('#/', '').split('?')[0].split('/')[0];
  if (OUD[h]) return OUD[h];
  return (SCHERMEN as string[]).includes(h) ? (h as Scherm) : 'kast';
}

/** Nog afmaken hoort bij Telling; Producten, Gegevens, Diagnose, Koppelen en de testpagina's bij Instellingen. */
function tabVan(s: Scherm): Tab {
  if (s === 'kast' || s === 'scan') return 'kast';
  return s === 'overzicht' || s === 'afmaken' ? 'overzicht' : 'instellingen';
}

const isFilm = () => /^#\/kast\/(film|strips)\//.test(location.hash);

export function App() {
  const [scherm, setScherm] = useState<Scherm>(uitHash);
  /** camera over het hele scherm, zonder tabbalk en updatemelding */
  const [filmt, setFilmt] = useState(isFilm);
  const inst = useInstellingen();
  const tid = inst.actieveTellingId;
  const dozen = useQuery(() => (tid ? dozenInTelling(tid) : Promise.resolve([])), [tid], []);
  const teControleren = aantalTeControleren(dozen);

  useEffect(() => {
    let vorig = uitHash();
    const f = () => {
      const s = uitHash();
      setScherm(s);
      setFilmt(isFilm());
      zetActie(`het scherm ${SCHERMNAAM[s]}`);
      // binnen de ladekast niet naar boven springen: de lade schuift uit zijn eigen plek
      if (s !== vorig || s !== 'kast') window.scrollTo(0, 0);
      vorig = s;
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);

  // Statusbalk: grafiet boven de camera, papier elders
  useEffect(() => {
    const stijl = getComputedStyle(document.documentElement);
    const kleur =
      stijl.getPropertyValue(scherm === 'scan' ? '--grafiet-vol' : scherm === 'kast' ? '--benu-kaart' : '--papier').trim() || '#151514';
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', kleur));
  }, [scherm]);

  const actief = tabVan(scherm);

  return (
    <div class={`app scherm-${scherm}`}>
      <main class="inhoud">
        <Foutgrens scherm={SCHERMNAAM[scherm]} key={scherm}>
          {scherm === 'kast' && <KastScherm />}
          {scherm === 'scan' && <ScanScherm />}
          {scherm === 'overzicht' && <TellingScherm />}
          {scherm === 'afmaken' && <NogAfmakenScherm />}
          {scherm === 'instellingen' && <InstellingenScherm />}
          {scherm === 'producten' && <ProductenScherm />}
          {scherm === 'gegevens' && <GegevensScherm />}
          {scherm === 'diagnose' && <DiagnoseScherm />}
          {scherm === 'koppel' && <KoppelScherm />}
          {scherm === 'stijlgids' && <Stijlgids />}
          {scherm === 'gs1' && <Gs1Proef />}
          {scherm === 'test-vak' && <TestVak />}
          {scherm === 'test-strips' && <TestStrips />}
        </Foutgrens>
      </main>
      <Bevestiging />
      {scherm !== 'scan' && !filmt && (
        <nav class="tabbalk" aria-label="Hoofdmenu">
          {TABS.map((t) => {
            const n = t.id === 'overzicht' ? teControleren : 0;
            return (
              <a
                key={t.id}
                href={`#/${t.id}`}
                class={actief === t.id ? 'aan' : ''}
                aria-current={scherm === t.id ? 'page' : actief === t.id ? 'true' : undefined}
              >
                <span class="tab-ic">
                  <I als={t.icoon} maat={22} />
                  {n > 0 && (
                    <span class="badge" key={n} aria-hidden="true">
                      {n > 99 ? '99+' : n}
                    </span>
                  )}
                </span>
                <span class="tab-label">{t.label}</span>
                {n > 0 && <span class="sr-only">, {n} open</span>}
              </a>
            );
          })}
        </nav>
      )}
      <UpdateMelding verbergen={scherm === 'scan' || filmt} />
      <Toasts />
    </div>
  );
}
