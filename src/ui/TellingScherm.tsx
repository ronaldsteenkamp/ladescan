import { useState } from 'preact/hooks';
import { dozenInTelling, hernoemTelling, hernoemVak, nieuweTelling, tellingen, vakken, verwijderTelling, verwijderVak } from '../lib/counting';
import { alleProducten, type ProductInfo } from '../lib/products';
import { setInstellingen, useInstellingen } from '../lib/settings';
import type { Doos, Telling, Vak } from '../lib/types';
import { TweeTikKnop, useQuery, useVerval, vandaagNaam } from './common';
import { DoosRegel, ProductFormulier } from './product';
import { Controleren } from './Controleren';
import { Overzicht } from './Overzicht';

export function TellingScherm(props: { naarScan: () => void }) {
  const inst = useInstellingen();
  const lijst = useQuery(tellingen, [], [] as Telling[]);
  const tid = inst.actieveTellingId;
  const telling = lijst.find((t) => t.id === tid);
  const vk = useQuery(() => (tid ? vakken(tid) : Promise.resolve([])), [tid], [] as Vak[]);
  const dozen = useQuery(() => (tid ? dozenInTelling(tid) : Promise.resolve([])), [tid], [] as Doos[]);
  const producten = useQuery(alleProducten, [], new Map<string, ProductInfo>());
  const [open, setOpen] = useState<string>();
  const [edit, setEdit] = useState<ProductInfo>();
  const verval = useVerval();
  const [weergave, setWeergave] = useState<'overzicht' | 'vakken'>('overzicht');

  async function nieuw() {
    const t = await nieuweTelling(vandaagNaam());
    setInstellingen({ actieveTellingId: t.id, actiefVakId: undefined });
  }

  function hernoem(huidig: string, opslaan: (n: string) => void) {
    const n = prompt('Nieuwe naam', huidig);
    if (n?.trim()) opslaan(n.trim());
  }

  const productVan = (d: Doos): ProductInfo | undefined =>
    d.gtin ? producten.get(d.gtin) ?? { gtin: d.gtin, naam: `Onbekend (GTIN ${d.gtin})`, onbekend: true, handmatig: false } : undefined;

  const metOnbekend = new Map(producten);
  for (const d of dozen) if (d.gtin && !metOnbekend.has(d.gtin)) metOnbekend.set(d.gtin, productVan(d)!);

  return (
    <div class="page">
      <div class="kop-rij">
        <h1>{telling?.naam ?? 'Telling'}</h1>
        {telling && <button class="knop-klein" onClick={() => hernoem(telling.naam, (n) => hernoemTelling(telling.id, n))}>Naam</button>}
      </div>
      <p class="muted">{vk.length} vakken · {dozen.length} doosjes
        {dozen.filter((d) => ['verlopen', 'binnenkort'].includes(verval(d.expiry))).length > 0 &&
          ` · ${dozen.filter((d) => ['verlopen', 'binnenkort'].includes(verval(d.expiry))).length} met vervaldatumwaarschuwing`}
      </p>

      {telling && (
        <div class="weergave" role="tablist">
          <button role="tab" aria-selected={weergave === 'overzicht'} class={weergave === 'overzicht' ? 'actief' : ''} onClick={() => setWeergave('overzicht')}>Overzicht per product</button>
          <button role="tab" aria-selected={weergave === 'vakken'} class={weergave === 'vakken' ? 'actief' : ''} onClick={() => setWeergave('vakken')}>Per vak</button>
        </div>
      )}
      <Controleren dozen={dozen} vakken={vk} productVan={productVan} />

      {telling && weergave === 'overzicht' && (
        <Overzicht telling={telling} dozen={dozen} vakken={vk} producten={metOnbekend} onProduct={setEdit} />
      )}

      {weergave === 'vakken' && <ul class="vak-lijst">
        {vk.map((v) => {
          const inVak = dozen.filter((d) => d.vakId === v.id);
          const waarsch = inVak.filter((d) => ['verlopen', 'binnenkort'].includes(verval(d.expiry))).length;
          return (
            <li key={v.id} class={v.id === inst.actiefVakId ? 'actief' : ''}>
              <button class="vak-regel" onClick={() => setOpen(open === v.id ? undefined : v.id)} aria-expanded={open === v.id}>
                <span>{v.naam}</span>
                <span class="muted">{inVak.length} {waarsch > 0 && <span class="verval verval-binnenkort">⚠ {waarsch}</span>}</span>
              </button>
              {open === v.id && (
                <div class="vak-inhoud">
                  <div class="knoppen-rij">
                    <button class="knop-klein" onClick={() => { setInstellingen({ actiefVakId: v.id }); props.naarScan(); }}>Verder scannen</button>
                    <button class="knop-klein" onClick={() => hernoem(v.naam, (n) => hernoemVak(v.id, n))}>Naam</button>
                    <TweeTikKnop label="Vak verwijderen" bevestig={`${inVak.length} doosjes weg?`} onBevestig={() => verwijderVak(v.id)} />
                  </div>
                  <ul class="doos-lijst">
                    {inVak.map((d) => <DoosRegel key={d.id} doos={d} product={productVan(d)} onProduct={() => setEdit(productVan(d))} />)}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>}

      <h2>Alle tellingen</h2>
      <ul class="keuze-lijst">
        {lijst.map((t) => (
          <li key={t.id} class="telling-regel">
            <button class={t.id === tid ? 'actief' : ''} onClick={() => setInstellingen({ actieveTellingId: t.id, actiefVakId: undefined })}>
              {t.naam} <small class="muted">{new Date(t.gemaakt).toLocaleDateString('nl-NL')}</small>
            </button>
            <TweeTikKnop label="Wissen" bevestig="Hele telling wissen?" onBevestig={() => verwijderTelling(t.id)} />
          </li>
        ))}
      </ul>
      <button class="knop-groot" onClick={nieuw}>Nieuwe telling</button>
      {edit && <ProductFormulier product={edit} onKlaar={() => setEdit(undefined)} />}
    </div>
  );
}
