import { useEffect, useState } from 'preact/hooks';
import type { DoosStatus } from '../lib/types';
import { Sheet } from './common';
import { StatusIcoon } from './ds';

export interface FotoNummer {
  nr: number;
  x: number;
  y: number;
  status?: DoosStatus;
  tekst?: string;
}
export interface FotoKader {
  box: number[];
  label: string;
  elastiek?: boolean;
  zekerheid?: number;
}

/** Foto met daarop de genummerde codes (ring in statuskleur) en de doosjes zonder code (gestippeld kader). */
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
        <span key={n.nr} class={`foto-nr fs-${n.status ?? 'geen'}`} title={n.tekst} style={{ left: `${n.x}%`, top: `${n.y}%` }} />
      ))}
      {props.kaders.map((k, i) => (
        <div
          key={i}
          class="foto-zonder-code"
          style={{ left: `${k.box[0]}%`, top: `${k.box[1]}%`, width: `${k.box[2]}%`, height: `${k.box[3]}%` }}
        >
          <span class="foto-kader-label">
            {k.label}
            {k.elastiek ? ' · elastiek' : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

export function FotoBekijker(props: {
  titel: string;
  blob: Blob;
  nummers: FotoNummer[];
  kaders: FotoKader[];
  onSluit: () => void;
  children?: preact.ComponentChildren;
}) {
  return (
    <Sheet titel={props.titel} onSluit={props.onSluit}>
      <FotoMetKaders blob={props.blob} nummers={props.nummers} kaders={props.kaders} />
      <p class="legenda">
        <span>
          <span class="legenda-ring fs-vol" />
          vol
        </span>
        <span>
          <StatusIcoon s="aangebroken" maat={14} />
          aangebroken
        </span>
        <span>
          <StatusIcoon s="twijfel" maat={14} />
          twijfel
        </span>
        <span>
          <StatusIcoon s="zonder_code" maat={14} />
          zonder code
        </span>
      </p>
      {props.children}
    </Sheet>
  );
}
