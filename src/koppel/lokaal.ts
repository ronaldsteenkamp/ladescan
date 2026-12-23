/**
 * Alleen adressen op het eigen netwerk. Er is geen STUN- of TURN-server, maar een toestel kan ook een openbaar
 * (IPv6-)adres hebben; dat halen we uit de verbindingsgegevens, zodat het verkeer niet via internet kan lopen.
 */
export function isLokaalAdres(adres: string): boolean {
  const a = adres.toLowerCase();
  // willekeurige naam die de browser op het eigen netwerk bekendmaakt (mDNS) in plaats van het adres
  if (/^[\w-]+\.local$/.test(a)) return true;
  const d = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a)?.slice(1).map(Number);
  if (d) {
    if (d.some((n) => n > 255)) return false;
    return (
      d[0] === 10 ||
      d[0] === 127 ||
      (d[0] === 172 && d[1] >= 16 && d[1] <= 31) ||
      (d[0] === 192 && d[1] === 168) ||
      (d[0] === 169 && d[1] === 254)
    );
  }
  // fc00::/7 (eigen netwerk) en fe80::/10 (zelfde kabel of wifi)
  return a.includes(':') && /^(f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/.test(a);
}

/** Houdt in een SDP alleen rechtstreekse kandidaten op het eigen netwerk over. */
export function alleenLokaal(sdp: string): string {
  return sdp
    .split(/\r\n|\n/)
    .filter((r) => {
      if (!r.startsWith('a=candidate:')) return true;
      const v = r.split(' ');
      return v[6] === 'typ' && v[7] === 'host' && isLokaalAdres(v[4]);
    })
    .join('\r\n');
}

export const aantalKandidaten = (sdp: string) => (sdp.match(/^a=candidate:/gm) ?? []).length;
