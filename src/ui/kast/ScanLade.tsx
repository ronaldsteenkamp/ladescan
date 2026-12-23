/** Koppeling tussen het scanscherm en de ladekast: de strook "Lade A-14 · 12 dozen" en terug naar "Lade klaar". */
import { Check } from 'lucide-preact';
import { dozenInTelling } from '../../lib/counting';
import { meldFout } from '../../lib/fouten';
import { werkIndelingBij } from '../../lib/indeling';
import { getLade, ladeStand, scanVakkenVan } from '../../lib/kast';
import { alleProducten } from '../../lib/products';
import { getInstellingen } from '../../lib/settings';
import type { Vak } from '../../lib/types';
import { I } from '../ds';
import { useQuery } from '../common';

/** Hoort de scan bij een lade van de ladekast? Dan de vakindeling bijwerken en naar "Lade klaar". Geeft true als dat gebeurt. */
export function naarLadeKlaar(): boolean {
  const { actieveLadeId: id, actieveTellingId: tid } = getInstellingen();
  if (!id) return false;
  void (async () => {
    // lukt de indeling niet, dan is de telling nog steeds goed
    if (tid) await werkIndelingBij(id, tid).catch((e) => meldFout('het maken van de vakindeling', e));
    const l = await getLade(id);
    if (l) location.hash = `#/kast/klaar/${encodeURIComponent(l.nummer)}`;
  })().catch((e) => meldFout('het afronden van de lade', e));
  return true;
}

export function LadeStrook(props: { ladeId: string; tellingId?: string; vakLijst: Vak[]; onAfronden: () => void }) {
  const info = useQuery(
    async () => {
      const lade = await getLade(props.ladeId);
      if (!lade || !props.tellingId) return undefined;
      const ids = new Set(scanVakkenVan(props.vakLijst, lade.nummer).map((v) => v.id));
      const dozen = (await dozenInTelling(props.tellingId)).filter((d) => ids.has(d.vakId));
      const producten = await alleProducten();
      const s = getInstellingen();
      const stand = ladeStand(
        lade,
        dozen,
        (d) => (d.gtin ? producten.get(d.gtin) : undefined),
        { waarde: s.termijnWaarde, eenheid: s.termijnEenheid },
        true,
      );
      const vakken = [...stand.kolommen[0], ...stand.kolommen[1]];
      return { nummer: lade.nummer, dozen: dozen.length, gevuld: vakken.filter((v) => v.dozen.length).length, totaal: vakken.length };
    },
    [props.ladeId, props.tellingId, props.vakLijst.length],
    undefined,
  );
  if (!info) return null;
  return (
    <div class="scan-lade-strook" role="status">
      <p>
        <strong>Lade {info.nummer}</strong> · {info.dozen} {info.dozen === 1 ? 'doos' : 'dozen'}
        {info.totaal > 0 && ` · ${info.gevuld} van ${info.totaal} vakken`}
      </p>
      <button type="button" class="pil pil-hoofd pil-klein" onClick={props.onAfronden}>
        <I als={Check} maat={18} />
        <span>Lade afronden</span>
      </button>
    </div>
  );
}
