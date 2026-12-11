# Ladescan

Mobiele webapp (PWA) om in de apotheek lade voor lade de voorraad te tellen met de GS1 DataMatrix-codes (FMD) op de doosjes.

Live: https://ronaldsteenkamp.github.io/ladescan/

> In opbouw. Klaar: stap 1 (GS1-parser) en stap 2 (productimport, scanscherm, ontdubbelen, vervaldatumwaarschuwing).
> Volgt: stap 3 (Worker en vakfoto-analyse), stap 4 (strips tellen), stap 5 (overzicht en export).

## Wat het nu kan

- **Scannen** met de achtercamera, meerdere DataMatrix-codes per beeld, plus EAN-13/EAN-8/UPC-A.
  Scanner: zxing-wasm in een Web Worker; de systeemscanner (BarcodeDetector) alleen als die DataMatrix kan.
- **Ontdubbelen**: een doosje = GTIN + serienummer en telt binnen een telling één keer, ook over vakken heen.
  Al gescand in een ander vak? Dan kies je *verplaatsen* of *negeren*.
  Codes zonder serienummer (EAN) vragen per doosje “+1?”.
- **Vervaldatum**: rood (verlopen) of oranje (verloopt binnen de termijn) als rand om de code, met banner, trilling en een afwijkende toon.
  De termijn (dagen/weken/maanden, standaard 3 maanden) stel je in bij Instellingen.
- **Tellingen, lades en vakken** met eigen namen (“Lade F – vak 3”); doosjes en vakken zijn te verwijderen.
- **Productgegevens** uit CSV: ZI-nummer en RVG-nummer staan direct bij elk gescand doosje.
  Onbekende GTIN aanvullen wordt onthouden.
- **Offline**: na het eerste bezoek werkt de app zonder internet; alles staat lokaal (IndexedDB).
- **Vakfoto (AI)**: staat het beeld ~1 seconde stil en zijn er nieuwe codes, dan maakt de app een scherpe foto
  (of tik op 📷). Elke gelezen code krijgt een geel nummer; de AI beoordeelt per nummer of er een elastiekje om zit
  (aangebroken → komt in de tel-wachtrij), en zoekt doosjes zónder leesbare code.
  Onder de zekerheidsdrempel wordt het *twijfel*; bij meerdere foto's telt het zekerste oordeel; een handmatige keuze blijft staan.
- **Ladefoto's met doosjes op hun kant**: ook als er geen code leesbaar is, maakt de app bij stilstaand beeld een
  vakfoto (een hele lade mag in één foto). De AI leest per doosje de opdruk (naam met fabrikant, sterkte, aantal, RVG);
  past dat bij precies één product uit je productbestand, en is de AI zeker genoeg, dan telt het doosje gewoon mee
  ("herkend aan opdruk") en hoef je het niet om te draaien. Elastiekjes worden ook hier herkend.
  Staan de ladeletters van de geopende lade in beeld, dan krijgt het vak die naam (bijv. "Lade EMTR – vak 1");
  letters op andere laden in beeld worden genegeerd.
- **Omdraaien** (alleen als het doosje niet aan de opdruk te herkennen is): doosjes zonder leesbare code krijgen live een oranje gestippeld kader met ⟲ en een banner
  "draai ze om". Scan je daarna de code, dan vervangt die het doosje (zelfde product, liefst op dezelfde plek).
- **Controleren** (tab Telling): twijfel- en zonder-code-doosjes met foto en knoppen Vol / Aangebroken / Verwijderen.
- **Lade fotograferen** (Vak kiezen → *Lade of vaklabel fotograferen*): de letters op de voorkant van de lade
  (van waar tot waar in het alfabet, bijv. "A – C") worden de ladenaam. Je gaat verder in het laatste vak van die lade,
  of de app maakt "Lade A–C – vak 1" aan; het volgende nieuwe vak wordt dan "Lade A–C – vak 2" enzovoort.
- **Camera**: volledig uitgezoomd (kleinste zoomstand, hele 4:3-sensorbeeld, niets weggesneden). Bij Instellingen →
  Camera kun je een andere achtercamera kiezen, bijvoorbeeld de groothoek.
- **Vaklabel**: een foto van de voorkant van het vak kiest het vak, of maakt het aan.
  Staat er een code op het label (QR, Code 128, DataMatrix, EAN), dan telt die; anders leest de AI de tekst.
- **Zonder AI** werkt alles door: status "aangebroken: onbekend", en de controle op verkeerd liggende doosjes vervalt (met melding).
  Offline gemaakte vakfoto's gaan in een wachtrij en worden verstuurd zodra er weer verbinding is.
- **Strips tellen** (tab Tellen): aangebroken doosjes staan in een tel-lijst. Leg de strips uit één doosje plat neer en
  maak een foto (of kies een foto); de AI telt per strip de gevulde kuipjes plus losse tabletten. De app rekent zelf na
  en zet het op *twijfel* bij lage zekerheid, een totaal dat niet optelt of meer dan een volle verpakking.
  Je bevestigt of corrigeert het aantal met − / +; *Opslaan en volgende* gaat door naar het volgende doosje.
  Ook: *Niet te tellen*, *Toch vol*, en doosjes met status onbekend met de hand op vol/aangebroken zetten.
  Zonder AI vul je het aantal met de hand in. Wijkt jouw aantal af van de AI en staat *trainingsdata* aan,
  dan wordt de foto met het juiste aantal lokaal bewaard (voor fase 2).
- **Testpagina strips** `#/test-strips`: upload een stripfoto, vul eventueel het werkelijke aantal in en zie of de AI het goed telde.
- **Overzicht per product** (tab Telling → *Overzicht per product*): één regel per ZI-nummer (GTIN's met hetzelfde ZI samen),
  zoals je het in Pharmacom invult: **volle verpakkingen** en **losse stuks** (de getelde stuks uit aangebroken doosjes;
  Pharmacom telt die op). Vormen de losse stuks samen een volle verpakking of meer, dan worden die omgerekend
  (2 vol + 40 los bij verpakking 30 → 3 verpakkingen + 10 los). Daarnaast de vroegste vervaldatum, de vakken en ter informatie het totaal in stuks.
  Tik op het **ZI-nummer**, **verp.** of **los** om het te kopiëren en in Pharmacom te plakken
  (staat er `+?`, dan zijn nog niet alle aangebroken doosjes geteld); vink de regel daarna af als **verwerkt**. Verandert de telling daarna nog,
  dan komt de regel terug met "gewijzigd na verwerken". Filters: *Te verwerken*, *Open punten*, *Alles*, plus zoeken.
  Open punten: te tellen, twijfel, niet beoordeeld, zonder code, geen ZI-nummer.
- **Export**: overzicht of alle doosjes als CSV (met BOM, zodat Excel ë en – goed leest), *Kopiëren voor Excel* (tabs)
  en *Delen* op de telefoon. Scheidingsteken en kolommen kies je bij Instellingen → Export.
- **Fase 2 (voorbereid)**: vergelijken met een Pharmacom-voorraadstand (kolommen *Pharmacom* en *Verschil*;
  `vergelijkMetVoorraad` in `src/lib/overzicht.ts`) en trainingsdata van correcties. Het importeren van de
  Pharmacom-stand zelf is nog niet gebouwd.
- **Installeren**: Instellingen → *App installeren* (Android/Chrome), of op iPhone via Safari → Deel → *Zet op beginscherm*.
- **Testpagina** `#/test-vak`: upload een bestaande foto (vak of vaklabel) en zie nummers, kaders, oordelen en de ruwe JSON.
  Er wordt niets in je telling opgeslagen.

## Ontwikkelen

```
npm install
npm run dev            # http://localhost:5184
npm test               # unittests
npm run build          # productiebuild in dist/
```

### Testen op je telefoon

De camera werkt alleen via HTTPS (of op localhost). Zet telefoon en pc op hetzelfde wifi-netwerk en start:

```
npm run dev:telefoon
```

Vite toont een adres als `https://192.168.x.x:5184`. Open dat op de telefoon en accepteer de waarschuwing over het
zelfondertekende certificaat (“Geavanceerd → toch doorgaan”). Op een iPhone: tik op “Details tonen → bezoek deze website”.

Windows kan om toestemming voor het netwerk vragen; sta dan “Privénetwerken” toe.

### Testbeeld zonder camera

`npm run testbeeld` maakt `testbeelden/vak.svg` met echte GS1-DataMatrix-codes (verlopen, binnenkort, ok) en een EAN-13.
Open in de dev-server `#/gs1` om codes uit een foto te lezen, of richt je telefoon op het beeld op je scherm.

## Productgegevens importeren (CSV)

Tabblad **Producten → CSV importeren**. Herkende kolommen (hoofdletters en leestekens maken niet uit):

| Veld | Verplicht | Herkende kolomnamen (voorbeelden) |
| --- | --- | --- |
| GTIN | ja | GTIN, EAN, barcode, streepjescode |
| Productnaam | ja | naam, productnaam, omschrijving, artikelnaam, etiketnaam |
| ZI-nummer | nee | ZI, ZI-nummer, ZINR, ATKODE |
| RVG/EU-nummer | nee | RVG, RVG-nummer, registratienummer, EU-nummer |
| HPK | nee | HPK, HPKODE |
| Verpakkingsgrootte | nee | verpakkingsgrootte, aantal, inhoud, hoeveelheid |

- Scheidingsteken (`;` `,` tab `|`) en tekenset (UTF-8 of Windows-1252) worden automatisch herkend.
- Niet herkend? Dan koppel je de kolommen zelf in het importscherm.
- Meerdere GTIN's mogen naar hetzelfde ZI-nummer wijzen; het overzicht (stap 5) groepeert op ZI.
- Ontbreekt de verpakkingsgrootte, dan haalt de app die uit de naam (“90 tabletten”, “2x14 caps”, “10 ovules”); anders handmatig.
- Let op: Excel maakt van lange GTIN's soms `8.71276E+12`. Zulke regels worden overgeslagen. Exporteer de GTIN-kolom als tekst.

**Uit de G-Standaard / Pharmacom**: maak een export of rapport met per artikel minstens GTIN en naam, en bij voorkeur
ZI-nummer, RVG-nummer, HPK en verpakkingshoeveelheid. Sla op als CSV.

## Hosting

Elke push naar `main` bouwt en publiceert via GitHub Actions naar GitHub Pages (`.github/workflows/deploy.yml`).
De app is een statische site; de API-sleutel voor de beeldherkenning komt alleen in de Cloudflare Worker (stap 3), nooit in de frontend.

## Beeldherkenning: de Cloudflare Worker

De app praat nooit rechtstreeks met de Anthropic API. De Worker in `worker/` is de enige plek waar de API-sleutel staat
(als *secret*). De app stuurt alleen foto's van laden en strips, met een gedeeld toegangstoken; de Worker beperkt het
aantal verzoeken per minuut en controleert het JSON-antwoord (bij ongeldige JSON één keer opnieuw).

```powershell
cd worker
npm install
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put TOEGANGSTOKEN
npm run deploy
```

Kies voor `TOEGANGSTOKEN` een lange willekeurige tekst. Vul daarna in de app bij **Instellingen → Beeldherkenning**
het Worker-adres (`https://ladescan.<jouw-naam>.workers.dev`) en hetzelfde token in, en tik op *Verbinding testen*.

Instellingen in `worker/wrangler.toml` (`[vars]`):

| Variabele | Betekenis |
|---|---|
| `MODEL` | Claude-model, standaard `claude-sonnet-5-5` |
| `EFFORT` | leeg = standaard, of `low`/`medium`/`high` |
| `FALLBACK` | `default` = bij overbelasting automatisch een ander model |
| `TOEGESTANE_HERKOMST` | komma-gescheiden lijst van adressen die de Worker mogen aanroepen (de Pages-site en localhost) |
| `MAX_PER_MINUUT` | verzoeken per minuut (ook in `[[ratelimits]]`) |

Lokaal testen: `npm run dev` in `worker/` met de secrets in `worker/.dev.vars` (staat in .gitignore).
Tests: `cd worker && npm test`.

## Privacy

Geen patiëntgegevens. Tellingen, productgegevens en foto's staan alleen op het toestel (IndexedDB).
