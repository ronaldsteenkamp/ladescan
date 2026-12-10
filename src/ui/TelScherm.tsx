import { useEffect, useRef, useState } from 'preact/hooks';
import { aiStaat } from '../lib/ai';
import { maakFoto } from '../lib/beeld';
import { dozenInTelling, vakken } from '../lib/counting';
import { getDb } from '../lib/db';
import { alleProducten, type ProductInfo } from '../lib/products';
import { useInstellingen } from '../lib/settings';
import { telLijst } from '../lib/strips';
import { nietTeTellen, opnieuwTellen, telStrips, zetAantal, type StripsResultaat } from '../lib/stripsfoto';
import type { Doos, Vak } from '../lib/types';
import { zetHandmatig } from '../lib/vakfoto';
import { cameraFoutTekst, startCamera, type Camera } from '../scan/camera';
import { Sheet, useQuery } from './common';
import { StripsWeergave } from './StripsWeergave';

/** Tab "Tellen": aangebroken doosjes één voor één tellen met een foto van de strips. */
export function TelScherm() {
  const inst = useInstellingen();
  const tid = inst.actieveTellingId;
  const dozen = useQuery(() => (tid ? dozenInTelling(tid) : Promise.resolve([])), [tid], [] as Doos[]);
  const vk = useQuery(() => (tid ? vakken(tid) : Promise.resolve([])), [tid], [] as Vak[]);
  const producten = useQuery(alleProducten, [], new Map<string, ProductInfo>());
  const [open, setOpen] = useState<string>();
  const [toonGeteld, setToonGeteld] = useState(false);
  const l = telLijst(dozen);

  const product = (d: Doos) => (d.gtin ? producten.get(d.gtin) : undefined);
  const naam = (d: Doos) => product(d)?.naam ?? d.gelezen?.naam ?? (d.gtin ? `Onbekend (GTIN ${d.gtin})` : 'Onbekend product');
  const vakNaam = (d: Doos) => vk.find((v) => v.id === d.vakId)?.naam ?? '';
  const volgorde = [...l.teTellen, ...l.twijfel];
  const openDoos = dozen.find((d) => d.id === open);

  if (!tid) return <div class="page"><h1>Tellen</h1><p class="muted">Begin eerst een telling (tab Telling) en scan wat doosjes.</p></div>;

  const regel = (d: Doos, extra?: preact.ComponentChildren) => (
    <li key={d.id} class={`tel-regel tel-${d.telStatus}`}>
      <button class="tel-knop" onClick={() => setOpen(d.id)}>
        <span class="tel-naam">{naam(d)}</span>
        <span class="muted klein">{vakNaam(d)}{d.lot ? ` · lot ${d.lot}` : ''}{product(d)?.verpakking ? ` · verpakking ${product(d)!.verpakking}` : ''}</span>
        {d.telOpmerking && <span class="klein waarschuwing">⚠ {d.telOpmerking}</span>}
      </button>
      {extra}
    </li>
  );

  return (
    <div class="page">
      <h1>Tellen</h1>
      <p class="muted">
        {l.teTellen.length} te tellen · {l.twijfel.length} twijfel · {l.geteld.length} geteld
        {aiStaat() !== 'aan' && ' · zonder beeldherkenning: aantallen met de hand'}
      </p>
      {volgorde.length > 0 && <button class="knop-groot" onClick={() => setOpen(volgorde[0].id)}>Start met tellen</button>}

      {l.teTellen.length > 0 && <><h2>Te tellen ({l.teTellen.length})</h2><ul class="tel-lijst">{l.teTellen.map((d) => regel(d))}</ul></>}
      {l.twijfel.length > 0 && (
        <>
          <h2>Twijfel ({l.twijfel.length})</h2>
          <ul class="tel-lijst">{l.twijfel.map((d) => regel(d, <span class="tel-aantal">{d.aantal ?? '—'}?</span>))}</ul>
        </>
      )}
      {l.onbeoordeeld.length > 0 && (
        <>
          <h2>Vol of aangebroken? ({l.onbeoordeeld.length})</h2>
          <p class="muted klein">Deze doosjes zijn (nog) niet door de beeldherkenning beoordeeld.</p>
          <ul class="tel-lijst">
            {l.onbeoordeeld.map((d) => (
              <li key={d.id} class="tel-regel">
                <div class="tel-knop"><span class="tel-naam">{naam(d)}</span><span class="muted klein">{vakNaam(d)}</span></div>
                <div class="knoppen-rij">
                  <button class="knop-klein" onClick={() => void zetHandmatig(d.id, 'vol')}>Vol</button>
                  <button class="knop-klein" onClick={() => void zetHandmatig(d.id, 'aangebroken')}>Aangebroken</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {l.geteld.length > 0 && (
        <>
          <button class="knop-tweede" onClick={() => setToonGeteld(!toonGeteld)} aria-expanded={toonGeteld}>Geteld ({l.geteld.length}) {toonGeteld ? '▲' : '▼'}</button>
          {toonGeteld && (
            <ul class="tel-lijst">
              {l.geteld.map((d) => regel(d, <span class="tel-aantal">{d.telStatus === 'niet_te_tellen' ? 'n.v.t.' : d.aantal}</span>))}
            </ul>
          )}
        </>
      )}
      {volgorde.length === 0 && l.onbeoordeeld.length === 0 && <p class="muted">Niets te tellen. Aangebroken doosjes (met elastiekje) komen hier vanzelf.</p>}

      {openDoos && (
        <TelSheet
          key={openDoos.id}
          doos={openDoos}
          naam={naam(openDoos)}
          vak={vakNaam(openDoos)}
          verpakking={product(openDoos)?.verpakking}
          volgende={volgorde.find((d) => d.id !== openDoos.id)}
          onVolgende={(id) => setOpen(id)}
          onSluit={() => setOpen(undefined)}
        />
      )}
    </div>
  );
}

function TelSheet(props: {
  doos: Doos; naam: string; vak: string; verpakking?: number;
  volgende?: Doos; onVolgende: (id: string) => void; onSluit: () => void;
}) {
  const d = props.doos;
  const videoRef = useRef<HTMLVideoElement>(null);
  const cam = useRef<Camera | undefined>(undefined);
  const [camFout, setCamFout] = useState<string>();
  const [bezig, setBezig] = useState(false);
  const [res, setRes] = useState<StripsResultaat>();
  const [aantal, setAantal] = useState<number | undefined>(d.aantal);
  const [eerdereFoto, setEerdereFoto] = useState<Blob>();
  const toonCamera = !res && !bezig;

  useEffect(() => {
    if (!toonCamera) return;
    let stop = false;
    startCamera(videoRef.current!)
      .then((c) => { if (stop) c.stop(); else { cam.current = c; setCamFout(undefined); } })
      .catch((e) => setCamFout(cameraFoutTekst(e)));
    return () => { stop = true; cam.current?.stop(); cam.current = undefined; };
  }, [toonCamera]);

  // Bestaande stripfoto tonen bij twijfel/geteld
  useEffect(() => {
    const id = d.fotoIds?.slice().reverse()[0];
    if (!id || d.telStatus === 'wachtrij') return;
    void getDb().then((db) => db.get('fotos', id)).then((f) => f?.soort === 'strips' && setEerdereFoto(f.blob));
  }, [d.id]);

  async function verwerk(bm: ImageBitmap) {
    setBezig(true);
    try {
      const r = await telStrips(bm, { doos: d, context: { naam: props.naam, verpakking: props.verpakking } });
      setRes(r);
      if (r.uitslag) setAantal(r.uitslag.aantal);
    } catch (e) {
      setRes({ aiStatus: 'fout', beeld: new Blob(), melding: `Mislukt: ${(e as Error).message}`, duurMs: 0 });
    } finally {
      setBezig(false);
    }
  }

  async function foto() {
    if (!videoRef.current) return;
    await verwerk(await maakFoto(videoRef.current, cam.current?.track));
  }

  async function uitBestand(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (f) await verwerk(await createImageBitmap(f));
  }

  async function opslaan(verder: boolean) {
    if (aantal === undefined || aantal < 0) return;
    await zetAantal(d.id, aantal);
    if (verder && props.volgende) props.onVolgende(props.volgende.id);
    else props.onSluit();
  }

  return (
    <Sheet titel={props.naam} onSluit={props.onSluit}>
      <p class="muted klein">{props.vak}{d.lot ? ` · lot ${d.lot}` : ''}{props.verpakking ? ` · volle verpakking ${props.verpakking}` : ''}</p>
      {toonCamera && (
        <>
          <p class="klein">Leg de strips uit dit doosje plat naast elkaar, met de kuipjes naar boven, en maak een foto.</p>
          <div class="strips-camera">
            <video ref={videoRef} playsInline muted />
            {camFout && <p class="cam-fout">{camFout}</p>}
          </div>
          <div class="knoppen-rij">
            <button class="knop-groot" onClick={foto} disabled={!!camFout}>📷 Foto van de strips</button>
            <label class="knop-tweede bestand-knop">Kies foto<input type="file" accept="image/*" onChange={uitBestand} hidden /></label>
          </div>
          {eerdereFoto && <details><summary>Eerdere foto</summary><StripsWeergave res={{ aiStatus: 'klaar', beeld: eerdereFoto, duurMs: 0 }} /></details>}
        </>
      )}
      {bezig && <p class="foto-bezig" style={{ position: 'static', transform: 'none' }} role="status">Strips worden geteld…</p>}
      {res && (
        <>
          <StripsWeergave res={res} />
          <button class="knop-klein" onClick={() => { setRes(undefined); }}>Opnieuw fotograferen</button>
        </>
      )}

      <label class="aantal-veld">Resterend aantal
        <div class="stapper">
          <button type="button" class="knop-icoon" onClick={() => setAantal(Math.max(0, (aantal ?? 0) - 1))} aria-label="Eén minder">−</button>
          <input type="number" inputMode="numeric" min={0} value={aantal ?? ''} onInput={(e) => { const v = e.currentTarget.value; setAantal(v === '' ? undefined : Math.max(0, Math.round(Number(v)))); }} />
          <button type="button" class="knop-icoon" onClick={() => setAantal((aantal ?? 0) + 1)} aria-label="Eén meer">+</button>
        </div>
      </label>
      <div class="knoppen-rij">
        <button class="knop-groot" disabled={aantal === undefined} onClick={() => void opslaan(true)}>
          {props.volgende ? 'Opslaan en volgende' : 'Opslaan'}
        </button>
      </div>
      <div class="knoppen-rij">
        <button class="knop-klein" onClick={() => void nietTeTellen(d.id).then(props.onSluit)}>Niet te tellen</button>
        {d.telStatus !== 'wachtrij' && <button class="knop-klein" onClick={() => void opnieuwTellen(d.id).then(props.onSluit)}>Terug naar te tellen</button>}
        <button class="knop-klein" onClick={() => void zetHandmatig(d.id, 'vol').then(props.onSluit)}>Toch vol</button>
      </div>
    </Sheet>
  );
}
