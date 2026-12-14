# Audit Ladescan — december 2026

Inventarisatie vóór het professionaliseren. Uitgangspunt: commit `4065d50` (main).
Stand bij aanvang: `npm ci`, `npm test` (97 tests, 8 bestanden), `npm run build` en de Worker-tests (10 tests) zijn groen;
`tsc --noEmit` in `worker/` geeft geen fouten. Geen lint- of formatteerconfiguratie, geen e2e-tests, geen CI buiten de deploy.

Prioriteit: **hoog** = kan leiden tot dataverlies, verkeerde telling of een beveiligingsprobleem;
**middel** = onderhoudbaarheid of robuustheid; **laag** = netheid.

## Wat goed is

- Heldere scheiding tussen zuivere rekenlogica (`src/lib/gs1.ts`, `overzicht.ts`, `strips.ts`, `vakanalyse.ts`, `lade.ts`, `expiry.ts`)
  en UI; die logica heeft al unittests.
- GS1-parser is grondig getest (FNC1, GS, AI-varianten, controlecijfer).
- Ontdubbelen op GTIN+serienummer, ook over vakken heen, met keuze *verplaatsen*/*negeren*.
- De API-sleutel staat alleen in de Worker; de app praat nooit rechtstreeks met de Anthropic API.
- AI-antwoorden worden met één gedeeld zod-schema (`aiSchema.ts`) in de Worker én in de app gecontroleerd.
- Zonder AI blijft alles werken (status "onbekend", handmatig tellen).
- zxing-wasm draait in een Web Worker en de WASM komt uit de eigen build (offline, geen CDN).
- Consistente Nederlandse UI, design tokens en stijlgids.

## Kwetsbaar

### Gegevens en dataverlies

| # | Bevinding | Prio |
|---|---|---|
| D1 | IndexedDB heeft één `upgrade`-functie zonder migratiestappen (versie 1). Elke schemawijziging is nu een risico; er zijn geen migratietests. | hoog |
| D2 | `navigator.storage.persist()` wordt niet aangevraagd: de browser mag bij ruimtegebrek alle tellingen en foto's weggooien. | hoog |
| D3 | Geen back-up of terugzetfunctie. Een gewiste browser of nieuw toestel = alles kwijt. | hoog |
| D4 | Afgeronde tellingen kunnen ongemerkt worden gewijzigd (scannen in een oude telling, vak verwijderen). Er is geen begrip "afgerond". | middel |
| D5 | Foto's en trainingsdata groeien onbegrensd; geen overzicht van gebruikte ruimte, geen opruimfunctie. | middel |
| D6 | `importeerProducten(…, vervangen=true)` wist eerst de hele productlijst in dezelfde transactie; bij een fout halverwege rolt die terug (goed), maar 50.000 `put`'s in één transactie op de hoofdthread bevriezen de UI. | middel |
| D7 | Instellingen in `localStorage` bevatten het API-token; een toekomstige back-up/export moet dat expliciet weglaten. | middel |

### Race conditions bij scannen

| # | Bevinding | Prio |
|---|---|---|
| R1 | `registreerScan` leest en schrijft in **twee aparte transacties** (`getFromIndex` → `put`). De live-scanlus (`verwerkGs1`) en de vakfoto (`koppelCodes`) roepen dit tegelijk aan voor dezelfde code: beide zien "nieuw" en het doosje telt **dubbel**. `s.bezig` beschermt alleen de live-lus. | hoog |
| R2 | `pasAnalyseToe`, `markeerOnbekend`, `updateDoos`, `verplaatsDoos` en `updateDoosVeld` doen lezen → wijzigen → schrijven met een `await` ertussen, in losse transacties. Wordt een doosje intussen verplaatst (keuze "Naar dit vak") dan zet het AI-antwoord het **terug in het oude vak** (lost update); wordt het intussen verwijderd/vervangen, dan komt het terug ("spookdoosje"). | hoog |
| R3 | De index `sleutel` op `dozen` is niet uniek: de database zelf voorkomt geen dubbele doosjes. | middel |
| R4 | Gaat de zxing-worker kapot (`onerror`), dan blijven beloftes in `Scanner.wachtend` eeuwig open en stopt de scanlus stil, zonder melding. | middel |

### Foutafhandeling

| # | Bevinding | Prio |
|---|---|---|
| F1 | Geen centrale foutafhandeling: `unhandledrejection`, `error` en fouten in Web Workers komen alleen in de console. Gebruikers zien niets of een wit scherm. | hoog |
| F2 | Geen error boundaries: één fout in een component laat de hele app wit. | hoog |
| F3 | Geen lokaal foutenlog: bij een melding van een collega is niet na te gaan wat er gebeurde. | middel |
| F4 | AI-wachtrij: `pogingen` wordt nooit opgehoogd, geen back-off, geen maximum; een niet-tijdelijke fout (`throw e`) stopt de hele verwerking; de wachtrij kan onbegrensd groeien (met een foto per item). | hoog |
| F5 | Camera: geen Wake Lock (scherm valt uit tijdens tellen); bij terugkomen uit de achtergrond wordt herstart, maar een fout daarbij (camera in gebruik) blijft hangen zonder "opnieuw proberen". | middel |
| F6 | Service worker met `skipWaiting` + `autoUpdate`: een nieuwe versie kan de pagina **midden in een scan** herladen. | middel |

### Onderhoudbaarheid

| # | Bevinding | Prio |
|---|---|---|
| O1 | `ScanScherm.tsx` (584 regels) mengt camera, scanlus, ontdubbel-UI, vakfoto-automaat, EAN-vraag en weergave; niet los te testen. `vakfoto.ts` (344) mengt opslag, netwerk en wachtrij. | middel |
| O2 | Geen ESLint/Prettier; stijl wisselt (lange regels, meerdere statements per regel). | laag |
| O3 | `tsconfig.tsbuildinfo` staat in de repo. | laag |
| O4 | Eén workflow bouwt en deployt; geen CI op PR's, geen worker-tests of typecheck van de Worker in CI. | middel |
| O5 | Geen versienummer zichtbaar in de app, geen CHANGELOG. | laag |
| O6 | README-statusregel ("In opbouw… stap 1 en 2") klopt niet meer. | laag |

## Ontbrekende tests

| # | Bevinding | Prio |
|---|---|---|
| T1 | `counting.ts`, `products.ts`, `vakfoto.ts` (opslagdeel), `stripsfoto.ts`: geen tests met fake-indexeddb (de afhankelijkheid staat er wel al in). | hoog |
| T2 | Geen e2e-tests (camera, import, export). | middel |
| T3 | `csv.ts` dekt geen Windows-1252, aanhalingstekens met scheidingstekens, lege regels aan het eind. | laag |
| T4 | Geen dekkingsrapport. | laag |
| T5 | Geen toegankelijkheidscontrole. | laag |

## Beveiligingsrisico's

| # | Bevinding | Prio |
|---|---|---|
| S1 | Worker-CORS: als `Origin` niet in de lijst staat, wordt `lijst[0]` teruggegeven (goed) maar bij een lege lijst `*` én worden verzoeken **zonder** `Origin` altijd doorgelaten. Dat laatste is acceptabel (token blijft nodig), maar het moet bewust en gedocumenteerd zijn. | middel |
| S2 | Worker leest de hele body met `req.json()` vóór de groottecontrole: een zeer grote body kost geheugen. Geen controle op `Content-Type`/`Content-Length`. | middel |
| S3 | Tokenvergelijking is constante-tijd op tekens, maar lekt de lengte niet expliciet — in orde; **tokenrotatie** (twee geldige tokens) ontbreekt. | middel |
| S4 | Rate limit per IP alleen; `namespace_id` in `wrangler.toml` is een voorbeeldwaarde (`4711`). | laag |
| S5 | Geen Content Security Policy in `index.html`; inline `<script>` wordt niet gebruikt (goed), maar niets verbiedt externe bronnen. | middel |
| S6 | Geen controle op per ongeluk gecommitte geheimen of taxe-gegevens. Handmatige check van de git-historie: **niets gevonden** (geen `sk-ant-`, geen tokens, geen `.dev.vars`, geen taxe-bestanden). | middel |
| S7 | Het API-token staat leesbaar in `localStorage`. Onvermijdelijk voor een PWA zonder server; risico is beperkt tot het toestel. Documenteren in privacy/beheer. | laag |

## Taxe-import

`taxe-voorbeeld/` staat **niet** in de repo (en ook niet in de git-historie). Het formaat (CSV of vaste kolombreedte,
kolommen, of er een GTIN in staat) is daardoor niet vast te stellen. Zie de PR en het bericht aan de gebruiker voor het voorstel.

## Volgorde van aanpak

1. Taxe-import (voor zover mogelijk zonder voorbeeld) + importrapport, Web Worker, batches.
2. Gegevens niet kwijtraken (D1–D5, R3).
3. Betrouwbaarheid (R1, R2, R4, F1–F6, O1).
4. Lint, typecheck, unit- en e2e-tests (O2, T1–T5).
5. CI/CD en releases (O3–O5, F6).
6. Beveiliging (S1–S7).
7. Documentatie (O6).
