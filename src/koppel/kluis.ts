/**
 * Koppelcode en versleuteling. De sleutel staat alleen in de QR-code. Die is een link met de code achter het #-teken:
 * dat deel stuurt een browser nooit naar een server. Het doorgeefpunt ziet dus alleen het kamernummer en onleesbare tekst.
 */
export interface Koppelcode {
  /** kamernummer bij het doorgeefpunt (128 bits, willekeurig) */
  kamer: string;
  /** AES-256-sleutel; gaat nooit naar het doorgeefpunt en nooit in een logboek */
  sleutel: string;
}

/** 16 bytes = 22 tekens, 32 bytes = 43 tekens */
const CODE = /#\/koppel\/([\w-]{22})\.([\w-]{43})$/;

export function naarB64(b: Uint8Array): string {
  let s = '';
  // in stukken: een grote telling past niet in één aanroep
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function vanB64(s: string): Uint8Array<ArrayBuffer> {
  const ruw = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(ruw, (c) => c.charCodeAt(0));
}

const willekeurig = (n: number) => naarB64(crypto.getRandomValues(new Uint8Array(n)));
/** eigen bewijs van pc of telefoon bij het doorgeefpunt; staat niet in de QR-code */
export const nieuwToken = () => willekeurig(32);

export function nieuweKoppelcode(): Koppelcode {
  return { kamer: willekeurig(16), sleutel: willekeurig(32) };
}

export function koppelLink(app: string, c: Koppelcode): string {
  return `${app}#/koppel/${c.kamer}.${c.sleutel}`;
}

/** De koppelcode uit een gescande link; undefined als het een andere QR-code is. */
export function leesKoppelLink(tekst: string): Koppelcode | undefined {
  const m = CODE.exec(tekst.trim());
  return m ? { kamer: m[1], sleutel: m[2] } : undefined;
}

async function sleutelVan(c: Koppelcode): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', vanB64(c.sleutel), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

const bij = (c: Koppelcode) => new TextEncoder().encode(`ladescan-koppel-2|${c.kamer}`);

async function door(data: Uint8Array<ArrayBuffer>, s: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(s)).arrayBuffer());
}

/** Inpakken (een telling is veel herhaling) en versleutelen. Het eerste teken zegt of er is ingepakt. */
export async function versleutel(c: Koppelcode, tekst: string): Promise<string> {
  const kaal = new TextEncoder().encode(tekst);
  const kan = typeof CompressionStream === 'function';
  const inhoud = kan ? await door(kaal, new CompressionStream('gzip')) : kaal;
  const alles = new Uint8Array(inhoud.length + 1);
  alles[0] = kan ? 1 : 0;
  alles.set(inhoud, 1);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bij(c) }, await sleutelVan(c), alles);
  return `${naarB64(iv)}.${naarB64(new Uint8Array(data))}`;
}

/** Gooit een fout als de tekst niet met deze sleutel en voor deze kamer is gemaakt. */
export async function ontsleutel(c: Koppelcode, pakket: string): Promise<string> {
  const [iv, data] = pakket.split('.');
  const alles = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: vanB64(iv ?? ''), additionalData: bij(c) }, await sleutelVan(c), vanB64(data ?? '')),
  );
  const inhoud = alles.slice(1);
  return new TextDecoder().decode(alles[0] === 1 ? await door(inhoud, new DecompressionStream('gzip')) : inhoud);
}
