/** Koppelen met Ladescan voor pc: QR-code op de pc scannen, daarna komen de tellingen daar live binnen. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { leesKoppelLink } from '../koppel/kluis';
import { telbestand } from '../koppel/bericht';
import { koppel, koppelStaat, ontkoppel, opKoppelStaat, standVoorBestand } from '../koppel/telefoon';
import { vervang } from '../lib/terug';
import { download } from '../lib/delen';
import { meldFout } from '../lib/fouten';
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
  const [bestand, setBestand] = useState<string>();

  async function bewaarTelbestand() {
    try {
      const s = await standVoorBestand();
      if (!s) return setBestand('Er is nog geen telling om op te slaan.');
      const f = telbestand(s);
      download(f);
      setBestand(`Opgeslagen bij je downloads: ${f.name}`);
    } catch (e) {
      meldFout('het opslaan van het telbestand', e, { bewaard: true });
    }
  }

  // de QR-code gelezen met de camera-app van de telefoon: de code staat in het adres; daarna meteen weghalen
  useEffect(() => {
    const c = leesKoppelLink(location.hash);
    if (!c) return;
    vervang('#/koppel');
    void koppel(c);
  }, []);
  useEffect(() => {
    if (staat.s === 'open' || staat.s === 'fout') setScannen(false);
  }, [staat.s]);

  return (
    <div class="page">
      <Kop terug={{ href: '#/instellingen', tekst: 'Instellingen' }} titel="Koppelen met de pc" />
      {staat.s === 'open' && (
        <Melding soort="info" role="status">
          Gekoppeld. Wat je telt, staat binnen een paar seconden op de pc.
        </Melding>
      )}
      {staat.s === 'bezig' && (
        <Melding soort="info" role="status">
          Bezig met koppelen…
        </Melding>
      )}
      {staat.s === 'wacht' && (
        <Melding soort="binnenkort" role="status">
          Even geen verbinding. Tel gewoon door: alles blijft op de telefoon staan en de pc wordt vanzelf bijgewerkt.
        </Melding>
      )}
      {staat.s === 'fout' && (
        <Melding soort="binnenkort" role="alert">
          {staat.tekst}
        </Melding>
      )}
      <Sectie voet="De telling gaat versleuteld via internet; alleen jouw pc kan hem lezen. Foto’s gaan niet mee naar de pc. Gebruik je de AI-hulp, dan gaan foto’s daarvoor wel via internet.">
        <div class="knoppen koppel-knoppen">
          {staat.s === 'open' || staat.s === 'wacht' ? (
            <button type="button" class="knop-tweede" onClick={() => void ontkoppel()}>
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
      <Sectie
        titel="Zonder internet"
        voet="Een telbestand bevat dezelfde telgegevens, niet versleuteld. Zet het zelf over, bijvoorbeeld met een usb-kabel, en open het in Ladescan voor pc."
      >
        <div class="knoppen koppel-knoppen">
          <button type="button" class="knop-tweede" onClick={() => void bewaarTelbestand()}>
            Telbestand opslaan
          </button>
        </div>
        {bestand && (
          <p class="hint koppel-hint" role="status">
            {bestand}
          </p>
        )}
      </Sectie>
    </div>
  );
}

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
