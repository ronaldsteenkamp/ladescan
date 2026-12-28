import { useEffect, useRef, useState } from 'preact/hooks';
import { dozenInVak, nieuwVak, registreerScan, verplaatsDoos, verwijderDoos, verwijderVak, voegEanToe } from '../lib/counting';
import { leesVakNaam, volgendVakInLade } from '../lib/lade';
import { getDb, onDataChanged } from '../lib/db';
import { termijnTekst, vervalStatus } from '../lib/expiry';
import { boxKey, formatExpiry, parseCode, type Gs1Data } from '../lib/gs1';
import { getProduct, type ProductInfo } from '../lib/products';
import { EAN_WACHT_MS, getInstellingen, setInstellingen, useInstellingen } from '../lib/settings';
import type { Doos } from '../lib/types';
import { signaal } from '../scan/feedback';
import { tekenOverlay, type OverlayItem } from '../scan/overlay';
import type { Detectie } from '../scan/scanner';
import { useCamera } from '../scan/useCamera';
import { ANDER_BEELD, eanMoetVragen, moetVakfotoMaken, STIL, vorigVakNegeren, type EanStand } from '../scan/beslissing';
import { vakTellers } from '../scan/vaktellers';
import { codeInFoto, fotoKaders, fotoNummers, zonderCodeItems, type LaatsteFoto } from '../scan/vakfotoOverlay';
import { foutTekst, logRegel, meldFout } from '../lib/fouten';
import { useOnline, useQuery } from './common';
import { ProductFormulier } from './product';
import {
  AnderVakSheet,
  EanVraagKaart,
  LabelModus,
  AiUitVraag,
  ElastiekKaart,
  LadeAnalyse,
  OmdraaiKaart,
  ScanInfo,
  ScanPaneel,
  ThtKaart,
  type AnderVak,
  type Banner,
  type EanVraag,
  type LadeRegel,
} from './scan/onderdelen';
import { CameraStatus } from './scan/CameraStatus';
import { ScanBediening } from './scan/ScanBediening';
import { ScanKop } from './scan/ScanKop';
import { useScanGegevens } from './scan/useScanGegevens';
import { aiStaat } from '../lib/ai';
import { Bewegingsmeter, maakFoto, middelpunt, schatAfbeelding, verkleind, type Punt } from '../lib/beeld';
import { analyseerVakfoto, vervangZonderCode } from '../lib/vakfoto';
import { bewaarLadeFoto, ladeFotosVan, verwijderLadeFoto } from '../lib/ladefotos';
import { FotoBekijker } from './FotoBekijker';
import { herkenVaklabel } from '../lib/vaklabel';
import { VakKiezer } from './VakKiezer';
import { Info } from 'lucide-preact';
import { I } from './ds';
import { wachtrijLengte } from '../lib/aiwachtrij';
import { moetOmdraaien } from '../lib/vakanalyse';
import { LadeStrook, naarLadeKlaar } from './kast/ScanLade';
import { startVakScan } from './kast/useKast';

const ZICHTBAAR_MS = 450;
type RandSoort = 'ok' | 'binnenkort' | 'verlopen';
let bannerNr = 0;

/**
 * Vakfoto's worden direct na het maken op de achtergrond geanalyseerd, één tegelijk. De uitkomsten blijven bewaard
 * zolang de app open is (ook als je even naar Let op gaat om te tellen), voor het overzicht bij "Lade klaar".
 */
const ladeUitslagen = new Map<string, LadeRegel>();
/** Alle vakfoto-analyses in één rij, nooit twee tegelijk (en nooit dezelfde foto dubbel). */
let analyseRij: Promise<unknown> = Promise.resolve();
function inRij<T>(taak: () => Promise<T>): Promise<T> {
  const p = analyseRij.then(taak, taak);
  analyseRij = p.catch(() => undefined);
  return p;
}
/** De vakfoto die nu wordt gemaakt en opgeslagen; "Lade klaar" wacht daarop. */
let lopendeFoto: Promise<void> = Promise.resolve();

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

  // geen vak in deze telling: eerst een foto van de voorkant van de lade (overslaan kan met "Zelf kiezen")
  const { tellingInfo, alleenLezen, vak, vakLijst, vakDozen, producten, fotoAantal } = useScanGegevens(tellingId, vakId, () =>
    setLabelModus(true),
  );
  const [wachtOpFoto, setWachtOpFoto] = useState(false);
  /** werkwijze per lade: per vak één foto, "Lade klaar" analyseert ze allemaal */
  const ladeInfo = vak ? leesVakNaam(vak.naam) : undefined;
  const ladeModus = !!ladeInfo && !alleenLezen;
  const [ladeFotoAantal, setLadeFotoAantal] = useState(0);
  const [ladeFotoBezig, setLadeFotoBezig] = useState(false);
  const [ladeAnalyse, setLadeAnalyse] = useState<LadeRegel[]>();
  /** aangebroken doosjes in de net geanalyseerde lade die nog geteld moeten worden */
  const [ladeTeTellen, setLadeTeTellen] = useState(0);
  /** "Lade klaar" zonder toegangscode: vragen of de analyse eerst aan moet */
  const [aiVraag, setAiVraag] = useState(false);
  /** de achtergrondanalyse zag een elastiekje: meteen aanbieden om het losse aantal te tellen */
  const [teTellen, setTeTellen] = useState<{ vakId: string; vakNaam: string; namen: string[] }>();
  // terug uit "Nu tellen" met "Volgende lade": meteen de voorkant van de volgende lade
  useEffect(() => {
    if (!location.hash.includes('volgende=lade')) return;
    history.replaceState(history.state, '', '#/scan');
    // gestart vanuit de ladekast: na het tellen naar "Lade klaar" in de kast
    if (naarLadeKlaar()) return;
    setLabelModus(true);
  }, []);
  // vakfoto's die nog op "Lade klaar" wachten, ook van vóór het sluiten van de app
  useEffect(() => {
    if (!tellingId) return setLadeFotoAantal(0);
    let weg = false;
    void ladeFotosVan(tellingId)
      .then((l) => {
        if (weg) return;
        setLadeFotoAantal(l.length);
        if (l.length) setFotoMelding(`${l.length} ${l.length === 1 ? 'vakfoto wacht' : 'vakfoto’s wachten'} nog op Lade klaar.`);
      })
      .catch((e) => meldFout('het ophalen van de vakfoto’s', e));
    return () => {
      weg = true;
    };
  }, [tellingId]);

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
    /** vakken waarvan in deze sessie een vakfoto is gemaakt */
    fotoVakken: new Set<string>(),
    /** na de vakfoto die nu wordt gemaakt: door naar het volgende vak of de volgende lade */
    naFoto: undefined as 'vak' | 'lade' | undefined,
    /** melding om te tonen zodra het nieuwe vak actief is */
    meldingNaWissel: undefined as string | undefined,
    ongedaanTimer: undefined as number | undefined,
    /** na een automatische vakwissel: het vorige vak, het beeld van dat moment en de codes die daarom worden genegeerd */
    vorigVak: undefined as { id: string; ref: Uint8ClampedArray; sleutels: Set<string> } | undefined,
    /** lademodus: geen live tellen en geen automatische vakfoto's */
    ladeModus: false,
  });
  st.current.dialoogOpen =
    st.current.vraagKomt || !!eanVraag || !!anderVak || vakKiezen || !!productEdit || bekijk || labelModus || !!ladeAnalyse;
  st.current.dozen = new Map(vakDozen.map((d) => [d.id, d]));
  st.current.labelModus = labelModus;
  st.current.alleenLezen = alleenLezen;
  // ook zolang het nieuwe vak nog laadt: anders telt de live-scanner even in het nieuwe vak
  st.current.ladeModus = ladeModus || (!!vakId && vak?.id !== vakId);

  useEffect(() => onDataChanged(() => st.current.productCache.clear()), []);
  // Nieuw vak: opnieuw beoordelen wat er in beeld is
  useEffect(() => {
    st.current.bekend.clear();
    st.current.geanalyseerd.clear();
    st.current.foto = undefined;
    st.current.naFoto = undefined;
    setWachtOpFoto(false);
    setFoto(undefined);
    setFotoMelding(st.current.meldingNaWissel);
    st.current.meldingNaWissel = undefined;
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
    return codeInFoto(f, hoeken);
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
        const vorig = s.vorigVak;
        if (vorig && vorigVakNegeren(vorig.id, u.doos.vakId, s.meter.verschilMet(vorig.ref))) {
          // telefoon hangt nog boven het vorige vak: niet vragen
          s.bekend.set(sleutel, 'negeer');
          vorig.sleutels.add(sleutel);
          return;
        }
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
    if (s.labelModus || s.alleenLezen || s.ladeModus) return;
    // Telefoon verplaatst na een automatische vakwissel: codes uit het vorige vak weer gewoon behandelen
    const vorig = s.vorigVak;
    if (vorig && s.meter.verschilMet(vorig.ref) > ANDER_BEELD) {
      for (const sl of vorig.sleutels) if (s.bekend.get(sl) === 'negeer') s.bekend.delete(sl);
      s.vorigVak = undefined;
    }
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
    if (s.fotoBezig || s.dialoogOpen || s.alleenLezen || s.ladeModus) return;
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
      s.fotoVakken.add(vid);
      setFotoMelding(res.melding);
      if (res.zonderCode.some((z) => !z.herkend)) signaal('vraag');
    } catch (e) {
      meldFout('het maken van de vakfoto', e);
      setFotoMelding('Analyse lukt nu niet. De doosjes zijn wel geteld; maak straks opnieuw een vakfoto.');
    } finally {
      s.fotoBezig = false;
      s.laatsteFoto = performance.now();
      setFotoBezig(false);
      // "Vak klaar" of "Lade klaar" wachtte op deze foto
      const na = s.naFoto;
      s.naFoto = undefined;
      setWachtOpFoto(false);
      if (na && s.fotoVakken.has(vid) && getInstellingen().actiefVakId === vid) void klaar(na);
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
    if (f?.ref && s.meter.verschilMet(f.ref) <= ANDER_BEELD) {
      items.push(...zonderCodeItems(f, s.dozen));
    }
    if (canvasRef.current && videoRef.current) tekenOverlay(canvasRef.current, videoRef.current, items);
  }

  // Camera en scanner (starten, stoppen bij achtergrond, scherm aan houden)
  const cam = useCamera({
    videoRef,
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
    st.current.ean.set(v.data.gtin, { tot: Date.now() + EAN_WACHT_MS, gezien: performance.now(), weg: false });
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
        const tekst = u.lade
          ? `Lade ${u.lade}: ${u.nieuw ? 'nieuw vak' : 'verder in'} ${u.vak.naam}`
          : `${u.nieuw ? 'Nieuw vak' : 'Vak gekozen'}: ${u.vak.naam} (${u.bron === 'code' ? 'code op het label' : 'tekst op het label'})`;
        // bij een ander vak wist de vakwissel de melding; dan pas daarna tonen
        if (u.vak.id !== getInstellingen().actiefVakId) st.current.meldingNaWissel = tekst;
        else setFotoMelding(tekst);
        setInstellingen({ actiefVakId: u.vak.id });
        signaal('nieuw');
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

  /** "Vak klaar" / "Lade klaar": elk vak heeft eerst een vakfoto nodig; die wordt zo nodig nu gemaakt. */
  function vakKlaar(na: 'vak' | 'lade') {
    const s = st.current;
    const heeftFoto = !!vakId && (s.fotoVakken.has(vakId) || fotoAantal > 0);
    if (heeftFoto || alleenLezen || !camera || camFout) {
      void klaar(na);
      return;
    }
    s.naFoto = na;
    s.nuFoto = true;
    setWachtOpFoto(true);
    setFotoMelding('Eerst een foto van dit vak…');
  }

  async function klaar(na: 'vak' | 'lade') {
    if (na === 'lade') {
      setFotoMelding(undefined);
      if (naarLadeKlaar()) return;
      setLabelModus(true);
      return;
    }
    const tid = getInstellingen().actieveTellingId;
    const v = volgendVakInLade(vakLijst, vak);
    if (!v || !tid) {
      setVakKiezen(true);
      return;
    }
    try {
      const doel = v.bestaand ?? (await nieuwVak(tid, v.naam));
      const ref = st.current.meter.momentopname();
      st.current.vorigVak = vakId && ref ? { id: vakId, ref, sleutels: new Set() } : undefined;
      st.current.meldingNaWissel = `Verder met ${doel.naam}`;
      setInstellingen({ actiefVakId: doel.id });
      signaal('nieuw');
    } catch (e) {
      meldFout('het aanmaken van het volgende vak', e);
    }
  }

  /** Lademodus: één foto van dit vak bewaren (de analyse komt bij "Lade klaar") en meteen door naar het volgende vak. */
  async function fotografeerVak() {
    const s = st.current;
    const video = videoRef.current;
    const tid = getInstellingen().actieveTellingId,
      vid = getInstellingen().actiefVakId;
    if (!video || !tid || !vid || !vak || ladeFotoBezig) return;
    setLadeFotoBezig(true);
    let klaar = () => {};
    lopendeFoto = new Promise((r) => (klaar = r));
    try {
      const bm = await maakFoto(video, camRef.current.camera?.track);
      // als JPEG bewaren: tien losse 12 MP-beelden in het geheugen is te veel voor een telefoon
      const blob = await verkleind(bm, 2600, 0.92);
      bm.close();
      // in de database, zodat de foto er nog is als de app sluit voor "Lade klaar"
      await bewaarLadeFoto({ vakId: vid, tellingId: tid, naam: vak.naam, blob });
      setLadeFotoAantal((await ladeFotosVan(tid)).length);
      // meteen analyseren (niet wachten op "Lade klaar"), zodat een elastiekje direct opvalt
      if (aiStaat() === 'aan') analyseerOpAchtergrond(vid, vak.naam, blob);
      signaal('nieuw');
      flitsRand('ok');
      const v = volgendVakInLade(vakLijst, vak);
      if (!v) return;
      const doel = v.bestaand ?? (await nieuwVak(tid, v.naam));
      const nr = leesVakNaam(doel.naam)?.nr;
      s.meldingNaWissel = `Foto van vak ${ladeInfo?.nr} gemaakt. Nu vak ${nr}.`;
      setInstellingen({ actiefVakId: doel.id });
    } catch (e) {
      meldFout('het maken van de vakfoto', e);
    } finally {
      setLadeFotoBezig(false);
      klaar();
    }
  }

  /** "Lade klaar": alle vakfoto's van de lade na elkaar analyseren. Zonder AI eerst vragen om de toegangscode. */
  async function ladeKlaar(zonderAi = false) {
    if (!zonderAi && aiStaat() === 'geen_instelling') {
      setAiVraag(true);
      return;
    }
    setAiVraag(false);
    // een vakfoto die nog wordt opgeslagen, hoort er ook bij
    await lopendeFoto;
    const tid = getInstellingen().actieveTellingId;
    if (!tid) return;
    let fotos;
    try {
      fotos = await ladeFotosVan(tid);
    } catch (e) {
      meldFout('het ophalen van de vakfoto’s', e);
      return;
    }
    // vakken die al op de achtergrond zijn geanalyseerd, plus de foto's die nog wachten
    const wachtend = new Set(fotos.map((f) => f.vakId));
    const lade = ladeInfo?.lade;
    const eerder = [...ladeUitslagen.values()].filter((u) => !wachtend.has(u.vakId) && (!lade || leesVakNaam(u.naam)?.lade === lade));
    const regels: LadeRegel[] = [...eerder, ...fotos.map((f) => ({ vakId: f.vakId, naam: f.naam, blob: f.blob, stand: 'wacht' as const }))];
    regels.sort((a, b) => (leesVakNaam(a.naam)?.nr ?? 0) - (leesVakNaam(b.naam)?.nr ?? 0));
    if (!regels.length) {
      setFotoMelding(undefined);
      if (naarLadeKlaar()) return;
      setLabelModus(true);
      return;
    }
    // Het vak waar de app na de laatste foto naartoe ging, is nog leeg: weer weghalen
    // (in de database kijken: de gegevens op het scherm kunnen vlak na de vakwissel nog van het vorige vak zijn)
    const hier = getInstellingen().actiefVakId;
    if (hier && !regels.some((r) => r.vakId === hier)) {
      try {
        const db = await getDb();
        const leeg = (await db.countFromIndex('dozen', 'vak', hier)) === 0 && (await db.countFromIndex('fotos', 'vak', hier)) === 0;
        if (leeg) {
          await verwijderVak(hier);
          setInstellingen({ actiefVakId: regels[regels.length - 1].vakId });
        }
      } catch (e) {
        meldFout('het opruimen van het lege vak', e);
      }
    }
    await analyseerLade(regels);
  }

  /** Eén vakfoto analyseren; geeft de regel voor het lade-overzicht. Gelukt: de wachtende foto is weg. */
  async function analyseerEen(r: LadeRegel): Promise<LadeRegel> {
    const tid = getInstellingen().actieveTellingId;
    const scanner = camRef.current.scanner;
    try {
      if (!tid || !scanner || !r.blob) throw new Error('De camera is niet klaar.');
      const bm = await createImageBitmap(r.blob);
      const res = await analyseerVakfoto(bm, scanner, { tellingId: tid, vakId: r.vakId });
      const termijn = { waarde: getInstellingen().termijnWaarde, eenheid: getInstellingen().termijnEenheid };
      // tellen wat echt in dit vak is geteld: een doosje dat ook op de foto van een ander vak staat, telt daar al
      const aantal = (await dozenInVak(r.vakId)).length;
      const verval = res.codes.map((c) => {
        if (c.elders) return undefined;
        const p = parseCode(c.text);
        return p.ok ? vervalStatus(p.data.expiry, termijn) : undefined;
      });
      // De AI gaf een fout (bijv. geen API-sleutel in de Worker): foto bewaren voor "Opnieuw proberen".
      // De codes in de foto zijn al geteld; opnieuw proberen telt ze niet dubbel.
      if (res.aiStatus === 'fout') return { ...r, stand: 'fout', aantal, melding: res.melding };
      await verwijderLadeFoto(r.vakId);
      return {
        ...r,
        stand: 'klaar',
        blob: undefined,
        aantal,
        verlopen: verval.filter((v) => v === 'verlopen').length,
        binnenkort: verval.filter((v) => v === 'binnenkort').length,
        melding: res.melding,
      };
    } catch (e) {
      logRegel('fout', `lade-analyse ${r.naam}: ${foutTekst(e)}`);
      return { ...r, stand: 'fout', melding: 'Analyse lukt nu niet. Probeer het opnieuw.' };
    }
  }

  /** Direct na de foto: dit vak op de achtergrond analyseren. Elastiekje gezien → meteen aanbieden om te tellen. */
  function analyseerOpAchtergrond(vakId: string, naam: string, blob: Blob) {
    void inRij(async () => {
      if (ladeUitslagen.get(vakId)?.stand === 'klaar') return; // al gedaan door "Lade klaar"
      const r = await analyseerEen({ vakId, naam, blob, stand: 'wacht' });
      ladeUitslagen.set(vakId, r);
      const tid = getInstellingen().actieveTellingId;
      if (tid) setLadeFotoAantal((await ladeFotosVan(tid)).length);
      if (r.stand !== 'klaar') return;
      if (r.verlopen) signaal('verlopen');
      const open = (await dozenInVak(vakId)).filter((d) => d.telStatus === 'wachtrij' || d.telStatus === 'twijfel');
      if (!open.length) return;
      const namen = await Promise.all(
        open.map(async (d) => (d.gtin ? (await product(d.gtin)).naam : (d.gelezen?.naam ?? 'Onbekend doosje'))),
      );
      signaal('vraag');
      setTeTellen({ vakId, vakNaam: naam, namen });
    });
  }

  async function analyseerLade(regels: LadeRegel[]) {
    let lijst = regels.map((r) => (r.stand === 'klaar' ? r : { ...r, stand: 'wacht' as const, melding: undefined }));
    const zet = (i: number, r: Partial<LadeRegel>) => {
      lijst = lijst.map((x, j) => (j === i ? { ...x, ...r } : x));
      setLadeAnalyse(lijst);
    };
    setLadeAnalyse(lijst);
    setLadeTeTellen(0);
    for (let i = 0; i < lijst.length; i++) {
      const r = lijst[i];
      if (r.stand === 'klaar' || !r.blob) continue;
      zet(i, { stand: 'bezig' });
      // in de rij: wacht op een analyse die al op de achtergrond loopt, en gebruik die uitslag als hij gelukt is
      const u = await inRij(async () => {
        const al = ladeUitslagen.get(r.vakId);
        if (al?.stand === 'klaar') return al;
        const nieuw = await analyseerEen(r);
        ladeUitslagen.set(r.vakId, nieuw);
        return nieuw;
      });
      zet(i, u);
    }
    const tid = getInstellingen().actieveTellingId;
    if (tid) setLadeFotoAantal((await ladeFotosVan(tid)).length);
    try {
      const dozen = (await Promise.all(lijst.map((r) => dozenInVak(r.vakId)))).flat();
      setLadeTeTellen(dozen.filter((d) => d.telStatus === 'wachtrij' || d.telStatus === 'twijfel').length);
    } catch (e) {
      meldFout('het nalopen van aangebroken doosjes', e);
    }
    signaal(
      lijst.some((x) => x.verlopen)
        ? 'verlopen'
        : lijst.some((x) => x.binnenkort)
          ? 'binnenkort'
          : lijst.some((x) => x.stand === 'fout')
            ? 'fout'
            : 'nieuw',
    );
  }

  async function zaklamp() {
    if (!camera) return;
    if (await camera.zetZaklamp(!zaklampAan)) setZaklampAan(!zaklampAan);
  }

  const zonderCodeOpen = vakDozen.filter(moetOmdraaien).length;
  const statusVan = (id?: string) => vakDozen.find((d) => d.id === id)?.status;

  const termijn = { waarde: inst.termijnWaarde, eenheid: inst.termijnEenheid };
  const { aangebroken, tht, zonderCodeNamen } = vakTellers(vakDozen, producten, termijn);
  const geluidAan = inst.geluid || inst.trillen;
  const online = useOnline();
  const wachtend = useQuery(wachtrijLengte, [], 0);
  const volgendeWaarsch = () => setWaarsch((oud) => oud.slice(1));
  const eerste = waarsch[0];
  const toonOmdraaien = zonderCodeOpen > omdraaiLater;

  // THT binnen termijn: kaart sluit na 3 s vanzelf; verlopen blijft staan tot "Doorgaan"
  useEffect(() => {
    if (eerste?.soort !== 'binnenkort') return;
    const t = setTimeout(volgendeWaarsch, 3000);
    return () => clearTimeout(t);
  }, [eerste?.id]);
  useEffect(() => {
    if (zonderCodeOpen < omdraaiLater) setOmdraaiLater(zonderCodeOpen);
  }, [zonderCodeOpen]);

  const terug =
    inst.actieveLadeId || !tellingId
      ? { href: '#/kast', label: 'Terug naar de ladekast' }
      : { href: '#/overzicht', label: 'Terug naar de telling' };

  return (
    <div class="scan thema-donker">
      <div class="camera-vak">
        <video ref={videoRef} class="camera" playsInline muted />
        <canvas ref={canvasRef} class="overlay" />
        {camera && !labelModus && <div class="scanlijn" aria-hidden="true" />}
        {inst.actieveLadeId && !labelModus && !ladeAnalyse && (
          <LadeStrook ladeId={inst.actieveLadeId} tellingId={tellingId} vakLijst={vakLijst} onAfronden={() => void ladeKlaar()} />
        )}

        {rand.n > 0 && <div key={rand.n} class={`scan-rand scan-rand-${rand.soort}`} aria-hidden />}
        {al && (
          <p class="al-gescand" role="status">
            <I als={Info} maat={18} />
            Al gescand · telt niet dubbel
          </p>
        )}

        <ScanKop
          terug={terug}
          vak={vak}
          online={online}
          wachtend={wachtend}
          geluidAan={geluidAan}
          onGeluid={() => setInstellingen({ geluid: !geluidAan, trillen: !geluidAan })}
          onVakKiezen={() => setVakKiezen(true)}
          aantal={vakDozen.length}
          flits={flits}
          aangebroken={aangebroken}
          tht={tht}
          zonderCodeOpen={zonderCodeOpen}
          fotoBezig={fotoBezig}
          foto={foto}
          onBekijkFoto={() => setBekijk(true)}
        />

        <CameraStatus
          fout={camFout}
          cameraKlaar={!!camera}
          alleenLezen={alleenLezen}
          tellingNaam={tellingInfo?.naam}
          onOpnieuw={cam.opnieuw}
        />

        {labelModus && (
          <LabelModus
            bezig={labelBezig}
            klaar={!!camera && !!cam.scanner}
            onVastleggen={legLabelVast}
            onZelfKiezen={() => {
              setLabelModus(false);
              setVakKiezen(true);
            }}
            onAnnuleer={() => (vakId ? setLabelModus(false) : (location.hash = terug.href))}
          />
        )}
        {aiVraag && (
          <AiUitVraag
            fotos={ladeFotoAantal}
            onInstellen={() => {
              setAiVraag(false);
              location.hash = '#/instellingen';
            }}
            onZonder={() => void ladeKlaar(true)}
            onAnnuleer={() => setAiVraag(false)}
          />
        )}
        {ladeAnalyse && (
          <LadeAnalyse
            regels={ladeAnalyse}
            teTellen={ladeTeTellen}
            onTellen={() => {
              const ids = ladeAnalyse.map((r) => r.vakId).join(',');
              for (const r of ladeAnalyse) if (r.stand === 'klaar') ladeUitslagen.delete(r.vakId);
              setLadeAnalyse(undefined);
              location.hash = `#/controleren?tellen=${ids}`;
            }}
            onOpnieuw={() => void analyseerLade(ladeAnalyse)}
            onVolgendeLade={() => {
              for (const r of ladeAnalyse) if (r.stand === 'klaar') ladeUitslagen.delete(r.vakId);
              setLadeAnalyse(undefined);
              setFotoMelding(undefined);
              if (naarLadeKlaar()) return;
              setLabelModus(true);
            }}
            onSluit={() => setLadeAnalyse(undefined)}
          />
        )}
        {/* tijdens de lademodus geen scanbediening eronder: die ligt toch niet aan te tikken onder de sluier */}
        <div class="scan-onder" hidden={labelModus || !!ladeAnalyse || aiVraag}>
          {teTellen && !eanVraag ? (
            <ElastiekKaart
              vakNaam={teTellen.vakNaam}
              namen={teTellen.namen}
              onTellen={() => {
                const id = teTellen.vakId;
                setTeTellen(undefined);
                location.hash = `#/controleren?tellen=${id}&terug=scan`;
              }}
              onLater={() => setTeTellen(undefined)}
            />
          ) : eanVraag ? (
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

          <ScanBediening
            fotoBezig={fotoBezig}
            heeftVak={!!vakId}
            onVakfoto={() => {
              st.current.nuFoto = true;
            }}
            onVakKiezen={() => setVakKiezen(true)}
            onVakKlaar={() => vakKlaar('vak')}
            lade={
              ladeModus && ladeInfo
                ? {
                    nr: ladeInfo.nr,
                    fotos: ladeFotoAantal,
                    bezig: ladeFotoBezig,
                    onFoto: () => void fotografeerVak(),
                    onLadeKlaar: () => void ladeKlaar(),
                  }
                : undefined
            }
            wachtOpFoto={wachtOpFoto}
            zaklamp={!!camera?.zaklamp}
            zaklampAan={zaklampAan}
            onZaklamp={zaklamp}
          />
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
          onGekozen={(v) => void startVakScan(v).catch((e) => meldFout('het kiezen van het vak', e))}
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
          nummers={fotoNummers(foto, statusVan)}
          kaders={fotoKaders(foto, vakDozen)}
          onSluit={() => setBekijk(false)}
        >
          {foto.res.melding && <p class="hint">{foto.res.melding}</p>}
        </FotoBekijker>
      )}
    </div>
  );
}
