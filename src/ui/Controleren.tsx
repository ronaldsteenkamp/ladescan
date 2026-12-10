import { useState } from 'preact/hooks';
import { verwijderDoos } from '../lib/counting';
import { getDb } from '../lib/db';
import type { ProductInfo } from '../lib/products';
import type { Doos, Foto, Vak } from '../lib/types';
import { zetHandmatig } from '../lib/vakfoto';
import { STATUSTEKST } from './common';
import { FotoBekijker } from './FotoBekijker';

/** Doosjes waar een mens naar moet kijken: twijfel over het elastiekje, of geen leesbare code. */
export function Controleren(props: { dozen: Doos[]; vakken: Vak[]; productVan: (d: Doos) => ProductInfo | undefined }) {
  const lijst = props.dozen.filter((d) => d.status === 'twijfel' || d.soort === 'zonder_code');
  const [foto, setFoto] = useState<{ foto: Foto; doos: Doos }>();
  if (!lijst.length) return null;

  async function toon(d: Doos) {
    const id = d.fotoIds?.[d.fotoIds.length - 1];
    const f = id ? await (await getDb()).get('fotos', id) : undefined;
    if (f) setFoto({ foto: f, doos: d });
  }

  const naam = (d: Doos) => props.productVan(d)?.naam ?? (d.gelezen?.naam || 'Onbekend product');
  return (
    <section class="controleren">
      <h2>Controleren ({lijst.length})</h2>
      <p class="muted klein">Twijfel over het elastiekje, of een doosje zonder leesbare code. Kies wat klopt; je keuze blijft staan.</p>
      <ul class="doos-lijst">
        {lijst.map((d) => (
          <li key={d.id} class={`doos-regel status-${d.status}`}>
            <div class="doos-hoofd">
              <strong>{d.soort === 'zonder_code' ? '⟲ ' : ''}{naam(d)}</strong>
              <span class="muted klein">{props.vakken.find((v) => v.id === d.vakId)?.naam}</span>
            </div>
            <div class="doos-details">
              <span class={`status-tekst s-${d.status}`}>{STATUSTEKST[d.status]}</span>
              {d.statusZekerheid !== undefined && !d.handmatig && <span>{Math.round(d.statusZekerheid * 100)}% zeker</span>}
              {d.soort === 'zonder_code' && <span>geen code gelezen – omdraaien en scannen vervangt dit doosje</span>}
            </div>
            <div class="knoppen-rij">
              {d.fotoIds?.length ? <button class="knop-klein" onClick={() => void toon(d)}>Foto</button> : null}
              <button class="knop-klein" onClick={() => void zetHandmatig(d.id, 'vol')}>Vol</button>
              <button class="knop-klein" onClick={() => void zetHandmatig(d.id, 'aangebroken')}>Aangebroken</button>
              <button class="knop-klein" onClick={() => void verwijderDoos(d.id)}>Verwijderen</button>
            </div>
          </li>
        ))}
      </ul>
      {foto && (
        <FotoBekijker
          titel={naam(foto.doos)}
          blob={foto.foto.blob}
          nummers={(foto.foto.nummers ?? []).map((n) => ({ nr: n.nr, x: n.x, y: n.y, status: n.doosId === foto.doos.id ? foto.doos.status : undefined }))}
          kaders={foto.doos.box ? [{ box: foto.doos.box, label: naam(foto.doos), elastiek: foto.doos.elastiek }] : []}
          onSluit={() => setFoto(undefined)}
        />
      )}
    </section>
  );
}
