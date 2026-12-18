/** Knoppen onderaan het scanscherm: vakfoto, vak klaar / vak kiezen en de zaklamp. In een lade: per vak één foto en "Lade klaar". */
import { ArrowRight, Camera as CameraIc, Flashlight } from 'lucide-preact';
import { I } from '../ds';

export function ScanBediening(props: {
  fotoBezig: boolean;
  heeftVak: boolean;
  onVakfoto: () => void;
  onVakKiezen: () => void;
  onVakKlaar?: () => void;
  /** er wordt eerst nog een vakfoto gemaakt */
  wachtOpFoto?: boolean;
  /**
   * Het vak hoort bij een lade ("Lade A–C – vak 2"): per vak één foto, daarna gaat de app vanzelf naar het volgende vak.
   * "Lade klaar" analyseert alle foto's van de lade in één keer.
   */
  lade?: { nr: number; fotos: number; bezig: boolean; onFoto: () => void; onLadeKlaar: () => void };
  zaklamp: boolean;
  zaklampAan: boolean;
  onZaklamp: () => void;
}) {
  const lade = props.lade;
  const zaklamp = props.zaklamp && (
    <button
      class={`scan-knop scan-knop-groot ${props.zaklampAan ? 'aan' : ''}`}
      onClick={props.onZaklamp}
      aria-label="Zaklamp"
      aria-pressed={props.zaklampAan}
    >
      <I als={Flashlight} maat={24} />
    </button>
  );

  if (lade) {
    return (
      <div class="scan-bediening">
        <div class="scan-klaar-groep">
          <button class="knop scan-klaar scan-vakfoto" onClick={lade.onFoto} disabled={lade.bezig}>
            <I als={CameraIc} maat={20} />
            {lade.bezig ? 'Foto maken…' : `Foto vak ${lade.nr}`}
          </button>
          <button class="knop-tweede scan-lade-klaar" onClick={lade.onLadeKlaar} disabled={lade.bezig}>
            Lade klaar
            {lade.fotos > 0 && <span class="scan-lade-aantal">{lade.fotos}</span>}
          </button>
        </div>
        {zaklamp}
      </div>
    );
  }

  return (
    <div class="scan-bediening">
      <button
        class={`scan-knop scan-knop-groot ${props.fotoBezig ? 'bezig' : ''}`}
        onClick={props.onVakfoto}
        disabled={props.fotoBezig || !props.heeftVak}
        aria-label="Vakfoto maken"
      >
        <I als={CameraIc} maat={24} />
      </button>
      <div class="scan-klaar-groep">
        <button
          class="knop scan-klaar"
          onClick={props.heeftVak && props.onVakKlaar ? props.onVakKlaar : props.onVakKiezen}
          disabled={props.wachtOpFoto}
        >
          {props.wachtOpFoto ? (
            'Foto maken…'
          ) : props.heeftVak ? (
            <>
              Vak klaar <I als={ArrowRight} />
            </>
          ) : (
            'Vak kiezen'
          )}
        </button>
      </div>
      {zaklamp}
    </div>
  );
}
