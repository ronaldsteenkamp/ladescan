import { useEffect, useState } from 'preact/hooks';
import { STATUSKLEUR } from '../scan/overlay';
import type { DoosStatus } from '../lib/types';
import { Sheet } from './common';

export interface FotoNummer { nr: number; x: number; y: number; status?: DoosStatus; tekst?: string }
export interface FotoKader { box: number[]; label: string; elastiek?: boolean; zekerheid?: number }

/** Foto met daarop de nummers (gekleurd naar status) en de doosjes zonder code (oranje gestippeld). */
export function FotoMetKaders(props: { blob: Blob; nummers: FotoNummer[]; kaders: FotoKader[] }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(props.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [props.blob]);
  return (
    <div class="foto-kaders">
      {url && <img src={url} alt="Vakfoto" />}
      {props.nummers.map((n) => (
        <span key={n.nr} class="foto-nr" title={n.tekst}
          style={{ left: `${n.x}%`, top: `${n.y}%`, borderColor: n.status ? STATUSKLEUR[n.status] : '#fff' }} />
      ))}
      {props.kaders.map((k, i) => (
        <div key={i} class="foto-zonder-code" style={{ left: `${k.box[0]}%`, top: `${k.box[1]}%`, width: `${k.box[2]}%`, height: `${k.box[3]}%` }}>
          <span class="omdraai-icoon" aria-hidden>⟲</span>
          <span class="foto-kader-label">{k.label}{k.elastiek ? ' · elastiek' : ''}</span>
        </div>
      ))}
    </div>
  );
}

export function FotoBekijker(props: { titel: string; blob: Blob; nummers: FotoNummer[]; kaders: FotoKader[]; onSluit: () => void; children?: preact.ComponentChildren }) {
  return (
    <Sheet titel={props.titel} onSluit={props.onSluit}>
      <FotoMetKaders blob={props.blob} nummers={props.nummers} kaders={props.kaders} />
      <p class="legenda">
        <span style={{ color: STATUSKLEUR.vol }}>● vol</span>
        <span style={{ color: STATUSKLEUR.aangebroken }}>● aangebroken</span>
        <span style={{ color: '#a88400' }}>● twijfel</span>
        <span style={{ color: '#ff7a00' }}>⟲ zonder code</span>
      </p>
      {props.children}
    </Sheet>
  );
}
