/** Kop van het scanscherm: vak, netwerkstatus, geluid, teller en de chip van de laatste vakfoto. */
import { ChevronDown, ChevronLeft, Clock, Images, RotateCcw, Volume2, VolumeX, WifiOff } from 'lucide-preact';
import type { Vak } from '../../lib/types';
import { Elastiek, I } from '../ds';
import type { LaatsteFoto } from '../../scan/vakfotoOverlay';

export function ScanKop(props: {
  /** zonder tabbalk is dit de weg terug: naar de ladekast of naar de telling */
  terug: { href: string; label: string };
  vak?: Vak;
  online: boolean;
  wachtend: number;
  geluidAan: boolean;
  onGeluid: () => void;
  onVakKiezen: () => void;
  aantal: number;
  flits: number;
  aangebroken: number;
  tht: number;
  zonderCodeOpen: number;
  fotoBezig: boolean;
  foto?: LaatsteFoto;
  onBekijkFoto: () => void;
}) {
  const { vak, online, wachtend, geluidAan, aantal, flits, aangebroken, tht, zonderCodeOpen, fotoBezig, foto } = props;
  return (
    <div class="scan-boven">
      <div class="scan-kop">
        <div class="scan-kop-rij">
          <a class="scan-knop scan-terug" href={props.terug.href} aria-label={props.terug.label}>
            <I als={ChevronLeft} maat={22} />
          </a>
          <button class="scan-vak" onClick={props.onVakKiezen} aria-label={`Vak: ${vak?.naam ?? 'geen'}. Ander vak kiezen`}>
            <span class="scan-vak-naam">{vak?.naam ?? 'Kies een vak'}</span>
            <I als={ChevronDown} maat={18} />
          </button>
          {(!online || wachtend > 0) && (
            <span class={`scan-netwerk ${online ? '' : 'offline'}`} role="status">
              {!online && (
                <>
                  <I als={WifiOff} maat={16} />
                  Offline
                </>
              )}
              {!online && wachtend > 0 && ' · '}
              {wachtend > 0 && (
                <>
                  <span class="mono">{wachtend}</span> {wachtend === 1 ? 'foto wacht' : 'foto’s wachten'}
                </>
              )}
            </span>
          )}
          <button
            class={`scan-knop ${geluidAan ? '' : 'uit'}`}
            onClick={props.onGeluid}
            aria-pressed={geluidAan}
            aria-label={geluidAan ? 'Geluid en trillen aan. Uitzetten' : 'Geluid en trillen uit. Aanzetten'}
          >
            <I als={geluidAan ? Volume2 : VolumeX} />
          </button>
        </div>
        <p class="scan-teller" aria-live="polite">
          <span class="teller-hoofd">
            <strong class={flits ? 'flits' : ''} key={flits}>
              {aantal}
            </strong>{' '}
            {aantal === 1 ? 'doosje' : 'doosjes'}
          </span>
          {aangebroken > 0 && (
            <span class="teller-st teller-aangebroken">
              <I als={Elastiek} maat={16} />
              <span class="mono">{aangebroken}</span> aangebr.
            </span>
          )}
          {tht > 0 && (
            <span class="teller-st teller-tht">
              <I als={Clock} maat={16} />
              <span class="mono">{tht}</span> vervalt
            </span>
          )}
          {zonderCodeOpen > 0 && (
            <span class="teller-st">
              <I als={RotateCcw} maat={16} />
              <span class="mono">{zonderCodeOpen}</span> omdraaien
            </span>
          )}
          {fotoBezig && (
            <span class="scan-analyse" role="status">
              Analyseren…
            </span>
          )}
        </p>
        {fotoBezig && <span class="voortgang" aria-hidden />}
      </div>
      {foto && !fotoBezig && (
        <button class="vakfoto-chip" onClick={props.onBekijkFoto} aria-label="Laatste vakfoto bekijken">
          <I als={Images} maat={16} />
          Foto · <span class="mono">{foto.res.codes.length}</span>
          {foto.res.aiStatus === 'wacht' ? ' · wacht op verbinding' : ''}
        </button>
      )}
    </div>
  );
}
