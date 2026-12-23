import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';
import wasmUrl from 'zxing-wasm/writer/zxing_writer.wasm?url';

/** QR-code als plaatje, op de pc zelf gemaakt. */
export async function qrPlaatje(tekst: string): Promise<string> {
  prepareZXingModule({ overrides: { locateFile: (pad: string, voor: string) => (pad.endsWith('.wasm') ? wasmUrl : voor + pad) } });
  const r = await writeBarcode(tekst, { format: 'QRCode' });
  if (!r.svg) throw new Error('QR-code maken mislukt');
  return `data:image/svg+xml,${encodeURIComponent(r.svg)}`;
}
