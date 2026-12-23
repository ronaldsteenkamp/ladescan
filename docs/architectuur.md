# Architectuur

Ladescan is een statische Progressive Web App (Vite + TypeScript + Preact). Alle gegevens staan in IndexedDB op het toestel. Alleen voor beeldherkenning praat de app met een eigen Cloudflare Worker, die doorstuurt naar de Claude API.

## Mappen en modules

```
src/
  main.tsx            opstart: foutafhandeling, service worker/updates, AI-wachtrij, render
  app.tsx             hash-router (#/scan, #/overzicht, …), tabbalk, foutgrens per scherm
  ui/                 schermen en onderdelen (Preact); ds.tsx = design-system-onderdelen
    ScanScherm.tsx        scanscherm: scanlus, vakfoto-automaat, vragen en dialogen
    scan/onderdelen.tsx   kaarten, vragen, labelmodus en de strip "Laatst gescand"
    scan/ScanKop.tsx, CameraStatus.tsx, ScanBediening.tsx   kop, camerameldingen en knoppen
    scan/useScanGegevens.ts   hook: telling/vak klaarzetten, doosjes en producten van het vak
  scan/               camera en barcodes
    camera.ts           camera starten/stoppen, foutteksten, scherm-aan (Wake Lock)
    scanner.ts          barcodelezer: BarcodeDetector of zxing-wasm in een Web Worker (+ herstart/time-out)
    zxing.worker.ts     de zxing-Worker
    useCamera.ts        hook: camera + scanner + leeslus + zichtbaarheid
    beslissing.ts       zuivere regels: wanneer een vakfoto, wanneer "+1?" vragen
    vakfotoOverlay.ts   zuiver: vakfoto ↔ videobeeld, kaders voor doosjes zonder code
    vaktellers.ts       zuiver: tellers in de scankop (aangebroken, THT, omdraaien)
    overlay.ts / feedback.ts   kaders tekenen, geluid en trillen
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
    counting.ts         tellingen, vakken, doosjes; registreerScan (atomair)
    vakfoto.ts / vakanalyse.ts   vakfoto naar de AI en het antwoord toepassen
    livekolom.ts        gefilmde kolom: verdelen over de vakken en opslaan in één transactie
    schotjes.ts         zuiver: in welk vak tussen de schotjes een doosje ligt
    stripsfoto.ts / strips.ts    strips tellen
    aiwachtrij.ts       offline wachtrij (max. 50, oplopende wachttijd)
    ai.ts / aiSchema.ts verbinding met de Worker; JSON-schema's (gedeeld met de Worker)
    overzicht.ts        overzicht per ZI-nummer, Pharmacom-invoer, CSV-export
    assortiment.ts      Pharmacom-rapport "Apotheek assortiment"/"Overzicht taxebestand", Brocacef-Excel en lijst met GTIN lezen en zoeken
    teamassortiment.ts  gedeeld assortiment via de Worker: ophalen en delen met het wachtwoord van de beheerder
    inventarisatie.ts   Pharmacom-rapport "Inventarisatie-overzicht" (voorraad per lokatie) lezen en bewaren
    gtinkoppeling.ts    onbekende GTIN koppelen aan een artikel uit het assortiment, aan de hand van de opdruk (AI)
    rekenregel.ts       zuiver, zonder afhankelijkheden: verschil met "op recept", in bestelling en doelstand (gedeeld met de pc)
    openpunten.ts       wat er aan een productregel nog moet gebeuren
    voorraadvergelijking.ts   telling ↔ Pharmacom-voorraad: koppelen (intern nr → ZI, RVG, naam), verschil en redenen voor "Handmatig bekijken"
    backup.ts           back-up maken, controleren (zod) en terugzetten
    opslag.ts           vaste opslag, gebruik, opruimen
    db.ts / migraties.ts   IndexedDB openen en migreren
    fouten.ts           centrale foutafhandeling en logboek (ringbuffer 500 regels)
    update.ts / versie.ts  updatemelding en versienummer
src/koppel/           telefoon en pc koppelen: bericht (schema), kluis (versleutelen), punt (doorgeefpunt), telefoon
src/pc/               scherm van Ladescan voor pc
    controle.ts         zuiver: tabbladen, goedkeuring en vingerafdruk, opiaten, opdracht maken
    opslag.ts           database ladescan-pc: tellingen met goedkeuringen, opdrachten, opiatenlijst, logboek, opruimen, wissen
    runner/             de autorunner
      runner.ts         zuiver: één opdracht uitvoeren, stopt bij elk onverwacht scherm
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
- Elke schrijfactie die meerdere stores raakt, gebeurt in **één IndexedDB-transactie**. Dat voorkomt dubbele tellingen en verloren wijzigingen als de scanner, de vakfoto en het AI-antwoord tegelijk schrijven.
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
| `fotos` | `id` | `vak`, `telling` (v2) | vak- en stripfoto's (Blob) |
| `voorraad` | `[importId, zi]` | `import` | ongebruikt (vroege opzet; vervangen door `inventarisatie`) |
| `training` | `id` | `taak` | correcties als trainingsvoorbeeld (alleen als ingeschakeld) |
| `aiWachtrij` | `id` | | vakfoto's die nog naar de AI moeten |
| `meta` (v2) | `sleutel` | | o.a. laatste importrapport, datum laatste back-up, laatste assortiment |
| `assortiment` (v3) | `zi` | `hpk` | artikelen uit een Pharmacom-rapport (zonder GTIN), om onbekende doosjes op naam aan een ZI-nummer te koppelen; niet in de back-up |
| `inventarisatie` (v4) | `[lokatie, intnr]` | `intnr` | voorraadstand uit het Pharmacom-inventarisatie-overzicht, om de telling mee te vergelijken; niet in de back-up |

### Migraties

`src/lib/migraties.ts` bevat een lijst `MIGRATIES`. Stap 1 is het oorspronkelijke schema, stap 2 voegt `meta` en de index `fotos.telling` toe, stap 3 de store `assortiment`, stap 4 de store `inventarisatie`. Bij het openen voert `migreer()` alle stappen uit van de oude versie tot de nieuwe.

- Verander nooit een bestaande stap: toestellen in het veld hebben die al uitgevoerd.
- Een nieuwe stap komt achteraan en krijgt een test in `migraties.test.ts`, ook vanaf een gevulde database van de vorige versie.
- Alleen additief: nieuwe stores, indexen of velden. Gegevens verwijderen of een index uniek maken doe je alleen na overleg.
- Staat de app in een tweede tabblad nog open met een oudere versie, dan krijgt die een `versionchange`. De app sluit de database dan en herlaadt.

## Van scan tot export

```mermaid
flowchart TD
  cam[Camera] -->|frames| scanner[scanner.ts<br/>zxing-wasm in Web Worker]
  scanner -->|GS1-tekst| gs1[gs1.ts<br/>GTIN, serie, lot, vervaldatum]
  gs1 --> reg[counting.registreerScan<br/>één transactie]
  reg -->|nieuw doosje| dozen[(dozen)]
  reg -->|al gezien| negeer[genegeerd / verplaatsen?]
  producten[(producten<br/>+ productEdits)] -.naam, ZI, verpakking.-> reg

  cam -->|beeld staat stil| vakfoto[vakfoto.ts]
  vakfoto -->|online| worker[Cloudflare Worker]
  vakfoto -->|offline| wachtrij[(aiWachtrij)]
  wachtrij -->|later| worker
  worker -->|foto| claude[Claude API]
  claude -->|JSON| worker
  worker -->|gecontroleerd antwoord| analyse[vakanalyse.ts<br/>elastiek, zonder code]
  analyse -->|wijzigDoos, per doosje atomair| dozen
  worker -->|opdruk van onbekende GTIN| koppel[gtinkoppeling.ts<br/>zoeken in assortiment]
  koppel -->|eenduidig: bron ai| producten
  koppel -->|twijfel| voorstellen[(meta: gtinVoorstellen)]

  dozen --> controleren[Controleren<br/>aangebroken / twijfel]
  controleren -->|stripfoto| worker
  controleren -->|aantal| dozen

  dozen --> overzicht[overzicht.ts<br/>per ZI-nummer]
  overzicht --> pharmacom[Kopiëren naar Pharmacom]
  overzicht --> csv[CSV-export]
  dozen --> backup[backup.ts<br/>JSON zonder token en foto's]

  taxe[Taxe-CSV] --> imp[import.worker.ts] -->|batches van 2000| producten
```

1. **Scannen.** `useCamera` leest frames en stuurt ze naar `scanner.ts`. Gelezen codes gaan door `gs1.ts`. `registreerScan` kijkt in één transactie of het doosje (GTIN + serienummer) al in deze telling zit. Zo niet, dan maakt hij het aan en werkt hij het vak bij.
2. **Vakfoto.** Staat het beeld stil en zijn er nieuwe codes (`beslissing.ts`), dan maakt `vakfoto.ts` een foto met genummerde codes. Die gaat naar de Worker, of naar de wachtrij als er geen verbinding is.
3. **Worker.** Controleert de herkomst, het token, de grootte, het type en de limiet, stuurt de foto naar Claude en controleert het antwoord tegen `aiSchema.ts`. Bij een ongeldig antwoord probeert hij het één keer opnieuw.
4. **Antwoord toepassen.** `pasAnalyseToe` werkt per doosje atomair bij (`wijzigDoos`). Handmatige keuzes blijven staan, en een doosje dat intussen is verwijderd komt niet terug.
5. **Controleren en tellen.** Aangebroken doosjes krijgen een aantal via een stripfoto (`stripsfoto.ts`) of met de hand.
6. **Overzicht.** `maakOverzicht` groepeert per ZI-nummer en rekent losse stuks om naar volle verpakkingen. Van daaruit kopieer je naar Pharmacom of exporteer je als CSV.

## Service worker en updates

`vite-plugin-pwa` (Workbox) zet de hele app in de cache, zodat hij offline werkt. De service worker staat in **prompt**-modus. Een nieuwe versie wordt wel gedownload, maar pas actief na **Bijwerken**. Die melding verschijnt niet op het scanscherm (`UpdateMelding`).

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
