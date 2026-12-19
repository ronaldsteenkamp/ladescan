/** Meldingen over het camerabeeld: camerafout met "Opnieuw proberen", camera start, telling afgerond. */
import { CameraOff, Info } from 'lucide-preact';
import { I } from '../ds';

export function CameraStatus(props: {
  fout?: string;
  cameraKlaar: boolean;
  alleenLezen: boolean;
  tellingNaam?: string;
  onOpnieuw: () => void;
}) {
  const { fout, cameraKlaar, alleenLezen } = props;
  return (
    <>
      {fout && (
        <div class="camera-fout" role="alert">
          <I als={CameraOff} />
          <p>{fout}</p>
          <button class="knop" onClick={props.onOpnieuw}>
            Opnieuw proberen
          </button>
        </div>
      )}
      {!cameraKlaar && !fout && !alleenLezen && (
        <p class="camera-start" role="status">
          Camera starten…
        </p>
      )}
      {alleenLezen && !fout && (
        <div class="camera-fout" role="status">
          <I als={Info} />
          <p>
            “{props.tellingNaam}” is afgerond en kan niet meer worden gewijzigd. Heropen de telling of begin een nieuwe bij{' '}
            <a href="#/overzicht">Telling</a>.
          </p>
        </div>
      )}
    </>
  );
}
