import { foutTekst, logRegel } from '../lib/fouten';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Camera as CameraIc, Minus, Plus } from 'lucide-preact';
import { maakFoto } from '../lib/beeld';
import { getDb } from '../lib/db';
import { nietTeTellen, opnieuwTellen, telStrips, zetAantal, type StripsResultaat } from '../lib/stripsfoto';
import type { Doos } from '../lib/types';
import { zetHandmatig } from '../lib/vakfoto';
import { cameraFoutTekst, startCamera, type Camera } from '../scan/camera';
import { Sheet } from './common';
import { I } from './ds';
import { StripsWeergave } from './StripsWeergave';

/** Eén aangebroken doosje tellen: foto van de strips, aantal controleren, opslaan. */
export function TelSheet(props: {
  doos: Doos;
  naam: string;
  vak: string;
  verpakking?: number;
  volgende?: Doos;
  onVolgende: (id: string) => void;
  onSluit: () => void;
}) {
  const d = props.doos;
  const videoRef = useRef<HTMLVideoElement>(null);
  const cam = useRef<Camera | undefined>(undefined);
  const [camFout, setCamFout] = useState<string>();
  const [bezig, setBezig] = useState(false);
  const [res, setRes] = useState<StripsResultaat>();
  const [aantal, setAantal] = useState<number | undefined>(d.aantal);
  const [eerdereFoto, setEerdereFoto] = useState<Blob>();
  const toonCamera = !res && !bezig;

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
      if (r.uitslag) setAantal(r.uitslag.aantal);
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
    await zetAantal(d.id, aantal);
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
      {toonCamera && (
        <>
          <p class="hint">Leg de strips plat naast elkaar, kuipjes naar boven.</p>
          <div class="strips-camera">
            <video ref={videoRef} playsInline muted />
            {camFout && <p class="cam-fout">{camFout}</p>}
          </div>
          <div class="knoppen">
            <button class="knop-tweede" onClick={foto} disabled={!!camFout}>
              <I als={CameraIc} /> Foto maken
            </button>
            <label class="knop-tekst">
              Foto kiezen
              <input type="file" accept="image/*" onChange={uitBestand} hidden />
            </label>
          </div>
          {eerdereFoto && (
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
      {res && (
        <>
          <StripsWeergave res={res} />
          <button class="knop-tekst" onClick={() => setRes(undefined)}>
            Opnieuw fotograferen
          </button>
        </>
      )}

      <label class="aantal-veld" for="tel-aantal">
        Resterend aantal
      </label>
      <div class="stapper">
        <button type="button" class="stap" onClick={() => setAantal(Math.max(0, (aantal ?? 0) - 1))} aria-label="Eén minder">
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
            setAantal(v === '' ? undefined : Math.max(0, Math.round(Number(v))));
          }}
        />
        <button type="button" class="stap" onClick={() => setAantal((aantal ?? 0) + 1)} aria-label="Eén meer">
          <I als={Plus} />
        </button>
      </div>
      <button class="knop" disabled={aantal === undefined} onClick={() => void opslaan(true)}>
        {props.volgende ? 'Opslaan, volgende' : 'Aantal opslaan'}
      </button>
      <div class="knoppen knoppen-tekst">
        <button class="knop-tekst" onClick={() => void nietTeTellen(d.id).then(props.onSluit)}>
          Niet te tellen
        </button>
        {d.telStatus !== 'wachtrij' && (
          <button class="knop-tekst" onClick={() => void opnieuwTellen(d.id).then(props.onSluit)}>
            Terug naar te tellen
          </button>
        )}
        <button class="knop-tekst" onClick={() => void zetHandmatig(d.id, 'vol').then(props.onSluit)}>
          Toch vol
        </button>
      </div>
    </Sheet>
  );
}
