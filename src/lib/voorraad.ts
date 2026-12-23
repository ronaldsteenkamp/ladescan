/** De voorraad van één vak met de hand zetten: aantal vol en aangebroken, of alles weggegooid. */
import { TellingAfgerondFout } from './counting';
import { dataChanged, getDb, uid } from './db';
import { isAangebroken, scanVakkenVan } from './kast';
import { vakNaam } from './lade';
import type { Doos, Lade, LadeVak } from './types';

export interface OpenDoos {
  /** leeg: een nieuw aangebroken doosje */
  doosId?: string;
  /** losse tabletten; leeg als ze nog niet geteld zijn */
  aantal?: number;
}

/**
 * Zet het aantal volle en aangebroken doosjes van een vak; `dozen` zijn de doosjes die er nu in liggen. Eén transactie.
 * Eén vol minder en één aangebroken meer is hetzelfde doosje dat open is gegaan: datum en lot blijven dan bewaard.
 * Moet er een vol doosje weg, dan eerst een zonder code en daarna dat met de laatste vervaldatum: zo verdwijnt nooit ongemerkt een
 * waarschuwing voor een doosje dat misschien nog in de lade ligt.
 */
export async function zetVoorraad(
  lade: Lade,
  vak: LadeVak,
  tellingId: string,
  dozen: Doos[],
  naar: { vol: number; open: OpenDoos[] },
): Promise<void> {
  const nu = Date.now();
  const tx = (await getDb()).transaction(['tellingen', 'vakken', 'dozen', 'laden'], 'readwrite');
  if ((await tx.objectStore('tellingen').get(tellingId))?.afgerond) {
    tx.abort();
    await tx.done.catch(() => {});
    throw new TellingAfgerondFout();
  }
  const store = tx.objectStore('dozen');
  const hier = (await Promise.all(dozen.map((d) => store.get(d.id)))).filter((d): d is Doos => !!d);
  // achteraan: wat als eerste weg mag
  const vol = hier
    .filter((d) => !isAangebroken(d))
    .sort((a, b) => Number(!a.sleutel) - Number(!b.sleutel) || (a.expiry ?? '9').localeCompare(b.expiry ?? '9'));
  const open = hier.filter(isAangebroken);
  const blijft = new Set(naar.open.map((o) => o.doosId));
  const dicht = open.filter((d) => !blijft.has(d.id));

  const inTelling = await tx.objectStore('vakken').index('telling').getAll(tellingId);
  let scanVak = scanVakkenVan(inTelling, lade.nummer).sort((a, b) => a.volgorde - b.volgorde)[0];
  if (!scanVak) {
    scanVak = { id: uid(), tellingId, naam: vakNaam(lade.nummer, 1), volgorde: inTelling.length, gemaakt: nu };
    await tx.objectStore('vakken').put(scanVak);
  }
  const kolom = lade.kolommen[1].vakken.some((v) => v.id === vak.id) ? 1 : 0;
  const gtin = hier.find((d) => d.gtin)?.gtin ?? vak.gtins[0];
  const nieuw = (): Doos => ({
    id: uid(),
    tellingId,
    vakId: scanVak.id,
    soort: 'zonder_code',
    ...(gtin && { gtin, herkendAanOpdruk: true }),
    status: 'vol',
    handmatig: true,
    telStatus: 'niet_nodig',
    gescand: nu,
    ladeVak: vak.id,
    // opnieuw filmen vervangt wat met de hand is toegevoegd
    live: `${lade.id}:${kolom}`,
  });
  const geopend = (d: Doos, aantal?: number): Doos => ({
    ...d,
    status: 'aangebroken',
    handmatig: true,
    ...(aantal === undefined ? { telStatus: 'wachtrij' } : { telStatus: 'geteld', aantal, aantalHandmatig: true }),
  });

  let tekort = naar.vol - vol.length;
  for (const o of naar.open) {
    const d = o.doosId ? open.find((x) => x.id === o.doosId) : undefined;
    if (d) {
      if (o.aantal !== undefined && o.aantal !== d.aantal)
        await store.put({
          ...geopend(d, o.aantal),
          aantalAi: d.aantalAi ?? (d.aantalHandmatig ? undefined : d.aantal),
          telOpmerking: undefined,
        });
      continue;
    }
    if (tekort < 0) {
      tekort++;
      await store.put(geopend(vol.pop()!, o.aantal));
    } else await store.put(geopend(nieuw(), o.aantal));
  }
  for (const d of dicht) {
    if (tekort <= 0) {
      await store.delete(d.id);
      continue;
    }
    tekort--;
    const { aantal: _a, aantalAi: _i, aantalHandmatig: _h, aantalZekerheid: _z, telOpmerking: _o, ...rest } = d;
    await store.put({ ...rest, status: 'vol', handmatig: true, telStatus: 'niet_nodig' });
  }
  for (; tekort < 0; tekort++) await store.delete(vol.pop()!.id);
  for (; tekort > 0; tekort--) await store.put(nieuw());

  // leeg is iets anders dan nog niet geteld; het vak zelf blijft altijd staan
  const l = await tx.objectStore('laden').get(lade.id);
  if (l && naar.vol + naar.open.length === 0) {
    const kolommen = l.kolommen.map((k) => ({
      vakken: k.vakken.map((v) => (v.id === vak.id ? { ...v, leegIn: tellingId } : v)),
    })) as Lade['kolommen'];
    await tx.objectStore('laden').put({ ...l, kolommen });
  }
  await tx.done;
  dataChanged();
}
