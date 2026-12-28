/**
 * Ladekast (startscherm, G1) met alle subroutes:
 *   #/kast                     overzicht
 *   #/kast/nieuw               nieuwe ladekast (G0)
 *   #/kast/foto                foto toevoegen/vervangen voor de huidige kast
 *   #/kast/raster              raster aanpassen
 *   #/kast/lade/A-14           lade uitgeschoven, bovenaanzicht (G2/G3)
 *   #/kast/lade/A-14/vak/<id>  doos-detail
 *   #/kast/indeling/A-14       vakindeling bewerken
 *   #/kast/klaar/A-14          lade klaar
 *   #/kast/film/A-14/0         linkerkolom (0) of rechterkolom (1) live filmen
 *   #/kast/strips/A-14/0       volledige telling: tabletten in de aangebroken doosjes van die kolom
 */
import type { CSSProperties } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Ban, Clock, Plus, ScanLine, Settings } from 'lucide-preact';
import { vervang } from '../../lib/terug';
import { bereikVan, vrijeLetter, type LadeStand } from '../../lib/kast';
import { meldFout } from '../../lib/fouten';
import { setInstellingen, useInstellingen } from '../../lib/settings';
import type { Kast, Lade } from '../../lib/types';
import { I } from '../ds';
import { haptiek, vang } from './beweging';
import { DoosDetail } from './DoosDetail';
import { FilmKolom } from './FilmKolom';
import { IndelingEditor } from './IndelingEditor';
import { LadeKlaar } from './LadeKlaar';
import type { Lade3DProps } from './Lade3D';
import { LadeOpen } from './LadeOpen';
import { NieuweKast } from './NieuweKast';
import { RasterAanpassen } from './RasterAanpassen';
import { KopKaart, Pil, statusTekst } from './onderdelen';
import { OpenOpnames } from './OpenOpnames';
import { Schuif, schuifNaarLade } from './Schuif';
import { StripsKolom } from './StripsKolom';
import { tijdOfDatum } from './tekst';
import { useKast, verderMetLade } from './useKast';

interface Route {
  deel: 'overzicht' | 'nieuw' | 'foto' | 'raster' | 'lade' | 'indeling' | 'klaar' | 'film' | 'strips';
  kolom?: 0 | 1;
  nummer?: string;
  vakId?: string;
  params: URLSearchParams;
}

export function leesRoute(hash = location.hash): Route {
  const [pad, query] = hash.replace(/^#\/?/, '').split('?');
  const d = pad.split('/').map(decodeURIComponent);
  const params = new URLSearchParams(query ?? '');
  if (d[1] === 'nieuw' || d[1] === 'foto' || d[1] === 'raster') return { deel: d[1], params };
  if (d[1] === 'indeling' && !d[2]) return { deel: 'indeling', params };
  if ((d[1] === 'lade' || d[1] === 'indeling' || d[1] === 'klaar') && d[2])
    return { deel: d[1], nummer: d[2], vakId: d[3] === 'vak' ? d[4] : undefined, params };
  if ((d[1] === 'film' || d[1] === 'strips') && d[2]) return { deel: d[1], nummer: d[2], kolom: d[3] === '1' ? 1 : 0, params };
  return { deel: 'overzicht', params };
}

function useRoute(): Route {
  const [r, setR] = useState(() => leesRoute());
  useEffect(() => {
    const f = () => setR(leesRoute());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

export function KastScherm() {
  const route = useRoute();
  const g = useKast();
  const lade = route.nummer ? g.laden.find((l) => l.nummer === route.nummer) : undefined;

  // lade-overlay houdt zijn eigen leven: bij Terug in de browser schuift hij eerst dicht
  const [open, setOpen] = useState<{ id: string; start: Lade3DProps['start'] }>();
  const [sluiten, setSluiten] = useState(false);
  // de golf bij het laden alleen als je op het overzicht binnenkomt (anders meet de lade een front dat nog beweegt)
  const [golf] = useState(() => leesRoute().deel === 'overzicht');
  const vorigeRoute = useRef<Route | undefined>(undefined);
  // layout-effect: de lade vertrekt in hetzelfde frame als de tik
  useLayoutEffect(() => {
    const vorige = vorigeRoute.current;
    vorigeRoute.current = route;
    if (route.deel === 'lade' && lade) {
      if (open?.id !== lade.id || open.start === 'wacht') {
        const terug = route.params.get('terug') === '1';
        const vanKast = vorige?.deel === 'overzicht';
        schuifNaarLade(lade.id);
        setSluiten(false);
        setOpen({ id: lade.id, start: terug ? 'dicht-start' : vanKast ? 'open' : 'direct' });
      }
    } else if (open && open.start !== 'wacht' && route.deel === 'overzicht') setSluiten(true);
    else if (open) setOpen(undefined);
  }, [route.deel, route.nummer, lade?.id]);

  /** vinger op een front: de lade alvast onzichtbaar opbouwen, zodat er tijdens het schuiven niets meer hoeft */
  const klaarzetten = useCallback((l: Lade) => setOpen((o) => (o && o.start !== 'wacht' ? o : { id: l.id, start: 'wacht' })), []);
  /** toch geen tik (bijv. scrollen) */
  const vergeten = useCallback(() => setOpen((o) => (o?.start === 'wacht' ? undefined : o)), []);
  useEffect(() => {
    if (open?.start !== 'wacht') return;
    // losgelaten naast het front: er komt geen klik, dus ook geen lade
    let t: ReturnType<typeof setTimeout>;
    const op = () => (t = setTimeout(vergeten, 400));
    addEventListener('pointerup', op, { once: true });
    return () => (clearTimeout(t), removeEventListener('pointerup', op));
  }, [open?.start, open?.id]);
  const gloei = route.params.get('gloei') ?? undefined;
  // zelfde vnode zolang de gegevens gelijk blijven: openen en sluiten rendert de kast niet opnieuw
  const overzicht = useMemo(
    () =>
      g.kast && (
        <KastOverzicht
          kast={g.kast}
          kasten={g.kasten}
          laden={g.laden}
          standen={g.standen}
          gloei={gloei}
          golf={golf}
          onVinger={klaarzetten}
          onVingerWeg={vergeten}
        />
      ),
    [g.kast, g.kasten, g.laden, g.standen, gloei, golf],
  );

  if (!g.geladen) return <div class="benu-scherm" aria-busy="true" />;
  if (route.deel === 'nieuw' || !g.kast) {
    if (route.deel !== 'nieuw' && !g.kasten.length) return <GeenKast />;
    return <NieuweKast letter={vrijeLetter(g.kasten)} />;
  }
  if (route.deel === 'foto') return <NieuweKast letter={g.kast.letter} kastId={g.kast.id} />;
  if (route.deel === 'raster') return <RasterAanpassen kast={g.kast} />;
  if (route.deel === 'indeling') return <IndelingEditor lade={lade} laden={g.laden} gegevens={g} />;
  if (route.deel === 'film' && lade)
    return <FilmKolom key={`${lade.id}:${route.kolom}`} lade={lade} kolom={route.kolom ?? 0} gegevens={g} />;
  if (route.deel === 'strips' && lade) return <StripsKolom lade={lade} kolom={route.kolom ?? 0} gegevens={g} />;
  if (route.deel === 'klaar' && lade) return <LadeKlaar lade={lade} gegevens={g} />;

  const openLade = open && g.laden.find((l) => l.id === open.id);
  return (
    <>
      {overzicht}
      {openLade && open && (
        <LadeOpen
          key={open.id}
          lade={openLade}
          stand={g.standen.get(openLade.id)}
          gegevens={g}
          start={open.start}
          sluiten={sluiten}
          onHeropen={() => {
            setSluiten(false);
            if (route.deel === 'overzicht') location.hash = ladeHash(openLade);
          }}
          onGesloten={(volgendeId) => {
            const volgende = g.laden.find((l) => l.id === volgendeId);
            if (volgende) {
              // tijdens het terugschuiven al een andere lade aangetikt
              setSluiten(false);
              setOpen({ id: volgende.id, start: 'open' });
              if (route.deel === 'overzicht') location.hash = ladeHash(volgende);
              else vervang(ladeHash(volgende));
              return;
            }
            const geteld = open.start === 'dicht-start';
            setOpen(undefined);
            setSluiten(false);
            if (geteld) location.hash = `#/kast?gloei=${encodeURIComponent(open.id)}`;
            else if (location.hash.startsWith('#/kast/lade')) location.hash = '#/kast';
          }}
        />
      )}
      {openLade && route.deel === 'lade' && route.vakId && (
        <DoosDetail lade={openLade} vakId={route.vakId} stand={g.standen.get(openLade.id)} gegevens={g} />
      )}
    </>
  );
}

function ladeHash(l: Lade): string {
  return `#/kast/lade/${encodeURIComponent(l.nummer)}`;
}

/** Tandwiel rechts in de kop: Instellingen heeft geen eigen tab. */
function InstellingenKnop() {
  return (
    <a class="pil pil-zacht kop-instellingen" href="#/instellingen" aria-label="Instellingen">
      <I als={Settings} maat={22} />
    </a>
  );
}

function GeenKast() {
  return (
    <div class="benu-scherm">
      <KopKaart titel="Ladescan" sub="Lade voor lade tellen" rechts={<InstellingenKnop />} />
      <div class="benu-kaart geen-kast">
        <h2>Nog geen ladekast</h2>
        <p>Maak eerst de ladekast aan: met een foto, of door zelf het aantal rijen en kolommen in te vullen.</p>
        <Pil breed icoon={Plus} onClick={() => (location.hash = '#/kast/nieuw')}>
          Nieuwe ladekast
        </Pil>
        <Pil breed soort="zacht" icoon={ScanLine} onClick={() => (location.hash = '#/scan')}>
          Scannen zonder ladekast
        </Pil>
      </div>
    </div>
  );
}

function KastOverzicht(props: {
  kast: Kast;
  kasten: Kast[];
  laden: Lade[];
  standen: Map<string, LadeStand>;
  gloei?: string;
  golf: boolean;
  onVinger: (l: Lade) => void;
  onVingerWeg: () => void;
}) {
  const { kast, laden, standen } = props;
  const { actieveLadeId } = useInstellingen();
  /** halverwege gestopt met scannen: deze lade is nog niet afgerond */
  const bezig = laden.find((l) => l.id === actieveLadeId);
  const geteld = laden.filter((l) => standen.get(l.id)?.status !== 'nietGeteld').length;
  const pct = laden.length ? Math.round((geteld / laden.length) * 100) : 0;
  const fotoUrl = useMemo(
    () => (kast.foto ? URL.createObjectURL(new Blob([kast.foto], { type: kast.fotoType ?? 'image/jpeg' })) : undefined),
    [kast.foto],
  );
  useEffect(() => () => void (fotoUrl && URL.revokeObjectURL(fotoUrl)), [fotoUrl]);

  const sub =
    kast.foto && kast.fotoDatum ? `Foto ${tijdOfDatum(kast.fotoDatum)} · tik op een lade` : 'Handmatig aangemaakt · tik op een lade';

  function openen(l: Lade) {
    haptiek('tik');
    location.hash = ladeHash(l);
  }

  return (
    <div class="benu-scherm kast-overzicht">
      <KopKaart titel={kast.naam} sub={sub} rechts={<InstellingenKnop />} />
      {bezig && (
        <Pil breed icoon={ScanLine} onClick={() => void verderMetLade(bezig).catch((e) => meldFout('het verder scannen van de lade', e))}>
          Verder met lade {bezig.nummer}
        </Pil>
      )}
      <OpenOpnames />
      {props.kasten.length > 1 && (
        <div class="benu-chips" role="radiogroup" aria-label="Ladekast kiezen">
          {props.kasten.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={k.id === kast.id}
              class="benu-chip"
              onClick={() => setInstellingen({ actieveKastId: k.id })}
            >
              {k.naam}
            </button>
          ))}
        </div>
      )}
      {fotoUrl ? (
        <FotoKast
          url={fotoUrl}
          laden={laden}
          standen={standen}
          onLade={openen}
          onVinger={props.onVinger}
          onVingerWeg={props.onVingerWeg}
          gloei={props.gloei}
        />
      ) : (
        <div class={`kast-frame ${props.golf ? '' : 'zonder-golf'}`}>
          <Schuif kolommen={kast.kolommen} kastId={kast.id} hint>
            <div class="kast-raster" style={{ '--kolommen': kast.kolommen, '--rijen': kast.rijen } as CSSProperties}>
              {laden.map((l) => (
                <LadeFront
                  key={l.id}
                  lade={l}
                  stand={standen.get(l.id)}
                  onOpen={() => openen(l)}
                  onVinger={() => props.onVinger(l)}
                  onVingerWeg={props.onVingerWeg}
                  golf={l.rij + l.kolom}
                  gloei={props.gloei === l.id}
                />
              ))}
            </div>
          </Schuif>
        </div>
      )}
      <ul class="kast-legenda" aria-label="Legenda">
        <li>
          <span class="legenda-front st-geteld" aria-hidden="true" /> Geteld
        </li>
        <li>
          <span class="legenda-front st-thtBinnenkort" aria-hidden="true" /> Vervalt binnen termijn
        </li>
        <li>
          <span class="legenda-front st-thtVerlopen" aria-hidden="true" /> Vervallen
        </li>
        <li>
          <span class="legenda-front st-nietGeteld" aria-hidden="true" /> Nog niet geteld
        </li>
      </ul>
      <div class="benu-kaart voortgang-kaart">
        <p>
          <strong>
            {geteld} van {laden.length} lades geteld
          </strong>
          <span class="voortgang-pct">{pct}%</span>
        </p>
        <div
          class="voortgang-balk"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={laden.length}
          aria-valuenow={geteld}
          aria-label="Voortgang van de telling"
        >
          <span style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      </div>
    </div>
  );
}

export function ladeLabel(l: Lade, s?: LadeStand): string {
  const b = bereikVan(l);
  return `Lade ${l.nummer}${b ? `, ${b}` : ''}, ${statusTekst(s?.status ?? 'nietGeteld')}`;
}

export function LadeFront(props: {
  lade: Lade;
  stand?: LadeStand;
  onOpen: () => void;
  onVinger?: () => void;
  onVingerWeg?: () => void;
  golf?: number;
  gloei?: boolean;
  opFoto?: CSSProperties;
}) {
  const st = props.stand?.status ?? 'nietGeteld';
  const b = bereikVan(props.lade);
  return (
    <button
      type="button"
      class={`lade-front st-${st} ${props.gloei ? 'front-gloei' : ''} ${props.opFoto ? 'front-op-foto' : 'front-golf'}`}
      data-lade={props.lade.id}
      onPointerDown={props.onVinger}
      onPointerCancel={props.onVingerWeg}
      onClick={props.onOpen}
      aria-label={ladeLabel(props.lade, props.stand)}
      style={{ '--i': props.golf ?? 0, ...props.opFoto } as CSSProperties}
    >
      <span class="front-top">
        <span class="front-nummer">{props.lade.nummer}</span>
        {st === 'geteld' && <span class="front-stip" aria-hidden="true" />}
        {st === 'thtVerlopen' && (
          <span class="mini-chip" aria-hidden="true">
            <I als={Ban} maat={11} />
          </span>
        )}
        {st === 'thtBinnenkort' && (
          <span class="mini-chip mini-chip-binnenkort" aria-hidden="true">
            <I als={Clock} maat={11} />
          </span>
        )}
      </span>
      <span class="front-bereik">{b}</span>
      <span class="front-greep" aria-hidden="true" />
    </button>
  );
}

/** Kast met foto: kaders over de rechtgetrokken foto, knijpen om te zoomen, slepen om te verschuiven. */
function FotoKast(props: {
  url: string;
  laden: Lade[];
  standen: Map<string, LadeStand>;
  onLade: (l: Lade) => void;
  onVinger: (l: Lade) => void;
  onVingerWeg: () => void;
  gloei?: string;
}) {
  const binnen = useRef<HTMLDivElement>(null);
  const st = useRef({
    s: 1,
    x: 0,
    y: 0,
    punten: new Map<number, { x: number; y: number }>(),
    start: { d: 0, s: 1, x: 0, y: 0, mx: 0, my: 0 },
  });
  const zet = () => {
    const { s, x, y } = st.current;
    if (binnen.current) binnen.current.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  };
  function neer(e: PointerEvent) {
    st.current.punten.set(e.pointerId, { x: e.clientX, y: e.clientY });
    beginGebaar();
  }
  function beginGebaar() {
    const p = [...st.current.punten.values()];
    const c = st.current;
    c.start = {
      d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0,
      s: c.s,
      x: c.x,
      y: c.y,
      mx: p.reduce((a, q) => a + q.x, 0) / p.length,
      my: p.reduce((a, q) => a + q.y, 0) / p.length,
    };
  }
  function beweeg(e: PointerEvent) {
    const c = st.current;
    if (!c.punten.has(e.pointerId)) return;
    c.punten.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...c.punten.values()];
    const mx = p.reduce((a, q) => a + q.x, 0) / p.length,
      my = p.reduce((a, q) => a + q.y, 0) / p.length;
    if (p.length > 1 && c.start.d) {
      c.s = Math.max(1, Math.min(4, (c.start.s * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / c.start.d));
    }
    if (c.s > 1 || p.length > 1) {
      c.x = c.start.x + (mx - c.start.mx);
      c.y = c.start.y + (my - c.start.my);
      vang(e.currentTarget, e.pointerId);
    }
    if (c.s === 1) c.x = c.y = 0;
    zet();
  }
  function los(e: PointerEvent) {
    st.current.punten.delete(e.pointerId);
    beginGebaar();
  }
  return (
    <div
      class="kast-frame foto-kast"
      onPointerDown={neer}
      onPointerMove={beweeg}
      onPointerUp={los}
      onPointerCancel={los}
      onDblClick={() => ((st.current.s = 1), (st.current.x = st.current.y = 0), zet())}
    >
      <div ref={binnen} class="foto-kast-binnen">
        <img src={props.url} alt="Rechtgetrokken foto van de ladekast" draggable={false} />
        {props.laden.map((l) => {
          const k = l.kaderInFoto;
          if (!k) return null;
          const links = Math.min(k[0].x, k[3].x),
            boven = Math.min(k[0].y, k[1].y);
          const stijl = {
            left: `${links}%`,
            top: `${boven}%`,
            width: `${Math.max(k[1].x, k[2].x) - links}%`,
            height: `${Math.max(k[2].y, k[3].y) - boven}%`,
          };
          return (
            <LadeFront
              key={l.id}
              lade={l}
              stand={props.standen.get(l.id)}
              onOpen={() => props.onLade(l)}
              onVinger={() => props.onVinger(l)}
              onVingerWeg={props.onVingerWeg}
              gloei={props.gloei === l.id}
              opFoto={stijl}
            />
          );
        })}
      </div>
    </div>
  );
}
