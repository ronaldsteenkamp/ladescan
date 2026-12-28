# Handleiding Ladescan

Ladescan telt de voorraad lade voor lade. Je richt de telefoon op een vak, en de app leest de DataMatrix-codes op de doosjes. Elk doosje telt één keer, ook als je het nog eens scant.

> De afbeeldingen zijn gemaakt met verzonnen producten (Testamol, Fictivastatine).

## 1. Installeren

1. Open op de telefoon **https://ronaldsteenkamp.github.io/ladescan/**.
2. Zet de app op het beginscherm:
   - **Android (Chrome):** Instellingen (het tandwiel rechtsboven op de ladekast) → **App installeren**.
   - **iPhone (Safari):** tik op **Deel** → **Zet op beginscherm**.
3. Open de app voortaan via het icoon. Hij werkt daarna ook zonder internet.
4. Vul bij de eerste start het **wachtwoord** in dat je van de beheerder krijgt en tik op **Assortiment ophalen**. Daarna tik je op **Beginnen**. Lukt het niet omdat er geen internet is, dan kun je **Verder zonder assortiment** kiezen; ophalen kan later bij **Instellingen → Producten**.
5. Geef toestemming voor de camera als daarom gevraagd wordt.

Op een iPhone heeft de app op het beginscherm eigen gegevens, los van Safari. Zet de app dus eerst op het beginscherm en vul het wachtwoord dáár in.

<img src="afbeeldingen/16-welkom.png" alt="Eerste start: wachtwoord invullen en het assortiment ophalen" width="260">

**Analyse aanzetten (eenmalig, nodig).** Heb je bij de eerste start het toegangstoken als wachtwoord ingevuld, dan staat de analyse al aan en kun je dit overslaan. De analyse herkent elastiekjes (aangebroken), doosjes zonder leesbare code (bijvoorbeeld op hun kant) en telt de strips. Zonder analyse telt de app alleen doosjes met een leesbare code. Ga naar **Instellingen → AI-hulp**. Vul het toegangstoken in dat je van de beheerder krijgt en tik op **Verbinding testen**. Tik je op **Lade klaar** terwijl de analyse nog uit staat, dan vraagt de app daar eerst om; je vakfoto's blijven bewaard.

<img src="afbeeldingen/01-instellingen-worker.png" alt="Instellingen: toegangstoken ingevuld, verbinding getest" width="260">

**Nieuwe versie?** Bovenaan verschijnt dan **Nieuwe versie beschikbaar — Bijwerken**. Tik op **Bijwerken** als het uitkomt. Tijdens het scannen zie je deze melding niet, dus de app herstart nooit midden in een vak. De app kijkt bij het openen en elk uur of er een nieuwe versie is. Wil je het meteen weten, tik dan onderaan **Instellingen** op **Zoeken naar updates** (of ga naar **Instellingen → Diagnose**). Daar zie je ook de buildtijd: die verandert bij elke nieuwe versie, ook als het versienummer gelijk blijft.

## 2. Productlijst (taxe) importeren

Met de productlijst ziet de app bij elk doosje de naam, het ZI-nummer en de verpakkingsgrootte.

1. Maak in Pharmacom of uit de G-Standaard een export als CSV, met per artikel minstens **GTIN** en **naam**, en liefst ook ZI-nummer, RVG-nummer en verpakkingsgrootte.
2. Ga naar **Instellingen → Producten** en tik op **CSV kiezen**.
3. De kolommen worden meestal vanzelf herkend. Lukt dat niet, koppel ze dan zelf.
4. Tik op **Producten importeren**. Een grote lijst duurt even, en je ziet de voortgang.
5. Je krijgt een **importrapport**: hoeveel producten nieuw, gewijzigd of vervallen zijn, en welke regels zijn overgeslagen (ongeldige of dubbele GTIN, of door Excel verminkt, zoals `8.71276E+12`).

<img src="afbeeldingen/02-productimport-rapport.png" alt="Importrapport na het inlezen van de productlijst" width="260">

Herkende kolommen (hoofdletters en leestekens maken niet uit; scheidingsteken en tekenset worden vanzelf herkend):

| Veld | Verplicht | Kolomnamen (voorbeelden) |
| --- | --- | --- |
| GTIN | ja | GTIN, EAN, barcode, streepjescode |
| Naam | ja | naam, productnaam, omschrijving, artikelnaam, etiketnaam |
| ZI-nummer | nee | ZI, ZI-nummer, ZINR, ATKODE |
| RVG/EU-nummer | nee | RVG, registratienummer, EU-nummer |
| HPK | nee | HPK, HPKODE, HPK-code |
| PRK | nee | PRK, PRK-code |
| Verpakkingsgrootte | nee | inkoophoeveelheid, verpakkingsgrootte, aantal, inhoud. Een waarde met eenheid zoals "100 ST" of "150 ML" mag ook. Ontbreekt die, dan haalt de app hem uit de naam, bijv. "90 tabletten" |
| Eenheid | nee | eenheid, HPK-eenheid: stuks, ml of g |
| Datum uit de handel | nee | datum uit de handel (31-12-2026, 2026-12-31 of 20261231) |

In de G-Standaard hoort de GTIN bij het artikel (ZI-nummer). Andere verpakkingen en parallelimport hebben elk een eigen ZI-nummer en GTIN, maar delen het handelsproduct (HPK) en voorschrijfproduct (PRK). Neem HPK en PRK dus mee in de export. "Aantal deelverpakkingen" en "Hoeveelheid per deelverpakking" worden bewust niet als verpakkingsgrootte gekozen; gebruik de inkoophoeveelheid (de hele verpakking).

- Heb je zelf iets aan een product aangevuld en zegt de nieuwe import iets anders, dan zie je dat onder **Conflicten**. Je kiest zelf welke waarde blijft.
- Is de laatste import ouder dan **45 dagen**, dan waarschuwt de app bij Instellingen. Importeer dan een verse lijst.
- Het taxebestand valt onder de licentie van Z-Index. Deel het niet en zet het nergens online.

### Assortiment uit Pharmacom of Brocacef (onbekende doosjes koppelen)

Staat een doosje niet in de productlijst, dan kun je het via het assortiment op naam opzoeken en aan een ZI-nummer koppelen. In de rapporten van Pharmacom staan geen GTIN's. De koppeling tussen GTIN en ZI-nummer maak je dus één keer zelf, en daarna onthoudt de app hem.

1. Druk in Pharmacom het rapport **Apotheek assortiment** of **Overzicht taxebestand** af naar een tekstbestand (`.txt`).
2. Ga naar **Instellingen → Producten → Assortiment** en tik op **Rapport kiezen**. Kies je het rapport bij **CSV kiezen**, dan herkent de app het ook.
3. Je ziet hoeveel artikelen zijn ingelezen. Regels zonder ZI-nummer, zoals dienstverlening, worden overgeslagen.
4. Bij een onbekend doosje tik je op **Aanvullen**. Zoek daarna onder **Zoek in het assortiment** op naam, ZI-, HPK- of RVG-nummer. Kies je een treffer, dan vult de app naam, ZI-nummer, RVG-nummer en verpakkingsgrootte voor je in. Vervallen artikelen staan onderaan.
5. Tik op **Product opslaan**. Vanaf dan herkent de app dit doosje.

Je kunt ook het **Lokaal assortiment** van Brocacef gebruiken. Exporteer het in Brokis naar Excel (`.xlsx`) en kies het bij **Rapport kiezen**. Het artikelnummer in die lijst is het ZI-nummer. Artikelen zonder ZI-nummer (eigen Brocacef-nummers en EAN's) worden overgeslagen. Heb je ook een Pharmacom-rapport ingelezen, dan blijven beide staan: bij hetzelfde ZI-nummer gebruikt de app de gegevens uit Pharmacom, want daar staan ook RVG-, HPK- en intern nummer in. In de Brocacef-lijst staan geen RVG-nummers. Met alleen die lijst koppelt **Koppelen met foto's** dus niet vanzelf, maar krijg je voorstellen op naam om te bevestigen.

**Lijst met GTIN.** Heb je een Excel-lijst met de kolommen **GTIN**, **ZI-nummer** en **naam**, bijvoorbeeld een export uit Pharmacom waar de GTIN en het ZI-nummer bij staan? Kies die dan ook bij **Rapport kiezen**. De app vult het Pharmacom-assortiment ermee aan en herkent een gescand doosje met zo'n GTIN daarna direct, zonder koppelen. Het interne nummer en de verpakking uit de lijst neemt de app over als ze nog ontbraken; RVG- en HPK-nummers uit het rapport blijven staan. Een nieuwe lijst vervangt de GTIN's van de vorige, en een nieuw Pharmacom-rapport houdt ze. Bij **Producten** staat hoeveel artikelen een GTIN hebben. De lijst gaat mee als je het assortiment deelt met het team.

<img src="afbeeldingen/11-assortiment-ingelezen.png" alt="Producten: Pharmacom-assortiment ingelezen, 5 artikelen" width="200"> <img src="afbeeldingen/12-assortiment-zoeken.png" alt="Onbekend doosje aanvullen: zoeken in het assortiment op 'testam'" width="200"> <img src="afbeeldingen/13-assortiment-overgenomen.png" alt="Treffer gekozen: naam, ZI-nummer, RVG-nummer en verpakkingsgrootte zijn ingevuld" width="200">

- Het assortiment zit niet in de back-up. Je eigen koppelingen zitten daar wel in.
- Met een nieuw rapport vervang je het oude assortiment helemaal. Met **Assortiment wissen** haal je het weg.
- Het rapport bevat gegevens uit de G-Standaard en interne notities. Deel het niet en zet het nergens online. Wil je het met collega's delen, gebruik dan het gedeelde assortiment hieronder.

#### Gedeeld assortiment (voor het hele team)

De beheerder kan het ingelezen assortiment delen, zodat het op andere telefoons met één knop binnen is.

- **Delen** (beheerder): lees het Pharmacom-rapport en de Brocacef-Excel in zoals hierboven. Daarna staat er **Delen met het team**. Tik op **Delen** en vul je wachtwoord in. Dat kan ook later: de knop blijft staan zolang er een assortiment op je telefoon staat.
- **Ophalen** (op elke andere telefoon): ga naar **Instellingen → Producten → Assortiment**, tik bij **Assortiment ophalen** op **Ophalen** en laat de beheerder het wachtwoord intikken.

Het wachtwoord wordt nergens bewaard; de app vraagt het elke keer. Heeft de beheerder een nieuwe lijst gedeeld, haal hem dan op dezelfde manier opnieuw op. Zie [beheer.md](beheer.md#gedeeld-assortiment).

### Koppelen met foto's (de AI doet het werk)

Geen zin om elk onbekend doosje met de hand op te zoeken? Laat de AI het doen. Je hebt daarvoor het ingelezen assortiment en de AI-hulp nodig.

1. Fotografeer doosjes of een open lade met de gewone camera van je telefoon. Zorg dat per doosje de **DataMatrix-code** en de **opdruk** (naam, sterkte, verpakking, RVG-nummer) in beeld zijn. Een doosje schuin gefotografeerd, zodat je twee kanten ziet, werkt goed.
2. Ga naar **Instellingen → Producten → Koppelen met foto's** en tik op **Foto's kiezen**. Kies alle foto's tegelijk. Met **Foto maken** maak je er één direct in de app.
3. De app leest de codes. Bij doosjes die hij nog niet kent, leest de AI de opdruk en zoekt de app het middel op in het assortiment. Foto's met alleen bekende doosjes gaan niet naar de AI.
4. Wijzen het **RVG-nummer en de verpakkingsgrootte** samen naar één artikel, dan koppelt de app de GTIN vanzelf. Die zie je onder **Automatisch gekoppeld**. Klopt er een niet, tik dan op **Ongedaan**: dan wordt het een voorstel.
5. Twijfelgevallen komen onder **Voorstellen om te koppelen**: kies het juiste artikel (het beste staat al aangevinkt) en tik op **Koppelen**. Met **Zelf zoeken** zoek je het zelf op; met **Negeren** laat je het voorstel vallen.

Dit gebeurt ook vanzelf tijdens het tellen: bij elke vakfoto leest de AI de opdruk van onbekende doosjes. Onderin het scanscherm zie je dan bijvoorbeeld "1 onbekend product gekoppeld via de opdruk".

- Een product dat je zelf hebt aangevuld, of dat al een ZI-nummer heeft, raakt de app nooit aan.
- Pas je een automatische koppeling zelf aan, dan geldt die daarna als jouw eigen aanvulling.

### Productlijst exporteren

Ga naar **Instellingen → Producten** en tik bij **Exporteren** op **Productlijst als CSV**. Het bestand bevat alle producten met je eigen aanvullingen, en is op een ander toestel weer te importeren.

## 3. Tellen

### Kolom live filmen

1. Tik op een lade en dan op **Linkerkolom** of **Rechterkolom**.
2. Leg de doosjes met de **vierkante code naar boven**. Houd de telefoon **stil** boven een stuk van de kolom, met de codes in beeld. De app maakt dan zelf een scherpe foto. Zie je **Gelukt**, schuif dan door naar het volgende stuk en houd weer stil. Je hoeft nergens op te tikken. Een groen vinkje betekent: herkend en geteld als vol.
   - **Geen code gelezen**: ga iets dichterbij, of zet de zaklamp aan.
   - **+** (oranje, met de melding *Draai doosjes zonder code om, of tik ze aan*): mogelijk een doosje waarvan de code niet boven ligt. Draai het om, of tik erop; dan telt het mee.
   - Een doosje met alleen een gewone streepjescode telt vanzelf mee zodra de app de code twee keer gelezen heeft.
   - **Vervallen** (rood) of **Binnen termijn** (geel): de app meldt het meteen, met een geluid, een label bij het doosje en onderin de naam en de vervaldatum. Rood is alleen voor doosjes die echt vervallen zijn. De termijn stel je in bij Instellingen.
3. Tik op **Kolom klaar**. Heeft een vak nog geen gelezen code, dan vraagt de app om het voorste doosje op te tillen.
4. **Aangebroken doosjes aanwijzen.** Pak elk doosje met een elastiekje op en houd de code **dicht bij de camera**: dichterbij dan bij het filmen, anders denkt de app dat het doosje nog in de lade ligt. Het serienummer zegt precies welk doosje het is. Lag het doosje bij het filmen met de code omlaag, dan telt het nu alsnog mee.
   - **Meteen de tabletten tellen:** haal de strips uit het doosje, leg ze plat onder de camera (kuipjes naar boven) en tik op **Foto maken**. De AI telt de tabletten; pas het aantal zo nodig aan met **−** en **+** en tik op **Aantal opslaan**. Liever zelf tellen? Kies bovenin **Zelf invullen** en vul het aantal in; de app onthoudt je keuze. Zonder AI-hulp vul je het aantal altijd zelf in. Vergist? Tik op **Toch vol**. Liever later? Tik op **Later tellen**.
   - Pak daarna het volgende aangebroken doosje. Klaar, of geen aangebroken doosjes? Tik op **Klaar met aangebroken** of **Geen aangebroken doosjes**.
5. Controleer de aantallen. Onder elk vak staat hoeveel tabletten je in de aangebroken doosjes hebt geteld. Tik op een blokje om vol of aangebroken te wisselen, of gebruik **−** en **+**. Bij een onbekend doosje kies je één keer het product uit het assortiment.
6. Tik op **Kolom opslaan**. De app maakt dan meteen zelf de [vakindeling](#vakindeling) van die kolom. Zijn er aangebroken doosjes waarvan je de tabletten nog niet hebt geteld, dan heet deze knop **Opslaan en strips tellen**.
7. Alleen als er nog doosjes te tellen zijn: pak ze op en tik op **Tellen starten**. Houd eerst de code van het doosje voor de camera, één doosje tegelijk: de app kiest dan zelf het juiste doosje. Leg daarna de strips neer en tik op **Foto maken**, of kies **Zelf invullen** en vul het aantal in. Tik op **Opslaan, volgende**. Met **Later tellen** stop je; de doosjes blijven staan bij **Let op**.

**Per ongeluk terug, of de app valt weg?** Je opname blijft bewaard op de telefoon, maar staat nog niet in de telling. Op de ladekast, in de lade en bij *Telling* zie je welke kolom nog niet is opgeslagen; tik op **Verder** en dan op **Verder gaan**. Met **Opnieuw beginnen** gooi je de opname weg. Ook een aantal tabletten dat je al had ingevuld, staat er nog als je het doosje weer opent.

De app telt alleen doosjes waarvan hij de code leest, of die je zelf aantikt. Een elastiekje zoekt de app niet zelf: dat zit vaak aan de onderkant, of is beige of zwart, en dan is het van boven niet te zien. Bij het filmen gaan er geen beelden naar buiten. Alleen een foto van de strips gaat naar de AI, en pas als je op **Foto maken** tikt.

### Foto per vak (met AI-hulp)

1. Tik bij **Telling** op **Lade scannen**, of zonder ladekast op **Scannen zonder ladekast**. De app vraagt dan eerst om een foto van de **voorkant van de lade**. Houd de letters op de lade in beeld en tik op **Voorkant fotograferen**: de AI leest de letters en maakt er de lade van (bijvoorbeeld *A – C*), met vak 1. Een vaklabel fotograferen kan ook. Hoort de lade bij je ladekast, of kies je liever zelf een vak? Tik op **Zelf kiezen**, vul het vak in (bijvoorbeeld *Lade A-02 – vak 1*) en tik op **Beginnen**.
2. Houd de telefoon stil boven vak 1, met alle doosjes in beeld, en tik op **Foto vak 1**. De app bewaart de foto en gaat vanzelf door naar **vak 2**. Zo fotografeer je elk vak van de lade: één foto per vak. Je hoeft niet te zeggen dat een vak klaar is.
3. Elke vakfoto wordt meteen geanalyseerd, terwijl jij doorgaat met het volgende vak: de codes op de doosjes en, met de AI-hulp, welke doosjes een elastiekje hebben (aangebroken) en welke geen leesbare code hebben. Ziet de AI een **elastiekje**, dan verschijnt er een kaart *Vak 1: aangebroken doosje*. Tik op **Nu tellen**: haal de strips eruit, leg ze onder de camera en maak een foto; de AI telt het losse aantal (zie [Aangebroken doosjes](#4-aangebroken-doosjes)). Na **Aantal opslaan** ga je vanzelf terug naar de lade, bij het vak waar je was. **Later** kan ook; het doosje blijft dan bij *Let op* staan.
4. Alle vakken gehad? Tik op **Lade klaar** (het getal op de knop is het aantal vakfoto's dat nog wacht). Je ziet per vak hoeveel doosjes er zijn, en hoeveel daarvan vervallen zijn of binnen de termijn vervallen. Staan er nog aangebroken doosjes open, dan staat er "… aangebroken doosjes nog tellen" met **Nu tellen**.
5. Tik op **Volgende lade**. Scan je vanuit de ladekast, dan kom je op *Lade klaar* met een knop naar de volgende lade; anders vraagt de app om de voorkant van de volgende lade. Mislukte een analyse (bijvoorbeeld zonder internet)? Tik dan eerst op **Opnieuw proberen**. Via de vaknaam bovenaan kies of maak je altijd zelf een ander vak.

**Elk doosje telt één keer per lade.** Staat een doosje ook op de foto van het vak ernaast, dan telt het niet nog eens. Voor doosjes zonder leesbare code neemt de app per product het hoogste aantal dat op één foto te zien is. Ligt hetzelfde product op twee plekken in de lade, zorg dan dat de codes leesbaar zijn, anders kan de app te weinig tellen.

### Vakindeling

De app maakt de vakindeling van een lade zelf, zodra je een gefilmde kolom opslaat of een lade met foto's afrondt. Elke combinatie van stofnaam of merknaam, sterkte en fabrikant krijgt één vak. Na het filmen staan de vakken in de volgorde van de kolom: achterin de lade boven, voorin onder. De app berekent dat uit welke codes samen in beeld waren. Film daarom rustig, met steeds een deel van het vorige stuk nog in beeld. Je mag voor de lade staan of ernaast: de app ziet zelf of de kolom van boven naar beneden of van links naar rechts door het beeld loopt. Bij het nakijken staat wat er **achterin** en **voorin** ligt. Klopt dat niet, tik dan op **Omdraaien**; de app onthoudt dat per kolom. Heen of terug filmen maakt niet uit. Bij foto's volgt de app de schotjes; zijn die niet te zien, dan staan de vakken op alfabet.

- **Volgende keer scannen:** alleen nieuwe middelen krijgen er een vak bij. Bestaande vakken blijven bestaan, ook als ze leeg zijn, met de namen die je zelf hebt ingevuld.
- **Volgorde klopt niet?** Film de kolom opnieuw. De app zet de vakken dan op de plek waar de doosjes liggen, ook als je ze eerder zelf had versleept. Een vak dat niet gefilmd is, blijft achter het vak waar het al achter lag.
- **Aantal aanpassen:** tik op een vak en dan op **Aanpassen**. Zet het aantal vol en aangebroken goed, vul zo nodig de losse tabletten in en tik op **Opslaan**.
- **Vervallen middel weggegooid:** tik op het vak en dan twee keer op **Weggegooid**. De voorraad van dat middel in deze lade wordt 0, ook voor doosjes die nog niet vervallen zijn. Het vak blijft staan. Gooi je maar een deel weg, gebruik dan **Aanpassen**.
- **Vak heet "Onbekend (GTIN …)"?** Tik op het vak en dan op **Product kiezen**. Dat hoeft maar één keer: het vak krijgt meteen de goede naam en de app herkent die doosjes voortaan. Sommige fabrikanten gebruiken meer dan één GTIN voor hetzelfde middel, terwijl in de lijst er maar één staat. De nul vooraan is geen fout: de app zoekt met en zonder.
- **Onbekend doosje:** daar maakt de app geen vak voor. Koppel eerst het product. Bij de volgende scan komt het vak er vanzelf bij, of je tikt in de lade op **Vak toevoegen** (of **Vakindeling voorstellen**, als de lade nog geen vakken heeft).
- **Klopt het niet?** Open **Vakindeling bewerken**. Met **Voorstel uit de laatste scan** maak je de indeling helemaal opnieuw.
- **Hetzelfde middel in beide kolommen** krijgt één vak, in de kolom die je het eerst filmde.

Het vak waar de app na je laatste foto naartoe ging, is nog leeg; dat ruimt **Lade klaar** weer op. De vakfoto's worden op de telefoon bewaard tot de analyse gelukt is. Sluit je de app halverwege een lade, dan zijn ze er bij het openen nog: onderin staat hoeveel vakfoto's nog wachten, en je gaat gewoon verder of tikt op **Lade klaar**.

<img src="afbeeldingen/14-ladekast.png" alt="Ladekast: alle laden met hun status, en de knop Verder met lade A-02" width="200"> <img src="afbeeldingen/15-lade-open.png" alt="Uitgeschoven lade A-02 met per middel een vak: volle en aangebroken doosjes en een waarschuwing voor de vervaldatum" width="200">

**Kleuren in de ladekast:** een gele rand, een klokje op het front en de gele chip *Vervalt* betekenen dat een doosje binnen de ingestelde termijn vervalt; rood (een verbodsteken op het front, *Vervallen* bij het vak) betekent dat het al vervallen is.

**Een brede kast?** Een ladekast kan tot 14 rijen hoog en 26 kolommen breed zijn. Bij meer dan 8 kolommen veeg je in het overzicht opzij naar de volgende kolommen. Een bestaande kast maak je breder bij **Instellingen → Raster aanpassen**.

**Ladekast een eigen naam geven?** Ga naar **Instellingen**, kies bij de kast **Naam aanpassen** en vul bijvoorbeeld *Balie* in. De ladenummers en je tellingen veranderen niet. Laat je het veld leeg, dan kiest de app weer een naam, zoals *Ladekast 1*. Twee kasten kunnen niet dezelfde naam hebben.

**Ladekast verwijderen?** Ga naar **Instellingen**, kies bij de kast **Ladekast verwijderen** en bevestig. De laden, de vakindeling en de foto verdwijnen; dat kun je niet ongedaan maken. Je tellingen blijven bewaard bij **Telling**, met *(oude kast)* achter het ladenummer.

**Even weg tijdens het scannen?** Tik linksboven op de pijl terug. Op de ladekast staat dan **Verder met lade …**: daarmee ga je verder bij het vak waar je was.

Een vak met een eigen naam (dus niet *Lade … – vak …*) scan je zoals vroeger live: houd de telefoon boven het vak, elke gelezen code krijgt een kader, en met **Vak klaar** kies je het volgende vak. Zo'n vak begin je bij **Telling → Per vak → Ander of nieuw vak scannen**. Daarvoor gelden ook de punten hieronder.

<img src="afbeeldingen/03-scan-start.png" alt="Scanscherm vraagt om een foto van de voorkant van de lade" width="200"> <img src="afbeeldingen/04-scan-vak.png" alt="Scanscherm met de knop Foto vak 1" width="200"> <img src="afbeeldingen/05-lade-klaar.png" alt="Na Lade klaar: per vak het aantal doosjes en de waarschuwingen voor de vervaldatum" width="200">

- **Rood of geel kader:** rood is vervallen, geel betekent dat de vervaldatum binnen de ingestelde termijn valt. Onderin verschijnt een kaart met de naam, de vervaldatum en het lot. Bij *Vervalt binnen …* verdwijnt die na 3 seconden; *Vervallen* blijft staan tot je op **Doorgaan** tikt. De termijn stel je in bij Instellingen.
- **Al gescand:** dezelfde code nog eens in beeld telt niet dubbel; je ziet kort "Al gescand".
- **Geluid en trillen** zet je rechtsboven aan of uit.
- **Al gescand in een ander vak?** Dan kies je *verplaatsen* of *negeren*.
- **Alleen een streepjescode (EAN), geen DataMatrix?** De app vraagt per doosje "+1?".
- **Doosje zonder leesbare code** (op zijn kant): de AI probeert het aan de opdruk te herkennen. Lukt dat niet, dan zie je een oranje gestippeld kader en onderin "Draai het doosje om": draai het om en scan de code.

## 4. Aangebroken doosjes

Aangebroken doosjes (met elastiekje, of door jou zo gemarkeerd) moet je nog natellen. Ze staan in **Let op**.

1. Open **Let op**. Onder **Tellen** staan de aangebroken doosjes. Onder **Vol of aangebroken** staan de doosjes waar de AI niet zeker van was: kies daar **Vol** of **Aangebroken**.
2. Tik op een aangebroken doosje. Haal de strips uit het doosje en leg ze plat neer, kuipjes naar boven.
3. Tik op **Foto maken**. De AI telt de tabletten op de foto. Leg alle strips in één keer in beeld.
4. Klopt het aantal niet? Pas het aan met **−** en **+**, of maak een nieuwe foto. Tik op **Aantal opslaan**.
5. Zonder AI-hulp vul je het aantal met de hand in.

Tellen in het doosje zelf (zonder de strips eruit te halen) kan niet: de AI ziet de tabletten dan niet betrouwbaar.

Kwam je hier via **Nu tellen** na een lade? Dan zie je alleen de doosjes van die lade, en bovenaan staat **Volgende lade** om verder te scannen.

<img src="afbeeldingen/06-controleren-lijst.png" alt="Let op: te tellen en te beoordelen doosjes" width="200"> <img src="afbeeldingen/07-strips-tellen.png" alt="Strips tellen: de AI telde 7 stuks" width="200">

## 5. Verwerken in Pharmacom

1. Open **Telling → Per product**. Je ziet één regel per ZI-nummer, met het aantal **volle verpakkingen** en **losse stuks**. Staan er genoeg losse stuks voor een volle verpakking, dan rekent de app die om.
2. Tik op het **ZI-nummer**, het aantal **verp.** of **los** om het te kopiëren, en plak het in Pharmacom. Heb je een inventarisatie-overzicht ingelezen, dan staat er **Doelstand** boven het aantal: de stand die in Pharmacom hoort te staan. Die kan lager zijn dan wat je hebt geteld (zie hieronder).
3. Vink de regel af. Wijzigt de telling daarna nog, dan komt de regel terug met "gewijzigd na verwerken".
4. **Open punten** laat zien wat nog moet: te tellen, twijfel, zonder code of geen ZI-nummer.
5. Wil je alles in Excel? Tik op **Exporteren** (CSV, of kopiëren voor Excel).
6. Is alles verwerkt, tik dan op **Telling afronden**. De telling is dan alleen-lezen. Je kunt hem later weer heropenen.

<img src="afbeeldingen/08-overzicht-per-product.png" alt="Overzicht per product met volle en losse aantallen" width="260">

### Vergelijken met de voorraad in Pharmacom

Zo zie je meteen waar de telling afwijkt van wat Pharmacom denkt dat er ligt.

1. Druk in Pharmacom het rapport **Inventarisatie-overzicht** af naar een tekstbestand (`.txt`).
2. Open **Telling → Per product** en klap **Vergelijken met Pharmacom** open. Tik op **Inventarisatie kiezen**. Kies je het rapport per ongeluk bij Producten, dan herkent de app het ook.
3. Kies bij **Lokaties in deze telling** welke plekken je hebt geteld, bijvoorbeeld alleen **LK ladekast**. De app stelt zelf een keuze voor: de lokaties waar de getelde producten in Pharmacom staan. Wat op een andere lokatie staat, telt niet mee.
4. Onder elk product staat nu bijvoorbeeld *Pharmacom 3 verp. + 12 · −1 verp. · −12 los*. Het verschil is **telling min Pharmacom**: −1 betekent dat je er één minder hebt geteld dan Pharmacom denkt.
5. Met het filter **Verschil Pharmacom** zie je alleen de afwijkingen. Onderaan staat **In Pharmacom, niet geteld**: artikelen met voorraad op de gekozen lokaties die je niet hebt gescand. Niet gescand betekent niet nul: zoek ze eerst op. **Alleen op recept, niet geteld** is geen verschil.
6. Onder **Verrekend met recept** staan de producten waarbij een overschot is weggestreept tegen een recept. Loop die lijst na: er kan een echt overschot achter schuilgaan.
7. Onder **Handmatig bekijken** staan de producten waarbij de app twijfelt, met de reden erbij.

**Vervallen.** Een doosje dat over de datum is, telt niet mee in de doelstand: je ziet het meteen als verschil, bijvoorbeeld *−1 verp. · 1 verp. vervallen*. Heb je het al afgeboekt in Pharmacom, dan staat er *gelijk*. Ligt er ook iets klaar voor een recept, dan kan de app niet zien welk doosje dat is en vraagt hij je zelf te kijken.

**Op recept.** Bij het aanslaan van een recept gaat de voorraad in Pharmacom meteen omlaag. Ligt het doosje dan nog in de lade, dan tel je er één te veel. De app streept dat overschot weg tegen *op recept*: *gelijk · 1 verp. ligt klaar voor recept*. Wat op recept staat en niet in de lade ligt, is **in bestelling** en geen tekort. Een tekort verandert nooit door *op recept*.

| Geteld | Pharmacom | Op recept | Uitkomst | Doelstand |
| --- | --- | --- | --- | --- |
| 1 verp. | 0 | 1 verp. | gelijk, 1 verp. ligt klaar | 0 |
| 3 verp. | 1 verp. | 1 verp. | +1 verp., 1 verp. ligt klaar | 2 verp. |
| 1 verp. | 2 verp. | 1 verp. | −1 verp., 1 verp. in bestelling | 1 verp. |

**Handmatig bekijken.** Hier komt een product als de verpakking of eenheid niet overeenkomt, als er meerdere interne nummers of lokaties bij horen, als het niet via het interne nummer is gekoppeld, als het niet in Pharmacom is gevonden, of als er nog open punten zijn. Zonder AI-hulp zijn gescande doosjes *niet beoordeeld* tot je bij **Let op** kiest voor vol of aangebroken. Kan de app geen betrouwbare doelstand uitrekenen, dan is het aantal niet te kopiëren.

Hoe vindt de app het artikel in Pharmacom? Eerst via het interne Pharmacom-nummer en het ingelezen **Pharmacom-assortiment** (zie hoofdstuk 2). Lukt dat niet, dan via het RVG-nummer met dezelfde verpakkingsgrootte, en anders via precies dezelfde naam. Bij twijfel koppelt de app niet. In de details van een product zie je hoe het gekoppeld is. Lees daarom liefst ook een volledig **Apotheek assortiment** in.

- Het inventarisatie-overzicht blijft alleen op deze telefoon en zit niet in de back-up. Met een nieuw rapport vervang je het oude.
- Zet je ze aan bij **Exporteren → Kolommen kiezen**, dan gaan de Pharmacom-stand, het verschil en de **doelstand** ook mee in de CSV. De kolommen *Geteld* bevatten wat je hebt geteld; neem die niet over in Pharmacom als er een doelstand is.

### Koppelen met Ladescan voor pc

1. Klik op de pc op **Telefoon koppelen**. Er verschijnt een QR-code, vijf minuten geldig.
2. Ga op de telefoon naar **Instellingen → Koppelen met de pc** en tik op **QR-code op de pc scannen**. Gebruik niet de gewone camera-app.
3. Tel gewoon. Binnen een paar seconden staat het op de pc.

De telefoon hoeft niet op dezelfde wifi te zitten; mobiele data is genoeg. Valt het internet weg, tel dan door: de pc wordt daarna vanzelf bijgewerkt. Na het opnieuw openen van de app of het programma gaat de koppeling verder. De telefoon blijft gekoppeld, ook de volgende dag, tot je **Ontkoppelen** kiest of een andere telefoon koppelt met **Andere telefoon koppelen**. De vorige gaat er pas af als de nieuwe zich heeft gemeld. Alleen na negentig dagen zonder gebruik koppel je opnieuw. Stond de pc langer dan een dag uit? Open dan Ladescan even op de telefoon; de telling komt dan alsnog.

Geen internet? Tik op **Telbestand opslaan**, zet het bestand zelf over (bijvoorbeeld met een usb-kabel) en kies op de pc **Telbestand openen**. Wat er precies wordt verstuurd, staat in [Privacy](privacy.md).

De pc-versie installeren en bijwerken staat in de [korte handleiding voor de pc](pc-assistentes.md).

### Controleren en goedkeuren op de pc

1. Klik op **Overzicht ophalen**, **vlak voor je begint met tellen**. Ladescan laat Pharmacom Classic het inventarisatie-overzicht maken en downloadt het in Pharmacom Nieuw. Aan de voorraad verandert niets.
   - **Pharmacom Nieuw** moet open staan en ontgrendeld zijn; geminimaliseerd mag. Is het vergrendeld, dan zegt Ladescan dat; ontgrendel het en klik opnieuw.
   - **Pharmacom Classic** staat op het hoofdmenu of op *Voorraad per geneesmiddel*. Staat het dicht en heb je je code bewaard bij *Instellingen*, dan opent en sluit Ladescan het zelf.
   - Je kunt intussen in een ander programma doorwerken. Klik je een van de twee Pharmacom-vensters aan, dan stopt Ladescan.
   - Ladescan leest alleen het overzicht in dat net is gemaakt, nooit een ouder. Lukt het niet, kies het dan zelf met **Overzicht kiezen**: dat opent de map `C:\PPCOMM`; de overzichten beginnen met `LOG`.
   - Is het overzicht ouder dan het begin van de telling, of ouder dan 2 uur, dan waarschuwt Ladescan als je de opdracht maakt.
2. Het **assortiment** hoef je niet te kiezen. De pc gebruikt de lijst die je deelt: die komt binnen zodra je de telefoon koppelt en wordt bij het openen en daarna elk uur bijgewerkt. Staat op de telefoon geen toegangstoken, klik dan op **Assortiment ophalen met wachtwoord**. Werk je zonder gedeelde lijst of zonder internet, lees het assortiment dan in bij **Instellingen → Assortiment uit een bestand inlezen**. Zonder assortiment komen veel producten bij *Handmatig bekijken*.
3. Welke lokaties je hebt geteld, bepaalt Ladescan zelf: de plekken waar de gescande producten in Pharmacom staan. Heb je er een paar van een andere plek bij geteld, zoals de koelkast, dan staan die bij *Handmatig bekijken*. Klik daar op **KK is ook geteld** als je die plek helemaal hebt geteld.
4. Loop de tabbladen na:
   - **Verschillen**: zeker verschil, goed te keuren.
   - **Gelijk**: niets te doen.
   - **Verrekend met recept**: er ligt meer dan in Pharmacom staat, maar dat ligt klaar voor een recept.
   - **Niet geteld**: staat in Pharmacom, maar is niet gescand. Dit wordt nooit vanzelf 0.
   - **Handmatig bekijken**: Ladescan twijfelt; de reden staat erbij. Deze regels kun je niet goedkeuren.
   - **Verwerkt**: wat de autorunner in Pharmacom heeft geboekt, of waarvan je het zelf moet nakijken. Een geboekte regel verdwijnt uit *Verschillen*. Scan je daarna nog een doosje, of is er na een nieuw overzicht weer een verschil, dan komt hij terug.
5. Keur regels één voor één goed, of vink ze aan en klik op **Selectie goedkeuren**. Bij meer dan 3 verpakkingen verschil vraagt Ladescan het nog een keer. Verandert daarna de telling of de stand in Pharmacom, dan vervalt de goedkeuring.
6. Klik op **Opdracht maken**. De goedgekeurde regels worden vastgelegd op de pc. Per regel staat erbij hoe je boekt: **HI** met de nieuwe stand en **VV** met het aantal dat vervallen is (volle verpakkingen, losse stuks, dan **A** van Af). Staan ze er allebei, doe dan eerst HI. In Pharmacom verandert er nog niets.

**Opiaten** gaan nooit mee in een opdracht. Lokatie **OW** staat bij **Instellingen → Opiaten** vanzelf aan. Staan er ook op een andere lokatie opiaten, wijs die daar dan aan of vul de interne nummers in. Staat een aangewezen lokatie niet in het overzicht, dan kun je geen opdracht maken: Ladescan raadt niet op naam.

### De autorunner

De autorunner werkt de regels van een opdracht af in **Pharmacom Classic**. De **proefronde** zoekt elk artikel op, drukt op M en gaat met Esc weer terug; er wordt niets ingevuld of gewijzigd. **Start** boekt echt, en kan pas na een geslaagde proefronde. Een opdracht mag zoveel regels hebben als je wilt. Regels die in de proefronde niet klopten, slaat hij over.

1. Vul één keer bij **Instellingen → Inloggen in Pharmacom Classic** je code in, met hoofdletters zoals in Pharmacom. Staat Pharmacom dicht als je op Proefronde of Start klikt, dan opent Ladescan het via de snelkoppeling *Pharmacom Classic* op het bureaublad, logt in, zoekt het goede scherm en sluit het na de ronde weer af. Dat gebeurt op de achtergrond.
   Zonder bewaarde code, of als Pharmacom al openstaat: open zelf *Voorraad per geneesmiddel* en zet zoeken vast op intern nummer met Shift + F2. Laat één venster openstaan, zo groot mogelijk. Ladescan laat het dan ook na de ronde open.
2. Open in Ladescan de opdracht en klik op **Proefronde**.
3. Je kunt intussen in een ander programma doorwerken. Laat Pharmacom op de achtergrond openstaan: haal je het naar voren of minimaliseer je het, dan stopt de autorunner meteen. De toets **Pause** is de noodstop.
4. Onder **Uitslag per regel** zie je wat klopte. *Tussendoor veranderd, opnieuw tellen* betekent dat de voorraad op het M-scherm niet meer gelijk is aan je overzicht.
5. Klopt alles, klik dan op **Start**. De autorunner boekt **HI** met de nieuwe stand en **VV** met het vervallen aantal, meteen na het interne nummer en M. Hij leest de voorraad na de laatste boeking niet terug. Bij VV laat hij *Afboeken per charge* op **N** staan en de groothandel leeg.

Pharmacom vraagt aan het eind *Akkoord (J/N)*. De autorunner drukt alleen op J als die vraag onderin staat en alle ingevulde aantallen kloppen. Staat er bij een regel *Niet zeker of dit is geboekt*, zoek het artikel dan zelf op in Pharmacom. Die regel voert hij niet nog een keer uit.

Stopt hij halverwege, kijk dan welk scherm er in Pharmacom openstaat. Sluit een open boeking met Esc, niet met J. De autorunner drukt na het stoppen zelf niets meer in.

Een opdracht die je niet meer nodig hebt, open je en haal je weg met **Opdracht verwijderen** (twee keer klikken). Is er nog niets van geboekt, dan komen de artikelen weer vrij voor een nieuwe opdracht. Is er al iets geboekt, dan blijft die boeking bij **Verwerkt** staan en kan Ladescan het artikel niet per ongeluk nog een keer boeken. In Pharmacom draait verwijderen niets terug.

Een opdracht ouder dan 2 uur start hij niet. Een ronde die al loopt, maakt hij wel af; de voorraad van elk artikel vergelijkt hij pas vlak voor het boeken. Artikelen op meer lokaties, halve stuks, 1000 of meer verpakkingen en opiaten boek je zelf.

Bij **Instellingen** staan ook de grenzen (2 uur, 3 verpakkingen), de bewaartermijn, de stand **Geen internet** en **Alles wissen**.

## 6. Back-up

Alles staat alleen op de telefoon. Gaat de telefoon stuk of wis je de browser, dan ben je de tellingen kwijt. Maak daarom regelmatig een back-up. De app herinnert je eraan.

1. **Instellingen → Gegevens → Back-up maken.** Er wordt een bestand opgeslagen, bijvoorbeeld in Downloads. Zet het op een veilige plek van de apotheek.
2. Terugzetten: **Gegevens → Back-up terugzetten**, kies het bestand. Je ziet eerst wat er verandert, daarna kies je **Overschrijven**.

De back-up bevat de tellingen, instellingen en je eigen productaanvullingen. Er zitten **geen foto's** en **geen toegangstoken** in.

Op hetzelfde scherm:

- **Vaste opslag**: vraag de browser om je gegevens niet weg te gooien als de telefoon vol raakt.
- **Opruimen**: verwijder oude foto's om ruimte te maken.

<img src="afbeeldingen/09-gegevens-backup.png" alt="Gegevens: opslag, back-up en opruimen" width="260">

## 7. Veelvoorkomende problemen

| Probleem | Oplossing |
| --- | --- |
| **Camera blijft zwart** of "camera wordt al gebruikt" | Sluit andere apps die de camera gebruiken (videobellen, camera-app). Tik op **Opnieuw proberen**. |
| **Geen toestemming voor de camera** | Geef de app of de browser toegang tot de camera in de instellingen van de telefoon en open de app opnieuw. |
| **Codes worden slecht gelezen** | Zorg voor genoeg licht, houd de telefoon 15–25 cm boven het vak, en kies eventueel een andere achtercamera bij **Instellingen → Geavanceerd → Camera**. |
| **"Verbinding testen" mislukt** | Kijk of het Worker-adres en het token goed zijn ingevuld (zonder spatie). Werkt het nog steeds niet, vraag de beheerder of het token is gewisseld. |
| **Geen internet** | Tellen gaat gewoon door. Vakfoto's wachten in de wachtrij (maximaal 50) en worden later verstuurd. |
| **Doosje heeft geen naam / ZI-nummer** | Het staat niet in de productlijst. Vul het zelf aan of importeer een nieuwere lijst. |
| **Melding "Er ging iets mis … Je telling is bewaard"** | Wat je al geteld hebt is bewaard. Probeer het opnieuw. Blijft het gebeuren, open dan **Instellingen → Diagnose**, tik op **Kopiëren** en stuur het naar de beheerder. Er staan geen foto's of tokens in. |
| **Telefoon raakt vol** | **Gegevens → Opruimen**. Zet ook **Vaste opslag** aan. |

<img src="afbeeldingen/10-diagnose.png" alt="Diagnose: versie, AI-wachtrij en logboek" width="260">
