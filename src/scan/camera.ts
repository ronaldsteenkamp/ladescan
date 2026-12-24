import { getInstellingen } from '../lib/settings';

/** Achtercamera starten, zaklamp en (later) foto's in hoge resolutie. */

export interface Camera {
  stream: MediaStream;
  track: MediaStreamTrack;
  zaklamp: boolean;
  stop(): void;
  zetZaklamp(aan: boolean): Promise<boolean>;
}

export function cameraFoutTekst(err: unknown): string {
  const naam = (err as { name?: string })?.name;
  if (!window.isSecureContext) return 'De camera werkt alleen via HTTPS. Open de app via een https-adres.';
  if (naam === 'NotAllowedError') return 'Geen toestemming voor de camera. Sta cameratoegang toe in de browserinstellingen.';
  if (naam === 'NotFoundError' || naam === 'OverconstrainedError') return 'Geen (achter)camera gevonden.';
  if (naam === 'NotReadableError' || naam === 'AbortError')
    return 'De camera is in gebruik door een andere app. Sluit die app en tik op Opnieuw proberen.';
  if (naam === 'CameraGestopt') return 'De camera is gestopt (scherm vergrendeld of een andere app nam hem over). Tik op Opnieuw proberen.';
  return `De camera start niet (${naam ?? 'onbekende fout'}). Tik op Opnieuw proberen, of sluit de app en open hem opnieuw.`;
}

/** De groothoeklens aan de achterkant. Een iPhone biedt die aan als aparte camera; Android zit er met uitzoomen al op. */
export function groothoekUit(lijst: { id: string; naam: string }[]): string | undefined {
  return lijst.find((c) => /ultra[ -]?(wide|groothoek)/i.test(c.naam) && !/front|voor(kant|zijde)/i.test(c.naam))?.id;
}

/** groothoek: neem de groothoeklens als het toestel die heeft, ook als bij Instellingen een andere camera gekozen is */
export async function startCamera(
  video: HTMLVideoElement,
  opGestopt?: () => void,
  { groothoek = false }: { groothoek?: boolean } = {},
): Promise<Camera> {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('geen getUserMedia'), { name: 'NotFoundError' });
  // 4:3 = het hele sensorbeeld; 16:9 snijdt boven en onder af en lijkt daardoor ingezoomd
  const basis: MediaTrackConstraints = { width: { ideal: 1920 }, aspectRatio: { ideal: 4 / 3 } };
  const gekozen = getInstellingen().camera;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: gekozen ? { ...basis, deviceId: { exact: gekozen } } : { ...basis, facingMode: { ideal: 'environment' } },
    });
  } catch (e) {
    if (!gekozen) throw e;
    // gekozen camera bestaat niet meer: terug naar automatisch
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...basis, facingMode: { ideal: 'environment' } } });
  }
  if (groothoek) {
    // pas nu: zonder toestemming hebben de camera's geen naam
    const id = groothoekUit(await cameraLijst().catch(() => []));
    if (id && id !== stream.getVideoTracks()[0].getSettings().deviceId) {
      const vraag = (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...basis, ...video } });
      // eerst loslaten: een iPhone geeft maar één camera tegelijk
      stream.getTracks().forEach((t) => t.stop());
      stream = await vraag({ deviceId: { exact: id } }).catch(() => vraag({ facingMode: { ideal: 'environment' } }));
    }
  }
  const track = stream.getVideoTracks()[0];
  // track stopt buiten onze schuld (andere app, systeem): melden zodat het scherm "opnieuw proberen" kan tonen
  let zelfGestopt = false;
  track.addEventListener('ended', () => {
    if (!zelfGestopt) opGestopt?.();
  });
  const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & {
    torch?: boolean;
    focusMode?: string[];
    zoom?: { min: number; max: number };
  };
  const extra: MediaTrackConstraintSet[] = [];
  if (caps.focusMode?.includes('continuous')) extra.push({ focusMode: 'continuous' } as MediaTrackConstraintSet);
  // volledig uitgezoomd (op sommige toestellen < 1 = groothoeklens)
  if (caps.zoom && typeof caps.zoom.min === 'number') extra.push({ zoom: caps.zoom.min } as MediaTrackConstraintSet);
  for (const x of extra) await track.applyConstraints({ advanced: [x] }).catch(() => {});
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play();

  return {
    stream,
    track,
    zaklamp: !!caps.torch,
    stop() {
      zelfGestopt = true;
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    },
    async zetZaklamp(aan: boolean) {
      try {
        await track.applyConstraints({ advanced: [{ torch: aan } as MediaTrackConstraintSet] });
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Camera's aan de achterkant (namen zijn pas zichtbaar na toestemming voor de camera). */
export async function cameraLijst(): Promise<{ id: string; naam: string }[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const lijst = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  return lijst.map((d, i) => ({ id: d.deviceId, naam: d.label || `Camera ${i + 1}` }));
}
