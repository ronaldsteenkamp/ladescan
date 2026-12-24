/** Tijdelijk, alleen op de meetbranch: houdt tikken, opslag en schermwissels bij en toont ze als een test faalt. */
import type { Page, TestInfo } from '@playwright/test';
import { appendFileSync } from 'node:fs';

export async function meet(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __log: string[]; __open: Map<number, string>; __raf: number; __gat: number };
    w.__log = [];
    w.__open = new Map();
    w.__raf = 0;
    w.__gat = 0;
    const t = () => Math.round(performance.now());
    const log = (s: string) => {
      w.__log.push(`${t()} ${s}`);
      if (w.__log.length > 70) w.__log.shift();
    };
    const naam = (e: EventTarget | null) =>
      e instanceof Element
        ? `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''}"${(e.textContent ?? '').trim().slice(0, 22)}"`
        : String(e);
    for (const s of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'change'])
      addEventListener(s, (e) => log(`${s} ${naam(e.target)}`), true);
    addEventListener('hashchange', () => log(`hash ${location.hash}`));
    addEventListener('error', (e) => log(`FOUT ${e.message}`));
    addEventListener('unhandledrejection', (e) => log(`AFGEWEZEN ${String(e.reason)}`));
    let n = 0;
    const tx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...a: Parameters<typeof tx>) {
      const r = tx.apply(this, a);
      const id = ++n;
      const wat = `${id}:${[a[0]].flat().join('+')}:${a[1] ?? 'ro'}`;
      w.__open.set(id, `${wat}@${t()}`);
      if (a[1] === 'readwrite') log(`schrijf ${wat}`);
      for (const s of ['complete', 'abort', 'error'])
        r.addEventListener(s, () => {
          w.__open.delete(id);
          if (a[1] === 'readwrite' || s !== 'complete') log(`${s} ${wat}`);
        });
      return r;
    } as typeof tx;
    const raf = () => (w.__raf++, requestAnimationFrame(raf));
    raf();
    let vorig = performance.now();
    setInterval(() => {
      const nu = performance.now();
      w.__gat = Math.max(w.__gat, nu - vorig);
      vorig = nu;
    }, 50);
  });
}

export async function verslag(page: Page, info: TestInfo): Promise<void> {
  if (info.status === info.expectedStatus) return;
  const s = await page
    .evaluate(async () => {
      const w = window as unknown as { __log: string[]; __open: Map<number, string>; __raf: number; __gat: number };
      const raf = w.__raf;
      await new Promise((ok) => setTimeout(ok, 500));
      return [
        `nu ${Math.round(performance.now())} ${location.hash} zichtbaar=${document.visibilityState} raf/0,5s=${w.__raf - raf} grootste gat=${Math.round(w.__gat)}`,
        `open transacties: ${[...w.__open.values()].join(' ') || 'geen'}`,
        `instellingen: ${localStorage.getItem('ladescan.instellingen')}`,
        `scherm: ${document.body.innerText.replaceAll(/\s+/g, ' ').slice(0, 700)}`,
        ...w.__log.slice(-45),
      ].join('\n');
    })
    .catch((e: unknown) => `geen verslag: ${String(e)}`);
  const fout = (info.error?.message ?? '')
    .replaceAll(/\u001b\[[0-9;]*m/g, '')
    .split('\n')
    .slice(0, 4)
    .join(' ');
  if (process.env.METING) appendFileSync(process.env.METING, `=== ${info.title} | ${fout}\n${s}\n\n`);
  else console.log(fout, s);
}
