/** Gegevens van het scanscherm: zorgt dat er een telling en een vak is en leest vak, doosjes en producten. */
import { useEffect } from 'preact/hooks';
import { dozenInVak, nieuweTelling, tellingen, vakken } from '../../lib/counting';
import { getDb } from '../../lib/db';
import { getProduct, type ProductInfo } from '../../lib/products';
import { getInstellingen, setInstellingen } from '../../lib/settings';
import type { Doos, Vak } from '../../lib/types';
import { useQuery, vandaagNaam } from '../common';

export function useScanGegevens(tellingId: string | undefined, vakId: string | undefined, geenVak: () => void) {
  // Zorg dat er een telling en een vak is
  useEffect(() => {
    let weg = false;
    void (async () => {
      let tid = getInstellingen().actieveTellingId;
      const alle = await tellingen();
      if (!tid || !alle.some((t) => t.id === tid)) {
        tid = alle[0]?.id ?? (await nieuweTelling(vandaagNaam())).id;
        // de nieuwe telling start dit effect opnieuw; hier doorgaan zou het labelscherm twee keer openen
        return setInstellingen({ actieveTellingId: tid, actiefVakId: undefined });
      }
      const vakVooraf = getInstellingen().actiefVakId;
      const vk = await vakken(tid);
      // intussen weg, of zelf al een vak gekozen: dan is deze lijst verouderd
      if (weg || getInstellingen().actiefVakId !== vakVooraf) return;
      if (!vk.some((v) => v.id === getInstellingen().actiefVakId)) {
        if (vk.length) setInstellingen({ actiefVakId: vk[vk.length - 1].id });
        else geenVak();
      }
    })();
    return () => {
      weg = true;
    };
  }, [tellingId]);

  const tellingInfo = useQuery(
    async () => (tellingId ? (await tellingen()).find((t) => t.id === tellingId) : undefined),
    [tellingId],
    undefined,
  );
  const vakLijst = useQuery(() => (tellingId ? vakken(tellingId) : Promise.resolve([])), [tellingId], [] as Vak[]);
  const vak = vakLijst.find((v) => v.id === vakId);
  const vakDozen = useQuery(() => (vakId ? dozenInVak(vakId) : Promise.resolve([])), [vakId], [] as Doos[]);
  const producten = useQuery(
    async () => {
      const m = new Map<string, ProductInfo>();
      for (const d of vakDozen) if (d.gtin && !m.has(d.gtin)) m.set(d.gtin, await getProduct(d.gtin));
      return m;
    },
    [vakDozen],
    new Map(),
  );

  /** bewaarde vakfoto's van dit vak (alleen als foto's bewaren aan staat) */
  const fotoAantal = useQuery(async () => (vakId ? (await getDb()).countFromIndex('fotos', 'vak', vakId) : 0), [vakId], 0);

  return { tellingInfo, alleenLezen: !!tellingInfo?.afgerond, vak, vakLijst, vakDozen, producten, fotoAantal };
}
