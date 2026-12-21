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
import { DREMPEL, getInstellingen } from './settings';
import type { AiTaak, Doos, DoosPlek, Foto } from './types';
import { zetInWachtrij as wachtrijToevoegen } from './aiwachtrij';
import { bewaarFoto } from './fotobewaren';
import { leesVakNaam, normLadeBereik, vakNaam } from './lade';
import { plekVan, schoneVakken } from './schotjes';
import {
  kiesTeVervangen,
  matchProduct,
  nieuweZonderCode,
  ONBEKEND,
  productSleutel,
  verwerkOordeel,
  zonderDubbele,
  type ZonderCodeVondst,
} from './vakanalyse';
import type { Detectie, Scanner } from '../scan/scanner';
import { gtinVoorstellen, koppelUitAntwoord, type Koppeltelling } from './gtinkoppeling';

export interface GenummerdeCode {
  nr: number;
  hoeken: Punt[];
  text: string;
  doosId?: string;
  naam?: string;
  gtin?: string;
  /** GTIN onbekend of zonder ZI-nummer: de AI leest de opdruk om te kunnen koppelen */
  lezen?: boolean;
  /** al geteld in een ander vak: krijgt wel een nummer (anders telt de AI het nog eens), maar telt hier niet mee */
  elders?: boolean;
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
    let elders = false;
    const sleutel = boxKey(r.data);
    if (tellingId && vakId) {
      if (sleutel) {
        const u = await registreerScan(r.data, tellingId, vakId);
        // ook een doosje uit een ander vak krijgt een nummer: anders ziet de AI het als doosje zonder code en telt het dubbel
        if (u.soort !== 'bevestig_ean') doosId = u.doos.id;
        elders = u.soort === 'ander_vak';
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
      ...(elders ? { elders } : {}),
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
  // hoort het vak bij een lade van de ladekast (A-02), dan blijft het daar: hernoemd raakt de lade zijn doosjes kwijt
  const huidig = leesVakNaam(v.naam)?.lade.toLowerCase();
  if (huidig && (await db.getAll('laden')).some((l) => l.nummer.toLowerCase() === huidig)) return undefined;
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

/** Alle vakken (foto's) van dezelfde lade; een los vak staat op zichzelf. */
async function vakkenInLade(vakId: string): Promise<{ ids: Set<string>; foto: number }> {
  const db = await getDb();
  const v = await db.get('vakken', vakId);
  const info = v && leesVakNaam(v.naam);
  if (!v || !info) return { ids: new Set([vakId]), foto: 1 };
  const alle = await db.getAllFromIndex('vakken', 'telling', v.tellingId);
  const lade = info.lade.toLowerCase();
  return { ids: new Set(alle.filter((x) => leesVakNaam(x.naam)?.lade.toLowerCase() === lade).map((x) => x.id)), foto: info.nr };
}

/**
 * Verwerkt een (gecontroleerd) AI-antwoord: elastiek per nummer en doosjes zonder code.
 * Elk doosje wordt in één transactie gelezen en geschreven: is het intussen verplaatst, dan blijft het in het
 * nieuwe vak; is het intussen verwijderd (of vervangen door een gescande code), dan komt het niet terug.
 */
export async function pasAnalyseToe(
  a: VakAntwoord,
  nrNaarDoos: Record<number, string>,
  opties: { tellingId?: string; vakId?: string; fotoId?: string; nrPlek?: Record<number, Punt> },
): Promise<ZonderCodeWeergave[]> {
  const db = await getDb();
  const drempel = DREMPEL;
  const nrPlek = opties.nrPlek ?? {};
  const lade = opties.vakId ? await vakkenInLade(opties.vakId) : undefined;
  const schotvakken = schoneVakken(a.vakken);
  /** plek volgens de schotjes; wat op een eerdere foto (het eerste vak) al is bepaald, blijft staan */
  const metPlek = (punt: Punt | undefined, oud?: DoosPlek): DoosPlek | undefined => {
    if (!punt || !lade || (oud && oud.foto < lade.foto)) return oud;
    return plekVan(punt, schotvakken, lade.foto) ?? oud;
  };
  for (const o of a.doosjes_met_nummer) {
    const id = nrNaarDoos[o.nr];
    if (!id) continue;
    await wijzigDoos(id, (d) => {
      const patch = verwerkOordeel(d, o, drempel);
      const fotoIds = opties.fotoId ? [...new Set([...(d.fotoIds ?? []), opties.fotoId])] : d.fotoIds;
      const plek = metPlek(nrPlek[o.nr], d.plek);
      return { ...d, ...(patch ?? {}), fotoIds, ...(plek ? { plek } : {}) };
    });
  }

  const producten = [...(await alleProducten()).values()];
  let weergave = zonderCodeWeergave(a, producten, drempel);
  if (opties.tellingId && opties.vakId && lade && a.doosjes_zonder_code.length) {
    const perGtin = new Map(producten.filter((p) => !p.onbekend).map((p) => [p.gtin, p]));
    // onbekende GTIN: de naam die de AI eerder van de opdruk las
    const gelezenVan = new Map((await gtinVoorstellen()).map((v) => [v.gtin, v.gelezen]));
    const sleutelVan = (d: Doos) =>
      productSleutel({ gtin: d.gtin, gelezen: d.gelezen ?? gelezenVan.get(d.gtin ?? '') }, d.gtin ? perGtin.get(d.gtin)?.naam : undefined);
    const vondsten: ZonderCodeVondst[] = a.doosjes_zonder_code.map((item) => {
      const product = matchProduct(item, producten);
      const gelezen = { naam: item.naam, sterkte: item.sterkte, verpakking: item.verpakking, rvg: item.rvg };
      return { item, product, sleutel: productSleutel({ gtin: product?.gtin, gelezen }, product?.naam) };
    });
    // lezen wat er al ligt en nieuwe doosjes toevoegen in één transactie: twee analyses tegelijk maken geen dubbele
    const tx = db.transaction('dozen', 'readwrite');
    // de hele lade: hetzelfde doosje staat vaak ook op de foto van het vak ernaast
    const inLade: Doos[] = [];
    for (const id of lade.ids) inLade.push(...(await tx.store.index('vak').getAll(id)));
    // een onleesbaar doosje in een ander vak zegt niets over dit vak
    const bestaand = inLade.filter((d) => d.vakId === opties.vakId || sleutelVan(d) !== ONBEKEND);
    const perId = new Map(inLade.map((d) => [d.id, d]));
    const genummerd = new Map<string, number>();
    const nummers: { x: number; y: number; sleutel: string }[] = [];
    for (const [nr, id] of Object.entries(nrNaarDoos)) {
      const d = perId.get(id);
      if (!d) continue;
      const sleutel = sleutelVan(d);
      genummerd.set(sleutel, (genummerd.get(sleutel) ?? 0) + 1);
      const punt = nrPlek[Number(nr)];
      if (punt) nummers.push({ ...punt, sleutel });
    }
    const uniek = zonderDubbele(vondsten, nummers);
    weergave = weergave.filter((w) => uniek.some((v) => v.item.box === w.box));
    for (const v of nieuweZonderCode(bestaand, uniek, sleutelVan, genummerd)) {
      const [bx, by, bb, bh] = v.item.box;
      const plek = metPlek({ x: bx + bb / 2, y: by + bh / 2 });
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
        ...(plek ? { plek } : {}),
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

/** Een net gescande code vervangt een open "zonder code"-doosje van hetzelfde product: eerst in dit vak, anders elders in de lade. */
export async function vervangZonderCode(
  vakId: string,
  product: ProductInfo,
  puntPct?: { x: number; y: number },
): Promise<Doos | undefined> {
  const db = await getDb();
  const { ids } = await vakkenInLade(vakId);
  // kiezen en verwijderen in één transactie: twee codes tegelijk vervangen nooit hetzelfde doosje
  const tx = db.transaction('dozen', 'readwrite');
  const openIn = async (id: string) => (await tx.store.index('vak').getAll(id)).filter((d) => d.soort === 'zonder_code');
  let weg = kiesTeVervangen(await openIn(vakId), product, puntPct);
  for (const id of ids) if (!weg && id !== vakId) weg = kiesTeVervangen(await openIn(id), product);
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
  const nrPlek: Record<number, Punt> = {};
  for (const c of codes) {
    const m = middelpunt(c.hoeken);
    nrPlek[c.nr] = { x: (m.x / beeld.width) * 100, y: (m.y / beeld.height) * 100 };
  }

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
      nummers: codes.map((c) => ({ nr: c.nr, doosId: c.doosId, ...nrPlek[c.nr] })),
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
        nrPlek,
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
      ? await pasAnalyseToe(antwoord, nrNaarDoos, { tellingId: opties.tellingId, vakId: opties.vakId, fotoId, nrPlek })
      : zonderCodeWeergave(antwoord, [...(await alleProducten()).values()], DREMPEL);
    await zetFoto({ aiStatus: 'klaar', analyse: antwoord });
    // onbekende GTIN's koppelen aan de hand van de opdruk (bij tellen en in de koppelmodus, niet op de testpagina)
    const koppeling = (opties.koppelen ?? opslaan) ? await koppelUitAntwoord(antwoord, nrNaarGtin, DREMPEL) : undefined;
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
