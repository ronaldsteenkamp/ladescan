import { useEffect, useRef, useState } from 'preact/hooks';
import { dozenInVak, registreerScan, verplaatsDoos, voegEanToe, nieuweTelling, tellingen, vakken } from '../lib/counting';
import { onDataChanged } from '../lib/db';
import { vervalStatus } from '../lib/expiry';
import { boxKey, formatExpiry, parseCode, type Gs1Data } from '../lib/gs1';
import { getProduct, type ProductInfo } from '../lib/products';
import { getInstellingen, setInstellingen, useInstellingen } from '../lib/settings';
import type { Doos, Vak } from '../lib/types';
import { cameraFoutTekst, startCamera, type Camera } from '../scan/camera';
import { ontgrendelGeluid, signaal } from '../scan/feedback';
import { tekenOverlay, type OverlayItem } from '../scan/overlay';
import { Scanner, type Detectie } from '../scan/scanner';
import { Sheet, useQuery, vandaagNaam } from './common';
import { DoosRegel, ProductFormulier } from './product';
import { aiStaat } from '../lib/ai';
import { Bewegingsmeter, maakFoto, middelpunt, pasToe, schatAfbeelding, type Afbeelding, type Punt } from '../lib/beeld';
import { analyseerVakfoto, vervangZonderCode, type VakfotoResultaat } from '../lib/vakfoto';
import { FotoBekijker } from './FotoBekijker';
import { herkenVaklabel } from '../lib/vaklabel';
import { VakKiezer } from './VakKiezer';
import { Ban, Camera as CameraIc, CameraOff, ChevronDown, ChevronUp, Clock, Flashlight, Info, RotateCcw } from 'lucide-preact';
import { I } from './ds';
import { moetOmdraaien } from '../lib/vakanalyse';

interface Banner { id: number; soort: 'verlopen' | 'binnenkort'; naam: string; lot?: string; expiry?: string }
interface EanVraag { data: Gs1Data; product: ProductInfo }
interface AnderVak { doos: Doos; vak?: Vak; product: ProductInfo }

const ZICHTBAAR_MS = 450;
/** Zo lang moet een EAN uit beeld zijn geweest voordat hij opnieuw "+1?" mag vragen */
const EAN_WEG_MS = 800;
let bannerNr = 0;
/** gemiddeld pixelverschil (0–255) waaronder het beeld als stil geldt */
const STIL = 5;
/** zo veel verschil met de vakfoto en de omdraai-kaders verdwijnen uit de live overlay */
const ANDER_BEELD = 14;

interface LaatsteFoto { res: VakfotoResultaat; afb: Afbeelding; ref?: Uint8ClampedArray }

export function ScanScherm() {
  const inst = useInstellingen();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [camFout, setCamFout] = useState<string>();
  const [camera, setCamera] = useState<Camera>();
  const [zaklampAan, setZaklampAan] = useState(false);
  const [scannerNaam, setScannerNaam] = useState('');
  const [banners, setBanners] = useState<Banner[]>([]);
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

  const tellingInfo = useQuery(async () => (tellingId ? (await tellingen()).find((t) => t.id === tellingId) : undefined), [tellingId], undefined);
  const alleenLezen = !!tellingInfo?.afgerond;
  const vakLijst = useQuery(() => (tellingId ? vakken(tellingId) : Promise.resolve([])), [tellingId], [] as Vak[]);
  const vak = vakLijst.find((v) => v.id === vakId);
  const vakDozen = useQuery(() => (vakId ? dozenInVak(vakId) : Promise.resolve([])), [vakId], [] as Doos[]);
  const producten = useQuery(async () => {
    const m = new Map<string, ProductInfo>();
    for (const d of vakDozen) if (d.gtin && !m.has(d.gtin)) m.set(d.gtin, await getProduct(d.gtin));
    return m;
  }, [vakDozen], new Map());

  // ---- Scanlus -------------------------------------------------------------
  const st = useRef({
    bekend: new Map<string, string>(), // sleutel → doosId of 'negeer'
    bezig: new Set<string>(),
    /** per EAN: tot wanneer niet vragen, wanneer laatst gezien, en of hij sindsdien uit beeld is geweest */
    ean: new Map<string, { tot: number; gezien: number; weg: boolean }>(),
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
    cam: undefined as Camera | undefined,
    labelModus: false,
    alleenLezen: false,
    scanner: undefined as Scanner | undefined,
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

  function waarschuw(d: { expiry?: string; lot?: string }, p: ProductInfo): boolean {
    const s = getInstellingen();
    const vs = vervalStatus(d.expiry, { waarde: s.termijnWaarde, eenheid: s.termijnEenheid });
    if (vs === 'verlopen' || vs === 'binnenkort') {
      signaal(vs);
      const b: Banner = { id: ++bannerNr, soort: vs, naam: p.naam, lot: d.lot, expiry: d.expiry };
      setBanners((oud) => [b, ...oud].slice(0, 3));
      setTimeout(() => setBanners((oud) => oud.filter((x) => x.id !== b.id)), 6000);
      return true;
    }
    return false;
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
    const tid = getInstellingen().actieveTellingId, vid = getInstellingen().actiefVakId;
    if (!tid || !vid) return;
    s.bezig.add(sleutel);
    try {
      const u = await registreerScan(data, tid, vid, startStatus());
      if (u.soort === 'bevestig_ean') return;
      if (u.soort === 'nieuw') {
        s.bekend.set(sleutel, u.doos.id);
        s.dozen.set(u.doos.id, u.doos);
        const p = await product(data.gtin);
        if (!waarschuw(data, p)) signaal('nieuw');
        setFlits((f) => f + 1);
        // Omgedraaid doosje? Dan vervangt deze code het "zonder code"-doosje
        const weg = await vervangZonderCode(vid, p, puntInFoto(hoeken));
        if (weg) setFotoMelding(`Omgedraaid doosje herkend: ${p.naam}`);
      } else if (u.soort === 'al_gescand') {
        s.bekend.set(sleutel, u.doos.id);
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
      if (!r) { r = parseCode(det.text); s.parseCache.set(det.text, r); }
      if (!r.ok) continue;
      const data = r.data;
      const sleutel = boxKey(data);
      let item: OverlayItem;
      if (sleutel) {
        const id = s.bekend.get(sleutel);
        const doos = id && id !== 'negeer' ? s.dozen.get(id) : undefined;
        if (!id && !s.bezig.has(sleutel)) void verwerkGs1(data, sleutel, det.hoeken);
        item = {
          hoeken: det.hoeken,
          status: id === 'negeer' ? 'genegeerd' : (doos?.status ?? 'nieuw'),
          verval: vervalStatus(data.expiry, termijn),
          label: data.expiry ? formatExpiry(data.expiry) : undefined,
        };
      } else {
        // Opnieuw vragen pas na de wachttijd én als de code even uit beeld is geweest
        const e = s.ean.get(data.gtin);
        if (e && nu - e.gezien > EAN_WEG_MS) e.weg = true;
        if (e) e.gezien = nu;
        if ((!e || (e.weg && e.tot < Date.now())) && !s.dialoogOpen) {
          s.dialoogOpen = s.vraagKomt = true;
          s.ean.set(data.gtin, { tot: Infinity, gezien: nu, weg: false });
          void product(data.gtin)
            .then((p) => { signaal('vraag'); setEanVraag({ data, product: p }); })
            .finally(() => { s.vraagKomt = false; });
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
    const nieuw = zichtbaar.some((t) => !s.geanalyseerd.has(t));
    const stil = s.stilSinds !== undefined && nu - s.stilSinds >= 1000;
    // Ook zonder leesbare codes (doosjes op hun kant): een foto als het beeld anders is dan de vorige vakfoto
    const nieuwBeeld = aiStaat() === 'aan' && (!s.foto?.ref || s.meter.verschilMet(s.foto.ref) > ANDER_BEELD);
    const zonderCodes = nieuwBeeld && s.stilSinds !== undefined && nu - s.stilSinds >= 1500 && nu - s.laatsteFoto > 4000;
    if (s.nuFoto || (nieuw && stil && nu - s.laatsteFoto > 2500) || zonderCodes) {
      s.nuFoto = false;
      void neemVakfoto(zichtbaar);
    }
  }

  async function neemVakfoto(zichtbaar: string[]) {
    const s = st.current;
    const video = videoRef.current;
    const tid = getInstellingen().actieveTellingId, vid = getInstellingen().actiefVakId;
    if (!video || !s.scanner || !tid || !vid) return;
    s.fotoBezig = true;
    setFotoBezig(true);
    zichtbaar.forEach((t) => s.geanalyseerd.add(t));
    const ref = s.meter.momentopname();
    const videoDets = s.detecties.map((x) => x.det);
    try {
      const bm = await maakFoto(video, s.cam?.track);
      const res = await analyseerVakfoto(bm, s.scanner, { tellingId: tid, vakId: vid });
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
      console.error(e);
      setFotoMelding(`Vakfoto mislukt: ${(e as Error).message}. Probeer het opnieuw.`);
    } finally {
      s.fotoBezig = false;
      s.laatsteFoto = performance.now();
      setFotoBezig(false);
    }
  }

  // Camera starten/stoppen
  useEffect(() => {
    let cam: Camera | undefined;
    let scanner: Scanner | undefined;
    let stop = false;
    let raf = 0;

    async function start() {
      try {
        cam = await startCamera(videoRef.current!);
        if (stop) { cam.stop(); return; }
        setCamera(cam);
        setCamFout(undefined);
        scanner = await Scanner.maak(getInstellingen().scanner);
        st.current.cam = cam;
        st.current.scanner = scanner;
        setScannerNaam(scanner.naam);
        void lus();
        teken();
      } catch (e) {
        setCamFout(cameraFoutTekst(e));
      }
    }
    async function lus() {
      while (!stop && scanner && videoRef.current) {
        const t0 = performance.now();
        try { verwerk(await scanner.lees(videoRef.current)); bewaakStilstand(); } catch (e) { console.error(e); }
        const rust = 90 - (performance.now() - t0);
        if (rust > 0) await new Promise((r) => setTimeout(r, rust));
      }
    }
    function teken() {
      if (stop) return;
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
          const hoeken = [{ x, y }, { x: x + b, y }, { x: x + b, y: y + h }, { x, y: y + h }].map((q) => pasToe(f.afb, q));
          // aan de opdruk herkend: kader in de statuskleur; anders: omdraaien
          const herkend = d ? !moetOmdraaien(d) : !!z.herkend;
          items.push({ hoeken, status: herkend ? (d?.status ?? 'nieuw') : 'zonder_code' });
        }
      }
      if (canvasRef.current && videoRef.current) tekenOverlay(canvasRef.current, videoRef.current, items);
      raf = requestAnimationFrame(teken);
    }
    const zichtbaarheid = () => {
      if (document.hidden) { stop = true; cam?.stop(); scanner?.stop(); cancelAnimationFrame(raf); setCamera(undefined); }
      else if (stop) { stop = false; void start(); }
    };
    document.addEventListener('visibilitychange', zichtbaarheid);
    const ontgrendel = () => ontgrendelGeluid();
    document.addEventListener('pointerdown', ontgrendel, { once: true });
    void start();
    return () => {
      stop = true;
      cam?.stop();
      scanner?.stop();
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', zichtbaarheid);
      document.removeEventListener('pointerdown', ontgrendel);
    };
  }, [inst.scanner, inst.camera]);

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
    const tid = getInstellingen().actieveTellingId, vid = getInstellingen().actiefVakId;
    if (ja && tid && vid) {
      await voegEanToe(v.data, tid, vid, startStatus());
      if (!waarschuw(v.data, v.product)) signaal('nieuw');
      setFlits((f) => f + 1);
    }
  }

  async function kiesAnderVak(verplaatsen: boolean) {
    const a = anderVak;
    setAnderVak(undefined);
    if (!a || !a.doos.sleutel) return;
    if (verplaatsen && vakId) {
      await verplaatsDoos(a.doos.id, vakId);
      st.current.bekend.set(a.doos.sleutel, a.doos.id);
      signaal('nieuw');
      setFlits((f) => f + 1);
    }
  }

  async function legLabelVast() {
    const s = st.current;
    const video = videoRef.current;
    const tid = getInstellingen().actieveTellingId;
    if (!video || !s.scanner || !tid) return;
    setLabelBezig(true);
    try {
      const bm = await maakFoto(video, s.cam?.track);
      const u = await herkenVaklabel(bm, s.scanner, tid);
      if (u.ok) {
        setInstellingen({ actiefVakId: u.vak.id });
        signaal('nieuw');
        setFotoMelding(u.lade
          ? `Lade ${u.lade}: ${u.nieuw ? 'nieuw vak' : 'verder in'} ${u.vak.naam}`
          : `${u.nieuw ? 'Nieuw vak' : 'Vak gekozen'}: ${u.vak.naam} (${u.bron === 'code' ? 'code op het label' : 'tekst op het label'})`);
        setLabelModus(false);
      } else {
        signaal('fout');
        setFotoMelding(u.fout);
      }
    } catch (e) {
      setFotoMelding(`Vaklabel mislukt: ${(e as Error).message}`);
    } finally {
      setLabelBezig(false);
    }
  }

  async function zaklamp() {
    if (!camera) return;
    if (await camera.zetZaklamp(!zaklampAan)) setZaklampAan(!zaklampAan);
  }

  const aantalWaarvanZonderSn = vakDozen.filter((d) => d.soort === 'ean').length;
  const zonderCodeOpen = vakDozen.filter(moetOmdraaien).length;
  const statusVan = (id?: string) => vakDozen.find((d) => d.id === id)?.status;

  const aangebroken = vakDozen.filter((d) => d.status === 'aangebroken').length;
  const verwijderBanner = (id: number) => setBanners((oud) => oud.filter((x) => x.id !== id));

  return (
    <div class="scan thema-donker">
      <div class="camera-vak">
        <video ref={videoRef} class="camera" playsInline muted />
        <canvas ref={canvasRef} class="overlay" />

        <div class="scan-boven">
        <div class="scan-kop">
          <button class="scan-vak" onClick={() => setVakKiezen(true)} aria-label={`Vak: ${vak?.naam ?? 'geen'}. Ander vak kiezen`}>
            <span class="scan-vak-naam">{vak?.naam ?? 'Kies een vak'}</span>
            <I als={ChevronDown} maat={18} />
          </button>
          <p class={`scan-teller ${flits ? 'flits' : ''}`} key={flits} aria-live="polite">
            <strong>{vakDozen.length}</strong> {vakDozen.length === 1 ? 'doosje' : 'doosjes'}
            {aangebroken > 0 && <> · {aangebroken} aangebroken</>}
            {zonderCodeOpen > 0 && <> · {zonderCodeOpen} zonder code</>}
            {fotoBezig && <span class="scan-analyse" role="status"> · Analyseren…</span>}
          </p>
          {fotoBezig && <span class="voortgang" aria-hidden />}
        </div>

        <div class="meldingen" aria-live="assertive">
          {banners.map((b) => (
            <button key={b.id} class={`balk balk-${b.soort}`} onClick={() => verwijderBanner(b.id)}
              title={`Lot ${b.lot ?? '—'} · ${formatExpiry(b.expiry, true)}`}>
              <I als={b.soort === 'verlopen' ? Ban : Clock} maat={18} />
              <strong>{b.soort === 'verlopen' ? 'Verlopen' : 'Bijna verlopen'} <span class="mono">{formatExpiry(b.expiry)}</span></strong>
              <span class="balk-naam">{b.naam}</span>
            </button>
          ))}
          {inst.omdraaien && zonderCodeOpen > 0 && (
            <button class="balk balk-zonder_code" onClick={() => foto && setBekijk(true)}>
              <I als={RotateCcw} maat={18} />
              <strong>Omdraaien</strong>
              <span class="balk-naam">{zonderCodeOpen} {zonderCodeOpen === 1 ? 'doosje' : 'doosjes'} zonder leesbare code{foto ? ' · foto' : ''}</span>
            </button>
          )}
          {fotoMelding && (
            <button class="balk balk-info" onClick={() => setFotoMelding(undefined)} aria-label={`${fotoMelding}. Sluiten`}>
              <I als={Info} maat={18} />
              <span class="balk-naam balk-vrij">{fotoMelding}</span>
            </button>
          )}
        </div>

        </div>

        {camFout && <div class="camera-fout" role="alert"><I als={CameraOff} /><p>{camFout}</p></div>}
        {alleenLezen && !camFout && (
          <div class="camera-fout" role="status">
            <I als={Info} />
            <p>“{tellingInfo?.naam}” is afgerond en kan niet meer worden gewijzigd. Heropen de telling of begin een nieuwe bij <a href="#/overzicht">Overzicht</a>.</p>
          </div>
        )}

        {labelModus && (
          <div class="label-modus">
            <div class="label-kader" aria-hidden><i /><i /><i /><i /></div>
            <p>Richt op de letters op de voorkant van de lade, of op het vaklabel</p>
            <div class="knoppen">
              <button class="knop" onClick={legLabelVast} disabled={labelBezig}>{labelBezig ? 'Label lezen…' : 'Label vastleggen'}</button>
              <button class="knop-tweede" onClick={() => setLabelModus(false)}>Annuleren</button>
            </div>
          </div>
        )}

        {eanVraag && (
          <div class="ean-vraag" role="dialog" aria-label="Doosje zonder serienummer">
            <div class="ean-tekst">
              <span class="ean-titel">Zonder serienummer. Tellen?</span>
              <strong>{eanVraag.product.naam}</strong>
              <span class="ean-uitleg">Breng elk doosje apart in beeld en bevestig.</span>
            </div>
            <div class="knoppen">
              <button class="knop-tweede" onClick={() => beantwoordEan(false)}>Niet tellen</button>
              <button class="knop" onClick={() => beantwoordEan(true)}><span class="mono">+1</span></button>
            </div>
          </div>
        )}

        <div class="scan-bediening">
          <button class={`scan-knop ${fotoBezig ? 'bezig' : ''}`} onClick={() => { st.current.nuFoto = true; }} disabled={fotoBezig || !vakId} aria-label="Vakfoto maken">
            <I als={CameraIc} />
          </button>
          {foto && !fotoBezig ? (
            <button class="scan-duim" onClick={() => setBekijk(true)} aria-label="Laatste vakfoto bekijken">
              Vakfoto · <span class="mono">{foto.res.codes.length}</span> codes{foto.res.aiStatus === 'wacht' ? ' · wacht op verbinding' : ''}
            </button>
          ) : <span class="scan-duim-ruimte">{scannerNaam && <span class="mono">{scannerNaam === 'native' ? 'systeemscanner' : 'zxing'}</span>}</span>}
          {camera?.zaklamp ? (
            <button class={`scan-knop ${zaklampAan ? 'aan' : ''}`} onClick={zaklamp} aria-label="Zaklamp" aria-pressed={zaklampAan}>
              <I als={Flashlight} />
            </button>
          ) : <span class="scan-knop-ruimte" />}
        </div>
      </div>

      <section class={`paneel ${paneelOpen ? 'open' : ''}`} aria-label="Laatst gescand">
        <button class="paneel-greep" onClick={() => setPaneelOpen(!paneelOpen)} aria-expanded={paneelOpen}>
          <span class="paneel-titel">Laatst gescand</span>
          <span class="mono paneel-n">{vakDozen.length}{aantalWaarvanZonderSn > 0 ? ` · ${aantalWaarvanZonderSn} zonder SN` : ''}</span>
          <I als={ChevronUp} maat={18} class={paneelOpen ? 'draai' : ''} />
        </button>
        {paneelOpen && (
          <div class="paneel-inhoud">
            {vakDozen.length === 0
              ? <p class="hint">Richt de camera op de codes in het vak. Meerdere codes tegelijk mag.</p>
              : (
                <ul class="doos-lijst">
                  {vakDozen.slice(0, 12).map((d) => (
                    <DoosRegel key={d.id} doos={d} product={d.gtin ? producten.get(d.gtin) : undefined}
                      onProduct={() => d.gtin && producten.get(d.gtin) && setProductEdit(producten.get(d.gtin))} />
                  ))}
                </ul>
              )}
          </div>
        )}
      </section>

      {anderVak && (
        <Sheet titel="Al gescand in ander vak" onSluit={() => kiesAnderVak(false)}>
          <p class="sheet-tekst"><strong>{anderVak.product.naam}</strong><br />
            <span class="mono">SN {anderVak.doos.serial}</span> staat al in <strong>{anderVak.vak?.naam ?? 'een ander vak'}</strong>.</p>
          <div class="knoppen">
            <button class="knop-tweede" onClick={() => kiesAnderVak(false)}>Negeren</button>
            <button class="knop" onClick={() => kiesAnderVak(true)}>Naar {vak?.naam ?? 'dit vak'}</button>
          </div>
        </Sheet>
      )}
      {vakKiezen && tellingId && <VakKiezer tellingId={tellingId} onSluit={() => setVakKiezen(false)} onLabelScan={() => { setVakKiezen(false); setLabelModus(true); }} />}
      {productEdit && <ProductFormulier product={productEdit} onKlaar={() => setProductEdit(undefined)} />}
      {bekijk && foto && (
        <FotoBekijker
          titel="Laatste vakfoto"
          blob={foto.res.beeld}
          nummers={foto.res.codes.map((c) => { const m = middelpunt(c.hoeken); return { nr: c.nr, x: (m.x / foto.res.breedte) * 100, y: (m.y / foto.res.hoogte) * 100, status: statusVan(c.doosId), tekst: c.naam }; })}
          kaders={foto.res.zonderCode.filter((z) => !z.doosId || vakDozen.some((d) => d.id === z.doosId)).map((z) => ({ box: z.box, label: z.naam, elastiek: z.elastiek }))}
          onSluit={() => setBekijk(false)}
        >
          {foto.res.melding && <p class="hint">{foto.res.melding}</p>}
        </FotoBekijker>
      )}
    </div>
  );
}
