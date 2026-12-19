import { useEffect, useState } from 'preact/hooks';
import { ChevronDown, ChevronRight, Image, Trash2 } from 'lucide-preact';
import { aiStaat } from '../lib/ai';
import { dozenInTelling, vakken, verwijderDoos } from '../lib/counting';
import { getDb } from '../lib/db';
import { alleProducten, type ProductInfo } from '../lib/products';
import { useInstellingen } from '../lib/settings';
import { telLijst } from '../lib/strips';
import type { Doos, Foto, Vak } from '../lib/types';
import { zetHandmatig } from '../lib/vakfoto';
import { TweeTikKnop, useQuery } from './common';
import { I, Kop, Leeg, Sectie, StatusIcoon, StatusLabel } from './ds';
import { FotoBekijker } from './FotoBekijker';
import { TelSheet } from './TelScherm';
import { moetOmdraaien } from '../lib/vakanalyse';

/** Aantal doosjes waar een mens iets mee moet: badge op het tabblad. */
export function aantalTeControleren(dozen: Doos[]): number {
  const l = telLijst(dozen);
  const ids = new Set([...l.teTellen, ...l.twijfel, ...l.onbeoordeeld].map((d) => d.id));
  for (const d of dozen) if (d.status === 'twijfel' || moetOmdraaien(d)) ids.add(d.id);
  return ids.size;
}

/** Tab "Waarschuwingen" (route controleren): aangebroken doosjes tellen, twijfel beoordelen, doosjes zonder code nalopen. */
export function ControlerenScherm() {
  const inst = useInstellingen();
  const tid = inst.actieveTellingId;
  const dozen = useQuery(() => (tid ? dozenInTelling(tid) : Promise.resolve([])), [tid], [] as Doos[]);
  const vk = useQuery(() => (tid ? vakken(tid) : Promise.resolve([])), [tid], [] as Vak[]);
  const producten = useQuery(alleProducten, [], new Map<string, ProductInfo>());
  const [open, setOpen] = useState<string>();
  const [toonGeteld, setToonGeteld] = useState(false);
  const [foto, setFoto] = useState<{ foto: Foto; doos: Doos }>();
  // Na "Lade klaar" → "Nu tellen": alleen de aangebroken doosjes uit de vakken van die lade (#/controleren?tellen=vak1,vak2)
  const [ladeVakken, setLadeVakken] = useState(() => {
    const v = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tellen');
    return v ? new Set(v.split(',').filter(Boolean)) : undefined;
  });
  /** geopend vanaf de kaart na een vakfoto: na het tellen terug naar dezelfde lade */
  const [terugScan] = useState(() => new URLSearchParams(location.hash.split('?')[1] ?? '').get('terug') === 'scan');
  const [ladeGestart, setLadeGestart] = useState(false);
  const l = telLijst(dozen);
  const inLade = (d: Doos) => !ladeVakken || ladeVakken.has(d.vakId);

  const product = (d: Doos) => (d.gtin ? producten.get(d.gtin) : undefined);
  const naam = (d: Doos) => product(d)?.naam ?? d.gelezen?.naam ?? (d.gtin ? `Onbekend (GTIN ${d.gtin})` : 'Onbekend product');
  const vakNaam = (d: Doos) => vk.find((v) => v.id === d.vakId)?.naam ?? '';
  const volgorde = [...l.teTellen, ...l.twijfel].filter(inLade);
  const ladeNaam = ladeVakken && vk.find((v) => ladeVakken.has(v.id))?.naam.match(/^Lade\s+(.+?)\s+[–-]\s+vak/i)?.[1];

  // meteen het eerste doosje van de lade openen
  useEffect(() => {
    if (!ladeVakken || ladeGestart || !volgorde.length) return;
    setLadeGestart(true);
    setOpen(volgorde[0].id);
  }, [volgorde.length]);
  // alles geteld en vanaf het scannen gekomen: meteen verder scannen in dezelfde lade
  useEffect(() => {
    if (terugScan && ladeGestart && !volgorde.length && !open) location.hash = '#/scan';
  }, [volgorde.length, open]);
  const openDoos = dozen.find((d) => d.id === open);
  const twijfel = dozen.filter((d) => d.status === 'twijfel' && !moetOmdraaien(d));
  const zonderCode = dozen.filter(moetOmdraaien);
  const onbeoordeeld = l.onbeoordeeld.filter((d) => !moetOmdraaien(d));
  const beoordelen = [...twijfel, ...onbeoordeeld];

  async function toon(d: Doos) {
    const id = d.fotoIds?.[d.fotoIds.length - 1];
    const f = id ? await (await getDb()).get('fotos', id) : undefined;
    if (f) setFoto({ foto: f, doos: d });
  }

  if (!tid) {
    return (
      <div class="page">
        <Kop titel="Waarschuwingen" />
        <Leeg
          actie={
            <a class="knop-tweede" href="#/kast">
              Naar de ladekast
            </a>
          }
        >
          Er is nog geen telling. Kies eerst een lade om te scannen.
        </Leeg>
      </div>
    );
  }

  const meta = [
    l.teTellen.length && `${l.teTellen.length} te tellen`,
    l.twijfel.length + twijfel.length && `${l.twijfel.length + twijfel.length} twijfel`,
    zonderCode.length && `${zonderCode.length} zonder code`,
    onbeoordeeld.length && `${onbeoordeeld.length} niet beoordeeld`,
  ]
    .filter(Boolean)
    .join(' · ');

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

  const niets = volgorde.length === 0 && beoordelen.length === 0 && zonderCode.length === 0;

  return (
    <div class={`page ${volgorde.length ? 'met-actiebalk' : ''}`}>
      <Kop titel="Waarschuwingen" meta={meta || `${dozen.length} doosjes, niets open`} />

      {ladeVakken && (
        <div class="lade-tellen" role="status">
          <p>
            <strong>{ladeNaam ? `Lade ${ladeNaam}` : 'Deze lade'}: </strong>
            {volgorde.length
              ? `${volgorde.length} aangebroken ${volgorde.length === 1 ? 'doosje' : 'doosjes'} nog tellen.`
              : 'alle aangebroken doosjes zijn geteld.'}
          </p>
          <div class="knoppen">
            {terugScan ? (
              <a class={volgorde.length ? 'knop-tweede' : 'knop'} href="#/scan">
                Verder scannen
              </a>
            ) : (
              <a class={volgorde.length ? 'knop-tweede' : 'knop'} href="#/scan?volgende=lade">
                Volgende lade
              </a>
            )}
            <a class="knop-tekst" href="#/controleren" onClick={() => setLadeVakken(undefined)}>
              Alles tonen
            </a>
          </div>
        </div>
      )}

      {niets && <Leeg>Niets te controleren. Aangebroken doosjes, twijfel en doosjes zonder code verschijnen hier vanzelf.</Leeg>}

      {volgorde.length > 0 && (
        <Sectie
          titel={
            <>
              Tellen <span class="sectie-n">{volgorde.length}</span>
            </>
          }
          voet={
            aiStaat() !== 'aan'
              ? 'Analyse staat uit: vul de aantallen met de hand in.'
              : 'Leg de strips plat en maak een foto; het aantal wordt geteld.'
          }
        >
          <ul class="lijst">
            {l.teTellen.filter(inLade).map((d) => (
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
            {l.twijfel.filter(inLade).map((d) => (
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
          voet="Je keuze blijft staan, ook als de analyse later iets anders zegt."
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
          voet="Draai het doosje om en scan de code; die vervangt dan dit doosje."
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

      {l.geteld.length > 0 && (
        <section class="sectie">
          <button type="button" class="sectie-kop sectie-kop-knop" onClick={() => setToonGeteld(!toonGeteld)} aria-expanded={toonGeteld}>
            Geteld <span class="sectie-n">{l.geteld.length}</span>
            <I als={ChevronDown} maat={18} class={toonGeteld ? 'draai' : ''} />
          </button>
          {toonGeteld && (
            <div class="sectie-lijst uitklap">
              <ul class="lijst">
                {l.geteld.map((d) => (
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

      {volgorde.length > 0 && (
        <div class="actiebalk">
          <button class="knop" onClick={() => setOpen(volgorde[0].id)}>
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
          volgende={volgorde.find((d) => d.id !== openDoos.id)}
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
