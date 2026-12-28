/**
 * Eén kolom (halve lade) live filmen, in vier fasen:
 *   filmen       langzaam langs de kolom, met de codes naar boven; elk herkend doosje telt als vol
 *   optillen     alleen voor vakken waarvan nog geen code is gelezen: het voorste doosje voor de camera houden
 *   aangebroken  elk doosje met een elastiekje oppakken en de code laten zien; het serienummer zegt welk doosje het is.
 *                Meteen daarna de strips uit dat doosje fotograferen: de AI telt de tabletten
 *   nakijken     aantallen per vak controleren en opslaan
 * De beelden van het filmen blijven op het toestel; alleen een stripfoto gaat naar de AI, na een tik op Foto maken.
 */
import type { CSSProperties } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ArrowUpDown, Camera as CameraIc, Check, Flashlight, Minus, Plus, Search, X } from 'lucide-preact';
import type { FilmStand } from '../../herkenning/stilstand';
import { extraDoos, KolomVolger, type LiveDoos, type Richting } from '../../herkenning/volger';
import { aiStaat } from '../../lib/ai';
import { maakFoto } from '../../lib/beeld';
import { nieuweTelling, tellingen } from '../../lib/counting';
import { dataChanged } from '../../lib/db';
import { foutTekst, logRegel, meldFout, toon } from '../../lib/fouten';
import { telStripsVoorlopig, type VoorlopigeTelling } from '../../lib/stripsfoto';
import { werkIndelingBij } from '../../lib/indeling';
import { zetKolomLeeg } from '../../lib/kast';
import {
  bewaarKolom,
  groepeer,
  KOLOMNAAM,
  maandJaar,
  opPlek,
  teltInAndereKolom,
  vakVan,
  vulProductAan,
  type LiveGroep,
} from '../../lib/livekolom';
import {
  aantalInConcept,
  bewaarConcept,
  leesConcept,
  wisConcept,
  type Aangewezen,
  type FilmConcept,
  type FilmFase,
} from '../../lib/filmconcept';
import { boxKey } from '../../lib/gs1';
import { getInstellingen, setInstellingen, useInstellingen } from '../../lib/settings';
import type { Doos, Lade } from '../../lib/types';
import { signaal } from '../../scan/feedback';
import { useCamera } from '../../scan/useCamera';
import { TweeTikKnop, useVerval, vandaagNaam } from '../common';
import { I } from '../ds';
import { ProductFormulier } from '../product';
import { TelWijzeKeuze, useTelWijze } from '../TelWijze';
import { CameraStatus } from '../scan/CameraStatus';
import { haptiek, minderBeweging } from './beweging';
import { tekenFilm, type TikPlek } from './filmOverlay';
import { KopKaart, Pil, RolGetal, StatusChip } from './onderdelen';
import { aantalDoosjes } from './OpenOpnames';
import { tijdOfDatum } from './tekst';
import { KOLOM_LINKS, KOLOM_RECHTS, leesCodes, useFilm, type GelezenCode } from './useFilm';
import type { KastGegevens } from './useKast';

type Fase = FilmFase;
/** zo snel na een wijziging staat de opname in de database */
const BEWAAR_MS = 300;
/** zolang niet gezien, en dezelfde code is een volgend doosje (bij een streepjescode zonder serienummer) */
const WEG_MS = 2000;
/**
 * Een opgepakt doosje houd je dichter bij de camera dan bij het filmen: zoveel keer groter moet de code zijn. Zo telt een doosje
 * dat nog in de lade ligt niet als aangebroken, ook al is het in beeld.
 */
const OPGEPAKT = 1.3;
const groepNaam = (g: LiveGroep) => `${g.delen.middel} ${g.delen.sterkte}`.trim();

/** zo lang blijft de melding van een verlopen of bijna verlopen doosje staan bij het filmen */
const THT_MS = 8000;

interface FilmProps {
  lade: Lade;
  kolom: 0 | 1;
  gegevens: KastGegevens;
}

/** Is er van deze kolom een opname die nog niet is opgeslagen, dan eerst vragen of je daarmee verdergaat. */
export function FilmKolom(props: FilmProps) {
  const { lade, kolom } = props;
  const [tellingId] = useState(() => getInstellingen().actieveTellingId);
  const [bewaard, setBewaard] = useState<FilmConcept | 'laden' | 'geen'>('laden');
  const [verder, setVerder] = useState(false);
  useEffect(() => {
    leesConcept(tellingId, lade.id, kolom).then(
      (c) => setBewaard(c ?? 'geen'),
      (e) => {
        meldFout('het ophalen van de bewaarde opname', e);
        setBewaard('geen');
      },
    );
  }, []);
  if (bewaard === 'laden') return <div class="benu-scherm" aria-busy="true" />;
  if (bewaard === 'geen') return <Opname {...props} tellingId={tellingId} />;
  if (verder) return <Opname {...props} tellingId={bewaard.tellingId} begin={bewaard} />;
  return (
    <div class="benu-scherm">
      <KopKaart titel={`Lade ${lade.nummer} ${KOLOMNAAM[kolom]}`} sub="Nog niet opgeslagen" />
      <div class="benu-kaart geen-kast">
        <h2>Verder met deze kolom?</h2>
        <p>
          Er staan nog {aantalDoosjes(aantalInConcept(bewaard))} klaar van {tijdOfDatum(bewaard.op)}. Ze zijn bewaard, maar nog niet
          opgeslagen in de telling.
        </p>
        <Pil breed onClick={() => setVerder(true)}>
          Verder gaan
        </Pil>
        <TweeTikKnop
          class="pil pil-zacht pil-breed"
          label="Opnieuw beginnen"
          bevestig="Zeker? Deze doosjes vervallen"
          onBevestig={() =>
            void wisConcept(bewaard).then(
              () => setBewaard('geen'),
              (e) => meldFout('het wissen van de bewaarde opname', e),
            )
          }
        />
      </div>
    </div>
  );
}

/** Houdt de opname in de database bij, ook als het scherm ineens verdwijnt. Geeft een functie om dat te stoppen: opgeslagen. */
function useBewaarOpname(
  sleutel: Pick<FilmConcept, 'tellingId' | 'ladeId' | 'kolom'>,
  volger: KolomVolger,
  rest: () => Omit<FilmConcept, keyof typeof sleutel | 'op' | 'volger'>,
) {
  const s = useRef({ klaar: false, vorige: '', timer: undefined as ReturnType<typeof setTimeout> | undefined, rest });
  s.current.rest = rest;
  const telt = () => volger.dozen.filter((d) => d.telt);
  /** wat de gebruiker kwijt zou zijn; dat plekken nog wat verschuiven, is geen reden om opnieuw te bewaren */
  const vinger = () =>
    JSON.stringify([s.current.rest(), telt().map((d) => [d.id, d.status, d.sleutel, d.strips?.aantal, d.invoer?.aantal])]);

  async function bewaar(): Promise<void> {
    clearTimeout(s.current.timer);
    s.current.timer = undefined;
    if (s.current.klaar) return;
    const nu = vinger();
    if (telt().length) await bewaarConcept({ ...sleutel, ...s.current.rest(), op: Date.now(), volger: volger.stand() });
    else if (s.current.vorige) await wisConcept(sleutel);
    else return;
    s.current.vorige = nu;
  }
  const probeer = () => bewaar().catch((e) => meldFout('het bewaren van de opname', e));

  // na elke weergave: is er iets veranderd?
  useEffect(() => {
    if (s.current.klaar || s.current.timer || (!telt().length && !s.current.vorige) || vinger() === s.current.vorige) return;
    s.current.timer = setTimeout(() => void probeer(), BEWAAR_MS);
  });
  useEffect(() => {
    const weg = () => document.hidden && void probeer();
    const uit = () => void probeer();
    document.addEventListener('visibilitychange', weg);
    addEventListener('pagehide', uit);
    return () => {
      document.removeEventListener('visibilitychange', weg);
      removeEventListener('pagehide', uit);
      const n = telt().length;
      if (s.current.klaar || !n) return void probeer();
      void bewaar().then(
        () => {
          dataChanged();
          toon(`${aantalDoosjes(n)} bewaard, maar nog niet opgeslagen in de telling. Ga later verder met deze kolom.`);
        },
        (e) => meldFout('het bewaren van de opname', e),
      );
    };
  }, []);

  return async () => {
    s.current.klaar = true;
    clearTimeout(s.current.timer);
    await wisConcept(sleutel);
  };
}

function Opname(props: FilmProps & { tellingId?: string; begin?: FilmConcept }) {
  const { lade, kolom, begin } = props;
  const [volger] = useState(() => (begin ? KolomVolger.herstel(begin.volger) : new KolomVolger()));
  const [fase, setFase] = useState<Fase>(begin?.fase ?? 'filmen');
  /** aangebroken: het laatst aangewezen doosje, en het doosje waarvan nu de tabletten geteld worden */
  const [laatste, setLaatste] = useState(begin?.laatste);
  const [tellen, setTellen] = useState(begin?.tellen);
  const [, setTik] = useState(0);
  const ververs = () => setTik((n) => n + 1);
  /** vakken die volgens de gebruiker leeg zijn of worden overgeslagen */
  const [klaar, setKlaar] = useState<Set<string>>(() => new Set(begin?.klaar));
  const opgeslagen = useBewaarOpname({ tellingId: props.tellingId, ladeId: lade.id, kolom }, volger, () => ({
    fase,
    klaar: [...klaar],
    laatste,
    tellen,
  }));
  const productVan = (d: { gtin?: string }) => props.gegevens.productVan(d as Parameters<KastGegevens['productVan']>[0]);
  const groepen = groepeer(volger.dozen, lade, kolom, productVan);
  const open = groepen.filter((g) => g.vak && !g.bevestigd && !klaar.has(g.sleutel));
  const terug = `#/kast/lade/${encodeURIComponent(lade.nummer)}`;

  function filmKlaar() {
    haptiek('medium');
    volger.plaats();
    setFase(open.length ? 'optillen' : 'aangebroken');
  }

  if (fase === 'nakijken')
    return (
      <Nakijken
        lade={lade}
        kolom={kolom}
        volger={volger}
        groepen={groepen}
        producten={props.gegevens.producten}
        kanLeeg={!props.gegevens.standen.get(lade.id)?.helften[kolom]}
        terug={terug}
        onWijzig={ververs}
        onOpgeslagen={opgeslagen}
        onFilmen={() => (setKlaar(new Set()), setFase('filmen'))}
      />
    );
  return (
    <FilmCamera
      lade={lade}
      kolom={kolom}
      fase={fase}
      volger={volger}
      groepen={groepen}
      doel={fase === 'optillen' ? open[0] : undefined}
      nogOpen={open.length}
      productVan={productVan}
      producten={props.gegevens.producten}
      inLade={props.gegevens.dozenPerLade.get(lade.id) ?? []}
      onWijzig={ververs}
      onKlaar={filmKlaar}
      onVakKlaar={(sleutel) => {
        setKlaar((s) => new Set(s).add(sleutel));
        if (open.length <= 1) setFase('aangebroken');
      }}
      onAangebrokenKlaar={() => {
        haptiek('medium');
        setFase('nakijken');
      }}
      laatste={laatste}
      setLaatste={setLaatste}
      tellen={tellen}
      setTellen={setTellen}
      onSluit={() => (location.hash = terug)}
    />
  );
}

function FilmCamera(props: {
  lade: Lade;
  kolom: 0 | 1;
  fase: Exclude<Fase, 'nakijken'>;
  volger: KolomVolger;
  groepen: LiveGroep[];
  doel?: LiveGroep;
  nogOpen: number;
  productVan: Parameters<typeof vakVan>[2];
  producten: KastGegevens['producten'];
  /** de doosjes die in deze telling al in de lade zitten */
  inLade: Doos[];
  onWijzig: () => void;
  onKlaar: () => void;
  onVakKlaar: (sleutel: string) => void;
  onAangebrokenKlaar: () => void;
  /** aangebroken: het laatst aangewezen doosje, om het terug te kunnen draaien */
  laatste?: Aangewezen;
  setLaatste: (a?: Aangewezen) => void;
  /** aangebroken: het doosje waarvan nu de tabletten geteld worden */
  tellen?: string;
  setTellen: (id?: string) => void;
  onSluit: () => void;
}) {
  const { lade, kolom, volger, fase, groepen, laatste, setLaatste, tellen, setTellen } = props;
  const inst = useInstellingen();
  const verval = useVerval();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const plekken = useRef<TikPlek[]>([]);
  const [stand, setStand] = useState<FilmStand>('bewegen');
  const [zaklamp, setZaklamp] = useState(false);
  /** optillen: net gelezen (groen), of een doosje dat hier niet hoort */
  const [gelukt, setGelukt] = useState<LiveGroep>();
  // het net gelezen vak blijft even groen staan voordat het volgende komt
  const doel = gelukt ?? props.doel;
  const [vreemd, setVreemd] = useState<{ code: GelezenCode; naam: string }>();
  const rustig = useMemo(() => minderBeweging(), []);
  /** aangebroken: een doosje dat volgens de indeling in de andere kolom hoort */
  const [andere, setAndere] = useState<string>();
  /** filmen: het laatste doosje dat verlopen is of binnen de termijn valt */
  const [tht, setTht] = useState<{ soort: 'verlopen' | 'binnenkort'; naam: string; datum: string; tot: number }>();
  useEffect(() => {
    if (!tht) return;
    const t = setTimeout(() => setTht(undefined), Math.max(0, tht.tot - performance.now()));
    return () => clearTimeout(t);
  }, [tht]);
  const tellenDoos = tellen ? volger.dozen.find((d) => d.id === tellen) : undefined;
  /** wanneer elke code voor het laatst voor de camera was */
  const gezien = useRef(new Map<string, number>());
  useEffect(() => setVreemd(undefined), [props.doel?.sleutel]);

  const film = useFilm(videoRef, volger, {
    fotos: fase === 'filmen',
    opFoto: (gelezen) => haptiek(gelezen ? 'licht' : 'waarschuwing'),
    magMee: (c) => !teltInAndereKolom(lade, kolom, c.data, props.productVan, props.inLade),
    opNieuw: (nieuw) => {
      const s = nieuw.map((d) => verval(d.data?.expiry));
      const soort = s.includes('verlopen') ? 'verlopen' : s.includes('binnenkort') ? 'binnenkort' : undefined;
      signaal(soort ?? 'nieuw');
      // meteen in beeld welk doosje het is, niet alleen een geluid
      const d = soort && nieuw[s.indexOf(soort)];
      if (soort && d?.data?.expiry) {
        const naam = props.productVan({ gtin: d.data.gtin })?.naam ?? `GTIN ${d.data.gtin}`;
        setTht({ soort, naam, datum: maandJaar(d.data.expiry), tot: performance.now() + THT_MS });
      }
    },
  });

  function optillen(codes: GelezenCode[]) {
    if (!doel || gelukt) return;
    // wat nu voor de camera is, is bij het aanwijzen van aangebroken doosjes niet opnieuw opgepakt
    for (const c of codes) gezien.current.set(boxKey(c.data) ?? c.data.gtin, performance.now());
    // een code die al meetelde ligt nog in de kolom: dat is niet het opgetilde doosje
    const nieuw = codes.filter((c) => {
      const k = boxKey(c.data);
      return !k || !volger.dozen.some((d) => d.sleutel === k);
    });
    const goed = nieuw.find((c) => vakVan(lade, c.data.gtin, props.productVan)?.id === doel.sleutel);
    if (goed) voegToe(goed);
    else if (nieuw[0] && nieuw[0].data.gtin !== vreemd?.code.data.gtin) {
      const gtin = nieuw[0].data.gtin;
      setVreemd({ code: nieuw[0], naam: props.productVan({ gtin })?.naam ?? `GTIN ${gtin}` });
      signaal('vraag');
    }
  }

  function voegToe(c: GelezenCode) {
    if (!doel) return;
    // stond het doosje er al zonder code (aangetikt)? Dan krijgt dat nu zijn code, en telt het niet dubbel
    const los = doel.dozen.find((d) => d.soort === 'los');
    if (los) volger.dozen = volger.dozen.filter((d) => d !== los);
    const sleutel = boxKey(c.data);
    volger.dozen.push(
      extraDoos({
        soort: sleutel ? 'code' : 'ean',
        sleutel,
        data: c.data,
        gtin: c.data.gtin,
        plek: los?.plek ?? { x: 0, y: 0 },
        zonderPlek: !los || los.zonderPlek,
        status: los?.status ?? 'twijfel',
        handmatig: los?.handmatig,
      }),
    );
    const v = verval(c.data.expiry);
    signaal(v === 'verlopen' || v === 'binnenkort' ? v : 'nieuw');
    setVreemd(undefined);
    setGelukt(doel);
    props.onWijzig();
    const sl = doel.sleutel;
    setTimeout(() => {
      setGelukt(undefined);
      props.onVakKlaar(sl);
    }, 900);
  }

  function wijsAan(codes: GelezenCode[]) {
    const nu = performance.now();
    const gefilmd = volger.dozen.filter((d) => d.telt && d.maat > 0);
    const gewoon = mediaan(gefilmd.map((d) => d.maat));
    // de tabletten van een doosje worden geteld: wat dan voor de camera is, is dat doosje of zijn strips
    if (tellen) {
      for (const c of codes) gezien.current.set(boxKey(c.data) ?? c.data.gtin, nu);
      return;
    }
    for (const c of codes) {
      const id = boxKey(c.data) ?? c.data.gtin;
      const zelfde = gefilmd.find((d) => (d.sleutel ?? d.gtin) === id);
      // even groot als bij het filmen: dit doosje ligt nog in de lade
      if (c.maat < OPGEPAKT * (zelfde?.maat ?? gewoon ?? 0)) continue;
      const vorig = gezien.current.get(id);
      gezien.current.set(id, nu);
      // hetzelfde doosje ligt nog voor de camera
      if (vorig !== undefined && nu - vorig < WEG_MS) continue;
      const naam = props.productVan({ gtin: c.data.gtin })?.naam ?? `GTIN ${c.data.gtin}`;
      if (teltInAndereKolom(lade, kolom, c.data, props.productVan, props.inLade)) {
        setAndere(naam);
        signaal('vraag');
        continue;
      }
      const uit = volger.markeerAangebroken(c.data, nu);
      setAndere(undefined);
      setLaatste({ id: uit.doos.id, naam, soort: uit.soort });
      // meteen de tabletten tellen, als dat voor dit doosje nog niet is gedaan
      if (!uit.doos.strips) setTellen(uit.doos.id);
      if (uit.soort !== 'al') {
        signaal('nieuw');
        haptiek('licht');
      }
      return;
    }
  }

  function tabletten(aantal: number, telling?: VoorlopigeTelling) {
    if (tellenDoos) Object.assign(tellenDoos, { strips: { aantal, telling }, invoer: undefined });
    setTellen(undefined);
    haptiek('succes');
    props.onWijzig();
  }

  function ongedaan() {
    if (!laatste) return;
    volger.ongedaan(laatste.id, laatste.soort === 'nieuw');
    setLaatste(undefined);
    setTellen(undefined);
    haptiek('tik');
    props.onWijzig();
  }

  const cam = useCamera({
    videoRef,
    cameraId: inst.camera,
    opLeesStart: film.legVast,
    opDetecties: (dets) => {
      if (fase === 'filmen') film.verwerk(dets);
      // een foto die nog onderweg was toen het optillen begon, is van de hele kolom
      else if (!film.isFoto()) (fase === 'optillen' ? optillen : wijsAan)(leesCodes(dets));
      props.onWijzig();
    },
    opFrame: () => {
      const nu = performance.now();
      if (!videoRef.current || !canvasRef.current) return;
      if (fase === 'filmen') film.volgBeweging(nu);
      setStand(film.stand());
      plekken.current = tekenFilm(canvasRef.current, videoRef.current, {
        dozen: fase === 'filmen' ? volger.zichtbaar() : [],
        schotjes: fase === 'filmen' ? volger.vakgrenzen() : [],
        offset: volger.offset,
        verval,
        nu,
        rustig,
      });
    },
  });

  function tik(e: MouseEvent) {
    if (fase !== 'filmen') return;
    const r = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - r.left,
      y = e.clientY - r.top;
    const dichtst = plekken.current.map((p) => ({ p, a: Math.hypot(p.x - x, p.y - y) })).sort((a, b) => a.a - b.a)[0];
    if (!dichtst || dichtst.a > 44) return;
    volger.tik(dichtst.p.id, performance.now());
    const d = volger.dozen.find((q) => q.id === dichtst.p.id);
    if (d) vulProductAan(d, volger.dozen, volger.vakgrenzen());
    haptiek('tik');
    props.onWijzig();
  }

  const telt = volger.dozen.filter((d) => d.telt);
  const aangebroken = telt.filter((d) => d.status === 'aangebroken').length;
  const twijfel = telt.filter((d) => d.status === 'twijfel').length;
  const tellers = (
    <div class="film-tellers">
      <Teller n={telt.length - aangebroken - twijfel} tekst="vol" soort="vol" />
      <Teller n={aangebroken} tekst="aangebroken" soort="aangebroken" />
    </div>
  );
  return (
    <div class={`film film-${fase}`} data-stand={stand}>
      <div class="film-beeld" onClick={tik}>
        <video ref={videoRef} class="camera" playsInline muted aria-label="Camerabeeld" />
        <canvas ref={canvasRef} class="overlay" aria-hidden="true" />
        {fase === 'filmen' && (
          <span
            class="film-kolom"
            aria-hidden="true"
            style={{ left: `${KOLOM_LINKS * 100}%`, right: `${(1 - KOLOM_RECHTS) * 100}%` } as CSSProperties}
          />
        )}
        <CameraStatus fout={cam.fout} cameraKlaar={!!cam.camera} alleenLezen={false} onOpnieuw={cam.opnieuw} />
      </div>
      <header class="film-kop">
        <button type="button" class="film-rond" aria-label="Stoppen" onClick={props.onSluit}>
          <I als={X} maat={24} />
        </button>
        <h1>
          Lade {lade.nummer} <span>{KOLOMNAAM[kolom]}</span>
        </h1>
        {cam.camera?.zaklamp ? (
          <button
            type="button"
            class="film-rond"
            aria-label="Zaklamp"
            aria-pressed={zaklamp}
            onClick={() => void cam.camera!.zetZaklamp(!zaklamp).then((ok) => ok && setZaklamp(!zaklamp))}
          >
            <I als={Flashlight} maat={22} />
          </button>
        ) : (
          <span class="film-rond film-rond-leeg" />
        )}
      </header>

      {fase === 'filmen' ? (
        <section class="film-onder">
          <p class={`film-tip ${stand === 'snel' ? 'film-tip-snel' : ''}`} role="status">
            {filmTip(stand)}
          </p>
          {volger.zichtbaar().some((d) => !d.telt) && <p class="film-tip film-tip-extra">Draai doosjes zonder code om, of tik ze aan.</p>}
          {tht && (
            <p class={`film-tht film-tht-${tht.soort}`} role="alert">
              <strong>{tht.soort === 'verlopen' ? 'Vervallen' : 'Binnen termijn'}</strong> {tht.naam} · vervaldatum {tht.datum}
            </p>
          )}
          {tellers}
          {lade.kolommen[kolom].vakken.length > 0 && (
            <ul class="film-vakken" aria-label="Vakken in deze kolom">
              {groepen
                .filter((g) => g.vak)
                .map((g) => (
                  <li key={g.sleutel} class={g.bevestigd ? 'film-vak-klaar' : ''}>
                    {g.bevestigd && <I als={Check} maat={14} />}
                    {g.delen.middel} {g.delen.sterkte}
                    <span class="sr-only">{g.bevestigd ? ', herkend' : ', nog niet herkend'}</span>
                  </li>
                ))}
            </ul>
          )}
          <Pil breed icoon={Check} onClick={props.onKlaar} disabled={!cam.camera && !telt.length}>
            Kolom klaar
          </Pil>
        </section>
      ) : fase === 'aangebroken' && tellenDoos && laatste ? (
        <StripsTellen
          key={tellenDoos.id}
          naam={laatste.naam}
          nieuw={laatste.soort === 'nieuw'}
          nr={aangebroken}
          verpakking={tellenDoos.gtin ? props.producten.get(tellenDoos.gtin)?.verpakking : undefined}
          foto={() => (videoRef.current ? maakFoto(videoRef.current, cam.camera?.track) : undefined)}
          begin={tellenDoos.invoer}
          onInvoer={(invoer) => {
            tellenDoos.invoer = invoer;
            props.onWijzig();
          }}
          onOpslaan={tabletten}
          onTochVol={ongedaan}
          onLater={() => setTellen(undefined)}
        />
      ) : fase === 'aangebroken' ? (
        <section class="film-onder">
          <div class="film-til" role="status">
            <span class="film-til-ic" aria-hidden="true">
              {aangebroken}
            </span>
            <div>
              <h2>Aangebroken doosjes</h2>
              <p>Pak elk doosje met een elastiekje op en houd de code dicht bij de camera. Daarna tel je de tabletten erin.</p>
            </div>
          </div>
          {laatste && (
            <div class="film-vreemd film-aangewezen" role="status">
              <p>
                <strong>{laatste.naam}</strong> {aangewezenTekst(laatste.soort, volger.dozen.find((d) => d.id === laatste.id)?.strips)}
              </p>
              {laatste.soort !== 'al' && (
                <Pil soort="zacht" class="pil-klein" onClick={ongedaan}>
                  {laatste.soort === 'nieuw' ? 'Niet meetellen' : 'Toch vol'}
                </Pil>
              )}
            </div>
          )}
          {andere && (
            <p class="film-vreemd" role="alert">
              <strong>{andere}</strong> hoort volgens de indeling in de andere kolom.
            </p>
          )}
          {tellers}
          <Pil breed icoon={Check} onClick={props.onAangebrokenKlaar}>
            {aangebroken ? 'Klaar met aangebroken' : 'Geen aangebroken doosjes'}
          </Pil>
        </section>
      ) : (
        doel && (
          <section class="film-onder">
            <div key={doel.sleutel} class={`film-til ${gelukt ? 'film-til-klaar' : ''}`} role="status">
              <span class="film-til-ic" aria-hidden="true">
                {gelukt ? <I als={Check} maat={30} /> : props.nogOpen}
              </span>
              <div>
                <h2>
                  {doel.delen.middel} {doel.delen.sterkte}
                </h2>
                <p class="film-til-merk">{doel.delen.merk}</p>
                <p>{gelukt ? 'Code gelezen' : 'Til het voorste doosje op en houd de code voor de camera.'}</p>
              </div>
            </div>
            {vreemd && !gelukt && (
              <div class="film-vreemd" role="alert">
                <p>
                  <strong>{vreemd.naam}</strong> hoort volgens de indeling niet in dit vak.
                </p>
                <Pil soort="zacht" class="pil-klein" onClick={() => voegToe(vreemd.code)}>
                  Toch meetellen
                </Pil>
              </div>
            )}
            <div class="benu-actie benu-actie-twee">
              <Pil soort="zacht" disabled={!!gelukt} onClick={() => props.onVakKlaar(doel.sleutel)}>
                {doel.dozen.length ? 'Overslaan' : 'Vak is leeg'}
              </Pil>
            </div>
          </section>
        )
      )}
    </div>
  );
}

/** De getelde tabletten in de aangebroken doosjes van een vak, bijvoorbeeld "7 + 12 tabletten". */
function tablettenTekst(dozen: LiveDoos[]): string {
  const n = dozen.filter((d) => d.status === 'aangebroken' && d.strips).map((d) => d.strips!.aantal);
  return n.length ? ` (${n.join(' + ')} ${n.length === 1 && n[0] === 1 ? 'tablet' : 'tabletten'})` : '';
}

function aangewezenTekst(soort: 'al' | 'gemarkeerd' | 'nieuw', strips?: LiveDoos['strips']): string {
  const n = strips ? `: ${strips.aantal} ${strips.aantal === 1 ? 'tablet' : 'tabletten'}` : '';
  if (soort === 'al') return `was al aangebroken${n}.`;
  if (soort === 'nieuw') return `is aangebroken${n}. Dit doosje was bij het filmen niet gezien en telt nu mee.`;
  return `is aangebroken${n}.`;
}

/**
 * De tabletten in het net aangewezen doosje: de strips plat onder de camera en één foto, die de AI telt. Zonder AI, of als
 * het tellen niet lukt, vul je het aantal zelf in. Er gaat alleen een beeld naar buiten na een tik op Foto maken.
 */
function StripsTellen(props: {
  naam: string;
  /** bij het filmen niet gezien: telt pas mee doordat het nu is aangewezen */
  nieuw: boolean;
  nr: number;
  verpakking?: number;
  foto: () => Promise<ImageBitmap> | undefined;
  /** eerder ingevuld, maar nog niet opgeslagen */
  begin?: LiveDoos['invoer'];
  onInvoer: (invoer: LiveDoos['invoer']) => void;
  onOpslaan: (aantal: number, telling?: VoorlopigeTelling) => void;
  onTochVol: () => void;
  onLater: () => void;
}) {
  /** zonder AI-hulp valt er niets te kiezen */
  const kanAi = aiStaat() === 'aan';
  const wijze = useTelWijze();
  const ai = kanAi && wijze === 'ai';
  const [aantal, setAantal] = useState(props.begin?.aantal);
  const [telling, setTelling] = useState(props.begin?.telling);
  useEffect(() => {
    if (aantal !== props.begin?.aantal || telling !== props.begin?.telling) props.onInvoer({ aantal, telling });
  }, [aantal, telling]);
  const [bezig, setBezig] = useState(false);
  const [melding, setMelding] = useState<string>();

  async function maakStripsFoto() {
    const beeld = props.foto();
    if (!beeld) return;
    setBezig(true);
    setMelding(undefined);
    try {
      const r = await telStripsVoorlopig(await beeld, { naam: props.naam, verpakking: props.verpakking });
      if (r.ok) {
        setTelling(r.telling);
        setAantal(r.telling.uitslag.aantal);
        const w = [...r.telling.uitslag.waarschuwingen, r.telling.antwoord.opmerking].filter(Boolean).join(' ');
        setMelding(r.telling.uitslag.telStatus === 'twijfel' ? `Controleer het aantal. ${w}`.trim() : w || undefined);
        haptiek('licht');
      } else
        setMelding(
          r.limiet
            ? 'Even wachten: te veel tellingen achter elkaar. Maak zo een nieuwe foto, of vul het aantal zelf in.'
            : `Tellen lukt nu niet: ${r.fout}. Vul het aantal zelf in.`,
        );
    } catch (e) {
      logRegel('fout', `strips tellen bij filmen: ${foutTekst(e)}`);
      setMelding('Tellen lukt nu niet. Vul het aantal zelf in.');
    } finally {
      setBezig(false);
    }
  }

  const zet = (n: number) => setAantal(Math.max(0, Math.round(n)));
  return (
    <section class="film-onder film-strips" aria-label={`Tabletten tellen: ${props.naam}`}>
      <div class="film-til" role="status">
        <span class="film-til-ic" aria-hidden="true">
          {props.nr}
        </span>
        <div>
          <h2>{props.naam}</h2>
          <p>
            {props.nieuw ? 'Aangebroken, en bij het filmen niet gezien: telt nu mee. ' : 'Aangebroken. '}
            {ai
              ? 'Leg de strips uit dit doosje plat onder de camera, kuipjes naar boven, en maak een foto.'
              : 'Tel de tabletten uit dit doosje en vul het aantal in.'}
          </p>
        </div>
      </div>
      {kanAi && !bezig && <TelWijzeKeuze />}
      {bezig && (
        <p class="film-tip" role="status">
          Tellen…
        </p>
      )}
      {melding && <p class="film-tip film-tip-extra">{melding}</p>}
      <div class="film-strips-aantal">
        <label for="film-tabletten">Losse tabletten</label>
        <div class="stapper">
          <button
            type="button"
            class="stapper-knop"
            disabled={!aantal}
            onClick={() => zet((aantal ?? 0) - 1)}
            aria-label="Eén tablet minder"
          >
            <I als={Minus} maat={20} />
          </button>
          <input
            id="film-tabletten"
            class="stapper-waarde"
            type="number"
            inputMode="numeric"
            min={0}
            value={aantal ?? ''}
            onInput={(e) => {
              const v = e.currentTarget.value;
              if (v === '') setAantal(undefined);
              else zet(Number(v));
            }}
          />
          <button type="button" class="stapper-knop" onClick={() => zet((aantal ?? 0) + 1)} aria-label="Eén tablet meer">
            <I als={Plus} maat={20} />
          </button>
        </div>
      </div>
      {ai && (
        <Pil breed soort={aantal === undefined ? 'hoofd' : 'zacht'} icoon={CameraIc} disabled={bezig} onClick={() => void maakStripsFoto()}>
          {telling ? 'Nieuwe foto' : 'Foto maken'}
        </Pil>
      )}
      {(aantal !== undefined || !ai) && (
        <Pil breed icoon={Check} disabled={aantal === undefined || bezig} onClick={() => props.onOpslaan(aantal!, telling)}>
          Aantal opslaan
        </Pil>
      )}
      <div class="benu-actie benu-actie-twee">
        <Pil soort="zacht" disabled={bezig} onClick={props.onTochVol}>
          {props.nieuw ? 'Niet meetellen' : 'Toch vol'}
        </Pil>
        <Pil soort="zacht" disabled={bezig} onClick={props.onLater}>
          Later tellen
        </Pil>
      </div>
    </section>
  );
}

function mediaan(l: number[]): number | undefined {
  const s = [...l].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function filmTip(stand: FilmStand): string {
  if (stand === 'foto') return 'Blijf stil: de app maakt een scherpe foto.';
  if (stand === 'snel') return 'Iets langzamer, en houd daarna even stil.';
  if (stand === 'niets') return 'Geen code gelezen. Ga iets dichterbij en houd weer stil.';
  if (stand === 'klaar') return 'Gelukt. Schuif door naar het volgende stuk.';
  return 'Houd de telefoon stil boven een stuk van de kolom, met de codes naar boven.';
}

function Teller(props: { n: number; tekst: string; soort: string }) {
  return (
    <span class={`film-teller film-teller-${props.soort}`}>
      <RolGetal waarde={props.n} /> {props.tekst}
    </span>
  );
}

function Nakijken(props: {
  lade: Lade;
  kolom: 0 | 1;
  volger: KolomVolger;
  groepen: LiveGroep[];
  producten: KastGegevens['producten'];
  /** in deze kolom is nog niets geteld: zonder doosjes kan hij leeg zijn */
  kanLeeg: boolean;
  terug: string;
  onWijzig: () => void;
  /** staat in de telling: het vangnet mag weg */
  onOpgeslagen: () => Promise<void>;
  onFilmen: () => void;
}) {
  const { lade, kolom, volger } = props;
  const verval = useVerval();
  const inst = useInstellingen();
  const gemeten = volger.as();
  const richting: Richting = { as: gemeten ?? inst.filmAs ?? 'y', om: inst.filmOm?.[kolom] ?? false };
  const groepen = opPlek(props.groepen, richting);
  const geplaatst = groepen.filter((g) => g.dozen.some((d) => !d.zonderPlek));
  const [bezig, setBezig] = useState(false);
  /** onbekende GTIN die nu aan een artikel uit het assortiment wordt gekoppeld */
  const [koppel, setKoppel] = useState<string>();
  const aantal = volger.dozen.filter((d) => d.telt).length;
  /** aangebroken doosjes waarvan de tabletten nog niet geteld zijn: die tel je na het opslaan */
  const nogTellen = (d: LiveDoos) => d.telt && d.status === 'aangebroken' && !d.strips;
  const strips = volger.dozen.some(nogTellen);
  useEffect(() => window.scrollTo(0, 0), []);

  function keerOm() {
    const om: [boolean, boolean] = [...(inst.filmOm ?? [false, false])];
    om[kolom] = !om[kolom];
    setInstellingen({ filmOm: om });
    haptiek('tik');
  }
  function wissel(d: LiveDoos) {
    d.status = d.status === 'aangebroken' ? 'vol' : 'aangebroken';
    d.handmatig = true;
    haptiek('tik');
    props.onWijzig();
  }
  function erbij(g: LiveGroep) {
    const gtin = g.dozen.find((d) => d.gtin)?.gtin ?? g.vak?.gtins[0];
    const buur = g.dozen.find((d) => !d.zonderPlek);
    volger.dozen.push(extraDoos({ gtin, plek: buur?.plek ?? { x: 0, y: 0 }, zonderPlek: !buur, handmatig: true }));
    haptiek('tik');
    props.onWijzig();
  }
  function eraf(g: LiveGroep) {
    const weg = [...g.dozen].reverse().find((d) => d.soort !== 'code');
    if (weg) volger.dozen = volger.dozen.filter((d) => d !== weg);
    haptiek('tik');
    props.onWijzig();
  }

  async function tellingId(): Promise<string> {
    const t = (await tellingen()).find((x) => x.id === getInstellingen().actieveTellingId);
    return t && !t.afgerond ? t.id : (await nieuweTelling(vandaagNaam())).id;
  }

  /** niets in de kolom: niets op te slaan, maar hij is wel geteld */
  async function isLeeg() {
    setBezig(true);
    try {
      const tid = await tellingId();
      await zetKolomLeeg(lade.id, kolom, tid, true);
      await props.onOpgeslagen().catch((e) => meldFout('het opruimen van de bewaarde opname', e));
      setInstellingen({ actieveTellingId: tid, actieveKastId: lade.kastId });
      haptiek('succes');
      location.hash = props.terug;
    } catch (e) {
      meldFout('het aanmerken van de lege kolom', e);
      setBezig(false);
    }
  }

  async function opslaan() {
    setBezig(true);
    try {
      const tid = await tellingId();
      const nu = Date.now();
      const uit = await bewaarKolom(lade, kolom, tid, volger.dozen, nu, volger.vakgrenzen(), richting);
      await props.onOpgeslagen().catch((e) => meldFout('het opruimen van de bewaarde opname', e));
      if (gemeten) setInstellingen({ filmAs: gemeten });
      setInstellingen({ actieveTellingId: tid, actieveKastId: lade.kastId });
      // lukt de indeling niet, dan zijn de doosjes wel opgeslagen
      await werkIndelingBij(lade.id, tid, { kolom, op: nu }).catch((e) => meldFout('het maken van de vakindeling', e));
      haptiek('succes');
      if (uit.verplaatst)
        toon(
          uit.verplaatst === 1
            ? '1 doosje was al in een andere lade geteld en is hierheen verplaatst.'
            : `${uit.verplaatst} doosjes waren al in een andere lade geteld en zijn hierheen verplaatst.`,
        );
      // ook een geteld doosje dat niet bij een opgeslagen doosje terechtkwam, moet nog geteld worden
      const rest = volger.dozen.some((d) => nogTellen(d) || (d.telt && d.status === 'aangebroken' && !uit.doosVan.has(d.id)));
      location.hash = rest ? `#/kast/strips/${encodeURIComponent(lade.nummer)}/${kolom}` : props.terug;
    } catch (e) {
      meldFout('het opslaan van de kolom', e);
      setBezig(false);
    }
  }

  return (
    <div class="benu-scherm film-nakijken">
      <KopKaart titel={`Lade ${lade.nummer} nakijken`} sub={`${KOLOMNAAM[kolom]} · ${aantal} ${aantal === 1 ? 'doosje' : 'doosjes'}`} />
      {groepen.length === 0 && (
        <p class="benu-hint">
          Geen doosjes herkend. Film de kolom nog een keer{props.kanLeeg && ', of kies Kolom is leeg als er niets in ligt'}.
        </p>
      )}
      {geplaatst.length > 1 && (
        <section class="benu-kaart na-richting" aria-label="Volgorde in de lade">
          <dl>
            <dt>Achterin</dt>
            <dd>{groepNaam(geplaatst[0])}</dd>
            <dt>Voorin</dt>
            <dd>{groepNaam(geplaatst[geplaatst.length - 1])}</dd>
          </dl>
          <Pil soort="zacht" icoon={ArrowUpDown} onClick={keerOm}>
            Omdraaien
          </Pil>
        </section>
      )}
      {groepen.length > 0 && <p class="benu-hint">Tik op een blokje om vol of aangebroken te kiezen.</p>}
      {groepen.map((g, i) => {
        const naam = `${g.delen.middel} ${g.delen.sterkte}`.trim();
        const v = verval(g.vroegste);
        const onbekend = g.dozen.find((d) => d.gtin && (props.producten.get(d.gtin)?.onbekend ?? true))?.gtin;
        const los = g.dozen.some((d) => d.soort !== 'code');
        const kanErbij = g.dozen.some((d) => d.gtin) || !!g.vak?.gtins.length;
        return (
          <section
            key={g.sleutel}
            class={`benu-kaart na-vak ${g.twijfel ? 'na-vak-twijfel' : ''}`}
            style={{ '--i': i } as CSSProperties}
            aria-label={naam}
          >
            <div class="na-vak-kop">
              <h2>{naam}</h2>
              <p>
                {g.delen.merk || 'Merk onbekend'}
                {!g.vak && ' · nog geen vak'}
              </p>
            </div>
            {onbekend && (
              <Pil soort="zacht" icoon={Search} onClick={() => setKoppel(onbekend)}>
                Product kiezen
              </Pil>
            )}
            <div class="na-blokjes">
              {g.dozen.map((d, n) => (
                <button
                  key={d.id}
                  type="button"
                  class={`na-blok na-blok-${d.status}`}
                  onClick={() => wissel(d)}
                  aria-label={`Doosje ${n + 1}: ${d.status === 'twijfel' ? 'vol of aangebroken?' : d.status}${d.status === 'aangebroken' && d.strips ? `, ${d.strips.aantal} tabletten` : ''}`}
                >
                  <span aria-hidden="true">{d.status === 'twijfel' ? '?' : ''}</span>
                </button>
              ))}
              {g.dozen.length === 0 && <span class="benu-hint">Geen doosjes gezien</span>}
            </div>
            <div class="na-vak-onder">
              <p>
                {g.vol} vol · {g.aangebroken} aangebroken{g.twijfel > 0 && ` · ${g.twijfel} twijfel`}
                {tablettenTekst(g.dozen)}
              </p>
              <div class="stapper" role="group" aria-label={`Aantal doosjes ${naam}`}>
                <button type="button" class="stapper-knop" disabled={!los} onClick={() => eraf(g)} aria-label={`${naam}: doosje eraf`}>
                  <I als={Minus} maat={20} />
                </button>
                <RolGetal waarde={g.dozen.length} class="stapper-waarde" />
                <button
                  type="button"
                  class="stapper-knop"
                  disabled={!kanErbij}
                  onClick={() => erbij(g)}
                  aria-label={`${naam}: doosje erbij`}
                >
                  <I als={Plus} maat={20} />
                </button>
              </div>
            </div>
            {g.vroegste && (
              <p class={`na-datum ${v === 'verlopen' || v === 'binnenkort' ? `na-datum-${v}` : ''}`}>
                Vroegste gescande datum: <strong>{maandJaar(g.vroegste)}</strong>
                {(v === 'verlopen' || v === 'binnenkort') && (
                  <StatusChip soort={v}>{v === 'verlopen' ? 'Vervallen' : 'Binnen termijn'}</StatusChip>
                )}
              </p>
            )}
          </section>
        );
      })}
      {koppel && (
        <ProductFormulier
          product={props.producten.get(koppel) ?? { gtin: koppel, naam: '', onbekend: true, handmatig: false }}
          onKlaar={() => setKoppel(undefined)}
        />
      )}
      <div class="benu-actie benu-stapel-knoppen na-acties">
        {!aantal && props.kanLeeg ? (
          <Pil breed icoon={Check} disabled={bezig} onClick={() => void isLeeg()}>
            Kolom is leeg
          </Pil>
        ) : (
          <Pil breed icoon={Check} disabled={bezig || !aantal} onClick={() => void opslaan()}>
            {strips ? 'Opslaan en strips tellen' : 'Kolom opslaan'}
          </Pil>
        )}
        <Pil breed soort="zacht" disabled={bezig} onClick={props.onFilmen}>
          Verder filmen
        </Pil>
      </div>
    </div>
  );
}
