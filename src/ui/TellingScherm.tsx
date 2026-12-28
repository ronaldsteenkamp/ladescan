import { useState } from 'preact/hooks';
import { ChevronDown, Pencil, Plus, ScanLine } from 'lucide-preact';
import {
  dozenInTelling,
  hernoemTelling,
  hernoemVak,
  heropenTelling,
  nieuweTelling,
  rondTellingAf,
  tellingen,
  vakken,
  verwijderTelling,
  verwijderVak,
} from '../lib/counting';
import { backupNodig } from '../lib/backup';
import { wachtrijLengte } from '../lib/aiwachtrij';
import { alleProducten, type ProductInfo } from '../lib/products';
import { setInstellingen, useInstellingen } from '../lib/settings';
import type { Doos, Telling, Vak } from '../lib/types';
import { TweeTikKnop, useQuery, useVerval, vandaagNaam } from './common';
import { I, Kop, Leeg, Melding, Sectie, Segment, StatusLabel } from './ds';
import { AfmakenKaart } from './NogAfmaken';
import { OpenOpnames } from './kast/OpenOpnames';
import { DoosRegel, ProductFormulier } from './product';
import { startVakScan } from './kast/useKast';
import { VakKiezer } from './VakKiezer';
import { meldFout } from '../lib/fouten';
import { ExportSheet, Overzicht, type Filter } from './Overzicht';

/** Tab "Telling" (route overzicht): de actieve telling per product of per vak, en alle tellingen. */
export function TellingScherm() {
  const inst = useInstellingen();
  const lijst = useQuery(tellingen, [], [] as Telling[]);
  const tid = inst.actieveTellingId;
  const telling = lijst.find((t) => t.id === tid);
  const vk = useQuery(() => (tid ? vakken(tid) : Promise.resolve([])), [tid], [] as Vak[]);
  const dozen = useQuery(() => (tid ? dozenInTelling(tid) : Promise.resolve([])), [tid], [] as Doos[]);
  const producten = useQuery(alleProducten, [], new Map<string, ProductInfo>());
  const [open, setOpen] = useState<string>();
  const [edit, setEdit] = useState<ProductInfo>();
  const [exporteren, setExporteren] = useState(false);
  const verval = useVerval();
  const [weergave, setWeergave] = useState<'overzicht' | 'vakken'>('overzicht');
  const backup = useQuery(backupNodig, [], { nodig: false });
  const wachtrij = useQuery(wachtrijLengte, [], 0);
  const afgerond = !!telling?.afgerond;
  const [filter, setFilter] = useState<Filter>('te_doen');
  const [vakKiezen, setVakKiezen] = useState(false);
  const scan = (v?: Vak) => void startVakScan(v).catch((e) => meldFout('het starten van het scannen', e));
  const toonTht = () => {
    setWeergave('overzicht');
    setFilter('tht');
  };

  async function nieuw() {
    const t = await nieuweTelling(vandaagNaam());
    setInstellingen({ actieveTellingId: t.id, actiefVakId: undefined, actieveLadeId: undefined });
  }

  function hernoem(huidig: string, opslaan: (n: string) => void) {
    const n = prompt('Nieuwe naam', huidig);
    if (n?.trim()) opslaan(n.trim());
  }

  const productVan = (d: Doos): ProductInfo | undefined =>
    d.gtin ? (producten.get(d.gtin) ?? { gtin: d.gtin, naam: `Onbekend (GTIN ${d.gtin})`, onbekend: true, handmatig: false }) : undefined;

  const metOnbekend = new Map(producten);
  for (const d of dozen) if (d.gtin && !metOnbekend.has(d.gtin)) metOnbekend.set(d.gtin, productVan(d)!);

  const waarschuwing = (ds: Doos[]) => ds.filter((d) => ['verlopen', 'binnenkort'].includes(verval(d.expiry))).length;
  const actiefVak = vk.find((v) => v.id === inst.actiefVakId);
  /** de ene primaire actie onderin: scannen (leeg of per vak) of exporteren (per product) */
  const balk = !telling
    ? undefined
    : !afgerond && (dozen.length === 0 || weergave === 'vakken')
      ? 'scan'
      : dozen.length > 0 && weergave === 'overzicht'
        ? 'export'
        : undefined;
  const tijdTekst = (t: number) => {
    const d = new Date(t);
    const vandaag = d.toDateString() === new Date().toDateString();
    return vandaag
      ? d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
  };
  const nVerlopen = dozen.filter((d) => verval(d.expiry) === 'verlopen').length;
  const nBinnenkort = dozen.filter((d) => verval(d.expiry) === 'binnenkort').length;
  const meta = (
    <span class="getallen">
      {vk.length} {vk.length === 1 ? 'vak' : 'vakken'} · {dozen.length} doosjes
      {(nVerlopen > 0 || nBinnenkort > 0) && <> · </>}
      {nVerlopen > 0 && (
        <button type="button" class="kop-link tekst-verlopen" onClick={toonTht}>
          {nVerlopen} vervallen
        </button>
      )}
      {nVerlopen > 0 && nBinnenkort > 0 && <> · </>}
      {nBinnenkort > 0 && (
        <button type="button" class="kop-link tekst-binnenkort" onClick={toonTht}>
          {nBinnenkort} vervalt binnen termijn
        </button>
      )}
    </span>
  );

  return (
    <div class={`page ${balk ? 'met-actiebalk' : ''}`}>
      <Kop
        titel={telling?.naam ?? 'Telling'}
        meta={telling ? meta : undefined}
        actie={
          telling && (
            <button
              class="knop-icoon"
              onClick={() => hernoem(telling.naam, (n) => hernoemTelling(telling.id, n))}
              aria-label="Naam van de telling wijzigen"
            >
              <I als={Pencil} maat={18} />
            </button>
          )
        }
      />

      {!telling && (
        <Leeg
          actie={
            <button class="knop" onClick={nieuw}>
              Telling beginnen
            </button>
          }
        >
          Er is geen actieve telling.
        </Leeg>
      )}

      {telling && <AfmakenKaart dozen={dozen} />}
      {telling && !afgerond && <OpenOpnames />}
      {telling && (
        <div class="telling-status">
          {afgerond ? (
            <>
              <span class="hint">
                Afgerond op {new Date(telling.afgerond!).toLocaleString('nl-NL', { dateStyle: 'short', timeStyle: 'short' })} · alleen-lezen
              </span>
              <TweeTikKnop
                class="knop-tekst"
                label="Heropenen"
                bevestig="Telling heropenen"
                onBevestig={() => heropenTelling(telling.id)}
              />
            </>
          ) : (
            dozen.length > 0 && (
              <TweeTikKnop
                class="knop-tekst"
                label="Telling afronden"
                bevestig={wachtrij > 0 ? `Afronden (${wachtrij} foto’s wachten nog op analyse)` : 'Afronden: alleen-lezen'}
                onBevestig={() => {
                  // niet meer "Verder met lade …" aanbieden in een afgeronde telling
                  setInstellingen({ actieveLadeId: undefined });
                  return rondTellingAf(telling.id);
                }}
              />
            )
          )}
        </div>
      )}
      {backup.nodig && (
        <Melding soort="binnenkort" role="status">
          “{backup.telling}” is afgerond maar zit nog niet in een back-up. <a href="#/gegevens">Back-up maken</a>
        </Melding>
      )}

      {telling && dozen.length === 0 && !afgerond && <Leeg>Nog niets gescand in deze telling.</Leeg>}

      {telling && dozen.length > 0 && (
        <Segment
          label="Weergave"
          class="segment-breed"
          waarde={weergave}
          onKies={setWeergave}
          opties={[
            ['overzicht', 'Per product'],
            ['vakken', 'Per vak'],
          ]}
        />
      )}

      {telling && dozen.length > 0 && weergave === 'overzicht' && (
        <Overzicht
          telling={telling}
          dozen={dozen}
          vakken={vk}
          producten={metOnbekend}
          onProduct={setEdit}
          filter={filter}
          onFilter={setFilter}
        />
      )}

      {telling &&
        dozen.length > 0 &&
        weergave === 'vakken' &&
        (vk.length === 0 ? (
          <Leeg
            actie={
              <button class="knop-tweede" onClick={() => scan()}>
                Naar scannen
              </button>
            }
          >
            Nog geen vakken in deze telling.
          </Leeg>
        ) : (
          <ul class="vak-lijst">
            {vk.map((v) => {
              const inVak = dozen.filter((d) => d.vakId === v.id);
              const w = waarschuwing(inVak);
              const wVerlopen = inVak.some((d) => verval(d.expiry) === 'verlopen');
              const aangebr = inVak.filter((d) => d.status === 'aangebroken').length;
              const laatsteScan = inVak.reduce((m, d) => Math.max(m, d.gescand), 0);
              const isOpen = open === v.id;
              return (
                <li key={v.id} class={`vak ${v.id === inst.actiefVakId ? 'actief' : ''} ${isOpen ? 'open' : ''}`}>
                  <button type="button" class="vak-rij" onClick={() => setOpen(isOpen ? undefined : v.id)} aria-expanded={isOpen}>
                    <span class="vak-tekst">
                      <span class="vak-naam">
                        {v.naam}
                        {v.id === inst.actiefVakId && <span class="vak-actief">actief</span>}
                      </span>
                      <span class="vak-sub">
                        {inVak.length - aangebr} vol
                        {aangebr > 0 && ` · ${aangebr} aangebr.`}
                        {laatsteScan > 0 && ` · ${tijdTekst(laatsteScan)}`}
                      </span>
                    </span>
                    {w > 0 && (
                      <StatusLabel s={wVerlopen ? 'verlopen' : 'binnenkort'}>
                        <span class="mono">{w}</span> vervalt
                      </StatusLabel>
                    )}
                    <span class="aantal-n">{inVak.length}</span>
                    <I als={ChevronDown} maat={16} class={`prod-pijl ${isOpen ? 'draai' : ''}`} />
                  </button>
                  {isOpen && (
                    <div class="vak-inhoud">
                      {!afgerond && (
                        <div class="knoppen knoppen-tekst">
                          <button class="knop-tekst" onClick={() => scan(v)}>
                            Verder scannen
                          </button>
                          <button class="knop-tekst" onClick={() => hernoem(v.naam, (n) => hernoemVak(v.id, n))}>
                            Naam wijzigen
                          </button>
                          <TweeTikKnop
                            class="knop-tekst gevaar"
                            label="Vak verwijderen"
                            bevestig={`${inVak.length} doosjes wissen`}
                            onBevestig={() => verwijderVak(v.id)}
                          />
                        </div>
                      )}
                      <ul class="doos-lijst">
                        {inVak.map((d) => (
                          <DoosRegel key={d.id} doos={d} product={productVan(d)} onProduct={() => setEdit(productVan(d))} />
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ))}

      {telling && !afgerond && weergave === 'vakken' && dozen.length > 0 && (
        <button type="button" class="rij rij-tik rij-actie los" onClick={() => setVakKiezen(true)}>
          <I als={ScanLine} maat={18} /> Ander of nieuw vak scannen
        </button>
      )}

      {lijst.length > 0 && (
        <Sectie titel="Tellingen" class="tellingen">
          {lijst.map((t) => (
            <div key={t.id} class={`rij telling-rij ${t.id === tid ? 'actief' : ''}`}>
              <button
                type="button"
                class="rij-tekst telling-kies"
                onClick={() => {
                  if (t.id !== tid) setInstellingen({ actieveTellingId: t.id, actiefVakId: undefined, actieveLadeId: undefined });
                }}
                aria-current={t.id === tid ? 'true' : undefined}
              >
                <span class="rij-label">{t.naam}</span>
                <span class="rij-sub mono">
                  {new Date(t.gemaakt).toLocaleDateString('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                  {t.id === tid ? ' · actief' : ''}
                </span>
              </button>
              <TweeTikKnop
                class="knop-tekst gevaar"
                label="Wissen"
                bevestig="Hele telling wissen"
                onBevestig={() => verwijderTelling(t.id)}
              />
            </div>
          ))}
          <button type="button" class="rij rij-tik rij-actie" onClick={nieuw}>
            <I als={Plus} maat={18} /> Nieuwe telling
          </button>
        </Sectie>
      )}

      {balk && (
        <div class="actiebalk">
          {balk === 'scan' ? (
            <button class="knop" onClick={() => scan(actiefVak)}>
              {dozen.length === 0 ? 'Lade scannen' : `Verder scannen in ${actiefVak?.naam ?? 'een nieuw vak'}`}
            </button>
          ) : (
            <button class="knop" onClick={() => setExporteren(true)}>
              Exporteren
            </button>
          )}
        </div>
      )}
      {exporteren && telling && (
        <ExportSheet telling={telling} dozen={dozen} vakken={vk} producten={metOnbekend} onSluit={() => setExporteren(false)} />
      )}
      {vakKiezen && telling && <VakKiezer tellingId={telling.id} onSluit={() => setVakKiezen(false)} onGekozen={scan} />}
      {edit && <ProductFormulier product={edit} onKlaar={() => setEdit(undefined)} />}
    </div>
  );
}
