/** Kopiëren naar het klembord en bestanden downloaden of delen. */

export async function kopieer(tekst: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(tekst);
    return true;
  } catch {
    // oudere browsers / geen toestemming
    const ta = document.createElement('textarea');
    ta.value = tekst;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** CSV met BOM, zodat Excel de tekens (ë, –) goed leest. */
export function csvBestand(inhoud: string, naam: string): File {
  return new File(['\uFEFF' + inhoud], naam, { type: 'text/csv;charset=utf-8' });
}

export function download(f: File): void {
  const url = URL.createObjectURL(f);
  const a = document.createElement('a');
  a.href = url;
  a.download = f.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function kanDelen(f: File): boolean {
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] });
}

export async function deel(f: File, titel: string): Promise<void> {
  try {
    await navigator.share({ files: [f], title: titel });
  } catch (e) {
    if ((e as Error).name !== 'AbortError') throw e;
  }
}

/** Veilige bestandsnaam uit de naam van de telling. */
export function bestandsnaam(basis: string, deel: string): string {
  return `${
    basis
      .replace(/[^\p{L}\p{N} _-]+/gu, '')
      .trim()
      .replace(/\s+/g, '-') || 'telling'
  }-${deel}.csv`;
}
