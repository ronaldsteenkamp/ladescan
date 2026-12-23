/** Gegevens voor de ladekast-schermen: kast, laden en per lade de stand in de actieve telling. */
import { useMemo } from 'preact/hooks';
import { dozenInTelling, nieuweTelling, nieuwVak, tellingen, vakken } from '../../lib/counting';
import { alleKasten, ladenVan, ladeStand, noemVakken, scanVakkenVan, type DoosProduct, type LadeStand } from '../../lib/kast';
import { alleProducten, type ProductInfo } from '../../lib/products';
import { getInstellingen, setInstellingen, useInstellingen } from '../../lib/settings';
import { leesVakNaam } from '../../lib/lade';
import type { Doos, Kast, Lade, Vak } from '../../lib/types';
import { useQuery, vandaagNaam } from '../common';

export interface KastGegevens {
  geladen: boolean;
  kasten: Kast[];
  kast?: Kast;
  laden: Lade[];
  standen: Map<string, LadeStand>;
  /** doosjes per lade-id in de actieve telling */
  dozenPerLade: Map<string, Doos[]>;
  productVan: (d: Doos) => DoosProduct | undefined;
  producten: Map<string, ProductInfo>;
}

interface Ruw {
  geladen: boolean;
  kasten: Kast[];
  laden: Lade[];
  vakken: Vak[];
  dozen: Doos[];
}

export function useKast(): KastGegevens {
  const inst = useInstellingen();
  const tid = inst.actieveTellingId;
  const ruw = useQuery<Ruw>(
    async () => {
      const kasten = await alleKasten();
      const kast = kasten.find((k) => k.id === getInstellingen().actieveKastId) ?? kasten[0];
      const [laden, vk, dozen] = await Promise.all([
        kast ? ladenVan(kast.id) : Promise.resolve([]),
        tid ? vakken(tid) : Promise.resolve([]),
        tid ? dozenInTelling(tid) : Promise.resolve([]),
      ]);
      return { geladen: true, kasten, laden, vakken: vk, dozen };
    },
    [tid, inst.actieveKastId],
    { geladen: false, kasten: [], laden: [], vakken: [], dozen: [] },
  );
  const producten = useQuery(alleProducten, [], new Map<string, ProductInfo>());
  const termijn = useMemo(() => ({ waarde: inst.termijnWaarde, eenheid: inst.termijnEenheid }), [inst.termijnWaarde, inst.termijnEenheid]);

  return useMemo(() => {
    const kast = ruw.kasten.find((k) => k.id === inst.actieveKastId) ?? ruw.kasten[0];
    const productVan = (d: Doos): DoosProduct | undefined =>
      d.gtin ? (producten.get(d.gtin) ?? { gtin: d.gtin, naam: `Onbekend (GTIN ${d.gtin})` }) : undefined;
    const standen = new Map<string, LadeStand>();
    const dozenPerLade = new Map<string, Doos[]>();
    const laden = ruw.laden.map((l) => noemVakken(l, productVan));
    for (const l of laden) {
      const sv = scanVakkenVan(ruw.vakken, l.nummer);
      const ids = new Set(sv.map((v) => v.id));
      const dz = ruw.dozen.filter((d) => ids.has(d.vakId));
      dozenPerLade.set(l.id, dz);
      standen.set(l.id, ladeStand(l, dz, productVan, termijn, sv.length > 0 && dz.length > 0, new Date(), tid));
    }
    return { geladen: ruw.geladen, kasten: ruw.kasten, kast, laden, standen, dozenPerLade, productVan, producten };
  }, [ruw, producten, termijn, inst.actieveKastId, tid]);
}

/**
 * Een lade gaan scannen: zorgt voor een actieve telling en het eerste scan-vak van deze lade
 * ("Lade A-14 – vak 1"), en opent het bestaande scanscherm. Na "Lade klaar" gaat de app terug naar de kast.
 */
async function startLadeScan(lade: Lade): Promise<void> {
  let tid = getInstellingen().actieveTellingId;
  const lijst = await tellingen();
  const t = lijst.find((x) => x.id === tid);
  if (!t || t.afgerond) tid = (await nieuweTelling(vandaagNaam())).id;
  const bestaand = scanVakkenVan(await vakken(tid!), lade.nummer);
  const eerste = bestaand.sort((a, b) => a.volgorde - b.volgorde)[0] ?? (await nieuwVak(tid!, `Lade ${lade.nummer} – vak 1`));
  setInstellingen({ actieveTellingId: tid, actiefVakId: eerste.id, actieveLadeId: lade.id, actieveKastId: lade.kastId });
  location.hash = '#/scan';
}

/** "Verder met lade A-02": terug naar het vak waar je was; staat er een ander vak actief, dan vanaf het eerste vak van de lade. */
export async function verderMetLade(lade: Lade): Promise<void> {
  const { actieveTellingId: tid, actiefVakId } = getInstellingen();
  const inLade = tid ? scanVakkenVan(await vakken(tid), lade.nummer) : [];
  if (inLade.some((v) => v.id === actiefVakId)) location.hash = '#/scan';
  else await startLadeScan(lade);
}

/**
 * Scannen vanuit Telling. Hoort het vak bij een lade van een ladekast, dan is dat de lade die je scant (met *Lade afronden*);
 * een los vak hoort bij geen lade, ook niet bij de lade waar je eerder mee bezig was.
 */
export async function startVakScan(vak?: Vak): Promise<void> {
  const nummer = vak && leesVakNaam(vak.naam)?.lade.toLowerCase();
  const laden = nummer ? (await Promise.all((await alleKasten()).map((k) => ladenVan(k.id)))).flat() : [];
  const lade = laden.find((l) => l.nummer.toLowerCase() === nummer);
  setInstellingen({ actiefVakId: vak?.id, actieveLadeId: lade?.id, ...(lade && { actieveKastId: lade.kastId }) });
  location.hash = '#/scan';
}
