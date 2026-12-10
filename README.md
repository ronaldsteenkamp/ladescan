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

## Privacy

Geen patiëntgegevens. Tellingen, productgegevens en foto's staan alleen op het toestel (IndexedDB).
