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
  if (naam === 'NotReadableError') return 'De camera is in gebruik door een andere app.';
  return `Camera kon niet starten (${naam ?? String(err)}).`;
}

export async function startCamera(video: HTMLVideoElement): Promise<Camera> {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('geen getUserMedia'), { name: 'NotFoundError' });
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
  });
  const track = stream.getVideoTracks()[0];
  const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] };
  if (caps.focusMode?.includes('continuous')) {
    await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {});
  }
  video.srcObject = stream;
  video.setAttribute('playsinline', '');
  video.muted = true;
  await video.play();

  return {
    stream,
    track,
    zaklamp: !!caps.torch,
    stop() {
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
