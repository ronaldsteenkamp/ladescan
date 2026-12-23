/**
 * Alleen voor de proef op GitHub (Ladescan.exe /rooktest <bestand> /runner): een proefronde en een echte ronde op het
 * nagemaakte Pharmacom, met het echte Windows-deel en het echte logboek. Het programma bedient dan nooit AniTa.
 */
import type { Boeking, Opdracht, OpdrachtRegel } from '../controle';
import { bewaarLog, logVan } from '../opslag';
import { regelStand } from './logboek';
import { Pharmacom } from './machine';
import { NEP_PROFIEL } from './nepprofiel';
import { voerUit } from './runner';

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
      regel('T0002', 'FICTIVA CAPSULE 20MG', [3, 5], [2, 5], [{ soort: 'VV', aantal: { verp: 1, los: 0 } }]),
      regel(
        'T0003',
        'VEELOL DRANK 8/0 B8 O0 1Il',
        [6, 0],
        [3, 0],
        [
          { soort: 'HI', stand: { verp: 5, los: 0 } },
          { soort: 'VV', aantal: { verp: 2, los: 0 } },
        ],
      ),
    ],
  };
  let scherm: string[] = [];
  const machine = new Pharmacom(NEP_PROFIEL);
  const lees = machine.scherm.bind(machine);
  machine.scherm = async () => (scherm = await lees());
  const ronde = async (modus: 'proef' | 'echt') =>
    voerUit({
      opdracht,
      modus,
      log: await logVan(opdracht.nummer),
      profiel: NEP_PROFIEL,
      machine,
      schrijf: bewaarLog,
      verzoek: () => undefined,
    });
  try {
    const proef = await ronde('proef');
    const echt = proef.einde === 'klaar' ? await ronde('echt') : undefined;
    const log = await logVan(opdracht.nummer);
    return {
      proef,
      echt,
      regels: opdracht.regels.map((r) => regelStand(log, r.regelnummer).staat),
      ...(echt?.einde === 'klaar' ? {} : { scherm: scherm.map((x) => x.trimEnd()).filter(Boolean) }),
    };
  } catch (e) {
    return { fout: String(e) };
  }
}
