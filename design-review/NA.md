# Ladescan — voor/na (punt 1 t/m 8)

Datum: 14-12-2026, branch `design-review-1-8`. De screenshots staan in `voor/` en `na/` met dezelfde namen (390×844 licht en donker, 360×800 licht). Ze worden gemaakt met `node design-review/screenshots.mjs voor|na`.

## Per scherm

**Scannen** (06–10, 21)
- **Teller:** voor was die 13 px grijs. Na: het aantal doosjes staat groot in mono, met icoon + tekst voor aangebroken, THT en omdraaien (#1).
- **Feedback per scan:** voor alleen een tik. Na komt er ook een korte gekleurde rand rond het hele beeld (groen = ok, amber = THT, rood = verlopen). Een dubbele scan geeft nu een neutrale melding "Al gescand · telt niet dubbel" (#1).
- **Waarschuwingen:** voor stonden er tot 3 rood/oranje balken plus een omdraaibalk bovenin. Na komt er één kaart van onderen met THT groot en het lot. THT binnen termijn sluit na 3 s, verlopen blijft staan tot je tikt. Meerdere waarschuwingen gaan in een wachtrij met "+n". Verkeerd om geeft de instructie "Draai het doosje om" (#2).
- **Laatst gescand:** voor een gesloten paneel "Laatst gescand 8". Na staat er een strip met de laatste scan (naam, THT, aantal) en 8 s lang "Ongedaan" (#3).
- **Naar het volgende vak:** voor alleen via de vaknaam linksboven. Na staat er een grote knop "Vak klaar" onderin, naast de vakfoto-knop van 56 px. De debugtekst "zxing" is weg (#4).
- **Geluid en trillen:** staan nu direct aan/uit rechtsboven, en de instelling wordt onthouden (#5).

**Overzicht per product** (11–13, 20)
- **Volgorde:** eerst verlopen, dan THT, dan alfabetisch. Bij het THT-filter op datum (#7).
- **Filter:** de tabs zijn chips geworden: Te verwerken / THT / Aangebroken / Open punten / Alles. De aantallen in de kop zijn tikbaar en openen het THT-filter (#7).
- **Status:** voor losse iconen naast de naam, na labels met tekst ("Verlopen 11-2026", "THT 02-2027", "2 aangebr.") (#7).
- **Namen:** maximaal 2 regels. Uitgeklapt staat de volledige naam (#6).
- **Kopiëren:** bevestigt met een vinkje en een toast onderin "Gekopieerd: ZI-nummer …" (#8).
- **Tapvlakken:** vinkje, kopieerknoppen en productnaam hebben nu 48 px (#8).

**Per vak** (14–15): namen in de doosjeslijst staan op maximaal 2 regels, en de prullenbak is 48 px (#6, #8).

**Controleren** (17–18): namen op maximaal 2 regels, statusicoon bovenaan uitgelijnd (#6).

**Instellingen** (19): schakelaars zijn 52×32 met een tapvlak van 56×48. Segment en velden zijn 48 hoog (#8).

**Sheets** (21, 200% tekst): knoppenparen komen onder elkaar als ze niet passen, in plaats van drie regels per knop (#6).

## Gecontroleerd
- Geen console- of paginafouten in alle 38 na-screenshots.
- Geen horizontaal scrollen bij 200% tekst.
- Typecheck en 97 unittests slagen.
- **Offline:** getest op de productiebuild met service worker. Na het herladen zonder netwerk laadt de app, worden er 7 doosjes gescand en toont het overzicht ze (`na/22-offline-scannen-390.png`, script `_offline.mjs`).
- Opgeslagen data en de exportindeling zijn niet veranderd. Wel nieuw: het token `--ok` (groen voor gescand) en `--raak` = 48 px.

# Punt 9 t/m 15 (14-12-2026, tweede ronde)

Keuzes: tabs hernoemd zoals de brief (A), importdatum (B) bleek al te bestaan, THT via de filterchip (C, variant a), twijfel neutraal (D).

**Tabbalk** (#10): Lades · **Scannen** · Waarschuwingen · Instellingen. Scannen staat tweede, onder de duim, en is de enige gevulde knop. De routes zijn gelijk gebleven.

**Lades: THT-overzicht** (#9): de THT-chip toont per doosje, over alle vakken, de THT groot met naam, vak en lot. Eerst verlopen, dan binnen termijn, vroegste eerst.

**Lades: per vak en lege staat** (#11):
- Per vak staat er "vol · aangebr. · tijd van de laatste scan", met een THT-label met tekst.
- Onderin staat "Verder scannen in …".
- Een lege telling toont één zin en de knop "Lade scannen".
- Op het scanscherm staat "Camera starten…" in de zoeker zolang de camera opstart.

**Instellingen** (#12):
- De THT-termijn heeft een −/+ in vaste stappen.
- AI-hulp toont de status Aan / Offline / Niet ingesteld.
- Scanner, camera, export, koppeling, drempel en testpagina's staan onder "Geavanceerd" (ingeklapt).
- Er is niets verdwenen.

**Exporteren** (#13): drie stappen.
1. Controleren: open punten, met een link naar Waarschuwingen.
2. Voorbeeld: de eerste regels, met een kopieerknop per regel.
3. Downloaden of kopiëren voor Excel.

"Alle doosjes" en "Delen" staan onder Meer opties. De CSV-indeling is niet veranderd.

**Fouten** (#14):
- Meldingen in gewone taal, met wat er wel gelukt is en wat je nu doet. Technische details gaan naar het logboek.
- De scankop toont "Offline" en het aantal wachtende foto's.

**Tokens** (#15):
- Er staan geen losse kleuren meer in style.css.
- overlay.ts en de statusbalk lezen hun kleuren uit de tokens.
- 4 tekstmaten (13/16/20/28) en de ruimteschaal 4–48.
- Gescand is groen en kaders op het camerabeeld ook; teal is alleen nog voor acties.
- Twijfel is neutraal met een stippellijn.
- De regels staan in `DESIGN.md`.

Gecontroleerd:
- Lint, typecheck en 194 unittests slagen.
- E2e en de toegankelijkheidscheck (axe) slagen in Chromium.
- Na-screenshots (opnieuw gemaakt) zonder console-fouten.
- Offline op de productiebuild: 7 doosjes gescand na herladen zonder netwerk.
- Handleiding-afbeeldingen opnieuw gemaakt.
