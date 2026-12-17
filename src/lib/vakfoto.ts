/**
 * Vakfoto: codes lezen in de foto, nummers tekenen, naar de AI sturen en het antwoord verwerken.
 * Werkt de AI niet, dan krijgen de doosjes "aangebroken: onbekend" en blijft het tellen gewoon werken.
 */
import { aiStaat, TijdelijkeFout, vraagAnalyse } from './ai';
import type { VakAntwoord, VakContext } from './aiSchema';
import { annoteer, middelpunt, verkleind, type Nummer, type Punt } from './beeld';
import { registreerScan, updateDoos, wijzigDoos } from './counting';
import { dataChanged, getDb, uid } from './db';
import { boxKey, parseCode } from './gs1';
import { alleProducten, getProduct, type ProductInfo } from './products';
import { getInstellingen } from './settings';
import type { AiTaak, Doos, Foto } from './types';
import { zetInWachtrij as wachtrijToevoegen } from './aiwachtrij';
import { bewaarFoto } from './fotobewaren';
import { leesVakNaam, normLadeBereik, vakNaam } from './lade';
import { kiesTeVervangen, matchProduct, nieuweZonderCode, verwerkOordeel, zonderCodeSleutel, type ZonderCodeVondst } from './vakanalyse';
import type { Detectie, Scanner } from '../scan/scanner';
import { koppelUitAntwoord, type Koppeltelling } from './gtinkoppeling';

export interface GenummerdeCode {
  nr: number;
  hoeken: Punt[];
  text: string;
  doosId?: string;
  naam?: string;
  gtin?: string;
  /** GTIN onbekend of zonder ZI-nummer: de AI leest de opdruk om te kunnen koppelen */
  lezen?: boolean;
}

export interface ZonderCodeWeergave {
  box: number[];
  naam: string;
  elastiek: boolean;
  zekerheid: number;
  doosId?: string;
  /** naam van het product als het aan de opdruk is herkend (dan hoeft het niet omgedraaid) */
  herkend?: string;
}

export interface VakfotoResultaat {
  fotoId?: string;
  /** afmetingen van het werkbeeld waarin de codes zijn gelezen */
  breedte: number;
  hoogte: number;
  codes: GenummerdeCode[];
  zonderCode: ZonderCodeWeergave[];
  aiStatus: 'klaar' | 'wacht' | 'fout' | 'geen_ai';
  melding?: string;
  /** geannoteerde foto zoals verstuurd (voor de testpagina) */
  beeld: Blob;
  antwoord?: VakAntwoord;
  duurMs: number;
  pogingen?: number;
  /** onbekende GTIN's die na deze foto zijn gekoppeld of als voorstel klaarstaan */
  koppeling?: Koppeltelling;
}

const WERK_MAX = 2600;

/** Verkleint grote foto's (12 MP) tot een werkbaar formaat. */
export async function werkbeeld(bron: ImageBitmap): Promise<ImageBitmap> {
  const s = Math.min(1, WERK_MAX / Math.max(bron.width, bron.height));
  if (s >= 1) return bron;
  return createImageBitmap(bron, {
    resizeWidth: Math.round(bron.width * s),
    resizeHeight: Math.round(bron.height * s),
    resizeQuality: 'high',
  });
}

/** Leesvolgorde: rij voor rij, van links naar rechts. */
export function nummerVolgorde(dets: Detectie[], hoogte: number): Detectie[] {
  const rij = hoogte / 8;
  return [...dets].sort((a, b) => {
    const pa = middelpunt(a.hoeken),
      pb = middelpunt(b.hoeken);
    const ra = Math.floor(pa.y / rij),
      rb = Math.floor(pb.y / rij);
    return ra !== rb ? ra - rb : pa.x - pb.x;
  });
}

/** Koppelt de codes in de foto aan doosjes in dit vak (registreert nieuwe codes meteen). */
async function koppelCodes(
  dets: Detectie[],
  hoogte: number,
  tellingId: string | undefined,
  vakId: string | undefined,
): Promise<GenummerdeCode[]> {
  const db = await getDb();
  const vakDozen = vakId ? await db.getAllFromIndex('dozen', 'vak', vakId) : [];
  const eanPerGtin = new Map<string, Doos[]>();
  for (const d of vakDozen.filter((x) => x.soort === 'ean').sort((a, b) => a.gescand - b.gescand)) {
    eanPerGtin.set(d.gtin!, [...(eanPerGtin.get(d.gtin!) ?? []), d]);
  }
  const uit: GenummerdeCode[] = [];
  const gezien = new Set<string>();
  let nr = 0;
  for (const det of nummerVolgorde(dets, hoogte)) {
    if (gezien.has(det.text)) continue;
    gezien.add(det.text);
    const r = parseCode(det.text);
    if (!r.ok) continue;
    const p = await getProduct(r.data.gtin);
    let doosId: string | undefined;
    const sleutel = boxKey(r.data);
    if (tellingId && vakId) {
      if (sleutel) {
        const u = await registreerScan(r.data, tellingId, vakId);
        if (u.soort === 'ander_vak') continue; // staat in een ander vak: niet beoordelen
        if (u.soort === 'nieuw' || u.soort === 'al_gescand') doosId = u.doos.id;
        if (u.soort === 'nieuw') await vervangZonderCode(vakId, p);
      } else {
        doosId = eanPerGtin.get(r.data.gtin)?.shift()?.id;
      }
    }
    uit.push({
      nr: ++nr,
      hoeken: det.hoeken,
      text: det.text,
      doosId,
      naam: p.onbekend ? undefined : p.naam,
      gtin: r.data.gtin,
      lezen: !p.zi || undefined,
    });
  }
  return uit;
}

/** Zet doosjes die nog geen oordeel hebben op "aangebroken: onbekend". */
async function markeerOnbekend(ids: (string | undefined)[]): Promise<void> {
  for (const id of ids) {
    if (id) await wijzigDoos(id, (d) => (d.status === 'nieuw' ? { ...d, status: 'onbekend' } : undefined));
  }
}

/** Doosjes zonder code voor de weergave, met het product als dat aan de opdruk is herkend. */
export function zonderCodeWeergave(a: VakAntwoord, producten: ProductInfo[], drempel: number): ZonderCodeWeergave[] {
  return a.doosjes_zonder_code.map((z) => {
    const p = z.product_zekerheid >= drempel ? matchProduct(z, producten) : undefined;
    return { box: z.box, naam: p?.naam ?? (z.naam || 'onbekend product'), elastiek: z.elastiek, zekerheid: z.zekerheid, herkend: p?.naam };
  });
}

/**
 * Ladeletters uit de vakfoto: heeft het vak nog geen lade-/vaklabel, dan krijgt het de naam "Lade EMTR – vak N".
 * Geeft de ladenaam terug als die is toegepast.
 */
export async function noemVakNaarLade(vakId: string, ladeLabel: string): Promise<string | undefined> {
  const lade = normLadeBereik(ladeLabel);
  if (!lade) return undefined;
  const db = await getDb();
  const v = await db.get('vakken', vakId);
  if (!v || v.label) return undefined;
  const nr = leesVakNaam(v.naam)?.nr ?? 1;
  let naam = vakNaam(lade, nr);
  const alle = await db.getAllFromIndex('vakken', 'telling', v.tellingId);
  if (alle.some((x) => x.id !== v.id && x.naam === naam)) {
    const hoogste = Math.max(
      0,
      ...alle
        .map((x) => leesVakNaam(x.naam))
        .filter((x) => x?.lade === lade)
        .map((x) => x!.nr),
    );
    naam = vakNaam(lade, hoogste + 1);
  }
  await db.put('vakken', { ...v, naam, label: `lade:${lade}` });
  dataChanged();
  return lade;
}

/**
 * Verwerkt een (gecontroleerd) AI-antwoord: elastiek per nummer en doosjes zonder code.
 * Elk doosje wordt in één transactie gelezen en geschreven: is het intussen verplaatst, dan blijft het in het
 * nieuwe vak; is het intussen verwijderd (of vervangen door een gescande code), dan komt het niet terug.
 */
export async function pasAnalyseToe(
  a: VakAntwoord,
  nrNaarDoos: Record<number, string>,
  opties: { tellingId?: string; vakId?: string; fotoId?: string },
): Promise<ZonderCodeWeergave[]> {
  const db = await getDb();
  const drempel = getInstellingen().drempel;
  for (const o of a.doosjes_met_nummer) {
    const id = nrNaarDoos[o.nr];
    if (!id) continue;
    await wijzigDoos(id, (d) => {
      const patch = verwerkOordeel(d, o, drempel);
      const fotoIds = opties.fotoId ? [...new Set([...(d.fotoIds ?? []), opties.fotoId])] : d.fotoIds;
      return { ...d, ...(patch ?? {}), fotoIds };
    });
  }

  const producten = [...(await alleProducten()).values()];
  const weergave = zonderCodeWeergave(a, producten, drempel);
  if (opties.tellingId && opties.vakId && a.doosjes_zonder_code.length) {
    const perGtin = new Map(producten.map((p) => [p.gtin, p]));
    const sleutelVan = (d: Doos) => zonderCodeSleutel(d, d.gtin ? perGtin.get(d.gtin)?.zi : undefined);
    const vondsten: ZonderCodeVondst[] = a.doosjes_zonder_code.map((item) => {
      const product = matchProduct(item, producten);
      const gelezen = { naam: item.naam, sterkte: item.sterkte, verpakking: item.verpakking, rvg: item.rvg };
      return { item, product, sleutel: zonderCodeSleutel({ gtin: product?.gtin, gelezen }, product?.zi) };
    });
    // lezen wat er al ligt en nieuwe doosjes toevoegen in één transactie: twee analyses tegelijk maken geen dubbele
    const tx = db.transaction('dozen', 'readwrite');
    const bestaand = (await tx.store.index('vak').getAll(opties.vakId)).filter((d) => d.soort === 'zonder_code');
    for (const v of nieuweZonderCode(bestaand, vondsten, sleutelVan)) {
      const twijfel = v.item.zekerheid < drempel;
      const status = twijfel ? 'twijfel' : v.item.elastiek ? 'aangebroken' : 'vol';
      const d: Doos = {
        id: uid(),
        tellingId: opties.tellingId,
        vakId: opties.vakId,
        soort: 'zonder_code',
        gtin: v.product?.gtin,
        status,
        statusZekerheid: v.item.zekerheid,
        elastiek: v.item.elastiek,
        telStatus: status === 'aangebroken' ? 'wachtrij' : 'niet_nodig',
        gescand: Date.now(),
        box: v.item.box,
        herkendAanOpdruk: !!v.product && v.item.product_zekerheid >= drempel,
        gelezen: { naam: v.item.naam, sterkte: v.item.sterkte, verpakking: v.item.verpakking, rvg: v.item.rvg },
        fotoIds: opties.fotoId ? [opties.fotoId] : [],
      };
      await tx.store.put(d);
      const w = weergave.find((x) => x.box === v.item.box);
      if (w) w.doosId = d.id;
    }
    await tx.done;
  }
  dataChanged();
  return weergave;
}

/** Een net gescande code vervangt een open "zonder code"-doosje van hetzelfde product in dit vak. */
export async function vervangZonderCode(
  vakId: string,
  product: ProductInfo,
  puntPct?: { x: number; y: number },
): Promise<Doos | undefined> {
  const db = await getDb();
  // kiezen en verwijderen in één transactie: twee codes tegelijk vervangen nooit hetzelfde doosje
  const tx = db.transaction('dozen', 'readwrite');
  const open = (await tx.store.index('vak').getAll(vakId)).filter((d) => d.soort === 'zonder_code');
  const weg = open.length ? kiesTeVervangen(open, product, puntPct) : undefined;
  if (weg) await tx.store.delete(weg.id);
  await tx.done;
  if (weg) dataChanged();
  return weg;
}

/**
 * Volledige vakfoto-analyse. Met `tellingId`/`vakId` wordt het resultaat opgeslagen;
 * zonder (testpagina) wordt alleen geanalyseerd.
 */
export async function analyseerVakfoto(
  bron: ImageBitmap,
  scanner: Scanner,
  opties: {
    tellingId?: string;
    vakId?: string;
    metAi?: boolean;
    /** onbekende GTIN's koppelen aan de hand van de opdruk (standaard: alleen als het resultaat wordt opgeslagen) */
    koppelen?: boolean;
    /** koppelmodus: de AI alleen vragen als er een onbekende GTIN in beeld is */
    alleenBijOnbekend?: boolean;
  } = {},
): Promise<VakfotoResultaat> {
  const t0 = performance.now();
  const beeld = await werkbeeld(bron);
  const dets = await scanner.leesBeeld(beeld);
  const codes = await koppelCodes(dets, beeld.height, opties.tellingId, opties.vakId);
  const nummers: Nummer[] = codes.map((c) => ({ nr: c.nr, hoeken: c.hoeken }));
  const geannoteerd = await annoteer(beeld, nummers);
  const context: VakContext = { nummers: codes.map((c) => ({ nr: c.nr, naam: c.naam, ...(c.lezen ? { lezen: true } : {}) })) };
  const nrNaarDoos: Record<number, string> = {};
  for (const c of codes) if (c.doosId) nrNaarDoos[c.nr] = c.doosId;
  const nrNaarGtin: Record<number, string> = {};
  for (const c of codes) if (c.gtin && c.lezen) nrNaarGtin[c.nr] = c.gtin;

  const basis = { breedte: beeld.width, hoogte: beeld.height, codes, zonderCode: [] as ZonderCodeWeergave[], beeld: geannoteerd.blob };
  const opslaan = !!(opties.tellingId && opties.vakId);

  // Foto lokaal bewaren (verkleind) om later terug te kijken
  let fotoId: string | undefined;
  if (opslaan && getInstellingen().fotosBewaren) {
    const db = await getDb();
    const bm = await createImageBitmap(geannoteerd.blob);
    const foto: Foto = {
      id: uid(),
      tellingId: opties.tellingId!,
      vakId: opties.vakId!,
      gemaakt: Date.now(),
      soort: 'vak',
      blob: await verkleind(bm, 1280, 0.72),
      breedte: geannoteerd.breedte,
      hoogte: geannoteerd.hoogte,
      nummers: codes.map((c) => {
        const m = middelpunt(c.hoeken);
        return { nr: c.nr, doosId: c.doosId, x: (m.x / beeld.width) * 100, y: (m.y / beeld.height) * 100 };
      }),
      aiStatus: 'wacht',
    };
    if (await bewaarFoto(db, foto)) fotoId = foto.id;
  }
  const zetFoto = (patch: Partial<Foto>) => wijzigFoto(fotoId, patch);

  if (opties.alleenBijOnbekend && !codes.some((c) => c.lezen)) {
    return {
      ...basis,
      fotoId,
      aiStatus: 'geen_ai',
      melding: codes.length ? 'Alle codes op deze foto zijn al bekend.' : 'Geen DataMatrix-code gevonden op deze foto.',
      duurMs: performance.now() - t0,
    };
  }

  const staat = aiStaat();
  if (opties.metAi === false || staat === 'geen_instelling') {
    await markeerOnbekend(codes.map((c) => c.doosId));
    await zetFoto({ aiStatus: 'geen_ai' });
    return {
      ...basis,
      fotoId,
      aiStatus: 'geen_ai',
      melding: 'Analyse staat uit: vol of aangebroken is onbekend en verkeerd liggende doosjes worden niet gezocht.',
      duurMs: performance.now() - t0,
    };
  }

  const zetInWachtrij = async (reden: string): Promise<VakfotoResultaat> => {
    await markeerOnbekend(codes.map((c) => c.doosId));
    if (opslaan) {
      const taak: AiTaak = {
        id: uid(),
        gemaakt: Date.now(),
        soort: 'vak',
        fotoId: fotoId ?? '',
        tellingId: opties.tellingId!,
        vakId: opties.vakId!,
        beeld: geannoteerd.blob,
        context,
        nrNaarDoos,
        nrNaarGtin,
        pogingen: 0,
      };
      if (!(await wachtrijToevoegen(taak))) {
        await zetFoto({ aiStatus: 'fout', aiFout: 'Wachtrij vol' });
        return {
          ...basis,
          fotoId,
          aiStatus: 'fout',
          melding: `${reden} De wachtrij voor de analyse is vol; vol of aangebroken blijft onbekend. Controleer de doosjes met de hand.`,
          duurMs: performance.now() - t0,
        };
      }
    }
    return {
      ...basis,
      fotoId,
      aiStatus: 'wacht',
      melding: `${reden} De analyse wordt verstuurd zodra er weer verbinding is.`,
      duurMs: performance.now() - t0,
    };
  };

  if (staat === 'offline') return zetInWachtrij('Geen verbinding.');
  try {
    const r = await vraagAnalyse('vak', geannoteerd.blob, context);
    if (!r.ok) {
      await markeerOnbekend(codes.map((c) => c.doosId));
      await zetFoto({ aiStatus: 'fout', aiFout: r.fout });
      return {
        ...basis,
        fotoId,
        aiStatus: 'fout',
        melding: `Analyse lukt nu niet (${r.fout}). De doosjes zijn wel geteld; controleer aangebroken doosjes zelf.`,
        duurMs: performance.now() - t0,
      };
    }
    const antwoord = r.antwoord as VakAntwoord;
    const zonderCode = opslaan
      ? await pasAnalyseToe(antwoord, nrNaarDoos, { tellingId: opties.tellingId, vakId: opties.vakId, fotoId })
      : zonderCodeWeergave(antwoord, [...(await alleProducten()).values()], getInstellingen().drempel);
    await zetFoto({ aiStatus: 'klaar', analyse: antwoord });
    // onbekende GTIN's koppelen aan de hand van de opdruk (bij tellen en in de koppelmodus, niet op de testpagina)
    const koppeling = (opties.koppelen ?? opslaan) ? await koppelUitAntwoord(antwoord, nrNaarGtin, getInstellingen().drempel) : undefined;
    const lade = opslaan ? await noemVakNaarLade(opties.vakId!, antwoord.lade_label) : normLadeBereik(antwoord.lade_label);
    const ladeMelding = lade ? `Ladeletters gelezen: ${lade}${opslaan ? ` (vak heet nu Lade ${lade})` : ''}` : undefined;
    return {
      ...basis,
      fotoId,
      zonderCode,
      aiStatus: 'klaar',
      antwoord,
      pogingen: r.pogingen,
      koppeling,
      melding: [ladeMelding, koppelMelding(koppeling)].filter(Boolean).join(' · ') || undefined,
      duurMs: performance.now() - t0,
    };
  } catch (e) {
    if (e instanceof TijdelijkeFout) return zetInWachtrij(e.message + '.');
    throw e;
  }
}

/** Korte melding na een vakfoto als er onbekende producten zijn gekoppeld of voorstellen klaarstaan. */
export function koppelMelding(k?: Koppeltelling): string | undefined {
  if (!k) return undefined;
  const delen: string[] = [];
  if (k.gekoppeld) delen.push(`${k.gekoppeld} onbekend${k.gekoppeld === 1 ? ' product' : 'e producten'} gekoppeld via de opdruk`);
  if (k.voorstellen)
    delen.push(`${k.voorstellen} ${k.voorstellen === 1 ? 'voorstel' : 'voorstellen'} om te koppelen (Instellingen → Productbestand)`);
  return delen.join(' · ') || undefined;
}

/** Foto bijwerken in één transactie. */
export async function wijzigFoto(fotoId: string | undefined, patch: Partial<Foto>): Promise<void> {
  if (!fotoId) return;
  const db = await getDb();
  const tx = db.transaction('fotos', 'readwrite');
  const f = await tx.store.get(fotoId);
  if (f) await tx.store.put({ ...f, ...patch });
  await tx.done;
}

export async function zetHandmatig(doosId: string, status: 'vol' | 'aangebroken'): Promise<void> {
  const db = await getDb();
  const d = await db.get('dozen', doosId);
  if (!d) return;
  const telStatus =
    status === 'aangebroken'
      ? d.telStatus === 'niet_nodig'
        ? 'wachtrij'
        : d.telStatus
      : d.telStatus === 'wachtrij'
        ? 'niet_nodig'
        : d.telStatus;
  await updateDoos(doosId, { status, handmatig: true, statusZekerheid: 1, telStatus });
}
