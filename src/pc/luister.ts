/** Koppeling aan de kant van de pc: kamer maken, en daarna steeds de nieuwste stand ophalen. */
import { BerichtSchema, type Stand } from '../koppel/bericht';
import { nieuweKoppelcode, nieuwToken, ontsleutel, type Koppelcode } from '../koppel/kluis';
import { KoppelFout, type Doorgeefpunt } from '../koppel/punt';
import { logRegel } from '../lib/fouten';
import type { Wens } from '../lib/wensen';

export interface PcSessie {
  code: Koppelcode;
  token: string;
  /** de telefoon heeft zich gemeld */
  gekoppeld?: boolean;
}
export type PcKoppelStaat = 'wacht_op_telefoon' | 'open' | 'geen_internet' | 'verlopen' | 'gestopt';

export async function maakSessie(punt: Doorgeefpunt): Promise<PcSessie> {
  const s = { code: nieuweKoppelcode(), token: nieuwToken() };
  await punt.maak(s.code.kamer, s.token);
  return s;
}

const slaap = (ms: number, stop: AbortSignal) =>
  new Promise<void>((klaar) => {
    const t = setTimeout(klaar, ms);
    stop.addEventListener('abort', () => (clearTimeout(t), klaar()), { once: true });
  });

/** Loopt tot de koppeling stopt of `stop` afgaat. */
export async function luister(
  sessie: PcSessie,
  punt: Doorgeefpunt,
  stop: AbortSignal,
  op: { staat: (s: PcKoppelStaat) => void; stand: (s: Stand) => void; toegang?: (token: string) => void; wensen?: (w: Wens[]) => void },
  pauzeMs = 5000,
): Promise<void> {
  let na = 0;
  let gekoppeld = !!sessie.gekoppeld;
  while (!stop.aborted) {
    try {
      const r = await punt.haal(sessie.code.kamer, sessie.token, na, stop);
      if (stop.aborted) return;
      if (r) {
        na = r.nr;
        // het token en de wensen horen niet bij de telling en worden daar dus ook niet mee bewaard
        const { toegang, wensen, ...b } = BerichtSchema.parse(JSON.parse(await ontsleutel(sessie.code, r.pakket)));
        gekoppeld = true;
        if (toegang) op.toegang?.(toegang);
        if (wensen?.length) op.wensen?.(wensen);
        if (b.soort === 'stand') op.stand(b);
      }
      op.staat(gekoppeld ? 'open' : 'wacht_op_telefoon');
    } catch (e) {
      if (stop.aborted) return;
      const code = e instanceof KoppelFout ? e.code : undefined;
      if (code === 'geen_internet' || code === 'druk') {
        op.staat('geen_internet');
        await slaap(code === 'druk' ? 30_000 : pauzeMs, stop);
      } else if (code) return op.staat(gekoppeld ? 'gestopt' : 'verlopen');
      // onleesbaar bericht: overslaan, de volgende stand is weer volledig
      else logRegel('fout', `Koppeling: bericht niet te lezen (${e instanceof Error ? e.name : 'onbekend'})`);
    }
  }
}
