/**
 * Alleen voor de proef op GitHub (Ladescan.exe /rooktest <bestand> /runner): een proefronde en een echte ronde op het
 * nagemaakte Pharmacom, met het echte Windows-deel en het echte logboek. Het programma bedient dan nooit AniTa.
 */
import type { Boeking, Opdracht, OpdrachtRegel } from '../controle';
import { bewaarLog, logVan } from '../opslag';
import { regelStand } from './logboek';
import { Pharmacom, PharmacomNieuw } from './machine';
import { haalOverzicht } from './overzicht';
import { voerParametersUit, type ParameterLog, type ParameterModus, type ParameterOpdracht } from './parameters';
import { STANDAARD_PROFIEL } from './profiel';
import { voerUitlopendUit, type UitlopendLog } from './uitlopend';
import { voerUit } from './runner';
import { leesVak, ONLEESBAAR } from './schermlezer';

/** Het eerste onleesbare vakje als beeldpunten (0-f), in cijfers; om op afstand te zien wat er mis is. */
function onleesbaar(scherm: string[], [b, r, , , l]: Parameters<typeof leesVak>) {
  const y = scherm.findIndex((x) => x.includes(ONLEESBAAR));
  if (y < 0) return undefined;
  const k = scherm[y].indexOf(ONLEESBAAR);
  const hex = (n: number) => Math.min(15, Math.round(n * 15)).toString(16);
  const rijen = (f: (x: number, y: number) => number) =>
    Array.from({ length: r.ch }, (_, j) => Array.from({ length: r.cb }, (_, i) => hex(f(i, j))).join('')).join('/');
  const { afwijking, tweede } = leesVak(b, r, k, y, l);
  return {
    plaats: [y, k],
    raster: r,
    afwijking,
    tweede,
    vak: rijen((i, j) => b.px[(r.y + y * r.ch + j) * b.breed + r.x + k * r.cb + i] / 255),
  };
}

/** Dezelfde toetsen en schermen als in het echt; alleen de opdracht is groter dan nu in de apotheek mag. */
const PROEF_PROFIEL = { ...STANDAARD_PROFIEL, boeken: { ...STANDAARD_PROFIEL.boeken, maxRegels: 3 } };

export async function runnerProef(): Promise<object> {
  const nu = Date.now();
  const regel = (nr: string, naam: string, verwacht: [number, number], doel: [number, number], boekingen: Boeking[]): OpdrachtRegel => ({
    regelnummer: `PROEF-${nu}-${nr}`,
    internNummer: nr,
    naam,
    verpakkingTekst: '30ST',
    verpakking: 30,
    lokatie: 'LK',
    geteldOp: nu,
    verwacht: { verp: verwacht[0], los: verwacht[1] },
    opRecept: 0,
    geteld: 0,
    vervallen: 0,
    verschil: 0,
    doelstand: { verp: doel[0], los: doel[1] },
    boekingen,
    plekken: [],
  });
  const opdracht: Opdracht = {
    nummer: `PROEF-${nu}`,
    gemaakt: nu,
    rapportTijd: nu,
    tellingId: 'proef',
    tellingNaam: 'proef',
    regels: [
      regel('T0001', 'TESTAMOL TABLET 500MG', [4, 0], [2, 7], [{ soort: 'HI', stand: { verp: 2, los: 7 } }]),
      regel('T0002', 'FICTIVA CAPSULE 2,5/2,5MCG/DO VERZONNEN PATR 60DO+', [3, 5], [2, 5], [{ soort: 'VV', aantal: { verp: 1, los: 0 } }]),
      regel(
        'T0003',
        'VEELOL DRANK 8/0 B8 O0 1Il',
        [6, 0],
        [7, 0],
        [
          // omhoog: dan vraagt Pharmacom ook om de herkomst
          { soort: 'HI', stand: { verp: 9, los: 0 } },
          { soort: 'VV', aantal: { verp: 2, los: 0 } },
        ],
      ),
    ],
  };
  let scherm: string[] = [];
  let laatste: Parameters<typeof leesVak> | undefined;
  const machine = new Pharmacom(PROEF_PROFIEL, (b, r, l) => void (laatste = [b, r, 0, 0, l]));
  const lees = machine.scherm.bind(machine);
  machine.scherm = async (ms) => (scherm = await lees(ms));
  /** hoe lang elke ronde duurt, in ms */
  const duur: number[] = [];
  const ronde = async (modus: 'proef' | 'echt') => {
    const begin = performance.now();
    const uit = await voerUit({
      opdracht,
      modus,
      log: await logVan(opdracht.nummer),
      profiel: PROEF_PROFIEL,
      machine,
      schrijf: bewaarLog,
      verzoek: () => undefined,
    });
    duur.push(Math.round(performance.now() - begin));
    return uit;
  };
  try {
    const proef = await ronde('proef');
    const echt = proef.einde === 'klaar' ? await ronde('echt') : undefined;
    const log = await logVan(opdracht.nummer);
    return {
      duur,
      proef,
      echt,
      regels: opdracht.regels.map((r) => regelStand(log, r.regelnummer).staat),
      nietBesteld: opdracht.regels.map((r) => regelStand(log, r.regelnummer).nietBesteld).filter(Boolean),
      ...(echt?.einde === 'klaar'
        ? {}
        : { scherm: scherm.map((x) => x.trimEnd()).filter(Boolean), onleesbaar: laatste && onleesbaar(scherm, laatste) }),
    };
  } catch (e) {
    return { fout: String(e) };
  }
}

/** Gewenste voorraad: instellen en daarna alleen controleren; dan de drie artikelen op uitlopend, en een vierde zonder assortimentsgegevens. Kijkt ook na of het Windows-deel W zonder F10 weigert. */
export async function parameterProef(): Promise<object> {
  const nu = Date.now();
  const profiel = STANDAARD_PROFIEL;
  const regel = (nr: string, naam: string, minimum: number, wijze: 'A' | 'H', hoeveelheid: number) => ({
    regelnummer: `PROEF-${nu}-${nr}`,
    wens: nr,
    internNummer: nr,
    naam,
    verpakkingTekst: '30ST',
    verpakking: 30,
    doel: { minimum, wijze, hoeveelheid },
  });
  const opdracht = (modus: ParameterModus): ParameterOpdracht => ({
    soort: 'parameters',
    nummer: `PROEF-${nu}`,
    gemaakt: nu,
    modus,
    regels: [
      regel('T0001', 'TESTAMOL TABLET 500MG', 2, 'A', 5),
      regel('T0002', 'FICTIVA CAPSULE 2,5/2,5MCG/DO VERZONNEN PATR 60DO+', 2, 'A', 4),
      regel('T0003', 'VEELOL DRANK 8/0 B8 O0 1Il', 3, 'H', 2),
    ],
  });
  let scherm: string[] = [];
  let laatste: Parameters<typeof leesVak> | undefined;
  const machine = new Pharmacom(profiel, (b, r, l) => void (laatste = [b, r, 0, 0, l]));
  const lees = machine.scherm.bind(machine);
  machine.scherm = async (ms) => (scherm = await lees(ms));
  const ronde = async (modus: ParameterModus) => {
    const log: ParameterLog[] = [];
    const begin = performance.now();
    const uit = await voerParametersUit({
      opdracht: opdracht(modus),
      profiel,
      machine,
      schrijf: async (l) => void log.push(l),
      geldig: async () => true,
      verzoek: () => undefined,
    });
    return {
      ...uit,
      duur: Math.round(performance.now() - begin),
      regels: log.filter((l) => l.soort === 'regel' || l.soort === 'opslaan').map((l) => l.uitslag ?? 'opslaan'),
    };
  };
  const zetUitlopend = async () => {
    const log: UitlopendLog[] = [];
    const begin = performance.now();
    const uit = await voerUitlopendUit({
      opdracht: {
        soort: 'uitlopend',
        nummer: `PROEF-${nu}`,
        gemaakt: nu,
        modus: 'uitlopend_zetten',
        regels: [
          ...opdracht('instellen').regels.map((r) => ({ ...r, id: r.wens, verpakking: 30 })),
          {
            regelnummer: `PROEF-${nu}-T0004`,
            id: 'T0004',
            internNummer: 'T0004',
            naam: 'LEEGOL TABLET 10MG',
            verpakkingTekst: '30ST',
            verpakking: 30,
            nieuw: true,
          },
        ],
      },
      profiel,
      machine,
      schrijf: async (l) => void log.push(l),
      geldig: async () => true,
      verzoek: () => undefined,
    });
    return {
      ...uit,
      duur: Math.round(performance.now() - begin),
      regels: log.filter((l) => l.soort === 'regel').map((l) => l.uitslag),
    };
  };
  try {
    const geweigerd: string[] = [];
    for (const t of ['W', '{W}']) {
      await machine.begin();
      await machine.toets(t).catch((e: unknown) => geweigerd.push((e as Error).message));
    }
    const instellen = await ronde('instellen');
    const controleren = instellen.einde === 'klaar' ? await ronde('controleren') : undefined;
    const uitlopend = controleren?.einde === 'klaar' ? await zetUitlopend() : undefined;
    return {
      slot: geweigerd.length === 2,
      instellen,
      controleren,
      uitlopend,
      ...(uitlopend?.einde === 'klaar'
        ? {}
        : { scherm: scherm.map((x) => x.trimEnd()).filter(Boolean), onleesbaar: laatste && onleesbaar(scherm, laatste) }),
    };
  } catch (e) {
    return { fout: String(e) };
  }
}

/** Het overzicht ophalen uit het nagemaakte Pharmacom Classic en Nieuw. */
export async function overzichtProef(): Promise<object> {
  let laatste: Parameters<typeof leesVak> | undefined;
  const machine = new Pharmacom(STANDAARD_PROFIEL, (b, r, l) => void (laatste = [b, r, 0, 0, l]));
  const nieuw = new PharmacomNieuw(STANDAARD_PROFIEL);
  let scherm: string[] = [];
  for (const m of [machine, nieuw]) {
    const lees = m.scherm.bind(m);
    m.scherm = async () => (scherm = await lees());
  }
  try {
    const { naam, inhoud } = await haalOverzicht({ profiel: STANDAARD_PROFIEL, machine, nieuw, verzoek: () => undefined });
    return { naam, lengte: inhoud.length };
  } catch (e) {
    return {
      fout: (e as Error).message,
      scherm: scherm.map((x) => x.trimEnd()).filter(Boolean),
      beeld: nieuw.beeld && maten(nieuw.beeld),
      onleesbaar: laatste && scherm.length === 24 ? onleesbaar(scherm, laatste) : undefined,
    };
  }
}

/** Grijswaarden langs het midden, als lengte×waarde: genoeg om te zien waar het tekstvlak begint en eindigt. */
function maten({ breed, hoog, px }: { breed: number; hoog: number; px: Uint8Array }): string {
  const kort = (n: number, f: (i: number) => number) => {
    const uit: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const w = f(i);
      const l = uit.at(-1);
      if (l?.[1] === w) l[0]++;
      else uit.push([1, w]);
    }
    const s = uit.map(([k, w]) => `${k}×${w}`);
    return s.length > 24 ? [...s.slice(0, 12), '…', ...s.slice(-12)].join(' ') : s.join(' ');
  };
  // vlak onder de titelbalk en vlak naast de linkerrand staat geen tekst
  return `${breed}x${hoog} | naast elkaar ${kort(breed, (x) => px[Math.floor(hoog * 0.97) * breed + x])} | onder elkaar ${kort(hoog, (y) => px[y * breed + 4])}`;
}
