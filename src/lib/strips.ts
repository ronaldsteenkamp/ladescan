/**
 * Strips tellen: zuivere regels voor het AI-antwoord op een foto van blisterstrips.
 */
import type { StripsAntwoord } from './aiSchema';
import type { Doos, TelStatus } from './types';

export interface StripsUitslag {
  aantal: number;
  zekerheid: number;
  telStatus: Extract<TelStatus, 'geteld' | 'twijfel'>;
  waarschuwingen: string[];
}

/** Rekent zelf na wat de AI telde en bepaalt of het aantal betrouwbaar is. */
export function beoordeelStrips(a: StripsAntwoord, drempel: number, verpakking?: number): StripsUitslag {
  const w: string[] = [];
  const somStrips = a.strips.reduce((s, x) => s + x.gevuld, 0);
  const aantal = somStrips + a.los;
  if (aantal !== a.totaal_gevuld)
    w.push(`De analyse gaf ${a.totaal_gevuld} als totaal, maar de strips tellen op tot ${aantal}; ${aantal} aangehouden.`);
  if (a.strips.length === 0 && a.los === 0) w.push('Geen strips of tabletten gezien.');
  const groottes = new Set(a.strips.map((s) => s.totaal_kuipjes));
  if (groottes.size > 1)
    w.push(`Strips van verschillende grootte (${[...groottes].join(', ')} kuipjes); controleer of er geen strip half in beeld ligt.`);
  if (verpakking) {
    if (aantal > verpakking) w.push(`Meer dan een volle verpakking (${verpakking}).`);
    else if (aantal === verpakking) w.push('Precies een volle verpakking: is het doosje wel aangebroken?');
    const kuipjes = a.strips.reduce((s, x) => s + x.totaal_kuipjes, 0);
    if (kuipjes > 0 && kuipjes < verpakking && a.strips.every((s) => s.totaal_kuipjes === a.strips[0].totaal_kuipjes)) {
      const perStrip = a.strips[0].totaal_kuipjes;
      if (verpakking % perStrip === 0 && verpakking / perStrip > a.strips.length) {
        w.push(`${a.strips.length} van ${verpakking / perStrip} strips in beeld; lege strips weggegooid? Dan klopt het.`);
      }
    }
  }
  const twijfel = a.zekerheid < drempel || aantal !== a.totaal_gevuld || (!!verpakking && aantal > verpakking);
  return { aantal, zekerheid: a.zekerheid, telStatus: twijfel ? 'twijfel' : 'geteld', waarschuwingen: w };
}

/** Patch voor een doosje na een AI-telling. Een met de hand ingevuld aantal blijft staan. */
export function telPatch(d: Doos, u: StripsUitslag): Partial<Doos> | undefined {
  if (d.aantalHandmatig) return undefined;
  return {
    aantal: u.aantal,
    aantalZekerheid: u.zekerheid,
    telStatus: u.telStatus,
    telOpmerking: u.waarschuwingen.join(' ') || undefined,
    aantalAi: undefined,
  };
}

/** Patch als de gebruiker het aantal invult of bevestigt. Bewaart het AI-aantal als dat afwijkt. */
export function handmatigPatch(d: Doos, aantal: number): Partial<Doos> {
  const aiWas = d.aantalHandmatig ? d.aantalAi : d.aantal;
  return {
    aantal,
    aantalHandmatig: true,
    telStatus: 'geteld',
    aantalAi: aiWas !== undefined && aiWas !== aantal ? aiWas : undefined,
    telOpmerking: undefined,
  };
}

/** Doosjes die nog geteld moeten worden of waar een mens naar moet kijken, op volgorde. */
export function telLijst(dozen: Doos[]): { teTellen: Doos[]; twijfel: Doos[]; geteld: Doos[]; onbeoordeeld: Doos[] } {
  const op = (a: Doos, b: Doos) => a.gescand - b.gescand;
  return {
    teTellen: dozen.filter((d) => d.telStatus === 'wachtrij').sort(op),
    twijfel: dozen.filter((d) => d.telStatus === 'twijfel').sort(op),
    geteld: dozen.filter((d) => d.telStatus === 'geteld' || d.telStatus === 'niet_te_tellen').sort(op),
    onbeoordeeld: dozen.filter((d) => (d.status === 'onbekend' || d.status === 'nieuw') && d.telStatus === 'niet_nodig').sort(op),
  };
}
