import { foutTekst, logRegel, toon } from '../lib/fouten';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Camera as CameraIc, Check, Minus, Plus, ScanLine } from 'lucide-preact';
import { maakFoto } from '../lib/beeld';
import { getDb } from '../lib/db';
import { bewaarInvoer, doosInvoer, leesInvoer } from '../lib/invoer';
import { nietTeTellen, opnieuwTellen, telStrips, zetAantal, type StripsResultaat } from '../lib/stripsfoto';
import type { Doos } from '../lib/types';
import { zetHandmatig } from '../lib/counting';
import { cameraFoutTekst, startCamera, type Camera } from '../scan/camera';
import { Sheet } from './common';
import { I } from './ds';
import { StripsWeergave } from './StripsWeergave';
import { TelWijzeKeuze, useTelWijze } from './TelWijze';
import { aiStaat } from '../lib/ai';

/** Wat er uit een gelezen code volgt; `klaar`: het juiste doosje, verder lezen is niet nodig. */
export interface CodeUitslag {
  klaar: boolean;
  tekst: string;
}

/** Eén aangebroken doosje tellen: één foto van de strips, of het aantal met de hand; aantal controleren, opslaan. */
export function TelSheet(props: {
  doos: Doos;
  naam: string;
  vak: string;
  verpakking?: number;
  volgende?: Doos;
  /**
   * Eerst de code van het doosje lezen. Krijgt steeds het camerabeeld, tot de uitslag `klaar` is. `bezet`: er is al een aantal
   * ingevuld, dus niet naar een ander doosje springen.
   */
  /** de code van dit doosje is net al gelezen, bij het springen vanaf een ander doosje */
  codeVooraf?: CodeUitslag;
  leesCode?: (video: HTMLVideoElement, bezet: () => boolean) => Promise<CodeUitslag | undefined>;
  onVolgende: (id: string) => void;
  onSluit: () => void;
}) {
  const d = props.doos;
  const videoRef = useRef<HTMLVideoElement>(null);
  const cam = useRef<Camera | undefined>(undefined);
  const [camFout, setCamFout] = useState<string>();
  const [bezig, setBezig] = useState(false);
  const [res, setRes] = useState<StripsResultaat>();
  const [aantal, setAantal] = useState<number | undefined>(() => leesInvoer<number>(doosInvoer(d.id)) ?? d.aantal);
  /** eerder ingevuld, maar toen niet opgeslagen */
  const [eerder] = useState(() => leesInvoer<number>(doosInvoer(d.id)) !== undefined);
  const [eerdereFoto, setEerdereFoto] = useState<Blob>();
  /** het aantal is met de hand veranderd */
  const zelfAangepast = useRef(eerder);
  const [code, setCode] = useState<CodeUitslag | undefined>(props.codeVooraf);
  /** zonder AI-hulp valt er niets te kiezen */
  const kanAi = aiStaat() !== 'geen_instelling';
  const wijze = useTelWijze();
  const zelf = kanAi && wijze === 'zelf';
  // wie zelf invult, heeft de camera alleen nodig om de code van het doosje te lezen
  const toonCamera = !bezig && (zelf ? !!props.leesCode && !code?.klaar : !res);
  const leesCode = useRef(props.leesCode);
  leesCode.current = props.leesCode;

  /** met de hand ingevuld: blijft staan tot het is opgeslagen, ook als dit venster per ongeluk dichtgaat */
  function vulIn(n: number | undefined) {
    zelfAangepast.current = true;
    setAantal(n);
    bewaarInvoer(doosInvoer(d.id), n);
  }
  /** een keuze is gemaakt: het ingevulde aantal hoeft niet meer bewaard */
  const kies = (p: Promise<unknown>) => p.then(() => bewaarInvoer(doosInvoer(d.id), undefined));
  useEffect(
    () => () => {
      const n = leesInvoer<number>(doosInvoer(d.id));
      if (n !== undefined) toon(`${props.naam}: ${n} is nog niet opgeslagen. Open het doosje om het op te slaan.`);
    },
    [],
  );

  useEffect(() => {
    if (!toonCamera) return;
    let stop = false;
    startCamera(videoRef.current!)
      .then((c) => {
        if (stop) c.stop();
        else {
          cam.current = c;
          setCamFout(undefined);
        }
      })
      .catch((e) => setCamFout(cameraFoutTekst(e)));
    return () => {
      stop = true;
      cam.current?.stop();
      cam.current = undefined;
    };
  }, [toonCamera]);

  // Eerst de code van het opgepakte doosje; op het toestel, zonder AI
  useEffect(() => {
    if (!toonCamera || !leesCode.current || code?.klaar) return;
    let stop = false;
    void (async () => {
      while (!stop) {
        const video = videoRef.current;
        try {
          const u = video?.videoWidth ? await leesCode.current?.(video, () => zelfAangepast.current) : undefined;
          if (stop) return;
          if (u) setCode(u);
          if (u?.klaar) return;
        } catch (e) {
          logRegel('fout', `code lezen bij strips: ${foutTekst(e)}`);
          await new Promise((r) => setTimeout(r, 1000));
        }
        await new Promise((r) => setTimeout(r, 150));
      }
    })();
    return () => void (stop = true);
  }, [toonCamera, code?.klaar]);

  // Bestaande stripfoto tonen bij twijfel/geteld
  useEffect(() => {
    const id = d.fotoIds?.slice().reverse()[0];
    if (!id || d.telStatus === 'wachtrij') return;
    void getDb()
      .then((db) => db.get('fotos', id))
      .then((f) => f?.soort === 'strips' && setEerdereFoto(f.blob));
  }, [d.id]);

  async function verwerk(bm: ImageBitmap) {
    setBezig(true);
    try {
      const r = await telStrips(bm, { doos: d, context: { naam: props.naam, verpakking: props.verpakking } });
      setRes(r);
      if (r.uitslag) {
        setAantal(r.uitslag.aantal);
        bewaarInvoer(doosInvoer(d.id), undefined);
      }
    } catch (e) {
      logRegel('fout', `strips tellen: ${foutTekst(e)}`);
      setRes({
        aiStatus: 'fout',
        beeld: new Blob(),
        melding: 'Tellen lukt nu niet. Het doosje blijft aangebroken staan: vul het aantal met de hand in of maak later een nieuwe foto.',
        duurMs: 0,
      });
    } finally {
      setBezig(false);
    }
  }

  async function foto() {
    if (!videoRef.current) return;
    await verwerk(await maakFoto(videoRef.current, cam.current?.track));
  }

  async function uitBestand(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (f) await verwerk(await createImageBitmap(f));
  }

  async function opslaan(verder: boolean) {
    if (aantal === undefined || aantal < 0) return;
    await kies(zetAantal(d.id, aantal));
    if (verder && props.volgende) props.onVolgende(props.volgende.id);
    else props.onSluit();
  }

  const sub = (
    <>
      {props.vak}
      {d.lot && (
        <>
          {' '}
          · lot <span class="mono">{d.lot}</span>
        </>
      )}
      {props.verpakking ? <> · verpakking {props.verpakking} st</> : null}
    </>
  );

  return (
    <Sheet titel={props.naam} sub={sub} onSluit={props.onSluit}>
      {kanAi && !bezig && <TelWijzeKeuze />}
      {props.leesCode && (toonCamera || zelf) && (
        <p class={`strips-code ${code?.klaar ? 'strips-code-klaar' : ''}`} role="status">
          <I als={code?.klaar ? Check : ScanLine} maat={20} />
          {code?.tekst ?? 'Houd eerst de code van het doosje voor de camera.'}
        </p>
      )}
      {zelf && <p class="hint">Tel de tabletten uit dit doosje en vul het aantal in.</p>}
      {toonCamera && (
        <>
          {!zelf && (
            <p class="hint">
              {props.leesCode
                ? 'Leg daarna de strips plat onder de camera, kuipjes naar boven.'
                : 'Leg de strips plat naast elkaar, kuipjes naar boven.'}
            </p>
          )}
          <div class="strips-camera">
            <video ref={videoRef} playsInline muted />
            {camFout && <p class="cam-fout">{camFout}</p>}
          </div>
          {!zelf && (
            <div class="knoppen">
              <button class="knop-tweede" onClick={foto} disabled={!!camFout}>
                <I als={CameraIc} /> Foto maken
              </button>
              <label class="knop-tekst">
                Foto kiezen
                <input type="file" accept="image/*" onChange={uitBestand} hidden />
              </label>
            </div>
          )}
          {!zelf && eerdereFoto && (
            <details class="uitklap-tekst">
              <summary>Eerdere foto</summary>
              <StripsWeergave res={{ aiStatus: 'klaar', beeld: eerdereFoto, duurMs: 0 }} />
            </details>
          )}
        </>
      )}
      {bezig && (
        <p class="bezig" role="status">
          <span class="bezig-streep" aria-hidden />
          Tellen…
        </p>
      )}
      {res && !zelf && (
        <>
          <StripsWeergave res={res} />
          <button class="knop-tekst" onClick={() => setRes(undefined)}>
            Opnieuw fotograferen
          </button>
        </>
      )}

      {eerder && <p class="hint">Dit aantal vulde je eerder in, maar het is nog niet opgeslagen.</p>}
      <label class="aantal-veld" for="tel-aantal">
        Resterend aantal
      </label>
      <div class="stapper">
        <button
          type="button"
          class="stap"
          onClick={() => {
            vulIn(Math.max(0, (aantal ?? 0) - 1));
          }}
          aria-label="Eén minder"
        >
          <I als={Minus} />
        </button>
        <input
          id="tel-aantal"
          type="number"
          inputMode="numeric"
          min={0}
          value={aantal ?? ''}
          onInput={(e) => {
            const v = e.currentTarget.value;
            vulIn(v === '' ? undefined : Math.max(0, Math.round(Number(v))));
          }}
        />
        <button
          type="button"
          class="stap"
          onClick={() => {
            vulIn((aantal ?? 0) + 1);
          }}
          aria-label="Eén meer"
        >
          <I als={Plus} />
        </button>
      </div>
      <button class="knop" disabled={aantal === undefined} onClick={() => void opslaan(true)}>
        {props.volgende ? 'Opslaan, volgende' : 'Aantal opslaan'}
      </button>
      <div class="knoppen knoppen-tekst">
        <button class="knop-tekst" onClick={() => void kies(nietTeTellen(d.id)).then(props.onSluit)}>
          Niet te tellen
        </button>
        {d.telStatus !== 'wachtrij' && (
          <button class="knop-tekst" onClick={() => void kies(opnieuwTellen(d.id)).then(props.onSluit)}>
            Terug naar te tellen
          </button>
        )}
        <button class="knop-tekst" onClick={() => void kies(zetHandmatig(d.id, 'vol')).then(props.onSluit)}>
          Toch vol
        </button>
      </div>
    </Sheet>
  );
}
