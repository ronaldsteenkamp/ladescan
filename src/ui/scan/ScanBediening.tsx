/** Knoppen onderaan het scanscherm: vakfoto, vak klaar / vak kiezen en de zaklamp. */
import { ArrowRight, Camera as CameraIc, Flashlight } from 'lucide-preact';
import { I } from '../ds';

export function ScanBediening(props: {
  fotoBezig: boolean;
  heeftVak: boolean;
  onVakfoto: () => void;
  onVakKiezen: () => void;
  /** het vak hoort bij een lade ("Lade A–C – vak 2"): "Vak klaar" gaat naar het volgende vak, "Lade klaar" naar de volgende lade */
  inLade?: boolean;
  onVakKlaar?: () => void;
  onLadeKlaar?: () => void;
  /** er wordt eerst nog een vakfoto gemaakt */
  wachtOpFoto?: boolean;
  zaklamp: boolean;
  zaklampAan: boolean;
  onZaklamp: () => void;
}) {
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
        {props.inLade && props.onLadeKlaar && (
          <button class="knop-tweede scan-lade-klaar" onClick={props.onLadeKlaar} disabled={props.wachtOpFoto}>
            Lade klaar
          </button>
        )}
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
      {props.zaklamp && (
        <button
          class={`scan-knop scan-knop-groot ${props.zaklampAan ? 'aan' : ''}`}
          onClick={props.onZaklamp}
          aria-label="Zaklamp"
          aria-pressed={props.zaklampAan}
        >
          <I als={Flashlight} maat={24} />
        </button>
      )}
    </div>
  );
}
