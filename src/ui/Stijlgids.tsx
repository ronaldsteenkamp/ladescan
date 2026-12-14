import { useState } from 'preact/hooks';
import { Ban, ClipboardCheck, Clock, Download, Info, RotateCcw, Rows3, ScanLine, SlidersHorizontal } from 'lucide-preact';
import type { ProductRegel } from '../lib/overzicht';
import type { Doos } from '../lib/types';
import { TweeTikKnop } from './common';
import {
  Aantal,
  Chips,
  I,
  Kop,
  Kopieer,
  Leeg,
  Melding,
  Rij,
  Schakelaar,
  Sectie,
  Segment,
  StatusIcoon,
  StatusLabel,
  Verval,
  type StatusSoort,
} from './ds';
import { ProductRij } from './Overzicht';
import { DoosRegel } from './product';

const KLEUREN: [string, string, string, string][] = [
  ['papier', 'achtergrond', '#F7F6F3', '#151514'],
  ['vlak', 'rijen, velden', '#FCFBF9', '#1D1D1B'],
  ['tekst', 'tekst', '#1C1C1A', '#ECEBE6'],
  ['tekst-2', 'metadata', '#5C5B56', '#A9A79F'],
  ['lijn', 'scheidingslijn', '#E2E0DA', '#2C2B28'],
  ['accent', 'primaire actie', '#0F5E5A', '#5FB3AA'],
  ['verlopen', 'verlopen', '#B42318', '#F0857A'],
  ['binnenkort', 'verloopt binnenkort', '#B54708', '#F0A45C'],
  ['aangebroken', 'aangebroken', '#3E5C76', '#93B2CC'],
  ['twijfel', 'controleren', '#E0B23C', '#E3B74A'],
  ['zonder-code', 'zonder code', '#6B6A64', '#A3A19A'],
];

const STATUSSEN: StatusSoort[] = ['verlopen', 'binnenkort', 'aangebroken', 'twijfel', 'zonder_code'];

function doos(p: Partial<Doos>): Doos {
  return {
    id: `voorbeeld-${Math.random()}`,
    tellingId: 'x',
    vakId: 'x',
    soort: 'gs1',
    status: 'vol',
    telStatus: 'niet_nodig',
    gescand: 0,
    ...p,
  };
}

const VOORBEELD_DOZEN: Doos[] = [
  doos({ lot: '3801417', serial: '7G2K9QW1', expiry: '2031-06-30' }),
  doos({ lot: 'L2401', serial: '8HD3X0P2', expiry: '2026-11-30' }),
  doos({ lot: '3801417', serial: '5RT8N4AA', expiry: '2027-02-28', status: 'aangebroken', telStatus: 'geteld', aantal: 12 }),
  doos({ soort: 'zonder_code', status: 'onbekend' }),
];

const REGEL: ProductRegel = {
  sleutel: 'zi:15800563',
  naam: 'Ferrofumaraat Auro 200 mg',
  zi: '15800563',
  rvg: '119240',
  verpakking: 90,
  gtins: ['08714632071538'],
  dozen: VOORBEELD_DOZEN,
  vol: 4,
  aangebroken: 1,
  stuksAangebroken: 12,
  invoerVerp: 4,
  invoerLos: 12,
  totaal: 372,
  vroegsteVervaldatum: '2026-11-30',
  vakken: ['Lade F – vak 3'],
  open: { onbekend: 0, twijfel: 0, teTellen: 0, zonderCode: 1, geenZi: false },
  aantalOpen: 1,
  gewijzigd: false,
};
const REGEL_KLAAR: ProductRegel = {
  ...REGEL,
  sleutel: 'zi:14588951',
  naam: 'Euthyrox 100 µg',
  zi: '14588951',
  rvg: '19940',
  vol: 2,
  aangebroken: 0,
  stuksAangebroken: 0,
  invoerVerp: 2,
  invoerLos: 0,
  vroegsteVervaldatum: '2028-03-31',
  aantalOpen: 0,
  open: { onbekend: 0, twijfel: 0, teTellen: 0, zonderCode: 0, geenZi: false },
  verwerkt: { op: 0, vol: 2, stuks: 0 },
};

function Catalogus(props: { thema: 'licht' | 'donker' }) {
  const [seg, setSeg] = useState<'dagen' | 'weken' | 'maanden'>('maanden');
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a');
  const [aan, setAan] = useState(true);
  const [open, setOpen] = useState(true);
  return (
    <div class={`gids thema-${props.thema}`}>
      <p class="gids-thema mono">{props.thema === 'licht' ? 'Licht' : 'Donker'}</p>

      <Sectie titel="Kleur">
        {KLEUREN.map(([t, rol, l, d]) => (
          <div class="rij" key={t}>
            <span class="staal" style={{ background: `var(--${t})` }} />
            <span class="rij-tekst">
              <span class="rij-label">{rol}</span>
              <span class="rij-sub mono">--{t}</span>
            </span>
            <span class="mono tekst-2">{props.thema === 'licht' ? l : d}</span>
          </div>
        ))}
      </Sectie>

      <Sectie titel="Typografie" voet="IBM Plex Sans voor tekst, IBM Plex Mono voor codes en getallen. Schaal 12 / 13 / 14 / 16 / 20 / 28.">
        <div class="rij">
          <span class="t-28 aantal-n">247</span>
          <span class="rij-sub">28 · aantallen</span>
        </div>
        <div class="rij">
          <span class="t-20">Telling 10-12-2026</span>
          <span class="rij-sub">20 · schermtitel</span>
        </div>
        <div class="rij">
          <span class="t-16 medium">Flecaïnide Sandoz 50 mg</span>
          <span class="rij-sub">16 · productnaam</span>
        </div>
        <div class="rij">
          <span class="t-14">Lade F – vak 3</span>
          <span class="rij-sub">14 · tekst</span>
        </div>
        <div class="rij">
          <span class="mono t-13 tekst-2">ZI 15800563 · RVG 119240</span>
          <span class="rij-sub">13 · codes</span>
        </div>
        <div class="rij">
          <span class="t-12 tekst-2">Wordt onthouden voor volgende scans.</span>
          <span class="rij-sub">12 · hint</span>
        </div>
      </Sectie>

      <Sectie titel="Ruimte en afronding" voet="Raster van 4 px. Afronding 4, 6 en 8 px.">
        <div class="rij gids-ruimte">
          {[4, 8, 12, 16, 24, 32].map((n) => (
            <span key={n} class="gids-blok" style={{ width: `${n}px` }} title={`${n}px`} />
          ))}
          <span class="gids-rond" style={{ borderRadius: '4px' }} />
          <span class="gids-rond" style={{ borderRadius: '6px' }} />
          <span class="gids-rond" style={{ borderRadius: '8px' }} />
        </div>
      </Sectie>

      <Sectie titel="Knoppen" voet="Eén primaire knop per scherm, onderaan in de duimzone. Minimaal 48 px hoog.">
        <div class="rij rij-stapel gids-knoppen">
          <button class="knop">Vak opslaan</button>
          <button class="knop" disabled>
            Vak opslaan
          </button>
          <button class="knop-tweede">
            <I als={Download} /> Exporteren
          </button>
          <div class="knoppen knoppen-tekst">
            <button class="knop-tekst">Naam wijzigen</button>
            <TweeTikKnop class="knop-tekst gevaar" label="Vak verwijderen" bevestig="12 doosjes wissen" onBevestig={() => undefined} />
          </div>
        </div>
      </Sectie>

      <Sectie titel="Status" voet="Kleur altijd samen met een vorm. Vol is neutraal en krijgt geen kleur.">
        <div class="rij rij-stapel">
          <div class="gids-rij">
            {STATUSSEN.map((s) => (
              <StatusLabel key={s} s={s} />
            ))}
          </div>
          <div class="gids-rij">
            {STATUSSEN.map((s) => (
              <StatusIcoon key={s} s={s} />
            ))}
            <span class="doos-st">vol</span>
          </div>
          <div class="gids-rij">
            <Verval expiry="2031-06-30" status="ok" />
            <Verval expiry="2027-02-28" status="binnenkort" />
            <Verval expiry="2026-11-30" status="verlopen" />
            <Verval status="onbekend" />
          </div>
        </div>
      </Sectie>

      <h2 class="sectie-kop">Productrij</h2>
      <ul class="prod-lijst">
        <ProductRij r={REGEL} open={open} vervalStatus="verlopen" onOpen={() => setOpen(!open)} onVinkje={() => undefined}>
          <div class="doos-tabel">
            <div class="doos doos-kolom doos-kop">
              <span>Lot</span>
              <span>Exp.</span>
              <span>Status</span>
              <span />
            </div>
            <ul>
              {VOORBEELD_DOZEN.map((d) => (
                <DoosRegel key={d.id} doos={d} kolom vakNaam="F3" />
              ))}
            </ul>
          </div>
        </ProductRij>
        <ProductRij r={REGEL_KLAAR} open={false} vervalStatus="ok" onOpen={() => undefined} onVinkje={() => undefined} />
      </ul>

      <h2 class="sectie-kop">Doosregel</h2>
      <ul class="doos-lijst gids-doos">
        <DoosRegel
          doos={VOORBEELD_DOZEN[1]}
          product={{ gtin: '1', naam: 'Flecaïnide Sandoz 50 mg', zi: '14868458', onbekend: false, handmatig: false }}
        />
        <DoosRegel
          doos={VOORBEELD_DOZEN[2]}
          product={{ gtin: '1', naam: 'Fexofenadine Teva 180 mg', zi: '15519082', onbekend: false, handmatig: false }}
        />
      </ul>

      <Sectie titel="Instellingen-rijen">
        <Rij label="Geluid bij scannen" sub="Kort tikje per doosje">
          <Schakelaar label="Geluid" aan={aan} onWissel={setAan} />
        </Rij>
        <Rij label="Waarschuwen binnen">
          <input class="getal-veld mono" value="3" aria-label="Termijn" />
        </Rij>
        <div class="rij rij-vol">
          <Segment
            label="Eenheid"
            class="segment-breed"
            waarde={seg}
            onKies={setSeg}
            opties={[
              ['dagen', 'Dagen'],
              ['weken', 'Weken'],
              ['maanden', 'Maanden'],
            ]}
          />
        </div>
        <Rij label="Productbestand" sub={<span class="mono">1.284 uit import · 6 handmatig</span>} href="#/stijlgids" />
      </Sectie>

      <h2 class="sectie-kop">Filter en kopiëren</h2>
      <Chips
        label="Voorbeeld"
        waarde={tab}
        onKies={setTab}
        opties={[
          { id: 'a', tekst: 'Te verwerken', n: 12 },
          { id: 'b', tekst: 'THT', n: 3, icoon: Clock, soort: 'binnenkort' },
          { id: 'c', tekst: 'Alles', n: 31 },
        ]}
      />
      <div class="gids-rij gids-kopieer">
        <Kopieer waarde="15800563" label="ZI-nummer">
          ZI 15800563
        </Kopieer>
        <Kopieer waarde="4" label="Aantal" class="kopieer-groot">
          <Aantal n={4} eenheid="verp." groot />
        </Kopieer>
        <p class="bevestiging bevestiging-voorbeeld">Gekopieerd: ZI-nummer 14588951</p>
      </div>

      <h2 class="sectie-kop">Meldingen</h2>
      <div class="gids-stapel">
        <Melding soort="fout">Geen verbinding. De analyse wordt verstuurd zodra je weer online bent.</Melding>
        <Melding soort="twijfel">Strip 3 is niet goed te zien. Controleer het aantal.</Melding>
        <Melding soort="info" icoon={Info}>
          Kolommen en scheidingsteken stel je in bij Instellingen.
        </Melding>
      </div>
      <div class="gids-camera thema-donker">
        <div class="scan-kaart kaart-binnenkort">
          <p class="kaart-kop">
            <I als={Clock} />
            THT binnen 3 maanden
          </p>
          <p class="kaart-naam">Fexofenadine Teva 180 mg</p>
          <div class="kaart-feiten">
            <span>
              <span class="kaart-lbl">THT</span>
              <span class="kaart-groot mono">02-2027</span>
            </span>
            <span>
              <span class="kaart-lbl">Lot</span>
              <span class="mono">T23A08</span>
            </span>
          </div>
          <button class="knop">Doorgaan</button>
        </div>
        <div class="scan-kaart kaart-verlopen">
          <p class="kaart-kop">
            <I als={Ban} />
            Verlopen
          </p>
          <p class="kaart-naam">Flecaïnide Sandoz 50 mg</p>
        </div>
        <div class="scan-kaart kaart-omdraaien">
          <div class="kaart-draai">
            <span class="draai-icoon">
              <I als={RotateCcw} maat={32} />
            </span>
            <div>
              <p class="kaart-kop">Draai het doosje om</p>
              <p class="kaart-sub">Ferrofumaraat Auro 200 mg · code niet leesbaar</p>
            </div>
          </div>
        </div>
      </div>

      <h2 class="sectie-kop">Lege staat</h2>
      <Leeg actie={<button class="knop-tweede">Naar scannen</button>}>Nog geen doosjes gescand.</Leeg>

      <h2 class="sectie-kop">Navigatie</h2>
      <nav class="tabbalk tabbalk-voorbeeld" aria-label="Voorbeeld">
        {[
          [ScanLine, 'Scannen', 0],
          [Rows3, 'Overzicht', 0],
          [ClipboardCheck, 'Controleren', 5],
          [SlidersHorizontal, 'Instellingen', 0],
        ].map(([ic, l, n], i) => (
          <a key={l as string} class={i === 1 ? 'aan' : ''} href="#/stijlgids">
            <span class="tab-ic">
              <I als={ic as typeof ScanLine} maat={22} />
              {(n as number) > 0 && <span class="badge">{n as number}</span>}
            </span>
            <span class="tab-label">{l as string}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}

/** Stijlgids: alle tokens, componenten en statussen, in licht en donker. Bereikbaar via #/stijlgids. */
export function Stijlgids() {
  return (
    <div class="page stijlgids">
      <Kop
        terug={{ href: '#/instellingen', tekst: 'Instellingen' }}
        titel={<span class="woordmerk woordmerk-groot">Ladescan</span>}
        meta="Stijlgids. Tokens staan in src/design/tokens.css, componenten in src/ui/ds.tsx."
      />
      <div class="gids-kolommen">
        <Catalogus thema="licht" />
        <Catalogus thema="donker" />
      </div>
    </div>
  );
}
