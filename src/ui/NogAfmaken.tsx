import { useEffect, useRef, useState } from 'preact/hooks';
import { ChevronDown, ChevronRight, Image, Trash2 } from 'lucide-preact';
import { aiStaat } from '../lib/ai';
import { dozenInTelling, vakken, verwijderDoos } from '../lib/counting';
import { getDb } from '../lib/db';
import { scanVakkenVan } from '../lib/kast';
import { aantalTeControleren, afmakenHash, afmakenTekst, nogAfmaken } from '../lib/nogafmaken';
import { alleProducten, type ProductInfo } from '../lib/products';
import { useInstellingen } from '../lib/settings';
import { telLijst } from '../lib/strips';
import type { Doos, Foto, Vak } from '../lib/types';
import { zetHandmatig } from '../lib/vakfoto';
import { TweeTikKnop, useQuery } from './common';
import { I, Kop, Leeg, Sectie, StatusIcoon, StatusLabel } from './ds';
import { FotoBekijker } from './FotoBekijker';
import { TelSheet } from './TelScherm';

/** Kaart bovenaan Telling, alleen als er iets openstaat. */
export function AfmakenKaart(props: { dozen: Doos[] }) {
  const n = aantalTeControleren(props.dozen);
  if (!n) return null;
  return (
    <a class="afmaken-kaart" href={afmakenHash()}>
      <span class="afmaken-n">{n}</span>
      <span class="afmaken-tekst">
        <strong>Nog afmaken</strong>
        <span>{afmakenTekst(nogAfmaken(props.dozen))}</span>
      </span>
      <I als={ChevronRight} />
    </a>
  );
}

const ladeUitHash = () => new URLSearchParams(location.hash.split('?')[1] ?? '').get('lade') || undefined;

/** Ladenummer uit #/afmaken?lade=A-02: dan alleen de doosjes uit die lade. */
function useLadeFilter(): string | undefined {
  const [lade, setLade] = useState(ladeUitHash);
  useEffect(() => {
    const f = () => setLade(ladeUitHash());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return lade;
}

/**
 * Nog afmaken (#/afmaken), onder Telling: aangebroken doosjes tellen, vol of aangebroken kiezen, doosjes zonder code nalopen.
 * Vanuit een open lade met een filter op die lade; is daar alles geteld, dan terug naar de lade.
 */
export function NogAfmakenScherm() {
  const inst = useInstellingen();
  const tid = inst.actieveTellingId;
  const alle = useQuery(() => (tid ? dozenInTelling(tid) : Promise.resolve([])), [tid], [] as Doos[]);
  const vk = useQuery(() => (tid ? vakken(tid) : Promise.resolve([])), [tid], [] as Vak[]);
  const producten = useQuery(alleProducten, [], new Map<string, ProductInfo>());
  const [open, setOpen] = useState<string>();
  const [toonGeteld, setToonGeteld] = useState(false);
  const [foto, setFoto] = useState<{ foto: Foto; doos: Doos }>();
  const lade = useLadeFilter();
  const inLade = lade ? new Set(scanVakkenVan(vk, lade).map((v) => v.id)) : undefined;
  const dozen = inLade ? alle.filter((d) => inLade.has(d.vakId)) : alle;
  const nog = nogAfmaken(dozen);
  const { tellen, beoordelen, zonderCode } = nog;
  const geteld = telLijst(dozen).geteld;

  const product = (d: Doos) => (d.gtin ? producten.get(d.gtin) : undefined);
  const naam = (d: Doos) => product(d)?.naam ?? d.gelezen?.naam ?? (d.gtin ? `Onbekend (GTIN ${d.gtin})` : 'Onbekend product');
  const vakNaam = (d: Doos) => vk.find((v) => v.id === d.vakId)?.naam ?? '';
  const ladeHash = lade && `#/kast/lade/${encodeURIComponent(lade)}`;
  const terug = ladeHash ? { href: ladeHash, tekst: `Lade ${lade}` } : { href: '#/overzicht', tekst: 'Telling' };

  // alles in deze lade geteld: terug naar dezelfde lade (niet als er bij het openen al niets te tellen was)
  const wasTellen = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (tellen.length) wasTellen.current = lade;
    else if (ladeHash && wasTellen.current === lade && !open) location.replace(ladeHash);
  }, [tellen.length, open, lade]);
  const openDoos = dozen.find((d) => d.id === open);

  async function toon(d: Doos) {
    const id = d.fotoIds?.[d.fotoIds.length - 1];
    const f = id ? await (await getDb()).get('fotos', id) : undefined;
    if (f) setFoto({ foto: f, doos: d });
  }

  if (!tid) {
    return (
      <div class="page">
        <Kop terug={terug} titel="Nog afmaken" />
        <Leeg
          actie={
            <a class="knop-tweede" href="#/kast">
              Naar de ladekast
            </a>
          }
        >
          Er is nog geen telling. Kies eerst een lade en film een kolom.
        </Leeg>
      </div>
    );
  }

  const sub = (d: Doos, extra?: string) => (
    <span class="lijst-sub">
      {vakNaam(d)}
      {d.lot && (
        <>
          {' '}
          · lot <span class="mono">{d.lot}</span>
        </>
      )}
      {extra && <> · {extra}</>}
    </span>
  );

  const beoordeel = (d: Doos) => (
    <div class="lijst-acties">
      <div class="keuze" role="group" aria-label={`${naam(d)}: vol of aangebroken`}>
        <button type="button" onClick={() => void zetHandmatig(d.id, 'vol')}>
          Vol
        </button>
        <button type="button" onClick={() => void zetHandmatig(d.id, 'aangebroken')}>
          Aangebroken
        </button>
      </div>
      {d.fotoIds?.length ? (
        <button type="button" class="knop-icoon" onClick={() => void toon(d)} aria-label="Foto bekijken">
          <I als={Image} />
        </button>
      ) : null}
      <TweeTikKnop
        class="knop-icoon"
        aria="Doosje verwijderen"
        label={<I als={Trash2} maat={18} />}
        bevestig="Wissen"
        onBevestig={() => void verwijderDoos(d.id)}
      />
    </div>
  );

  const niets = !tellen.length && !beoordelen.length && !zonderCode.length;
  const elders = aantalTeControleren(alle) - aantalTeControleren(dozen);

  return (
    <div class={`page ${tellen.length ? 'met-actiebalk' : ''}`}>
      <Kop
        terug={terug}
        titel="Nog afmaken"
        meta={[lade && `Alleen lade ${lade}`, afmakenTekst(nog) || 'niets open'].filter(Boolean).join(' · ')}
      />

      {niets && (
        <Leeg>
          {lade
            ? `In lade ${lade} staat niets meer open.`
            : 'Alles is afgemaakt. Zet je bij het filmen een doosje op Later tellen, dan vind je het hier terug.'}
        </Leeg>
      )}

      {tellen.length > 0 && (
        <Sectie
          titel={
            <>
              Tellen <span class="sectie-n">{tellen.length}</span>
            </>
          }
          voet={
            aiStaat() !== 'aan'
              ? 'AI-hulp staat uit: vul de aantallen met de hand in.'
              : 'Leg de strips plat en maak een foto; het aantal wordt geteld.'
          }
        >
          <ul class="lijst">
            {tellen
              .filter((d) => d.telStatus !== 'twijfel')
              .map((d) => (
                <li key={d.id}>
                  <button type="button" class="lijst-rij" onClick={() => setOpen(d.id)}>
                    <span class="lijst-hoofd">
                      <span class="lijst-naam">
                        <StatusIcoon s="aangebroken" />
                        <span class="naam-2">{naam(d)}</span>
                      </span>
                      {sub(d, product(d)?.verpakking ? `verpakking ${product(d)!.verpakking}` : '')}
                      {d.telOpmerking && <span class="lijst-let">{d.telOpmerking}</span>}
                    </span>
                    <span class="lijst-rechts">
                      <I als={ChevronRight} maat={18} class="tekst-3" />
                    </span>
                  </button>
                </li>
              ))}
            {tellen
              .filter((d) => d.telStatus === 'twijfel')
              .map((d) => (
                <li key={d.id}>
                  <button type="button" class="lijst-rij" onClick={() => setOpen(d.id)}>
                    <span class="lijst-hoofd">
                      <span class="lijst-naam">
                        <StatusIcoon s="twijfel" />
                        <span class="naam-2">{naam(d)}</span>
                      </span>
                      {sub(d)}
                      <span>
                        <StatusLabel s="twijfel">lage zekerheid</StatusLabel>
                      </span>
                    </span>
                    <span class="lijst-rechts">
                      <span class="aantal-n">{d.aantal ?? '—'}</span>
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </Sectie>
      )}

      {beoordelen.length > 0 && (
        <Sectie
          titel={
            <>
              Vol of aangebroken <span class="sectie-n">{beoordelen.length}</span>
            </>
          }
        >
          <ul class="lijst">
            {beoordelen.map((d) => (
              <li key={d.id} class="lijst-blok">
                <span class="lijst-hoofd">
                  <span class="lijst-naam">
                    {d.status === 'twijfel' && <StatusIcoon s="twijfel" />}
                    <span class="naam-2">{naam(d)}</span>
                  </span>
                  {sub(d)}
                  {d.status === 'twijfel' && (
                    <span>
                      <StatusLabel s="twijfel">
                        {d.statusZekerheid !== undefined && !d.handmatig ? 'lage zekerheid' : 'twijfel'}
                      </StatusLabel>
                    </span>
                  )}
                </span>
                {beoordeel(d)}
              </li>
            ))}
          </ul>
        </Sectie>
      )}

      {zonderCode.length > 0 && (
        <Sectie
          titel={
            <>
              Zonder leesbare code <span class="sectie-n">{zonderCode.length}</span>
            </>
          }
          voet="Film de kolom opnieuw, met de code van dit doosje in beeld. Is het dan met code geteld, verwijder het dan hier. Lukt dat niet, kies dan zelf vol of aangebroken."
        >
          <ul class="lijst">
            {zonderCode.map((d) => (
              <li key={d.id} class="lijst-blok">
                <span class="lijst-hoofd">
                  <span class="lijst-naam">
                    <StatusIcoon s="zonder_code" />
                    <span class="naam-2">{naam(d)}</span>
                  </span>
                  {sub(d, d.gelezen?.rvg ? `RVG ${d.gelezen.rvg}` : '')}
                </span>
                {beoordeel(d)}
              </li>
            ))}
          </ul>
        </Sectie>
      )}

      {geteld.length > 0 && (
        <section class="sectie">
          <button type="button" class="sectie-kop sectie-kop-knop" onClick={() => setToonGeteld(!toonGeteld)} aria-expanded={toonGeteld}>
            Geteld <span class="sectie-n">{geteld.length}</span>
            <I als={ChevronDown} maat={18} class={toonGeteld ? 'draai' : ''} />
          </button>
          {toonGeteld && (
            <div class="sectie-lijst uitklap">
              <ul class="lijst">
                {geteld.map((d) => (
                  <li key={d.id}>
                    <button type="button" class="lijst-rij" onClick={() => setOpen(d.id)}>
                      <span class="lijst-hoofd">
                        <span class="lijst-naam">
                          <span class="naam-2">{naam(d)}</span>
                        </span>
                        {sub(d)}
                      </span>
                      <span class="lijst-rechts">
                        {d.telStatus === 'niet_te_tellen' ? <span class="tekst-2">n.v.t.</span> : <span class="aantal-n">{d.aantal}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {lade && elders > 0 && (
        <a class="knop-tekst" href={afmakenHash()}>
          Alles tonen (nog {elders} buiten deze lade)
        </a>
      )}

      {tellen.length > 0 && (
        <div class="actiebalk">
          <button class="knop" onClick={() => setOpen(tellen[0].id)}>
            Tellen starten
          </button>
        </div>
      )}

      {openDoos && (
        <TelSheet
          key={openDoos.id}
          doos={openDoos}
          naam={naam(openDoos)}
          vak={vakNaam(openDoos)}
          verpakking={product(openDoos)?.verpakking}
          volgende={tellen.find((d) => d.id !== openDoos.id)}
          onVolgende={(id) => setOpen(id)}
          onSluit={() => setOpen(undefined)}
        />
      )}
      {foto && (
        <FotoBekijker
          titel={naam(foto.doos)}
          blob={foto.foto.blob}
          nummers={(foto.foto.nummers ?? []).map((n) => ({
            nr: n.nr,
            x: n.x,
            y: n.y,
            status: n.doosId === foto.doos.id ? foto.doos.status : undefined,
          }))}
          kaders={foto.doos.box ? [{ box: foto.doos.box, label: naam(foto.doos), elastiek: foto.doos.elastiek }] : []}
          onSluit={() => setFoto(undefined)}
        />
      )}
    </div>
  );
}
