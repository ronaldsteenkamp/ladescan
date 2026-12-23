/** Koppelen met Ladescan voor pc: QR-code op de pc scannen, daarna komen de tellingen daar live binnen. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { leesKoppelLink } from '../koppel/kluis';
import { koppel, koppelStaat, ontkoppel, opKoppelStaat } from '../koppel/telefoon';
import { cameraFoutTekst, startCamera, type Camera } from '../scan/camera';
import { Scanner } from '../scan/scanner';
import { Kop, Melding, Sectie } from './ds';

export function useKoppelStaat() {
  const [, tik] = useState(0);
  useEffect(() => opKoppelStaat(() => tik((n) => n + 1)), []);
  return koppelStaat();
}

export function KoppelScherm() {
  const staat = useKoppelStaat();
  const [scannen, setScannen] = useState(false);

  // de QR-code gelezen met de camera-app van de telefoon: de code staat in het adres; daarna meteen weghalen
  useEffect(() => {
    const c = leesKoppelLink(location.hash);
    if (!c) return;
    history.replaceState(null, '', '#/koppel');
    void koppel(c);
  }, []);
  useEffect(() => {
    if (staat.s === 'open' || staat.s === 'fout') setScannen(false);
  }, [staat.s]);

  return (
    <div class="page">
      <Kop terug={{ href: '#/kast', tekst: 'Ladekast' }} titel="Koppelen met de pc" />
      {staat.s === 'open' && (
        <Melding soort="info" role="status">
          Gekoppeld. Wat je telt, staat meteen op de pc.
        </Melding>
      )}
      {staat.s === 'bezig' && (
        <Melding soort="info" role="status">
          Bezig met koppelen…
        </Melding>
      )}
      {staat.s === 'weg' && (
        <Melding soort="binnenkort" role="status">
          De verbinding met de pc is weg. Tel gewoon door: alles blijft op de telefoon staan. Koppel opnieuw om de pc bij te werken.
        </Melding>
      )}
      {staat.s === 'fout' && (
        <Melding soort="binnenkort" role="alert">
          {staat.tekst}
        </Melding>
      )}
      <Sectie voet="Alleen telgegevens gaan naar de pc, rechtstreeks over het eigen netwerk. Foto’s blijven op de telefoon, behalve als je de AI-hulp gebruikt: die stuurt foto’s wel via internet.">
        <div class="knoppen koppel-knoppen">
          {staat.s === 'open' ? (
            <button type="button" class="knop-tweede" onClick={ontkoppel}>
              Ontkoppelen
            </button>
          ) : (
            !scannen && (
              <button type="button" class="knop" disabled={staat.s === 'bezig'} onClick={() => setScannen(true)}>
                QR-code op de pc scannen
              </button>
            )
          )}
        </div>
        {scannen && <QrCamera />}
      </Sectie>
    </div>
  );
}

/** Blijft aan tot de verbinding staat: met camera-toestemming geeft de browser het echte lokale adres door. */
function QrCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const [fout, setFout] = useState<string>();
  useEffect(() => {
    let stop = false;
    let cam: Camera | undefined;
    let scanner: Scanner | undefined;
    const doek = document.createElement('canvas');
    void (async () => {
      try {
        cam = await startCamera(video.current!);
        if (stop) return cam.stop();
        scanner = await Scanner.maak('zxing');
        while (!stop) {
          const v = video.current;
          if (v?.videoWidth) {
            const k = Math.min(1, 1280 / v.videoWidth);
            doek.width = Math.round(v.videoWidth * k);
            doek.height = Math.round(v.videoHeight * k);
            doek.getContext('2d')!.drawImage(v, 0, 0, doek.width, doek.height);
            const codes = await scanner.leesBeeld(doek, ['QRCode']);
            const c = codes.map((d) => leesKoppelLink(d.text)).find(Boolean);
            if (c && !stop) return await koppel(c);
            if (codes.length) setFout('Dit is geen koppelcode van Ladescan voor pc.');
          }
          await new Promise((r) => setTimeout(r, 150));
        }
      } catch (e) {
        if (!stop) setFout(cameraFoutTekst(e));
      }
    })();
    return () => {
      stop = true;
      cam?.stop();
      scanner?.stop();
    };
  }, []);
  return (
    <>
      <video ref={video} class="koppel-video" playsInline muted aria-label="Camerabeeld" />
      {fout && <p class="hint koppel-hint">{fout}</p>}
    </>
  );
}
