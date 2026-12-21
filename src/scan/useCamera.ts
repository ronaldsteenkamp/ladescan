/**
 * Camera en scanner voor het scanscherm: starten, stoppen bij achtergrond/vergrendelen, opnieuw starten bij terugkomen,
 * scherm aan houden (Wake Lock) en een nette foutmelding met "opnieuw proberen".
 */
import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { cameraFoutTekst, SchermAan, startCamera, type Camera } from './camera';
import { Scanner, type Detectie } from './scanner';
import { ontgrendelGeluid } from './feedback';

export interface LeesBeeld {
  beeld: HTMLCanvasElement;
  grondig: boolean;
}

export interface CameraOpties {
  videoRef: RefObject<HTMLVideoElement | null>;
  cameraId: string;
  /**
   * Vlak voordat een beeld wordt gelezen; geeft desgewenst het vastgehouden beeld terug waarop de codes gelezen moeten worden.
   * `grondig`: een scherp beeld waar de scanner alles uit moet halen, ook al duurt dat langer.
   */
  opLeesStart?: () => LeesBeeld | undefined | Promise<LeesBeeld | undefined>;
  /** na elke leesronde (~11× per seconde) */
  opDetecties: (dets: Detectie[]) => void;
  /** elk animatieframe (overlay tekenen) */
  opFrame: () => void;
}

export interface CameraStaat {
  camera?: Camera;
  scanner?: Scanner;
  fout?: string;
  scannerNaam: string;
  opnieuw: () => void;
}

export function useCamera(o: CameraOpties): CameraStaat {
  const [camera, setCamera] = useState<Camera>();
  const [fout, setFout] = useState<string>();
  const [scannerNaam, setScannerNaam] = useState('');
  const [poging, setPoging] = useState(0);
  const scannerRef = useRef<Scanner | undefined>(undefined);
  const cb = useRef(o);
  cb.current = o;

  useEffect(() => {
    let cam: Camera | undefined;
    let scanner: Scanner | undefined;
    let stop = false;
    let raf = 0;
    const schermAan = new SchermAan();

    async function start() {
      try {
        cam = await startCamera(cb.current.videoRef.current!, () => {
          // camera weggenomen (andere app, systeem)
          stoppen();
          setFout(cameraFoutTekst({ name: 'CameraGestopt' }));
        });
        if (stop) {
          cam.stop();
          return;
        }
        setCamera(cam);
        setFout(undefined);
        scanner = await Scanner.maak('auto');
        scannerRef.current = scanner;
        setScannerNaam(scanner.naam);
        void schermAan.aan();
        void lus();
        teken();
      } catch (e) {
        setFout(cameraFoutTekst(e));
      }
    }
    function stoppen() {
      stop = true;
      cam?.stop();
      scanner?.stop();
      cancelAnimationFrame(raf);
      setCamera(undefined);
      void schermAan.uit();
    }
    async function lus() {
      while (!stop && scanner && cb.current.videoRef.current) {
        const t0 = performance.now();
        try {
          const vast = await cb.current.opLeesStart?.();
          const video = cb.current.videoRef.current;
          if (stop || !video) break;
          const dets = vast?.grondig ? await scanner.leesGrondig(vast.beeld) : await scanner.lees(vast?.beeld ?? video);
          cb.current.opDetecties(dets);
        } catch (e) {
          console.error('Scanlus', e);
          await new Promise((r) => setTimeout(r, 500)); // niet in een snelle foutlus raken
        }
        const rust = 90 - (performance.now() - t0);
        if (rust > 0) await new Promise((r) => setTimeout(r, rust));
      }
    }
    function teken() {
      if (stop) return;
      cb.current.opFrame();
      raf = requestAnimationFrame(teken);
    }
    const zichtbaarheid = () => {
      if (document.hidden) stoppen();
      else if (stop) {
        stop = false;
        void start();
      }
    };
    document.addEventListener('visibilitychange', zichtbaarheid);
    const ontgrendel = () => ontgrendelGeluid();
    document.addEventListener('pointerdown', ontgrendel, { once: true });
    void start();
    return () => {
      stoppen();
      document.removeEventListener('visibilitychange', zichtbaarheid);
      document.removeEventListener('pointerdown', ontgrendel);
    };
  }, [o.cameraId, poging]);

  return {
    camera,
    scanner: scannerRef.current,
    fout,
    scannerNaam,
    opnieuw: () => {
      setFout(undefined);
      setPoging((n) => n + 1);
    },
  };
}
