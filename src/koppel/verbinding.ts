/** WebRTC tussen telefoon en pc, alleen over het eigen netwerk. De pc doet het aanbod, de telefoon antwoordt. */
import { inStukken, plakker } from './bericht';
import { ontsleutel, versleutel, type Koppelcode } from './kluis';
import { aantalKandidaten, alleenLokaal } from './lokaal';
import { KoppelFout, type Signaal } from './signaal';

/** geen STUN of TURN: alleen adressen op het eigen netwerk */
const INSTELLING: RTCConfiguration = { iceServers: [] };
const KANAAL = 'ladescan';
const GELDIG_MS = 5 * 60_000;
const VERBIND_MS = 20_000;

export const GEEN_ROUTE =
  'De telefoon en de pc kunnen elkaar niet rechtstreeks bereiken. Zit de telefoon op dezelfde wifi als de pc, en niet op een gastnetwerk? ' +
  'In sommige apotheken zijn wifi en vaste pc’s bewust gescheiden. Gebruik dan een telbestand.';

export interface Verbinding {
  stuur(tekst: string): void;
  sluit(): void;
}
export interface Gebeurtenissen {
  opBericht?: (tekst: string) => void;
  /** weg = even geen contact (komt soms vanzelf terug); dicht = definitief */
  opStaat: (s: 'open' | 'weg' | 'dicht') => void;
}

async function verzamel(pc: RTCPeerConnection): Promise<string> {
  if (pc.iceGatheringState !== 'complete')
    await new Promise<void>((klaar) => {
      const t = setTimeout(klaar, 4000);
      pc.addEventListener('icegatheringstatechange', () => {
        if (pc.iceGatheringState !== 'complete') return;
        clearTimeout(t);
        klaar();
      });
    });
  const sdp = alleenLokaal(pc.localDescription!.sdp);
  if (!aantalKandidaten(sdp)) throw new KoppelFout('netwerk', 'Dit apparaat heeft geen verbinding met een lokaal netwerk. Zet wifi aan.');
  return sdp;
}

function bewaak(pc: RTCPeerConnection, kanaal: RTCDataChannel, g: Gebeurtenissen): Promise<Verbinding> {
  const plak = plakker();
  let nr = 0;
  let dicht = false;
  const sluit = () => {
    if (dicht) return;
    dicht = true;
    kanaal.close();
    pc.close();
    g.opStaat('dicht');
  };
  const v: Verbinding = {
    stuur(tekst) {
      if (kanaal.readyState !== 'open') return;
      for (const s of inStukken(tekst, `${++nr}`)) kanaal.send(s);
    },
    sluit,
  };
  return new Promise((ok, fout) => {
    const t = setTimeout(() => {
      sluit();
      fout(new KoppelFout('netwerk', GEEN_ROUTE));
    }, VERBIND_MS);
    const open = () => {
      clearTimeout(t);
      ok(v);
      g.opStaat('open');
    };
    kanaal.addEventListener('message', (e) => {
      try {
        const tekst = plak(String(e.data));
        if (tekst !== undefined) g.opBericht?.(tekst);
      } catch {
        sluit(); // geen geldig bericht: niet verder met deze verbinding
      }
    });
    kanaal.addEventListener('close', sluit);
    pc.addEventListener('connectionstatechange', () => {
      if (dicht) return;
      if (pc.connectionState === 'failed') {
        clearTimeout(t);
        sluit();
        fout(new KoppelFout('netwerk', GEEN_ROUTE));
      } else if (pc.connectionState === 'disconnected') g.opStaat('weg');
      else if (pc.connectionState === 'connected' && kanaal.readyState === 'open') g.opStaat('open');
    });
    if (kanaal.readyState === 'open') open();
    else kanaal.addEventListener('open', open, { once: true });
  });
}

/** Pc: zet een aanbod klaar en wacht tot de telefoon antwoordt. `opKlaar`: de QR-code mag op het scherm. */
export async function wachtOpTelefoon(
  c: Koppelcode,
  signaal: Signaal,
  g: Gebeurtenissen,
  stop: AbortSignal,
  opKlaar: () => void,
): Promise<Verbinding> {
  const pc = new RTCPeerConnection(INSTELLING);
  const weg = () => pc.close();
  stop.addEventListener('abort', weg);
  try {
    const kanaal = pc.createDataChannel(KANAAL, { ordered: true });
    await pc.setLocalDescription(await pc.createOffer());
    await signaal.plaats(c.kamer, 'aanbod', await versleutel(c, 'aanbod', await verzamel(pc)));
    opKlaar();
    const eind = Date.now() + GELDIG_MS;
    let pakket: string | undefined;
    while (!pakket) {
      if (stop.aborted) throw new KoppelFout('afgebroken', 'Koppelen gestopt.');
      if (Date.now() > eind) throw new KoppelFout('verlopen', 'De koppelcode is verlopen. Maak een nieuwe.');
      pakket = await signaal.haal(c.kamer, 'antwoord', stop);
    }
    const klaar = bewaak(pc, kanaal, g);
    await pc.setRemoteDescription({ type: 'answer', sdp: alleenLokaal(await ontsleutel(c, 'antwoord', pakket)) });
    return await klaar;
  } catch (e) {
    pc.close();
    throw e;
  } finally {
    stop.removeEventListener('abort', weg);
  }
}

/** Telefoon: haal het aanbod op en antwoord. */
export async function verbindMetPc(c: Koppelcode, signaal: Signaal, g: Gebeurtenissen): Promise<Verbinding> {
  const pc = new RTCPeerConnection(INSTELLING);
  try {
    const pakket = await signaal.haal(c.kamer, 'aanbod', AbortSignal.timeout(30_000));
    if (!pakket) throw new KoppelFout('verlopen', 'Deze koppelcode is verlopen. Maak op de pc een nieuwe.');
    const kanaal = new Promise<RTCDataChannel>((ok) => pc.addEventListener('datachannel', (e) => ok(e.channel), { once: true }));
    await pc.setRemoteDescription({ type: 'offer', sdp: alleenLokaal(await ontsleutel(c, 'aanbod', pakket)) });
    await pc.setLocalDescription(await pc.createAnswer());
    await signaal.plaats(c.kamer, 'antwoord', await versleutel(c, 'antwoord', await verzamel(pc)));
    const k = await Promise.race([kanaal, new Promise<undefined>((r) => setTimeout(() => r(undefined), VERBIND_MS))]);
    if (!k) throw new KoppelFout('netwerk', GEEN_ROUTE);
    return await bewaak(pc, k, g);
  } catch (e) {
    pc.close();
    throw e;
  }
}
