# Privacy en gegevens: Ladescan

_Voor wie wil weten welke gegevens Ladescan gebruikt, waar ze staan en wie ze kan zien._

## In het kort

- Ladescan telt **voorraad**: doosjes geneesmiddelen in de lades van de apotheek. De app verwerkt **geen patiëntgegevens**. Er zijn geen velden voor namen, BSN's, recepten of iets anders over patiënten.
- Alles wat je telt, staat **op het toestel** waarop je telt (in de browser). Er is geen centrale database en geen account.
- **Koppel je de telefoon met Ladescan voor pc**, dan gaat de telling via internet naar die pc, zo versleuteld dat niemand onderweg hem kan lezen. Zie *Koppelen met de pc*.
- Is de **AI-hulp** ingesteld, dan kan er een foto naar buiten gaan: een foto van strips, of een foto die je kiest bij *Koppelen met foto's*, via onze eigen doorgeefserver (de "Worker") naar Claude van Anthropic. De Worker bewaart die foto niet.
- Bij het **live filmen van een kolom** gaan er geen beelden naar buiten: de herkenning gebeurt op het toestel en de beelden en foto's worden niet bewaard. De gelezen doosjes staan op het toestel tot je de kolom opslaat of de opname weggooit; heb je de strips al laten tellen, dan hoort die stripfoto daarbij. Bij het tellen van de tabletten in een aangebroken doosje gaat er pas een beeld naar de AI als je op *Foto maken* tikt: één foto van de strips.
- De productlijst (taxe-export) wordt alleen op het toestel ingelezen. Hij gaat nooit naar de Worker en staat nooit in de broncode.

## Welke gegevens, en waar staan ze?

| Gegeven | Waar | Wie kan erbij | Hoe lang |
| --- | --- | --- | --- |
| Productlijst (GTIN, naam, ZI-nummer, eenheid) uit de taxe-export | Op het toestel (IndexedDB van de browser) | Wie het toestel gebruikt | Tot de volgende import of tot je hem wist |
| Pharmacom-rapporten: assortiment en inventarisatie-overzicht (artikelen, interne nummers, voorraad per lokatie) | Op het toestel | Wie het toestel gebruikt | Tot je een nieuw rapport inleest of het wist; niet in de back-up |
| Gedeeld assortiment (Pharmacom- en Brocacef-assortiment, met GTIN's uit een lijst met GTIN, zonder voorraad) | In de Worker (Cloudflare KV) en op elk toestel waarop het is opgehaald | Ophalen, plaatsen en wissen: alleen met het wachtwoord van de beheerder (ophalen ook met het toegangstoken); het wachtwoord wordt op geen enkel toestel bewaard | Tot de beheerder een nieuwe versie plaatst of het wist |
| Tellingen: welke doosjes in welk vak, aantallen, houdbaarheid, partijnummer | Op het toestel | Wie het toestel gebruikt | Tot je de telling verwijdert |
| Gewenste voorraad: artikelnummers, gewenst minimum, bestelwijze, bestelhoeveelheid en een vaste reden uit een lijst (geen vrije tekst, geen patiëntgegevens) | Op het toestel | Wie het toestel gebruikt | Blijft staan; ook een ingetrokken wens blijft als aantekening bewaard, zodat hij niet terugkomt |
| Foto's van strips (en vakfoto's uit een oudere versie) | Op het toestel | Wie het toestel gebruikt | Tot je ze opruimt (scherm **Gegevens**) |
| Instellingen, waaronder het toegangstoken voor de Worker | Op het toestel (localStorage) | Wie het toestel gebruikt | Tot je ze wijzigt |
| Logboek (scherm **Diagnose**) | Op het toestel, maximaal 500 regels | Wie het toestel gebruikt | Oudste regels vallen er vanzelf af |
| Back-upbestand | Waar jij het opslaat (bijv. de map Downloads) | Wie het bestand heeft | Zolang jij het bewaart |

**Wat er níet in staat:** geen patiëntgegevens, geen namen van medewerkers en geen locatie. Er zitten geen tracking, cookies van derden of advertenties in de app.

## De AI-hulp (optioneel)

De AI-hulp werkt pas als in **Instellingen** een Worker-adres en toegangstoken zijn ingevuld. Zonder die instelling gaat er niets naar buiten. Is hij ingesteld, dan gebeurt dit:

1. Je tikt op *Foto maken* bij het tellen van strips, of kiest foto's bij *Koppelen met foto's*. Zonder die tik gaat er niets naar buiten.
2. Die foto gaat over een versleutelde verbinding (HTTPS) naar de Worker. Dat is een klein programma van de apotheek zelf, bij Cloudflare.
3. De Worker controleert het toegangstoken en stuurt de foto door naar Claude (Anthropic).
4. Claude geeft terug hoeveel tabletten er op de stripfoto staan, of wat er op de onbekende doosjes gedrukt staat. De app zet dat bij de telling of bij de producten.

Wat er meegaat: de foto. Bij **Koppelen met foto's** ook een lijst met nummers en productnamen van de doosjes op die foto, zodat Claude weet van welke doosjes het de opdruk (naam, sterkte, verpakking, RVG-nummer) moet lezen; het opzoeken in het assortiment gebeurt daarna op het toestel. Een foto met alleen bekende doosjes gaat niet naar de Worker. Fotografeer daarbij geen recepten, etiketten met patiëntnamen of andere persoonsgegevens. **Geen** ZI-nummers van de hele lijst, **geen** tellingen en **geen** gegevens over de apotheek of het toestel.

Wat de Worker doet en niet doet:

- De Worker **bewaart geen foto's** en schrijft geen foto's of tokens in zijn logboek. Bij een fout logt hij alleen het soort fout, bijvoorbeeld "API-fout 500".
- Alleen de app van de apotheek (ingestelde webadressen) met het juiste toegangstoken mag de Worker gebruiken. Per minuut zit er een grens op het aantal verzoeken.
- De API-sleutel van Anthropic staat alleen in de Worker, nooit in de app.

Anthropic verwerkt de foto om het antwoord te maken. Volgens de zakelijke voorwaarden van Anthropic worden gegevens die via de API binnenkomen niet gebruikt om modellen te trainen. Voor de actuele bewaartermijnen en voorwaarden: zie de privacyverklaring en de Commercial Terms op anthropic.com. Kijk die na voordat je de AI-hulp in gebruik neemt.

**Advies:** fotografeer alleen de strips of de doosjes. Zit er op een doosje toch een etiket met een patiëntnaam (bijvoorbeeld een retour), maak daar dan geen foto van en vul het aantal zelf in.

## Koppelen met de pc (optioneel)

De telefoon en de pc hoeven niet op hetzelfde netwerk te zitten. Daarom loopt de telling via ons eigen doorgeefpunt (de Worker, bij Cloudflare).

- **Wat gaat er mee:** de telling waar je mee bezig bent: naam van de telling, lades en vakken, en per doosje het product (naam, ZI- en RVG-nummer, verpakking), aantal, tijdstip, vervaldatum, partij- en serienummer, en wat de app van de opdruk heeft gelezen. **Geen foto's.**
- **Wat blijft op de pc:** het inventarisatie-overzicht, de voorraadstanden, de verschillen en je assortiment. Ladescan voor pc verstuurt daar niets van, ook niet naar de telefoon.
- **Toegangstoken:** staat er op de telefoon een toegangstoken, dan gaat dat versleuteld mee naar de pc. De pc haalt daarmee zelf het gedeelde assortiment op. In het telbestand staat het token nooit.
- **Gewenste voorraad:** gaat versleuteld mee naar de pc, ook als er geen telling loopt, en staat in het telbestand. Alleen nummers, aantallen en een vaste reden, geen artikelnamen. De pc bewaart erbij wanneer een wens is goedgekeurd, ingesteld of overschreven, met de oude en nieuwe waarden, maar niet door wie. Dit blijft staan, ook na de bewaartermijn, tot je *Alles wissen* kiest. Er gaat niets van terug naar de telefoon.
- **Versleuteling:** de telefoon versleutelt de telling en alleen jouw pc kan hem openen. De sleutel staat alleen in de QR-code op je scherm en op de twee gekoppelde apparaten. Het doorgeefpunt krijgt hem nooit. Laat de QR-code dus niet door anderen scannen of fotograferen.
- **Wat Cloudflare wel ziet:** dat er verkeer is, wanneer, hoeveel, en vanaf welke internetadressen. Wij houden daar geen logboek van bij.
- **Bewaren:** het doorgeefpunt houdt alleen de laatste versleutelde stand vast. Die is weg zodra je op de pc ontkoppelt of een andere telefoon koppelt, binnen een minuut na ontkoppelen op de telefoon, en hoe dan ook een dag nadat de telefoon hem stuurde. De koppeling zelf blijft bestaan tot je ontkoppelt; daarvoor bewaart het doorgeefpunt alleen een kamernummer, tijdstippen en twee onomkeerbaar gemaakte codes. Na negentig dagen zonder gebruik is ook dat weg.
- **De koppelcode** werkt voor één telefoon en geldt vijf minuten.

Wil je dit niet, koppel dan niet. Met een **telbestand** zet je de telling zelf over. Dat bestand is niet versleuteld: behandel het als een intern bedrijfsdocument en gooi het weg als je klaar bent.

## Ladescan voor pc

- **Alles staat op je eigen pc**, in `%LOCALAPPDATA%\Ladescan` van je eigen Windows-account: het inventarisatie-overzicht, het assortiment, het toegangstoken van de telefoon, tellingen, goedkeuringen, opdrachten, je opiatenlijst en instellingen. Een andere gewone gebruiker van dezelfde pc ziet ze niet; een beheerder van de pc kan er wel bij. De bestanden zijn niet apart versleuteld.
- **Wat er via internet gaat**, verder niets:
  - *Telefoon koppelen*: verzoeken aan het doorgeefpunt om de versleutelde telling op te halen;
  - *Gedeeld assortiment*: heeft de pc het toegangstoken van je telefoon, dan vraagt hij bij het openen en daarna elk uur of er een nieuwe lijst is. Zonder token kun je ophalen met het wachtwoord; dat wordt niet bewaard;
  - *Updatecontrole*: bij het openen en elke vier uur vraagt Ladescan aan GitHub het nummer van de nieuwste versie. Er gaat niets van je gegevens mee; GitHub ziet wel je internetadres. Een nieuwe versie wordt pas opgehaald als je op *Bijwerken* klikt.
- **Wat nooit via internet gaat:** het overzicht, voorraadstanden, verschillen, opdrachten en het logboek. Een automatische test speelt het hele werk na en keurt de versie af als er iets anders wordt verstuurd.
- **De stand *Geen internet*** (Instellingen) weigert elk internetverzoek van Ladescan. Ook het browseronderdeel van Windows (Microsoft Edge WebView2) start dan zonder toegang tot internet. De telling zet je over met een telbestand. Windows zelf en andere programma's vallen hier niet onder.
- **De autorunner leest het venster van Pharmacom Classic** en maakt daar op deze pc tekst van. Beelden worden niet bewaard en niet verstuurd. In het logboek komen alleen artikel, aantallen, tijd en uitslag. Voor *Gewenste voorraad* leest hij ook het scherm Stamgegevens. Daarvan bewaart hij alleen de oude en nieuwe waarde van het minimum, de bestelwijze en de bestelhoeveelheid; geen initialen en geen vrije tekst.
- **Je code voor Pharmacom** bewaart Ladescan alleen als je hem zelf invult bij *Instellingen*. Hij staat in `%LOCALAPPDATA%\Ladescan\inlog.bin`, versleuteld door Windows voor jouw Windows-account. Hij gaat niet naar internet, de telefoon of het logboek, en het scherm kan hem niet teruglezen. Wie onder jouw Windows-account werkt, kan met Ladescan wel onder jouw naam inloggen en boeken. *Code wissen* en *Alles wissen* halen hem weg.
- **Bewaren:** tellingen, het overzicht, opdrachten en het logboek worden na 30 dagen gewist. Je kunt dit instellen van 1 tot 365 dagen. Het opruimen gebeurt als het programma open is.
- **Alles wissen** (Instellingen) verwijdert alle gegevens hierboven van de pc. De keuze *Geen internet* blijft staan. Telbestanden en rapporten in je eigen mappen, zoals Downloads, verwijder je zelf.
- **AI-hulp:** Ladescan voor pc werkt helemaal zonder AI. Staat de AI-hulp op de *telefoon* aan, dan stuurt de telefoon wel foto's naar buiten. Zie *De AI-hulp*.

## Zonder internet

De app werkt zonder internet; alleen de AI-hulp niet. Er worden geen foto's bewaard om later te versturen. Stonden er in een oudere versie nog vakfoto's te wachten, dan verstuurt de app die niet meer: de ladekast meldt om welke lades het gaat, en na je bevestiging worden ze gewist.

## Back-ups

Een back-up (scherm **Gegevens**) bevat de tellingen, vakken, doosjes, je eigen productwijzigingen en de gewenste voorraad (alleen nummers en aantallen, geen artikelnamen). Het bevat **niet** het toegangstoken en **geen** foto's. Het bestand staat waar jij het bewaart. Behandel het als een intern bedrijfsdocument.

## Gegevens wissen

- Eén telling: **Telling** → *Wissen* bij die telling.
- Foto's: **Gegevens** → **Opruimen**.
- Alles: verwijder de app van het beginscherm en wis de websitegegevens in de browser. Daarmee is alles van het toestel weg.

## Beveiliging in het kort

- De app laadt alleen code van zijn eigen adres. Een Content-Security-Policy blokkeert scripts van buiten en laat alleen verbinding toe met de app zelf en de Worker.
- Het toegangstoken kun je wisselen zonder dat de app stopt (zie `beheer.md`).
- Bij elke wijziging controleert een script automatisch of er geen sleutels, tokens of taxe-bestanden in de code of de build staan.
- De taxe-export valt onder de licentie van Z-Index. Hij wordt nooit in de broncode opgenomen, ook niet als testbestand. De tests gebruiken verzonnen producten.

## Vragen

Neem contact op met Ronald Steenkamp, rsteenkamp@benu.nl. Het adres staat ook in de app bij *Instellingen → Hulp en contact*. De app verstuurt zelf geen e-mail: je mailt vanuit je eigen mailprogramma. Stuur geen patiëntgegevens mee. Technische details staan in `architectuur.md` en `beheer.md`.
