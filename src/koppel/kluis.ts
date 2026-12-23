/**
 * Koppelcode en versleuteling. De sleutel staat alleen in de QR-code. Die is een link met de code achter het #-teken:
 * dat deel stuurt een browser nooit naar een server. De Worker ziet dus alleen het kamernummer en onleesbare tekst.
 */
export interface Koppelcode {
  /** kamernummer bij de Worker (128 bits, willekeurig) */
  kamer: string;
  /** AES-256-sleutel; gaat nooit naar de Worker en nooit in een logboek */
  sleutel: string;
}

/** Welk bericht dit is; zit in de versleuteling, zodat de Worker berichten niet kan verwisselen. */
export type Rol = 'aanbod' | 'antwoord';

/** 16 bytes = 22 tekens, 32 bytes = 43 tekens */
const CODE = /#\/koppel\/([\w-]{22})\.([\w-]{43})$/;

export function naarB64(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function vanB64(s: string): Uint8Array<ArrayBuffer> {
  const ruw = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(ruw, (c) => c.charCodeAt(0));
}

export function nieuweKoppelcode(): Koppelcode {
  const willekeurig = (n: number) => naarB64(crypto.getRandomValues(new Uint8Array(n)));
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

const bij = (c: Koppelcode, rol: Rol) => new TextEncoder().encode(`ladescan-koppel-1|${c.kamer}|${rol}`);

export async function versleutel(c: Koppelcode, rol: Rol, tekst: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: bij(c, rol) },
    await sleutelVan(c),
    new TextEncoder().encode(tekst),
  );
  return `${naarB64(iv)}.${naarB64(new Uint8Array(data))}`;
}

/** Gooit een fout als de tekst niet met deze sleutel, voor deze kamer en deze rol is gemaakt. */
export async function ontsleutel(c: Koppelcode, rol: Rol, pakket: string): Promise<string> {
  const [iv, data] = pakket.split('.');
  const open = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: vanB64(iv ?? ''), additionalData: bij(c, rol) },
    await sleutelVan(c),
    vanB64(data ?? ''),
  );
  return new TextDecoder().decode(open);
}
