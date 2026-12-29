/** Volledige telling, stap 3: per vak de aangebroken doosjes oppakken en de tabletten tellen. */
import type { CSSProperties } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Check, ChevronRight } from 'lucide-preact';
import { KOLOMNAAM, maandJaar, nogTellen, scanBijTellen, telGroepen } from '../../lib/livekolom';
import { artikelNaam } from '../../lib/kast';
import { doosInvoer, leesInvoer } from '../../lib/invoer';
import type { Lade } from '../../lib/types';
import { signaal } from '../../scan/feedback';
import { Scanner } from '../../scan/scanner';
import { I } from '../ds';
import { TelSheet, type CodeUitslag } from '../TelScherm';
import { KopKaart, Pil } from './onderdelen';
import { leesCodes } from './useFilm';
import type { KastGegevens } from './useKast';

/** zo vaak achter elkaar dezelfde code, voordat de app er iets mee doet */
const ZEKER = 3;

export function StripsKolom(props: { lade: Lade; kolom: 0 | 1; gegevens: KastGegevens }) {
  const { lade, kolom, gegevens } = props;
  const [open, zetOpen] = useState<string>();
  /** doosje waar de app na het lezen van de code zelf naartoe is gesprongen */
  const [gelezen, setGelezen] = useState<{ id: string; uitslag: CodeUitslag }>();
  const setOpen = (id?: string, uitslag?: CodeUitslag) => {
    setGelezen(id && uitslag ? { id, uitslag } : undefined);
    zetOpen(id);
  };
  const groepen = telGroepen(gegevens.dozenPerLade.get(lade.id) ?? [], kolom, gegevens.productVan);
  const dozen = groepen.flatMap((g) => g.dozen);
  const over = dozen.filter(nogTellen);
  const doos = dozen.find((d) => d.id === open);
  const naamVan = (id: string) => {
    const g = groepen.find((x) => x.dozen.some((d) => d.id === id))!;
    return artikelNaam(g, gegevens.productVan).naam;
  };
  const terug = () => (location.hash = `#/kast/lade/${encodeURIComponent(lade.nummer)}`);
  useEffect(() => window.scrollTo(0, 0), []);

  // één scanner voor alle doosjes: het laden duurt op een telefoon even
  const scanner = useRef<Promise<Scanner> | undefined>(undefined);
  useEffect(() => () => void scanner.current?.then((s) => s.stop()), []);

  /** laatste code die als enige in beeld was, en hoe vaak achter elkaar: van twee doosjes leest de scanner er soms maar één */
  const zelfde = useRef({ raw: '', keer: 0 });

  async function leesCode(id: string, video: HTMLVideoElement, bezet: () => boolean): Promise<CodeUitslag | undefined> {
    const codes = leesCodes(await (await (scanner.current ??= Scanner.maak('auto'))).lees(video));
    // meer doosjes in beeld: dan is niet duidelijk welk doosje is opgepakt
    const raw = codes.length === 1 ? codes[0].data.raw : '';
    zelfde.current = { raw, keer: raw && raw === zelfde.current.raw ? zelfde.current.keer + 1 : 1 };
    if (codes.length > 1) return { klaar: false, tekst: 'Houd één doosje tegelijk voor de camera.' };
    if (!codes.length || zelfde.current.keer < ZEKER) return undefined;
    const u = await scanBijTellen(
      codes[0].data,
      id,
      dozen.map((d) => d.id),
    );
    const datum = codes[0].data.expiry ? ` Vervalt ${maandJaar(codes[0].data.expiry)}.` : '';
    if (u.soort === 'zelfde' || (u.soort === 'gekoppeld' && u.doosId === id)) {
      signaal('nieuw');
      return { klaar: true, tekst: `${u.soort === 'zelfde' ? 'Juiste doosje.' : 'Code gelezen.'}${datum}` };
    }
    if (u.soort === 'elders') return { klaar: false, tekst: 'Dit doosje is al geteld, maar niet als aangebroken in deze kolom.' };
    if (u.soort === 'vreemd') return { klaar: false, tekst: 'Dit doosje is niet meegefilmd in deze kolom.' };
    const ander = dozen.find((d) => d.id === u.doosId);
    if (ander && !nogTellen(ander)) return { klaar: false, tekst: 'Van dit doosje zijn de tabletten al geteld. Pak een ander doosje.' };
    if (bezet()) return { klaar: false, tekst: 'Dit is een ander doosje. Sla eerst het aantal op.' };
    // de camera start opnieuw: niet nog eens om dezelfde code vragen
    signaal('nieuw');
    setOpen(u.doosId, { klaar: true, tekst: `${u.soort === 'gekoppeld' ? 'Code gelezen.' : 'Juiste doosje.'}${datum}` });
    return undefined;
  }

  return (
    <div class="benu-scherm film-nakijken">
      <KopKaart
        titel="Strips tellen"
        sub={`Lade ${lade.nummer} ${KOLOMNAAM[kolom]} · ${dozen.length - over.length} van ${dozen.length} geteld`}
      />
      {dozen.length === 0 && <p class="benu-hint">Geen aangebroken doosjes in deze kolom.</p>}
      {groepen.map((g, i) => {
        const { naam, merk } = artikelNaam(g, gegevens.productVan);
        const nog = g.dozen.filter(nogTellen).length;
        return (
          <section key={g.sleutel} class="benu-kaart na-vak" style={{ '--i': i } as CSSProperties} aria-label={naam}>
            <div class="na-vak-kop">
              <h2>{naam}</h2>
              {merk && <p>{merk}</p>}
            </div>
            <p class="strips-pak" role="status">
              {nog === 0 ? 'Alles geteld.' : nog === 1 ? 'Pak het aangebroken doosje op.' : `Pak de ${nog} aangebroken doosjes op.`}
            </p>
            <ul class="strips-dozen">
              {g.dozen.map((d, n) => {
                const kenmerk =
                  [d.lot && `lot ${d.lot}`, d.expiry && maandJaar(d.expiry)].filter(Boolean).join(' · ') || 'code niet gelezen';
                const invoer = nogTellen(d) ? leesInvoer<number>(doosInvoer(d.id)) : undefined;
                const stand =
                  invoer !== undefined
                    ? `${invoer}, nog opslaan`
                    : d.telStatus === 'niet_te_tellen'
                      ? 'n.v.t.'
                      : nogTellen(d)
                        ? 'Tellen'
                        : `${d.aantal}`;
                return (
                  <li key={d.id}>
                    <button type="button" class={nogTellen(d) ? '' : 'strips-geteld'} onClick={() => setOpen(d.id)}>
                      <span>
                        <strong>Doosje {n + 1}</strong>
                        <span class="strips-kenmerk">{kenmerk}</span>
                      </span>
                      <span class="strips-stand">
                        {stand}
                        <I als={nogTellen(d) ? ChevronRight : Check} maat={18} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <div class="benu-actie benu-stapel-knoppen na-acties">
        {over.length > 0 ? (
          <>
            <Pil breed onClick={() => setOpen(over[0].id)}>
              {over.length < dozen.length ? 'Volgend doosje' : 'Tellen starten'}
            </Pil>
            <Pil breed soort="zacht" onClick={terug}>
              Later tellen
            </Pil>
          </>
        ) : (
          <Pil breed icoon={Check} onClick={terug}>
            Klaar
          </Pil>
        )}
      </div>
      {doos && (
        <TelSheet
          key={doos.id}
          doos={doos}
          naam={naamVan(doos.id)}
          vak={`Lade ${lade.nummer} ${KOLOMNAAM[kolom]}`}
          verpakking={doos.gtin ? gegevens.producten.get(doos.gtin)?.verpakking : undefined}
          volgende={over.find((d) => d.id !== doos.id)}
          codeVooraf={gelezen?.id === doos.id ? gelezen.uitslag : undefined}
          leesCode={(video, bezet) => leesCode(doos.id, video, bezet)}
          onVolgende={(id) => setOpen(id)}
          onSluit={() => setOpen(undefined)}
        />
      )}
    </div>
  );
}
