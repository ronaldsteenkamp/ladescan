import { useEffect, useRef, useState } from 'preact/hooks';
import { dozenInVak, registreerScan, verplaatsDoos, verwijderDoos, voegEanToe, nieuweTelling, tellingen, vakken } from '../lib/counting';
import { onDataChanged } from '../lib/db';
import { termijnTekst, vervalStatus } from '../lib/expiry';
import { boxKey, formatExpiry, parseCode, type Gs1Data } from '../lib/gs1';
import { getProduct, type ProductInfo } from '../lib/products';
import { getInstellingen, setInstellingen, useInstellingen } from '../lib/settings';
import type { Doos, Vak } from '../lib/types';
import { signaal } from '../scan/feedback';
import { tekenOverlay, type OverlayItem } from '../scan/overlay';
import type { Detectie } from '../scan/scanner';
import { useCamera } from '../scan/useCamera';
import { ANDER_BEELD, eanMoetVragen, moetVakfotoMaken, STIL, type EanStand } from '../scan/beslissing';
import { foutTekst, logRegel, meldFout } from '../lib/fouten';
import { useOnline, useQuery, vandaagNaam } from './common';
import { ProductFormulier } from './product';
import {
  AnderVakSheet,
  EanVraagKaart,
  LabelModus,
  OmdraaiKaart,
  ScanInfo,
  ScanPaneel,
  ThtKaart,
  type AnderVak,
  type Banner,
  type EanVraag,
} from './scan/onderdelen';
import { aiStaat } from '../lib/ai';
import { Bewegingsmeter, maakFoto, middelpunt, pasToe, schatAfbeelding, type Afbeelding, type Punt } from '../lib/beeld';
import { analyseerVakfoto, vervangZonderCode, type VakfotoResultaat } from '../lib/vakfoto';
import { FotoBekijker } from './FotoBekijker';
import { herkenVaklabel } from '../lib/vaklabel';
import { VakKiezer } from './VakKiezer';
import {
  ArrowRight,
  Camera as CameraIc,
  CameraOff,
  ChevronDown,
  Clock,
  Flashlight,
  Images,
  Info,
  RotateCcw,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-preact';
import { Elastiek, I } from './ds';
import { wachtrijLengte } from '../lib/aiwachtrij';
import { moetOmdraaien } from '../lib/vakanalyse';

const ZICHTBAAR_MS = 450;
type RandSoort = 'ok' | 'binnenkort' | 'verlopen';
let bannerNr = 0;

interface LaatsteFoto {
  res: VakfotoResultaat;
  afb: Afbeelding;
  ref?: Uint8ClampedArray;
}

export function ScanScherm() {
  const inst = useInstellingen();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zaklampAan, setZaklampAan] = useState(false);
  /** wachtrij van THT-waarschuwingen; de eerste staat als kaart in beeld */
  const [waarsch, setWaarsch] = useState<Banner[]>([]);
  /** aantal doosjes zonder code op het moment van "Later": pas weer tonen als het er meer worden */
  const [omdraaiLater, setOmdraaiLater] = useState(0);
  const [eanVraag, setEanVraag] = useState<EanVraag>();
  const [anderVak, setAnderVak] = useState<AnderVak>();
  const [vakKiezen, setVakKiezen] = useState(false);
  const [productEdit, setProductEdit] = useState<ProductInfo>();
  const [flits, setFlits] = useState(0);
  const [foto, setFoto] = useState<LaatsteFoto>();
  const [fotoBezig, setFotoBezig] = useState(false);
  const [fotoMelding, setFotoMelding] = useState<string>();
  const [bekijk, setBekijk] = useState(false);
  const [labelModus, setLabelModus] = useState(false);
  const [labelBezig, setLabelBezig] = useState(false);
  const [paneelOpen, setPaneelOpen] = useState(false);
  const [rand, setRand] = useState<{ n: number; soort: RandSoort }>({ n: 0, soort: 'ok' });
  const [al, setAl] = useState(false);
  /** laatste scan die nog ongedaan gemaakt kan worden */
  const [ongedaan, setOngedaan] = useState<string>();

  const tellingId = inst.actieveTellingId;
  const vakId = inst.actiefVakId;

  // Zorg dat er een telling en een vak is
  useEffect(() => {
    void (async () => {
      let tid = getInstellingen().actieveTellingId;
      const alle = await tellingen();
      if (!tid || !alle.some((t) => t.id === tid)) {
        tid = alle[0]?.id ?? (await nieuweTelling(vandaagNaam())).id;
        setInstellingen({ actieveTellingId: tid, actiefVakId: undefined });
      }
      const vk = await vakken(tid);
      if (!vk.some((v) => v.id === getInstellingen().actiefVakId)) {
        if (vk.length) setInstellingen({ actiefVakId: vk[vk.length - 1].id });
        else setVakKiezen(true);
      }
    })();
  }, [tellingId]);

  const tellingInfo = useQuery(
    async () => (tellingId ? (await tellingen()).find((t) => t.id === tellingId) : undefined),
    [tellingId],
    undefined,
  );
  const alleenLezen = !!tellingInfo?.afgerond;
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

  // ---- Scanlus -------------------------------------------------------------
  const st = useRef({
    bekend: new Map<string, string>(), // sleutel → doosId of 'negeer'
    bezig: new Set<string>(),
    /** per EAN: tot wanneer niet vragen, wanneer laatst gezien, en of hij sindsdien uit beeld is geweest */
    ean: new Map<string, EanStand>(),
    dialoogOpen: false,
    /** er wordt een vraag klaargezet (state nog niet bijgewerkt) */
    vraagKomt: false,
    detecties: [] as { det: Detectie; t: number; item: OverlayItem }[],
    dozen: new Map<string, Doos>(),
    productCache: new Map<string, ProductInfo>(),
    parseCache: new Map<string, ReturnType<typeof parseCode>>(),
    // vakfoto
    meter: new Bewegingsmeter(),
    stilSinds: undefined as number | undefined,
    laatsteFoto: 0,
    geanalyseerd: new Set<string>(),
    fotoBezig: false,
    nuFoto: false,
    foto: undefined as LaatsteFoto | undefined,
    labelModus: false,
    alleenLezen: false,
    alTimer: undefined as number | undefined,
    ongedaanTimer: undefined as number | undefined,
  });
  st.current.dialoogOpen = st.current.vraagKomt || !!eanVraag || !!anderVak || vakKiezen || !!productEdit || bekijk || labelModus;
  st.current.dozen = new Map(vakDozen.map((d) => [d.id, d]));
  st.current.labelModus = labelModus;
  st.current.alleenLezen = alleenLezen;

  useEffect(() => onDataChanged(() => st.current.productCache.clear()), []);
  // Nieuw vak: opnieuw beoordelen wat er in beeld is
  useEffect(() => {
    st.current.bekend.clear();
    st.current.geanalyseerd.clear();
    st.current.foto = undefined;
    setFoto(undefined);
    setFotoMelding(undefined);
  }, [vakId]);

  async function product(gtin: string): Promise<ProductInfo> {
    const c = st.current.productCache.get(gtin);
    if (c) return c;
    const p = await getProduct(gtin);
    st.current.productCache.set(gtin, p);
    return p;
  }

  function waarschuw(d: { expiry?: string; lot?: string }, p: ProductInfo, doosId?: string): boolean {
    const s = getInstellingen();
    const vs = vervalStatus(d.expiry, { waarde: s.termijnWaarde, eenheid: s.termijnEenheid });
    if (vs === 'verlopen' || vs === 'binnenkort') {
      signaal(vs);
      flitsRand(vs);
      const b: Banner = { id: ++bannerNr, soort: vs, naam: p.naam, lot: d.lot, expiry: d.expiry, doosId };
      setWaarsch((oud) => [...oud, b].slice(-20));
      return true;
    }
    return false;
  }

  /** Gekleurde rand rond het hele camerabeeld: ok, THT binnen termijn of verlopen. */
  function flitsRand(soort: RandSoort) {
    setRand((r) => ({ n: r.n + 1, soort }));
  }

  /** Na een scan: 8 s lang "Ongedaan" tonen. */
  function kanOngedaan(doosId: string) {
    clearTimeout(st.current.ongedaanTimer);
    setOngedaan(doosId);
    st.current.ongedaanTimer = window.setTimeout(() => setOngedaan(undefined), 8000);
  }

  /** Laatste scan terugdraaien; de code blijft genegeerd zolang hij in beeld is (tot een ander vak). */
  async function maakOngedaan() {
    const id = ongedaan;
    if (!id) return;
    clearTimeout(st.current.ongedaanTimer);
    setOngedaan(undefined);
    const d = vakDozen.find((x) => x.id === id) ?? st.current.dozen.get(id);
    if (d?.sleutel) st.current.bekend.set(d.sleutel, 'negeer');
    try {
      await verwijderDoos(id);
    } catch (e) {
      meldFout('het ongedaan maken van de scan', e);
      return;
    }
    setWaarsch((oud) => oud.filter((b) => b.doosId !== id));
    signaal('ongedaan');
  }

  /** Neutrale melding: deze code is al geteld (telt niet dubbel, geen fout). */
  function alGescand() {
    clearTimeout(st.current.alTimer);
    setAl(true);
    st.current.alTimer = window.setTimeout(() => setAl(false), 1500);
  }

  /** Positie (procent) in de laatste vakfoto van een code die nu in beeld is, als het beeld nog ongeveer gelijk is. */
  function puntInFoto(hoeken: Punt[]): Punt | undefined {
    const f = st.current.foto;
    if (!f?.ref || st.current.meter.verschilMet(f.ref) > ANDER_BEELD) return undefined;
    const m = middelpunt(hoeken);
    return { x: ((m.x - f.afb.tx) / f.afb.sx / f.res.breedte) * 100, y: ((m.y - f.afb.ty) / f.afb.sy / f.res.hoogte) * 100 };
  }

  const startStatus = () => (aiStaat() === 'geen_instelling' ? 'onbekend' : 'nieuw') as 'onbekend' | 'nieuw';

  async function verwerkGs1(data: Gs1Data, sleutel: string, hoeken: Punt[]) {
    const s = st.current;
    const tid = getInstellingen().actieveTellingId,
      vid = getInstellingen().actiefVakId;
    if (!tid || !vid) return;
    s.bezig.add(sleutel);
    try {
      const u = await registreerScan(data, tid, vid, startStatus());
      if (u.soort === 'bevestig_ean') return;
      if (u.soort === 'nieuw') {
        s.bekend.set(sleutel, u.doos.id);
        kanOngedaan(u.doos.id);
        s.dozen.set(u.doos.id, u.doos);
        const p = await product(data.gtin);
        if (!waarschuw(data, p, u.doos.id)) {
          signaal('nieuw');
          flitsRand('ok');
        }
        setFlits((f) => f + 1);
        // Omgedraaid doosje? Dan vervangt deze code het "zonder code"-doosje
        const weg = await vervangZonderCode(vid, p, puntInFoto(hoeken));
        if (weg) setFotoMelding(`Omgedraaid doosje herkend: ${p.naam}`);
      } else if (u.soort === 'al_gescand') {
        s.bekend.set(sleutel, u.doos.id);
        alGescand();
      } else if (u.soort === 'ander_vak') {
        if (s.dialoogOpen) return; // na de huidige vraag opnieuw proberen
        s.dialoogOpen = s.vraagKomt = true; // meteen, zodat andere codes in hetzelfde beeld wachten
        s.bekend.set(sleutel, 'negeer'); // pas weer vragen na keuze/vakwissel
        signaal('vraag');
        try {
          setAnderVak({ doos: u.doos, vak: u.vak, product: await product(data.gtin) });
        } finally {
          s.vraagKomt = false;
        }
      }
    } finally {
      s.bezig.delete(sleutel);
    }
  }

  function verwerk(dets: Detectie[]) {
    const s = st.current;
    if (s.labelModus || s.alleenLezen) return;
    const nu = performance.now();
    const termijn = { waarde: getInstellingen().termijnWaarde, eenheid: getInstellingen().termijnEenheid };
    for (const det of dets) {
      let r = s.parseCache.get(det.text);
      if (!r) {
        r = parseCode(det.text);
        s.parseCache.set(det.text, r);
      }
      if (!r.ok) continue;
      const data = r.data;
      const sleutel = boxKey(data);
      let item: OverlayItem;
      if (sleutel) {
        const id = s.bekend.get(sleutel);
        const doos = id && id !== 'negeer' ? s.dozen.get(id) : undefined;
        if (!id && !s.bezig.has(sleutel))
          void verwerkGs1(data, sleutel, det.hoeken).catch((e) => meldFout('het registreren van een doosje', e));
        item = {
          hoeken: det.hoeken,
          status: id === 'negeer' ? 'genegeerd' : (doos?.status ?? 'nieuw'),
          verval: vervalStatus(data.expiry, termijn),
          label: data.expiry ? formatExpiry(data.expiry) : undefined,
        };
      } else {
        if (eanMoetVragen(s.ean.get(data.gtin), nu, Date.now(), s.dialoogOpen)) {
          s.dialoogOpen = s.vraagKomt = true;
          s.ean.set(data.gtin, { tot: Infinity, gezien: nu, weg: false });
          void product(data.gtin)
            .then((p) => {
              signaal('vraag');
              setEanVraag({ data, product: p });
            })
            .finally(() => {
              s.vraagKomt = false;
            });
        }
        item = { hoeken: det.hoeken, status: 'ean' };
      }
      s.detecties = s.detecties.filter((x) => x.det.text !== det.text);
      s.detecties.push({ det, t: nu, item });
    }
  }

  /** Maakt automatisch een vakfoto als het beeld ~1 s stil is en er nieuwe codes in beeld zijn. */
  function bewaakStilstand() {
    const s = st.current;
    const video = videoRef.current;
    if (!video) return;
    const nu = performance.now();
    const verschil = s.meter.meet(video);
    if (verschil < STIL) s.stilSinds ??= nu;
    else s.stilSinds = undefined;
    if (s.fotoBezig || s.dialoogOpen || s.alleenLezen) return;
    if (!getInstellingen().actiefVakId) return;
    if (aiStaat() === 'geen_instelling' && !getInstellingen().fotosBewaren && !s.nuFoto) return;
    const zichtbaar = s.detecties.filter((x) => nu - x.t < 600 && s.parseCache.get(x.det.text)?.ok).map((x) => x.det.text);
    // Ook zonder leesbare codes (doosjes op hun kant): een foto als het beeld anders is dan de vorige vakfoto
    const nieuwBeeld = aiStaat() === 'aan' && (!s.foto?.ref || s.meter.verschilMet(s.foto.ref) > ANDER_BEELD);
    if (
      moetVakfotoMaken({
        nu,
        stilSinds: s.stilSinds,
        laatsteFoto: s.laatsteFoto,
        zichtbaar,
        geanalyseerd: s.geanalyseerd,
        handmatig: s.nuFoto,
        nieuwBeeld,
      })
    ) {
      s.nuFoto = false;
      void neemVakfoto(zichtbaar);
    }
  }

  async function neemVakfoto(zichtbaar: string[]) {
    const s = st.current;
    const video = videoRef.current;
    const tid = getInstellingen().actieveTellingId,
      vid = getInstellingen().actiefVakId;
    const scanner = camRef.current.scanner;
    if (!video || !scanner || !tid || !vid) return;
    s.fotoBezig = true;
    setFotoBezig(true);
    zichtbaar.forEach((t) => s.geanalyseerd.add(t));
    const ref = s.meter.momentopname();
    const videoDets = s.detecties.map((x) => x.det);
    try {
      const bm = await maakFoto(video, camRef.current.camera?.track);
      const res = await analyseerVakfoto(bm, scanner, { tellingId: tid, vakId: vid });
      res.codes.forEach((c) => s.geanalyseerd.add(c.text));
      const paren = res.codes.flatMap((c) => {
        const v = videoDets.find((d) => d.text === c.text);
        return v ? [{ foto: middelpunt(c.hoeken), video: middelpunt(v.hoeken) }] : [];
      });
      const afb = schatAfbeelding(paren, { w: res.breedte, h: res.hoogte }, { w: video.videoWidth, h: video.videoHeight });
      const lf: LaatsteFoto = { res, afb, ref };
      s.foto = lf;
      setFoto(lf);
      setFotoMelding(res.melding);
      if (res.zonderCode.some((z) => !z.herkend) && getInstellingen().omdraaien) signaal('vraag');
    } catch (e) {
      meldFout('het maken van de vakfoto', e);
      setFotoMelding('Analyse lukt nu niet. De doosjes zijn wel geteld; maak straks opnieuw een vakfoto.');
    } finally {
      s.fotoBezig = false;
      s.laatsteFoto = performance.now();
      setFotoBezig(false);
    }
  }

  /** Overlay tekenen: codes in beeld en (zolang het beeld hetzelfde is) doosjes zonder code uit de laatste vakfoto. */
  function teken() {
    const s = st.current;
    const nu = performance.now();
    s.detecties = s.detecties.filter((x) => nu - x.t < ZICHTBAAR_MS);
    // status kan intussen veranderd zijn
    for (const x of s.detecties) {
      if (x.item.status === 'ean' || x.item.status === 'genegeerd') continue;
      const r = s.parseCache.get(x.det.text);
      const sl = r?.ok ? boxKey(r.data) : undefined;
      const id = sl ? s.bekend.get(sl) : undefined;
      const d = id ? s.dozen.get(id) : undefined;
      if (d) x.item.status = d.status;
    }
    const items = s.detecties.map((x) => x.item);
    // Doosjes zonder code uit de laatste vakfoto, zolang het beeld ongeveer hetzelfde is
    const f = s.foto;
    if (f?.ref && getInstellingen().omdraaien && s.meter.verschilMet(f.ref) <= ANDER_BEELD) {
      for (const z of f.res.zonderCode) {
        const d = z.doosId ? s.dozen.get(z.doosId) : undefined;
        if (z.doosId && !d) continue; // al omgedraaid en gescand, of verwijderd
        const [x, y, b, h] = z.box.map((v, i) => (v / 100) * (i % 2 === 0 ? f.res.breedte : f.res.hoogte));
        const hoeken = [
          { x, y },
          { x: x + b, y },
          { x: x + b, y: y + h },
          { x, y: y + h },
        ].map((q) => pasToe(f.afb, q));
        // aan de opdruk herkend: kader in de statuskleur; anders: omdraaien
        const herkend = d ? !moetOmdraaien(d) : !!z.herkend;
        items.push({ hoeken, status: herkend ? (d?.status ?? 'nieuw') : 'zonder_code' });
      }
    }
    if (canvasRef.current && videoRef.current) tekenOverlay(canvasRef.current, videoRef.current, items);
  }

  // Camera en scanner (starten, stoppen bij achtergrond, scherm aan houden)
  const cam = useCamera({
    videoRef,
    scannerKeuze: inst.scanner,
    cameraId: inst.camera,
    opDetecties: (dets) => {
      verwerk(dets);
      bewaakStilstand();
    },
    opFrame: teken,
  });
  const camera = cam.camera;
  const camFout = cam.fout;
  const camRef = useRef(cam);
  camRef.current = cam;

  // EAN-vraag verdwijnt vanzelf na 6 s (= niet tellen)
  useEffect(() => {
    if (!eanVraag) return;
    const t = setTimeout(() => beantwoordEan(false), 6000);
    return () => clearTimeout(t);
  }, [eanVraag]);

  async function beantwoordEan(ja: boolean) {
    const v = eanVraag;
    if (!v) return;
    setEanVraag(undefined);
    st.current.ean.set(v.data.gtin, { tot: Date.now() + getInstellingen().eanCooldownMs, gezien: performance.now(), weg: false });
    const tid = getInstellingen().actieveTellingId,
      vid = getInstellingen().actiefVakId;
    if (ja && tid && vid) {
      let d: Doos;
      try {
        d = await voegEanToe(v.data, tid, vid, startStatus());
      } catch (e) {
        meldFout('het tellen van een doosje zonder serienummer', e);
        return;
      }
      kanOngedaan(d.id);
      if (!waarschuw(v.data, v.product, d.id)) {
        signaal('nieuw');
        flitsRand('ok');
      }
      setFlits((f) => f + 1);
    }
  }

  async function kiesAnderVak(verplaatsen: boolean) {
    const a = anderVak;
    setAnderVak(undefined);
    if (!a || !a.doos.sleutel) return;
    if (verplaatsen && vakId) {
      try {
        await verplaatsDoos(a.doos.id, vakId);
      } catch (e) {
        meldFout('het verplaatsen van het doosje', e);
        return;
      }
      st.current.bekend.set(a.doos.sleutel, a.doos.id);
      signaal('nieuw');
      flitsRand('ok');
      setFlits((f) => f + 1);
    }
  }

  async function legLabelVast() {
    const video = videoRef.current;
    const tid = getInstellingen().actieveTellingId;
    const scanner = camRef.current.scanner;
    if (!video || !scanner || !tid) return;
    setLabelBezig(true);
    try {
      const bm = await maakFoto(video, camRef.current.camera?.track);
      const u = await herkenVaklabel(bm, scanner, tid);
      if (u.ok) {
        setInstellingen({ actiefVakId: u.vak.id });
        signaal('nieuw');
        setFotoMelding(
          u.lade
            ? `Lade ${u.lade}: ${u.nieuw ? 'nieuw vak' : 'verder in'} ${u.vak.naam}`
            : `${u.nieuw ? 'Nieuw vak' : 'Vak gekozen'}: ${u.vak.naam} (${u.bron === 'code' ? 'code op het label' : 'tekst op het label'})`,
        );
        setLabelModus(false);
      } else {
        signaal('fout');
        setFotoMelding(u.fout);
      }
    } catch (e) {
      logRegel('fout', `vaklabel lezen: ${foutTekst(e)}`);
      setFotoMelding('Het label lezen lukt nu niet. Probeer het opnieuw of kies het vak met de hand.');
    } finally {
      setLabelBezig(false);
    }
  }

  async function zaklamp() {
    if (!camera) return;
    if (await camera.zetZaklamp(!zaklampAan)) setZaklampAan(!zaklampAan);
  }

  const zonderCodeOpen = vakDozen.filter(moetOmdraaien).length;
  const statusVan = (id?: string) => vakDozen.find((d) => d.id === id)?.status;

  const aangebroken = vakDozen.filter((d) => d.status === 'aangebroken').length;
  const termijn = { waarde: inst.termijnWaarde, eenheid: inst.termijnEenheid };
  const tht = vakDozen.filter((d) => {
    const v = vervalStatus(d.expiry, termijn);
    return v === 'verlopen' || v === 'binnenkort';
  }).length;
  const geluidAan = inst.geluid || inst.trillen;
  const online = useOnline();
  const wachtend = useQuery(wachtrijLengte, [], 0);
  const volgendeWaarsch = () => setWaarsch((oud) => oud.slice(1));
  const eerste = waarsch[0];
  const zonderCodeNamen = vakDozen
    .filter(moetOmdraaien)
    .map((d) => (d.gtin && producten.get(d.gtin)?.naam) || d.gelezen?.naam || 'Onbekend product');
  const toonOmdraaien = inst.omdraaien && zonderCodeOpen > omdraaiLater;

  // THT binnen termijn: kaart sluit na 3 s vanzelf; verlopen blijft staan tot "Doorgaan"
  useEffect(() => {
    if (eerste?.soort !== 'binnenkort') return;
    const t = setTimeout(volgendeWaarsch, 3000);
    return () => clearTimeout(t);
  }, [eerste?.id]);
  useEffect(() => {
    if (zonderCodeOpen < omdraaiLater) setOmdraaiLater(zonderCodeOpen);
  }, [zonderCodeOpen]);

  return (
    <div class="scan thema-donker">
      <div class="camera-vak">
        <video ref={videoRef} class="camera" playsInline muted />
        <canvas ref={canvasRef} class="overlay" />

        {rand.n > 0 && <div key={rand.n} class={`scan-rand scan-rand-${rand.soort}`} aria-hidden />}
        {al && (
          <p class="al-gescand" role="status">
            <I als={Info} maat={18} />
            Al gescand · telt niet dubbel
          </p>
        )}

        <div class="scan-boven">
          <div class="scan-kop">
            <div class="scan-kop-rij">
              <button class="scan-vak" onClick={() => setVakKiezen(true)} aria-label={`Vak: ${vak?.naam ?? 'geen'}. Ander vak kiezen`}>
                <span class="scan-vak-naam">{vak?.naam ?? 'Kies een vak'}</span>
                <I als={ChevronDown} maat={18} />
              </button>
              {(!online || wachtend > 0) && (
                <span class={`scan-netwerk ${online ? '' : 'offline'}`} role="status">
                  {!online && (
                    <>
                      <I als={WifiOff} maat={16} />
                      Offline
                    </>
                  )}
                  {!online && wachtend > 0 && ' · '}
                  {wachtend > 0 && (
                    <>
                      <span class="mono">{wachtend}</span> {wachtend === 1 ? 'foto wacht' : 'foto’s wachten'}
                    </>
                  )}
                </span>
              )}
              <button
                class={`scan-knop ${geluidAan ? '' : 'uit'}`}
                onClick={() => setInstellingen({ geluid: !geluidAan, trillen: !geluidAan })}
                aria-pressed={geluidAan}
                aria-label={geluidAan ? 'Geluid en trillen aan. Uitzetten' : 'Geluid en trillen uit. Aanzetten'}
              >
                <I als={geluidAan ? Volume2 : VolumeX} />
              </button>
            </div>
            <p class="scan-teller" aria-live="polite">
              <span class="teller-hoofd">
                <strong class={flits ? 'flits' : ''} key={flits}>
                  {vakDozen.length}
                </strong>{' '}
                {vakDozen.length === 1 ? 'doosje' : 'doosjes'}
              </span>
              {aangebroken > 0 && (
                <span class="teller-st teller-aangebroken">
                  <I als={Elastiek} maat={16} />
                  <span class="mono">{aangebroken}</span> aangebr.
                </span>
              )}
              {tht > 0 && (
                <span class="teller-st teller-tht">
                  <I als={Clock} maat={16} />
                  <span class="mono">{tht}</span> THT
                </span>
              )}
              {zonderCodeOpen > 0 && (
                <span class="teller-st">
                  <I als={RotateCcw} maat={16} />
                  <span class="mono">{zonderCodeOpen}</span> omdraaien
                </span>
              )}
              {fotoBezig && (
                <span class="scan-analyse" role="status">
                  Analyseren…
                </span>
              )}
            </p>
            {fotoBezig && <span class="voortgang" aria-hidden />}
          </div>
          {foto && !fotoBezig && (
            <button class="vakfoto-chip" onClick={() => setBekijk(true)} aria-label="Laatste vakfoto bekijken">
              <I als={Images} maat={16} />
              Foto · <span class="mono">{foto.res.codes.length}</span>
              {foto.res.aiStatus === 'wacht' ? ' · wacht op verbinding' : ''}
            </button>
          )}
        </div>

        {camFout && (
          <div class="camera-fout" role="alert">
            <I als={CameraOff} />
            <p>{camFout}</p>
            <button class="knop" onClick={cam.opnieuw}>
              Opnieuw proberen
            </button>
          </div>
        )}
        {!camera && !camFout && !alleenLezen && (
          <p class="camera-start" role="status">
            Camera starten…
          </p>
        )}
        {alleenLezen && !camFout && (
          <div class="camera-fout" role="status">
            <I als={Info} />
            <p>
              “{tellingInfo?.naam}” is afgerond en kan niet meer worden gewijzigd. Heropen de telling of begin een nieuwe bij{' '}
              <a href="#/overzicht">Lades</a>.
            </p>
          </div>
        )}

        {labelModus && <LabelModus bezig={labelBezig} onVastleggen={legLabelVast} onAnnuleer={() => setLabelModus(false)} />}
        <div class="scan-onder">
          {eanVraag ? (
            <EanVraagKaart vraag={eanVraag} onAntwoord={beantwoordEan} />
          ) : eerste ? (
            <ThtKaart
              banner={eerste}
              meer={waarsch.length - 1}
              termijnTekst={termijnTekst(inst.termijnWaarde, inst.termijnEenheid)}
              onVolgende={volgendeWaarsch}
            />
          ) : fotoMelding ? (
            <ScanInfo melding={fotoMelding} onSluit={() => setFotoMelding(undefined)} />
          ) : toonOmdraaien ? (
            <OmdraaiKaart
              namen={zonderCodeNamen}
              heeftFoto={!!foto}
              onFoto={() => setBekijk(true)}
              onLater={() => setOmdraaiLater(zonderCodeOpen)}
            />
          ) : null}

          <div class="scan-bediening">
            <button
              class={`scan-knop scan-knop-groot ${fotoBezig ? 'bezig' : ''}`}
              onClick={() => {
                st.current.nuFoto = true;
              }}
              disabled={fotoBezig || !vakId}
              aria-label="Vakfoto maken"
            >
              <I als={CameraIc} maat={24} />
            </button>
            <button class="knop scan-klaar" onClick={() => setVakKiezen(true)}>
              {vakId ? (
                <>
                  Vak klaar <I als={ArrowRight} />
                </>
              ) : (
                'Vak kiezen'
              )}
            </button>
            {camera?.zaklamp && (
              <button
                class={`scan-knop scan-knop-groot ${zaklampAan ? 'aan' : ''}`}
                onClick={zaklamp}
                aria-label="Zaklamp"
                aria-pressed={zaklampAan}
              >
                <I als={Flashlight} maat={24} />
              </button>
            )}
          </div>
        </div>
      </div>

      <ScanPaneel
        open={paneelOpen}
        onWissel={() => setPaneelOpen(!paneelOpen)}
        dozen={vakDozen}
        producten={producten}
        onProduct={setProductEdit}
        termijn={termijn}
        ongedaan={!!ongedaan}
        onOngedaan={() => void maakOngedaan()}
      />

      {anderVak && <AnderVakSheet vraag={anderVak} hierNaam={vak?.naam} onKies={kiesAnderVak} />}
      {vakKiezen && tellingId && (
        <VakKiezer
          tellingId={tellingId}
          onSluit={() => setVakKiezen(false)}
          onLabelScan={() => {
            setVakKiezen(false);
            setLabelModus(true);
          }}
        />
      )}
      {productEdit && <ProductFormulier product={productEdit} onKlaar={() => setProductEdit(undefined)} />}
      {bekijk && foto && (
        <FotoBekijker
          titel="Laatste vakfoto"
          blob={foto.res.beeld}
          nummers={foto.res.codes.map((c) => {
            const m = middelpunt(c.hoeken);
            return {
              nr: c.nr,
              x: (m.x / foto.res.breedte) * 100,
              y: (m.y / foto.res.hoogte) * 100,
              status: statusVan(c.doosId),
              tekst: c.naam,
            };
          })}
          kaders={foto.res.zonderCode
            .filter((z) => !z.doosId || vakDozen.some((d) => d.id === z.doosId))
            .map((z) => ({ box: z.box, label: z.naam, elastiek: z.elastiek }))}
          onSluit={() => setBekijk(false)}
        >
          {foto.res.melding && <p class="hint">{foto.res.melding}</p>}
        </FotoBekijker>
      )}
    </div>
  );
}
