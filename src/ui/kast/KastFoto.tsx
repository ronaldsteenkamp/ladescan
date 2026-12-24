/**
 * Foto van de ladekast: camerabeeld met hoekmarkeringen → foto of korte video-pan (scherpste frame) →
 * hoeken verslepen en raster bevestigen → perspectief rechttrekken → kaders per lade bewaren.
 * Werkt ook voor een bestaande (handmatige) kast: het raster wordt dan gekoppeld aan de bestaande laden.
 */
import type { TargetedEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Camera as CameraIcoon, ImagePlus, Video } from 'lucide-preact';
import { startCamera, cameraFoutTekst, type Camera } from '../../scan/camera';
import { maakFoto, videoFrame } from '../../lib/beeld';
import { geschatteVerhouding, homografie, pasToe, scherpte, warp, type P } from '../../lib/homografie';
import { getKast, koppelFoto, maakKast, MAX_KOLOMMEN, MAX_RIJEN } from '../../lib/kast';
import { meldFout } from '../../lib/fouten';
import { setInstellingen } from '../../lib/settings';
import type { Lade } from '../../lib/types';
import { haptiek, vang } from './beweging';
import { Pil, Stapper } from './onderdelen';

type Stap = 'camera' | 'hoeken' | 'opslaan';
const START: P[] = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.9 },
];

export function KastFoto(props: { kastId?: string; letter: string }) {
  const [stap, setStap] = useState<Stap>('camera');
  const [beeld, setBeeld] = useState<ImageBitmap>();
  const [beeldUrl, setBeeldUrl] = useState<string>();
  const [hoeken, setHoeken] = useState<P[]>(START);
  const [rijen, setRijen] = useState(7);
  const [kolommen, setKolommen] = useState(4);
  const [vast, setVast] = useState(false);
  const [melding, setMelding] = useState<string>();

  useEffect(() => {
    if (!props.kastId) return;
    void getKast(props.kastId).then((k) => {
      if (!k) return;
      setRijen(k.rijen);
      setKolommen(k.kolommen);
      setVast(true);
    });
  }, [props.kastId]);

  async function gekozen(bm: ImageBitmap) {
    setBeeld(bm);
    const c = new OffscreenCanvas(bm.width, bm.height);
    c.getContext('2d')!.drawImage(bm, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
    setBeeldUrl(URL.createObjectURL(blob));
    setHoeken(START);
    setStap('hoeken');
  }
  useEffect(() => () => void (beeldUrl && URL.revokeObjectURL(beeldUrl)), [beeldUrl]);

  async function opslaan() {
    if (!beeld) return;
    setStap('opslaan');
    try {
      const px = hoeken.map((h) => ({ x: h.x * beeld.width, y: h.y * beeld.height }));
      const verh = geschatteVerhouding(px);
      const breedte = Math.min(1400, Math.round(Math.max(...px.map((p) => p.x)) - Math.min(...px.map((p) => p.x))) || 1200);
      const hoogte = Math.round(breedte / verh);
      const bron = new OffscreenCanvas(beeld.width, beeld.height);
      const bctx = bron.getContext('2d')!;
      bctx.drawImage(beeld, 0, 0);
      const data = bctx.getImageData(0, 0, beeld.width, beeld.height);
      const uit = warp(data, px, breedte, hoogte);
      const doel = new OffscreenCanvas(breedte, hoogte);
      doel.getContext('2d')!.putImageData(new ImageData(uit as Uint8ClampedArray<ArrayBuffer>, breedte, hoogte), 0, 0);
      const blob = await doel.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
      const kaders = new Map<string, Lade['kaderInFoto']>();
      for (let r = 0; r < rijen; r++)
        for (let k = 0; k < kolommen; k++) {
          const x0 = (k / kolommen) * 100,
            x1 = ((k + 1) / kolommen) * 100,
            y0 = (r / rijen) * 100,
            y1 = ((r + 1) / rijen) * 100;
          kaders.set(`${r}:${k}`, [
            { x: x0, y: y0 },
            { x: x1, y: y0 },
            { x: x1, y: y1 },
            { x: x0, y: y1 },
          ]);
        }
      const id = props.kastId ?? (await maakKast({ rijen, kolommen, nummering: 'letter', bron: 'foto' })).id;
      await koppelFoto(id, { data: await blob.arrayBuffer(), type: 'image/jpeg' }, kaders);
      setInstellingen({ actieveKastId: id });
      haptiek('succes');
      location.hash = '#/kast';
    } catch (e) {
      meldFout('het rechttrekken van de foto', e);
      setStap('hoeken');
    }
  }

  if (stap === 'camera') return <CameraStap onBeeld={(b) => void gekozen(b)} melding={melding} setMelding={setMelding} />;

  return (
    <div class="benu-stapel">
      <p class="benu-hint">Sleep de vier hoeken naar de hoeken van de kast en controleer het raster.</p>
      <HoekEditor
        url={beeldUrl}
        verhouding={beeld ? beeld.width / beeld.height : 4 / 3}
        hoeken={hoeken}
        onHoeken={setHoeken}
        rijen={rijen}
        kolommen={kolommen}
      />
      {vast ? (
        <p class="benu-hint">
          Raster van de bestaande kast: {rijen} × {kolommen}. Tellingen en vakindeling blijven behouden.
        </p>
      ) : (
        <div class="stapper-rij">
          <Stapper label="Rijen (hoog)" waarde={rijen} min={1} max={MAX_RIJEN} onWaarde={setRijen} />
          <Stapper label="Kolommen (breed)" waarde={kolommen} min={1} max={MAX_KOLOMMEN} onWaarde={setKolommen} />
        </div>
      )}
      <div class="benu-actie benu-actie-twee">
        <Pil soort="zacht" onClick={() => setStap('camera')}>
          Opnieuw
        </Pil>
        <Pil onClick={() => void opslaan()} disabled={stap === 'opslaan'}>
          {stap === 'opslaan' ? 'Bezig…' : 'Raster klopt'}
        </Pil>
      </div>
    </div>
  );
}

function CameraStap(props: { onBeeld: (b: ImageBitmap) => void; melding?: string; setMelding: (m?: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const cam = useRef<Camera | undefined>(undefined);
  const [fout, setFout] = useState<string>();
  const [pan, setPan] = useState(false);
  useEffect(() => {
    let weg = false;
    if (!video.current) return;
    startCamera(video.current, undefined, { groothoek: true })
      .then((c) => {
        if (weg) c.stop();
        else cam.current = c;
      })
      .catch((e) => setFout(cameraFoutTekst(e)));
    return () => {
      weg = true;
      cam.current?.stop();
    };
  }, []);

  async function foto() {
    if (!video.current || !cam.current) return;
    haptiek('tik');
    props.onBeeld(await maakFoto(video.current, cam.current.track));
  }

  /** Video-pan: 3 seconden frames bekijken en het scherpste houden. */
  async function videoPan() {
    const v = video.current;
    if (!v || !cam.current || pan) return;
    setPan(true);
    props.setMelding('Loop langzaam langs de kast…');
    let beste: ImageBitmap | undefined;
    let besteScore = -1;
    const klein = new OffscreenCanvas(160, 120);
    const kctx = klein.getContext('2d', { willReadFrequently: true })!;
    const eind = performance.now() + 3000;
    while (performance.now() < eind) {
      const f = await videoFrame(v);
      kctx.drawImage(f, 0, 0, 160, 120);
      const d = kctx.getImageData(0, 0, 160, 120).data;
      const grijs = new Uint8ClampedArray(160 * 120);
      for (let i = 0; i < grijs.length; i++) grijs[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
      const s = scherpte(grijs, 160, 120);
      if (s > besteScore) {
        beste?.close();
        beste = f;
        besteScore = s;
      } else f.close();
      await new Promise((r) => setTimeout(r, 120));
    }
    setPan(false);
    props.setMelding(undefined);
    if (beste) props.onBeeld(beste);
  }

  async function uitBestand(e: TargetedEvent<HTMLInputElement>) {
    const f = e.currentTarget.files?.[0];
    if (f) props.onBeeld(await createImageBitmap(f, { imageOrientation: 'from-image' }));
  }

  return (
    <div class="benu-stapel">
      <div class="kast-camera">
        <video ref={video} playsInline muted class="kast-camera-video" />
        <span class="hoekmarkering hm-lb" aria-hidden="true" />
        <span class="hoekmarkering hm-rb" aria-hidden="true" />
        <span class="hoekmarkering hm-ro" aria-hidden="true" />
        <span class="hoekmarkering hm-lo" aria-hidden="true" />
        {(fout || props.melding) && <p class="kast-camera-melding">{fout ?? props.melding}</p>}
      </div>
      <p class="benu-hint">Zet de hele ladekast tussen de hoeken. Past hij niet? Kies Video en loop er langzaam langs.</p>
      <div class="benu-actie benu-actie-twee">
        <Pil soort="rand" icoon={Video} onClick={() => void videoPan()} disabled={!!fout || pan}>
          {pan ? 'Bezig…' : 'Video-pan'}
        </Pil>
        <Pil icoon={CameraIcoon} onClick={() => void foto()} disabled={!!fout || pan}>
          Foto maken
        </Pil>
      </div>
      <label class="pil pil-rand pil-breed bestand-knop">
        <ImagePlus size={18} aria-hidden="true" />
        <span>Foto kiezen</span>
        <input type="file" accept="image/*" class="sr-only" onChange={(e) => void uitBestand(e)} />
      </label>
    </div>
  );
}

/** Foto met vier versleepbare hoeken en het raster (via de homografie) eroverheen. */
function HoekEditor(props: { url?: string; verhouding: number; hoeken: P[]; onHoeken: (h: P[]) => void; rijen: number; kolommen: number }) {
  const vlak = useRef<HTMLDivElement>(null);
  const sleep = useRef<number | undefined>(undefined);
  const { hoeken, rijen, kolommen } = props;
  let lijnen: { a: P; b: P }[] = [];
  try {
    const h = homografie(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
      hoeken,
    );
    for (let r = 1; r < rijen; r++) lijnen.push({ a: pasToe(h, { x: 0, y: r / rijen }), b: pasToe(h, { x: 1, y: r / rijen }) });
    for (let k = 1; k < kolommen; k++) lijnen.push({ a: pasToe(h, { x: k / kolommen, y: 0 }), b: pasToe(h, { x: k / kolommen, y: 1 }) });
  } catch {
    lijnen = [];
  }
  function beweeg(e: PointerEvent) {
    if (sleep.current === undefined || !vlak.current) return;
    const r = vlak.current.getBoundingClientRect();
    const p = { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
    const nieuw = [...hoeken];
    nieuw[sleep.current] = p;
    props.onHoeken(nieuw);
  }
  const NAMEN = ['linksboven', 'rechtsboven', 'rechtsonder', 'linksonder'];
  return (
    <div
      ref={vlak}
      class="hoek-editor"
      style={{ aspectRatio: String(props.verhouding) }}
      onPointerMove={beweeg}
      onPointerUp={() => (sleep.current = undefined)}
      onPointerCancel={() => (sleep.current = undefined)}
    >
      {props.url && <img src={props.url} alt="Foto van de ladekast" draggable={false} />}
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
        <polygon class="hoek-kader" points={hoeken.map((h) => `${h.x},${h.y}`).join(' ')} />
        {lijnen.map((l, i) => (
          <line key={i} class="hoek-lijn" x1={l.a.x} y1={l.a.y} x2={l.b.x} y2={l.b.y} />
        ))}
      </svg>
      {hoeken.map((h, i) => (
        <button
          key={i}
          type="button"
          class="hoek-greep"
          style={{ left: `${h.x * 100}%`, top: `${h.y * 100}%` }}
          aria-label={`Hoek ${NAMEN[i]} verslepen (pijltjestoetsen)`}
          onPointerDown={(e) => {
            sleep.current = i;
            vang(e.currentTarget, e.pointerId);
            haptiek('tik');
          }}
          onPointerMove={beweeg}
          onKeyDown={(e) => {
            const d = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
            if (!d) return;
            e.preventDefault();
            const nieuw = [...hoeken];
            nieuw[i] = { x: Math.max(0, Math.min(1, h.x + d[0])), y: Math.max(0, Math.min(1, h.y + d[1])) };
            props.onHoeken(nieuw);
          }}
        />
      ))}
    </div>
  );
}
