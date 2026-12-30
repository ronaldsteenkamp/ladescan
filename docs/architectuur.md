# Architectuur

Ladescan is een statische Progressive Web App (Vite + TypeScript + Preact). Alle gegevens staan in IndexedDB op het toestel. Alleen voor beeldherkenning praat de app met een eigen Cloudflare Worker, die doorstuurt naar de Claude API.

## Mappen en modules

```
src/
  main.tsx            opstart: foutafhandeling, service worker/updates, render
  app.tsx             hash-router (#/kast, #/overzicht, …; oude adressen worden omgeleid), tabbalk, foutgrens per scherm
  ui/                 schermen en onderdelen (Preact); ds.tsx = design-system-onderdelen
    kast/                 ladekast, lade, kolom filmen (FilmKolom, useFilm, filmOverlay), strips tellen, vakindeling
    TellingScherm.tsx     Telling: overzicht per product of per vak, met de kaart Nog afmaken
    NogAfmaken.tsx        Nog afmaken (#/afmaken, met ?lade=A-02 alleen die lade)
    scan/CameraStatus.tsx camerameldingen
  scan/               camera en barcodes
    camera.ts           camera starten/stoppen, foutteksten, scherm-aan (Wake Lock)
    scanner.ts          barcodelezer: BarcodeDetector of zxing-wasm in een Web Worker (+ herstart/time-out)
    zxing.worker.ts     de zxing-Worker
    useCamera.ts        hook: camera + scanner + leeslus + zichtbaarheid
    scherpeFoto.ts      losse foto in hoge resolutie
    feedback.ts         geluid en trillen
  herkenning/         herkenning op het toestel voor het filmen van een kolom; elke module is los te vervangen
    beweging.ts         verschuiving van het camerabeeld schatten
    volger.ts           doosjes volgen over beelden heen (sleutel: GTIN + serienummer, anders de plek)
    doosjes.ts          doosjes zonder code zoeken (randen, zonder model)
    elastiek.ts         elastiekje herkennen (gekleurde band, zonder model)
  import/             productimport buiten de hoofdthread
    import.worker.ts    Web Worker: CSV lezen en vergelijken
    verwerking.ts       de eigenlijke verwerking (ook zonder Worker te gebruiken)
    client.ts           ImportSessie: praat met de Worker, terugval op de hoofdthread
  lib/                zuivere logica en opslag (≥ 80 % testdekking)
    gs1.ts              GS1 DataMatrix ontleden (GTIN, serienummer, lot, vervaldatum)
    csv.ts              flexibele CSV-lezer (kolommen herkennen, tekenset, scheidingsteken)
    productimport.ts    import vergelijken met de vorige, rapport, conflicten
    products.ts         productlijst lezen/schrijven in batches
    counting.ts         tellingen, vakken, doosjes; wijzigDoos (atomair)
    nogafmaken.ts       zuiver: wat er per doosje nog open staat (badge, kaart en scherm)
    koppelfoto.ts       foto voor Koppelen met foto's: codes lezen, opdruk door de AI, GTIN koppelen
    onverwerkt.ts       vakfoto's uit een oudere versie die nooit zijn verwerkt: melden en na bevestiging opruimen
    livekolom.ts        gefilmde kolom: verdelen over de vakken en opslaan in één transactie
    stripsfoto.ts / strips.ts    strips tellen
    ai.ts / aiSchema.ts verbinding met de Worker; JSON-schema's (gedeeld met de Worker)
    overzicht.ts        overzicht per ZI-nummer, Pharmacom-invoer, CSV-export
    assortiment.ts      Pharmacom-rapport "Apotheek assortiment"/"Overzicht taxebestand", Brocacef-Excel en lijst met GTIN lezen en zoeken
    teamassortiment.ts  gedeeld assortiment via de Worker: ophalen en delen met het wachtwoord van de beheerder
    inventarisatie.ts   Pharmacom-rapport "Inventarisatie-overzicht" (voorraad per lokatie) lezen en bewaren
    gtinkoppeling.ts    onbekende GTIN koppelen aan een artikel uit het assortiment, aan de hand van de opdruk (AI)
    rekenregel.ts       zuiver, zonder afhankelijkheden: verschil met "op recept", in bestelling en doelstand (gedeeld met de pc)
    openpunten.ts       wat er aan een productregel nog moet gebeuren
    voorraadvergelijking.ts   telling ↔ Pharmacom-voorraad: koppelen (intern nr → ZI, RVG, naam), verschil en redenen voor "Handmatig bekijken"
    wensen.ts           gewenste voorraad per artikel: controleren, samenvoegen (nieuwste wint, ingetrokken komt niet terug) en bewaren
    wensartikel.ts      zuiver: welke artikelen in een vak een wens kunnen krijgen, en hoe ze nu in Pharmacom staan
    backup.ts           back-up maken, controleren (zod) en terugzetten
    opslag.ts           vaste opslag, gebruik, opruimen
    db.ts / migraties.ts   IndexedDB openen en migreren
    fouten.ts           centrale foutafhandeling en logboek (ringbuffer 500 regels)
    update.ts / versie.ts  updatemelding en versienummer
src/koppel/           telefoon en pc koppelen: bericht (schema), kluis (versleutelen), punt (doorgeefpunt), telefoon
src/pc/               scherm van Ladescan voor pc
    wens.ts             zuiver: status van een wens, koppeling aan het Pharmacom-artikel en bewaking met een nieuw overzicht
    Wensen.tsx          onderdeel Gewenste voorraad
    WensRonde.tsx       knoppen om te laten instellen of controleren, en de uitslag
    uitlopend.ts        zuiver: lijst met uitlopende artikelen lezen, koppelen en de status bepalen
    UitlopendScherm.tsx onderdeel Uitlopend
    controle.ts         zuiver: tabbladen, goedkeuring en vingerafdruk, opiaten, opdracht maken
    opslag.ts           database ladescan-pc: tellingen met goedkeuringen, opdrachten, opiatenlijst, logboek, wensen, uitlopende artikelen, opruimen, wissen
    runner/             de autorunner
      runner.ts         zuiver: één opdracht uitvoeren, stopt bij elk onverwacht scherm
      parameters.ts     zuiver: de aparte ronde voor Gewenste voorraad (rubriek 12, 13 en 14)
      uitlopend.ts      zuiver: de aparte ronde voor uitlopende artikelen (rubriek 10)
      stamronde.ts      zuiver: wat die twee rondes in Stamgegevens delen
      stamscherm.ts     zuiver: het scherm Stamgegevens (ASSORTIMENT) lezen
      logboek.ts        zuiver: wat er met een regel mag volgt uit het logboek; 'opslaan' zonder 'verwerkt' = onzeker
      schermen.ts       zuiver: 24 regels tekst naar een bekend scherm
      schermlezer.ts    zuiver: grijs beeld naar tekst; twijfel wordt onleesbaar
      pharmacom.json    toetsen, wachttijden en stappen van een boeking (vervangbaar in %LOCALAPPDATA%\Ladescan)
      machine.ts        praat met pc/Runner.ahk (venster vinden, beeld, toetsen, stoppen bij aanraken)
      nep*.ts           nagemaakt Pharmacom voor de tests; pc/proef heeft hetzelfde als Windows-venster
    internet.ts / host.ts   stand Geen internet; berichten aan het Windows-programma
pc/                   Windows-programma (AutoHotkey + WebView2) om dat scherm heen
worker/src/           Cloudflare Worker (doorgeefserver naar Claude)
e2e/                  Playwright-tests (nagebootste camera en Worker, axe)
scripts/              hulpscripts (testbeelden, geheimencontrole)
```

Regels:

- `lib/` kent geen UI. Alles wat zuiver kan, is zuiver en heeft unittests.
- Elke schrijfactie die meerdere stores raakt, gebeurt in **één IndexedDB-transactie**. Dat voorkomt dubbele tellingen en verloren wijzigingen als twee schermen of antwoorden tegelijk schrijven.
- Fouten gaan via `meldFout()`. De gebruiker ziet een korte melding, het logboek krijgt de details (zonder foto's of tokens).

## IndexedDB

Database `ladescan`, versie = aantal migratiestappen (`DB_VERSIE` in `migraties.ts`).

| Store | Sleutel | Indexen | Inhoud |
| --- | --- | --- | --- |
| `producten` | `gtin` | `zi`, `rvg` | productlijst uit de import |
| `productEdits` | `gtin` | | handmatige aanvullingen (winnen van de import; conflicten worden getoond) |
| `tellingen` | `id` | | een telling (naam, datum, afgerond, historie) |
| `vakken` | `id` | `telling` | vakken per telling |
| `dozen` | `id` | `telling`, `vak`, `sleutel` (`[tellingId, sleutel]`) | één record per doosje; sleutel = GTIN + serienummer |
| `fotos` | `id` | `vak`, `telling` (v2) | stripfoto's (Blob), en vakfoto's uit oudere versies |
| `voorraad` | `[importId, zi]` | `import` | ongebruikt (vroege opzet; vervangen door `inventarisatie`) |
| `training` | `id` | `taak` | correcties als trainingsvoorbeeld (alleen als ingeschakeld) |
| `aiWachtrij` | `id` | | niet meer gevuld: vakfoto's uit een oudere versie die nog naar de AI moesten (zie `onverwerkt.ts`) |
| `ladeFotos` (v5) | `vakId` | | niet meer gevuld: vakfoto's uit een oudere versie die op *Lade klaar* wachtten |
| `meta` (v2) | `sleutel` | | o.a. laatste importrapport, datum laatste back-up, laatste assortiment |
| `assortiment` (v3) | `zi` | `hpk` | artikelen uit een Pharmacom-rapport (zonder GTIN), om onbekende doosjes op naam aan een ZI-nummer te koppelen; niet in de back-up |
| `inventarisatie` (v4) | `[lokatie, intnr]` | `intnr` | voorraadstand uit het Pharmacom-inventarisatie-overzicht, om de telling mee te vergelijken; niet in de back-up |
| `wensen` (v7) | `id` | | gewenste voorraad per artikel, ook ingetrokken wensen; zonder artikelnaam |

De pc heeft daarnaast `ladescan-pc` (versie 3), met onder andere een eigen store `wensen`. Die valt niet onder de bewaartermijn, wel onder *Alles wissen*.

### Gewenste voorraad

- Een wens geldt per artikel (intern nummer, anders ZI, anders GTIN) en staat los van een telling. Hij heet nergens "doelstand": dat is de stand na een voorraadcorrectie.
- Aantallen zijn hele verpakkingen. Pharmacom bestelt als de voorraad **onder** het minimum komt, voor alle lokaties samen. Bestelwijze A vult aan tot de bestelhoeveelheid; H bestelt steeds die hoeveelheid. Bij wisselen wordt de hoeveelheid leeg.
- De telefoon stuurt altijd alle wensen mee, ook de ingetrokken, als optioneel veld `wensen` naast de stand of het `hallo`-bericht. Een oudere pc-versie slaat dat veld over. De pc voegt ze samen met `voegWensenSamen`: een ouder bericht overschrijft nooit iets nieuwers. De pc stuurt niets terug.
- Op de telefoon kan een wens alleen bij een gekoppeld product. De huidige waarden uit Pharmacom staan er alleen als er precies één intern nummer bij het ZI-nummer hoort.
- Op de pc staat alles wat onthouden moet worden bij de wens zelf (`WensRecord`): goedkeuring, afwijzing, wat er is ingesteld (oud en nieuw) en hoe vaak het is overschreven. Opdrachten en logboek verdwijnen na de bewaartermijn, wensen niet. De status wordt steeds afgeleid (`wensRegels`), nooit bewaard.
- Een goedkeuring hoort bij een vingerafdruk van intern nummer, waarden en wijzigingstijd. Verandert er iets, dan geldt hij niet meer.
- Bewaking (`bewaak`) kijkt alleen naar een overzicht dat is gemaakt na het instellen en nieuwer is dan het vorige. Staat het artikel er niet in, of ontbreekt een waarde, dan volgt er geen conclusie. Regels en tijd van een overzicht worden daarom in één transactie bewaard.
- Andere merken staan er alleen als de PRK van beide bekend is. Die komt uit de productlijst van de telefoon, met een telling mee; het Pharmacom-assortiment heeft geen PRK.
- Pharmacom overschrijft de waarden af en toe. *Gefixeerd* houdt dat niet tegen (bevestigd op 28-12-2026) en daar blijft Ladescan dus af.

De ronde in Pharmacom (`runner/parameters.ts`) staat los van de voorraadronde en heeft een eigen opdrachtsoort `parameters`; een opdracht zonder soort is een voorraadopdracht. De twee komen nooit in één opdracht en er loopt er hooguit één.

- Volgorde per artikel: openen en naam en verpakking controleren. Is er volgens het overzicht iets te wijzigen, dan meteen F10 en W: de waarden van nu staan daar ook, en staat het al goed, dan Esc. Anders eerst F10 en Enter om te **lezen**, en alleen bij een verschil F10 en W. Daarna alleen de afwijkende rubrieken invullen, het hele scherm vergelijken, `opslaan` in het logboek, F8, en het artikel opnieuw openen en lezen. Pas dan is het *Ingesteld*. Het scherm na F8 en na Esc is hetzelfde, dus alleen opnieuw lezen bewijst iets.
- Op het artikelscherm betekent W iets anders (Website). Daarom twee sloten: `parameters.ts` wacht tot de vraag van F10 twee keer is gelezen, en `Runner.ahk` weigert `{W}` als F10 niet de vorige toets was. Een losse W mag nooit, en `{F10}` en `{W}` kunnen in `pharmacom.json` alleen onder `parameters` staan.
- `leesStam` leest elke rubriek op nummer, naam en vaste plek, en het aantal eenheden tussen haakjes moet passen bij aantal × verpakking. Anders is het scherm onbekend en stopt de ronde. Alle andere velden worden alleen vergeleken, nooit bewaard.
- Vlak voor F8 wordt in één transactie het logboek geschreven en de wens op `onzeker` gezet. Dat gaat er alleen af na teruglezen, met *Alleen controleren* of als iemand het zelf nakijkt. Een onzekere wens wordt nooit vanzelf opnieuw ingesteld.
- `parameters.bekend` in `pharmacom.json` staat aan sinds de gebruiker de stappen bevestigde (28-12-2026). Op `false` zijn ook lezen en controleren uit. `maxRegels` (niet ingevuld: geen maximum, sinds 29-12-2026) geldt voor instellen. Ontbreekt `parameters` in een eigen bestand, dan staat het uit.

### Snelheid van de autorunner

- `Kijker` in `pc/Runner.ahk` vergelijkt het venster met het vorige beeld en stuurt alleen de veranderde stroken van 16 beeldpunten (`BAND` in `schermlezer.ts`). `werkBij` in `machine.ts` zet ze in het vorige beeld en weigert alles wat niet compleet is. Na de ronde wist `Kijker.Weg` het beeld uit het geheugen.
- `scherm(ms)` wacht in het Windows-programma tot er iets verandert, in plaats van op vaste tijden te kijken.
- `wachtOp` eist een aantal gelijke lezingen achter elkaar: 1 voor een tussenstap die later nog wordt nagekeken, 2 voor een nieuw artikel en voor de vraag van F10, en 3 voor aantallen en vlak voor en na het opslaan.
- Na het opslaan van een boeking blijft hij nog 0,4 seconde kijken of er een bestelvraag komt (`BESTELVRAAG`).
- De proef in `pc.yml` meet elke ronde (`duur`, in ms). `groot` is een venster zo groot als in de apotheek, `traag` reageert pas na 250 ms en tekent dan in twee delen.

### Migraties

`src/lib/migraties.ts` bevat een lijst `MIGRATIES`. Stap 1 is het oorspronkelijke schema, stap 2 voegt `meta` en de index `fotos.telling` toe, stap 3 de store `assortiment`, stap 4 de store `inventarisatie`, stap 5 `ladeFotos`, stap 6 `kasten` en `laden`, stap 7 `wensen`. Bij het openen voert `migreer()` alle stappen uit van de oude versie tot de nieuwe.

- Verander nooit een bestaande stap: toestellen in het veld hebben die al uitgevoerd.
- Een nieuwe stap komt achteraan en krijgt een test in `migraties.test.ts`, ook vanaf een gevulde database van de vorige versie.
- Alleen additief: nieuwe stores, indexen of velden. Gegevens verwijderen of een index uniek maken doe je alleen na overleg.
- Staat de app in een tweede tabblad nog open met een oudere versie, dan krijgt die een `versionchange`. De app sluit de database dan en herlaadt.

## Van filmen tot export

```mermaid
flowchart TD
  cam[Camera] -->|video en scherpe foto's| scanner[scanner.ts<br/>zxing-wasm in Web Worker]
  scanner -->|GS1-tekst| gs1[gs1.ts<br/>GTIN, serie, lot, vervaldatum]
  gs1 --> volger[herkenning/volger.ts<br/>doosjes volgen tijdens het filmen]
  volger --> concept[(filmconcept<br/>opname, nog niet opgeslagen)]
  concept -->|Kolom opslaan| kolom[livekolom.bewaarKolom<br/>één transactie]
  kolom --> dozen[(dozen)]
  producten[(producten<br/>+ productEdits)] -.naam, ZI, verpakking.-> kolom

  dozen --> afmaken[Nog afmaken<br/>aangebroken, twijfel, zonder code]
  afmaken -->|stripfoto| worker[Cloudflare Worker]
  worker -->|foto| claude[Claude API]
  claude -->|JSON| worker
  worker -->|aantal tabletten| dozen
  afmaken -->|zelf ingevuld| dozen

  koppelfoto[koppelfoto.ts<br/>Koppelen met foto's] -->|foto met nummers| worker
  worker -->|opdruk van onbekende GTIN| koppel[gtinkoppeling.ts<br/>zoeken in assortiment]
  koppel -->|eenduidig: bron ai| producten
  koppel -->|twijfel| voorstellen[(meta: gtinVoorstellen)]

  dozen --> overzicht[overzicht.ts<br/>per ZI-nummer]
  overzicht --> pharmacom[Kopiëren naar Pharmacom]
  overzicht --> csv[CSV-export]
  dozen --> backup[backup.ts<br/>JSON zonder token en foto's]

  taxe[Taxe-CSV] --> imp[import.worker.ts] -->|batches van 2000| producten
```

1. **Filmen.** `useCamera` leest frames en stuurt ze naar `scanner.ts`. Gelezen codes gaan door `gs1.ts`; de volger houdt bij welk doosje welk is (GTIN + serienummer). De opname staat meteen op de telefoon (`filmconcept.ts`).
2. **Opslaan.** `bewaarKolom` verdeelt de doosjes over de vakken en schrijft alles in één transactie. Een doosje dat al in de telling zit, wordt bijgewerkt en telt niet dubbel.
3. **Afmaken.** Aangebroken doosjes krijgen een aantal via een stripfoto (`stripsfoto.ts`) of met de hand: meteen bij het filmen, of later bij Nog afmaken. `nogafmaken.ts` zet elk open doosje in precies één groep.
4. **Worker.** Controleert de herkomst, het token, de grootte, het type en de limiet, stuurt de foto naar Claude en controleert het antwoord tegen `aiSchema.ts`. Bij een ongeldig antwoord probeert hij het één keer opnieuw. De app gebruikt alleen nog de taken `strips` en `vak` (voor Koppelen met foto's); de andere taken blijven bestaan voor telefoons met een oudere versie.
5. **Overzicht.** `maakOverzicht` groepeert per ZI-nummer en rekent losse stuks om naar volle verpakkingen. Van daaruit kopieer je naar Pharmacom of exporteer je als CSV.

### Tellingen uit oudere versies

Tot en met december 2026 kon je ook tellen met een foto per vak. Die tellingen, vakken, doosjes en foto's blijven leesbaar; de stores `ladeFotos` en `aiWachtrij` blijven bestaan. Staan daar nog onverwerkte vakfoto's in, dan toont de ladekast één melding met de lades. Pas na bevestiging worden precies die foto's gewist.

## Service worker en updates

`vite-plugin-pwa` (Workbox) zet de hele app in de cache, zodat hij offline werkt. De service worker staat in **prompt**-modus. Een nieuwe versie wordt wel gedownload, maar pas actief na **Bijwerken**. Die melding verschijnt niet tijdens het filmen (`UpdateMelding`).

## Beveiliging

- **CSP** (meta-tag, alleen in de build): `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self'` plus de Worker. Geen inline scripts.
- **Worker:** CORS alleen voor `TOEGESTANE_HERKOMST`, token in constante tijd vergeleken (twee tokens tijdens het wisselen), body begrensd gelezen, alleen JSON, rate limit, geen foto's of tokens in logs.
- **Geheimencontrole** (`scripts/controleer-geheimen.mjs`) in CI.
- Zie ook [privacy.md](privacy.md).

## Tests

| Soort | Waar | Draaien |
| --- | --- | --- |
| Unittests (vitest, fake-indexeddb) | `src/**/*.test.ts` | `npm test`, met dekking: `npm run test:dekking` |
| Worker | `worker/src/*.test.ts` | `npm run test:worker` |
| E2e (Playwright, Chromium + WebKit) | `e2e/*.spec.ts` | `npm run e2e` |
| Toegankelijkheid (axe) | `e2e/toegankelijkheid.spec.ts` | onderdeel van `npm run e2e` |
| Schermafbeeldingen handleiding | `e2e/handleiding.screens.ts` | `npm run handleiding:afbeeldingen` |

De e2e-tests bootsen de camera na met een canvas-stream van `testbeelden/e2e/*.svg` (verzonnen producten, gemaakt met `node scripts/maak-e2e-beelden.mjs`). De Worker wordt gemockt.
