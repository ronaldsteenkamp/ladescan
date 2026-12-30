# Wijzigingen

Alle noemenswaardige wijzigingen in Ladescan. Versienummers volgen [semver](https://semver.org/lang/nl/):
`MAJOR.MINOR.PATCH`: major bij wijzigingen die gegevens of werkwijze breken, minor bij nieuwe functies, patch bij herstel.

De Worker (`/worker`) heeft eigen tags: `worker-vX.Y.Z`.

## [1.6.0] – 2026-12-30

### Toegevoegd

- **Pc: goedkeuren bij *Uitlopend*, *Handmatig bekijken*.** Staat rubriek 10 op een andere letter dan J, zoals T, dan kun je dat per artikel of in één keer goedkeuren. Ladescan kan die artikelen daarna ook op U zetten. Opiaten en twijfelgevallen blijven handwerk.

## [1.5.3] – 2026-12-30

### Hersteld

- **Pc: Uitlopend stopte bij artikelen met voorraad 0.** Pharmacom gooit de assortimentsgegevens van zo'n artikel weg zodra rubriek 10 op U staat; daarna staat er alleen nog een J in een leeg formulier. Ladescan zet er dan opnieuw U neer en loopt met Enter door de rest, zodat de U blijft staan. De lokatie wordt daarbij 000, zoals Pharmacom voorstelt.

## [1.5.2] – 2026-12-30

### Hersteld

- **Pc: Uitlopend stopte bij oude artikelen met lege velden**, zoals *Gefixeerd*. Ladescan leest nu alleen rubriek 10, en kijkt van de rest alleen of die gelijk blijft.

## [1.5.1] – 2026-12-30

### Hersteld

- **Pc: de ronde stopte bij een artikel zonder assortimentsgegevens.** Pharmacom opent dan na F10 een leeg formulier. *Alleen controleren* sluit dat met Esc en gaat door. *Op uitlopend zetten* vult het in: U bij rubriek 10, en met Enter overal wat Pharmacom zelf voorstelt. Staat er iets anders dan verwacht, dan slaat Ladescan niets op. *Gewenste voorraad* slaat zo'n artikel over.

## [1.5.0] – 2026-12-30

### Toegevoegd

- **Pc: onderdeel *Uitlopend*.** Open een Excel-lijst met ZI-nummers of voeg zelf een artikel toe. Ladescan zoekt het artikel in Pharmacom op en leest wat er bij rubriek 10 staat. Wat op J staat, kan daarna op U. Aan de voorraad en de bestelwaarden verandert niets. Artikelen buiten het assortiment, twijfelgevallen en opiaten doen niet mee.

## [1.4.0] – 2026-12-29

### Toegevoegd

- **Telefoon: vraag naar de extra voorraad.** Sla je een kolom op, dan vraagt de app eerst of je de extra voorraad in de bovenste of onderste lade hebt gecontroleerd. Bij *Nog niet* wordt er niets opgeslagen en kun je de doosjes er nog bij zetten.

### Hersteld

- **Esc sluit een venster altijd.** Drukte je er heel snel op nadat het venster verscheen, dan gebeurde er soms niets.

## [1.3.1] – 2026-12-29

### Verwijderd

- ***Hulp en contact*:** de zin over het meesturen van patiëntgegevens.

## [1.3.0] – 2026-12-29

### Toegevoegd

- **Pc: sorteren op voorraad in Pharmacom.** Klik bij *Controleren* op de kolomkop *Pharmacom*: de hoogste voorraad komt bovenaan, en van daaruit pas je de gewenste voorraad aan. Nog een klik zet de laagste bovenaan, daarna staat alles weer op naam.

### Gewijzigd

- **Telefoon: de volledige artikelnaam, net als op de pc.** In de lade, bij het filmen en nakijken, bij *Strips tellen* en bij een vak staat nu de hele naam in plaats van alleen middel, sterkte en merk. Lange namen worden nergens meer afgekapt. Kent de productlijst het product niet, of heb je het vak zelf anders genoemd, dan blijft staan wat er stond.

### Hersteld

- **Pc: letters van Pharmacom betrouwbaarder lezen.** Windows maakte felle randjes van letters soms zwart, waardoor vooral een 1 onleesbaar kon zijn en de ronde stopte. Ladescan rekent het beeld nu overal zelf om, zoals het bij *Gewenste voorraad* al deed. Bij twijfel stopt hij nog net zo snel als eerst.

## [1.2.1] – 2026-12-29

### Verwijderd

- **Telefoon: de melding *Rechterkolom nog niet geteld. Film hem nog.*** (en die voor de linkerkolom) in de open lade. De halve stip in de ladekast laat nog steeds zien welke kant klaar is.

## [1.2.0] – 2026-12-29

### Toegevoegd

- **Pc: gewenste voorraad vanuit *Niet geteld*.** Klik op een artikel om een wens in te vullen of te wijzigen, net als bij *Gelijk* en *Verwerkt*. Aan de voorraad verandert niets.

### Verwijderd

- **Telefoon: een kolom als leeg aanmerken.** De knop en de melding *Linkerkolom/Rechterkolom is leeg* zijn weg, in de lade en na het filmen. Een kolom die je niet filmt, blijft *nog niet geteld*. Wat al als leeg was aangemerkt, blijft geteld.

## [1.1.1] – 2026-12-29

### Hersteld

- **Pc: verwerken stopte bij crèmes en zalven** (verpakking in G) met *Onverwacht scherm: boeking HI, stap 4 verscheen niet*. Er werd dan niets verkeerd geboekt. Correcties en vervallen artikelen in G worden nu gewoon verwerkt.

## [1.1.0] – 2026-12-29

### Toegevoegd

- **De badge van de maker** staat bij *Instellingen → Hulp en contact*, op de telefoon en de pc, en op het welkomstscherm van de telefoon. Op de telefoon opent een tik erop een e-mail met het versienummer al ingevuld.

### Gewijzigd

- **Halve lades tellen voor een half mee** in de voortgang onder de ladekast: vier halve maken twee hele. Het percentage en de balk lopen mee.

## [1.0.0] – 2026-12-29

De eerste volledige versie. Er verandert niets aan je gegevens of back-ups.

### Toegevoegd

- **Telefoon: het BENU-logo** staat in de kop van de ladekast.

## [0.10.0] – 2026-12-29

### Gewijzigd

- **Pc: de autorunner werkt veel sneller.** Hij leest alleen het deel van het scherm dat is veranderd, gaat door zodra het volgende scherm er staat en typt sneller. Elk scherm wordt nog steeds gecontroleerd, en vlak voor en na het opslaan drie keer.
- **Pc: *Gewenste voorraad* opent een artikel één keer minder.** Is er volgens het overzicht iets te wijzigen, dan opent Ladescan *Stamgegevens* meteen om te wijzigen. Staat het al goed, dan gaat hij weg met Esc, zonder iets in te vullen.
- **Pc: na elke boeking kijkt Ladescan even of er nog een bestelvraag komt** voordat hij verdergaat.

## [0.9.0] – 2026-12-29

### Toegevoegd

- **Pc: gewenste voorraad invullen vanuit de telling.** Klik bij *Gelijk*, *Verrekend met recept* of *Verwerkt* op een middel. In de kolom *Gewenste voorraad* staat wat er al gewenst is.

## [0.8.0] – 2026-12-29

### Toegevoegd

- **Pc: *Gewenste voorraad* voor meer artikelen tegelijk instellen,** zonder maximum. Ladescan leest elk artikel na het opslaan terug voordat hij verdergaat. Bij iets onverwachts stopt de hele ronde: wat klaar is blijft staan, en de rest blijft *Goedgekeurd*. Staan er twee wensen voor hetzelfde artikel tussen, dan begint hij niet.
- **Pc: bij een telling een middel afwijzen.** Het blijft bij *Verschillen* staan, maar komt niet in een opdracht. *Terugzetten* kan altijd. Verandert de telling of de stand in Pharmacom, dan beoordeel je het opnieuw.

## [0.7.3] – 2026-12-29

### Opgelost

- **Telefoon: haal je bij *Gewenste voorraad* het hele getal weg, dan blijft het veld actief.** Je kunt meteen een nieuw getal typen.

## [0.7.2] – 2026-12-29

### Opgelost

- **Telefoon: *Gewenste voorraad* verspringt niet meer** als je het minimum of *Aanvullen tot* aanpast.
- **Telefoon: tik je op het aantal, dan wordt het niet meer geselecteerd.** De cursor komt achter het getal te staan, en het menu met knippen, kopiëren en vertalen blijft weg.

## [0.7.1] – 2026-12-29

### Opgelost

- **Pc: stelt Pharmacom na een correctie een bestelling voor, dan stopt de autorunner niet meer.** Hij zet het aantal op 0, bestelt dus nooit zelf, en kijkt daarna na of de correctie is geboekt. Wat Pharmacom wilde bestellen, staat in een lijstje bij de opdracht en bij *Verwerkt*.

## [0.7.0] – 2026-12-28

### Toegevoegd

- **Telefoon: *Gewenste voorraad*.** Tik in de open lade op een vak en dan op *Gewenste voorraad*. Vul het minimum in en tot hoeveel doosjes er aangevuld moet worden, of kies onder *Meer* een vaste hoeveelheid en een reden. Op het vak staat dan bijvoorbeeld *gewenst: 2–5*. De wens geldt per merk, staat los van de telling en blijft bij een nieuwe telling staan. Met een ingelezen overzicht zie je ook hoe het nu in Pharmacom staat.
- De gewenste voorraad gaat versleuteld mee naar de pc, ook als er geen telling loopt, en komt in het telbestand en in de back-up van de telefoon, zonder artikelnamen. Oude back-ups en telbestanden blijven leesbaar.
- **Pc: onderdeel *Gewenste voorraad*,** ook zonder telling te openen. Per middel staat er hoe het nu in Pharmacom staat, wat je wilt en de status. Je vult ontbrekende waarden aan, keurt goed of af, of maakt hier zelf een wens via het overzicht. Een wijziging laat de goedkeuring vervallen. Is niet zeker om welk artikel het gaat, dan staat hij bij *Handmatig bekijken*, met de reden.
- **Pc: bewaking.** Heb je een wens in Pharmacom ingesteld en staat er in een nieuwer overzicht iets anders, dan wordt de status *Overschreven*, met datum, waarde en hoe vaak dat al is gebeurd. Na een half jaar vraagt Ladescan of je de wens nog wilt.
- **Pc: *Instellen in Pharmacom*.** De autorunner past voor goedgekeurde wensen het minimum, de bestelwijze en de bestelhoeveelheid aan in Pharmacom Classic. Hij leest eerst, wijzigt alleen wat afwijkt, leest na het opslaan alles terug en toont de oude en nieuwe waarden. *Opnieuw instellen* doet dat voor overschreven wensen, *Alleen controleren* leest alleen. Instellen kan voorlopig met één artikel tegelijk. Zelf aanpassen kan ook; klik dan op *Zelf aangepast*.
- Het inventarisatie-overzicht wordt nu met de bestelwijze en de bestelhoeveelheid ingelezen.

## [0.6.1] – 2026-12-28

### Gewijzigd

- **Pc: Ladescan opent meteen schermvullend.** De taakbalk blijft zichtbaar, zodat je naar Pharmacom kunt wisselen.

## [0.6.0] – 2026-12-28

### Gewijzigd

- **Een lade telt pas mee als beide kolommen geteld zijn.** Is er één geteld, dan staat de lade op *Half geteld*, met een halve stip aan de kant die klaar is. Dit geldt ook voor een telling die al loopt: lades met één gefilmde kolom gaan terug naar half. De aantallen veranderen niet.

### Toegevoegd

- **Een lege kolom kun je als leeg aanmerken,** in de lade of na het filmen, en ook weer terugdraaien.

## [0.5.1] – 2026-12-28

### Opgelost

- **Pc: Ladescan vindt nieuwe versies nu wel.** GitHub verwijst een download door naar een ander adres, en dat volgde de updatecontrole niet. Versie 0.4.1 en 0.5.0 kunnen zichzelf daardoor niet bijwerken: installeer deze versie één keer met de hand (download **Ladescan.exe** hieronder, sluit Ladescan, open het bestand en klik op **Installeren**). Daarna werkt *Bijwerken*.
- Pc: de updatecontrole gebruikt de proxy uit de instellingen van Windows, ook als die via een script is ingesteld.

## [0.5.0] – 2026-12-28

### Toegevoegd

- **Telefoon en pc: *Hulp en contact* bij *Instellingen*,** met de contactpersoon voor vragen, foutmeldingen en verbeterpunten.

### Gewijzigd

- **Telefoon: nog maar één manier van tellen, door een kolom te filmen.** *Foto per vak* is weg, met alles wat erbij hoorde: de voorkant van de lade fotograferen, vakken live scannen, de vakkiezer en *Lade klaar*. Bestaande tellingen, vakken, doosjes en foto's blijven staan, en oude back-ups zijn nog in te lezen.
- **Telefoon: drie tabs, *Ladekast*, *Telling* en *Instellingen*.** Het tandwiel op de ladekast is weg.
- **Telefoon: *Let op* heet nu *Nog afmaken*** en zit onder *Telling*. Daar staat een kaart met wat er nog open is, en de tab heeft het aantal. In een lade staat *2 doosjes nog tellen*; na het tellen ben je vanzelf terug in die lade.
- **Telefoon: melding als er nog vakfoto's lagen die niet zijn verwerkt.** De ladekast noemt één keer de lades die je opnieuw moet filmen. De foto's gaan pas weg als je dat bevestigt.
- Telefoon: een doosje zonder leesbare code is afgemaakt zodra je zelf *Vol* of *Aangebroken* kiest; het bleef eerst in de lijst staan.
- Telefoon: de AI-hulp telt tabletten op een stripfoto en leest de opdruk bij *Koppelen met foto's*. Zonder internet bewaart de app geen foto's meer om later te versturen.

## [0.4.1] – 2026-12-28

### Gewijzigd

- Pc: een opdracht mag nu zoveel regels hebben als je wilt. De grens van 5 regels bij *Start* is weg; de proefronde blijft verplicht.

### Opgelost

- Pc: soms kon Ladescan een letter als D of n in Pharmacom Classic niet lezen, en stopte dan. Windows maakt lichtgrijze letters anders glad dan de witte voorbeelden waarmee hij vergeleek.

Dit is de eerste uitgave met Ladescan voor pc als download; 0.4.0 stond alleen op de telefoon.

## [0.4.0] – 2026-12-28

### Toegevoegd

- **Ladescan voor pc installeren en bijwerken.** Installeren kan zonder beheerdersrechten. Een nieuwe versie wordt gemeld en pas geplaatst na een klik op *Bijwerken*, als de controlewaarde klopt. In de stand *Geen internet* wordt er niet gezocht.
- Pc: een korte handleiding, een pagina voor ICT en een lijst van wat nog niet is getest.
- Pc: verwerkte regels verdwijnen uit *Verschillen* en staan alleen nog bij *Verwerkt*.
- Pc: er kan nog maar één Ladescan tegelijk open zijn.
- **Telefoon: de terugknop opent niets opnieuw dat je al hebt gesloten**, zoals een vak in een lade.
- Autorunner: echt boeken kan nu met hooguit 5 regels per opdracht, was 1.
- Autorunner: artikelen met een naam van precies 50 tekens kregen onterecht de uitslag *Naam of verpakking is in Pharmacom anders dan in het overzicht*. Dat is opgelost.
- **Pc: opdrachten verwijderen.** Is er nog niets van geboekt, dan verdwijnt de opdracht helemaal en komen de artikelen weer vrij. Is er al iets geboekt, dan verdwijnt hij uit de lijst en blijft de boeking bij *Verwerkt* staan. Dit vervangt *Opdracht intrekken*.
- Start Ladescan zelf Pharmacom Classic, dan stopte het soms vóór het invullen van de code met “Pharmacom Classic is naar voren gehaald”. Dat is opgelost.
- Overzicht ophalen: bij een onbekend scherm stopt Ladescan nu op tijd, in plaats van minutenlang te wachten.
- Overzicht ophalen werkt ook als Pharmacom Nieuw geminimaliseerd is, gaat sneller, en Pharmacom Classic start op de achtergrond en wordt daarna altijd weer afgesloten, ook na een fout.
- **Pc: het inventarisatie-overzicht ophalen met één knop.** Ladescan laat Pharmacom Classic het overzicht maken, downloadt het in Pharmacom Nieuw en leest het in. Is Pharmacom Nieuw dicht of vergrendeld, dan zegt hij dat. Een ouder of onvolledig overzicht leest hij nooit in. Zelf kiezen kan nog steeds.
- **Foto van de ladekast met de groothoekcamera**, als de telefoon die heeft. Zo past de hele kast er van dichterbij op.
- **Een telling blijft bewaard als je per ongeluk teruggaat.** Een gefilmde kolom staat meteen op de telefoon, ook als de app wegvalt. Daarna kies je *Verder gaan* of *Opnieuw beginnen*; op de ladekast, in de lade en bij *Telling* staat welke kolom nog niet is opgeslagen. Ingevulde aantallen blijven staan tot je ze opslaat of annuleert.
- **Een gesloten lade blijft dicht als je veegt.** Vlak na het sluiten trok een veeg de lade weer uit de kast; nu beweegt alleen de kast.
- **Tabletten zelf invullen of tellen met AI.** Bij elk aangebroken doosje kies je hoe je telt; de app onthoudt je laatste keuze.
- **Weggegooid** bij een vak met een vervallen doosje: de voorraad van dat middel in de lade wordt 0, het vak blijft staan.
- **Verschil met Pharmacom houdt rekening met "op recept".** Een overschot wordt weggestreept tegen wat klaarligt voor een recept; wat niet in de lade ligt, staat *in bestelling*. Een tekort verandert er nooit door. Per product zie je geteld, Pharmacom, op recept, verrekend, in bestelling, verschil en **doelstand**. Nieuwe filters: *Verrekend met recept* en *Handmatig bekijken* (met de reden). De CSV heeft hiervoor extra kolommen.
- **Controleren op de pc**: tabbladen voor verschillen, gelijk, verrekend met recept, niet geteld en handmatig bekijken; regels goedkeuren, met een extra vraag bij grote verschillen; opiaten apart; en een opdracht vastleggen. Alles blijft op de pc, met een bewaartermijn, *Alles wissen* en een stand *Geen internet*. In Pharmacom verandert nog niets.
- **Autorunner op de pc: proefronde.** Loopt een opdracht na in Pharmacom Classic en vergelijkt artikel en voorraad, zonder iets te wijzigen. Werkt op de achtergrond, zodat je intussen in een ander programma kunt doorwerken. Stopt bij elk onverwacht scherm en zodra iemand Pharmacom naar voren haalt.
- **Autorunner op de pc: echt boeken, met 1 regel per opdracht.** Boekt `HI` en `VV` zoals Pharmacom Classic het vraagt, ook met *Afboeken per charge* (N) en een lege groothandel. Gaat de voorraad met `HI` omhoog, dan blijven charge-nummer, verval-datum en groothandel leeg. Slaat alleen op bij de vraag *Akkoord (J/N)* als alle ingevulde aantallen kloppen.
- Autorunner: na het interne nummer meteen **M**, zonder eerst de voorraadtotalen te openen, en redenen als **HI** en **VV** in hoofdletters.
- Autorunner: Pharmacom Classic knippert niet meer tijdens een ronde, en het lezen en intoetsen gaat sneller.
- **De telefoon blijft gekoppeld met de pc**, ook de volgende dag, tot je ontkoppelt of een andere telefoon koppelt. De vorige telefoon gaat er pas af als de nieuwe zich heeft gemeld. De versleutelde telling zelf blijft hooguit een dag op het doorgeefpunt staan.
- Pc: dat het overzicht te oud is, staat nu alleen nog in het venster *Opdracht maken*.
- Pc: de code voor Pharmacom wordt met de juiste hoofdletters ingetypt; daardoor lukte het inloggen niet.
- Pc: de keuze *Getelde lokaties* is weg; Ladescan bepaalt dat zelf. Lokatie **OW** staat bij *Opiaten* vanzelf aan.
- Telefoon: *Voorkant fotograferen* kan pas als de camera klaar is. Tikte je eerder, dan gebeurde er niets.
- Telefoon: *Vak kiezen* opent pas als de vakken geladen zijn. Op een trage telefoon verschoof de knop *Beginnen* soms nog, of kwam het naamvoorstel door je eigen invoer heen.
- Telefoon: na *Zelf kiezen* bij een nieuwe telling schoof het labelscherm er soms nog een keer overheen. Dat gebeurt niet meer.
- **Ladescan opent en sluit Pharmacom Classic zelf**, als je je code bewaart bij *Instellingen*. Na je klik op Proefronde of Start logt het in, gaat naar het goede scherm en sluit Pharmacom na de ronde af. Stond het al open, dan blijft het open. De code staat versleuteld op de pc.
- **De pc gebruikt vanzelf het assortiment dat je deelt.** Na het koppelen met de telefoon haalt de pc de gedeelde lijst zelf op en houdt hem bij. Een bestand kiezen kan nog bij *Instellingen*, voor wie zonder internet werkt.
- **Overzicht kiezen opent `C:\PPCOMM`**, de map waar Pharmacom zijn rapporten neerzet.
- **Vervallen doosjes krijgen een eigen boeking.** Een opdracht op de pc zegt per regel hoe je boekt: `HI` met de nieuwe stand voor een telverschil, en `VV` met het vervallen aantal. Is er een overschot, dan kan het vervallen doosje al zijn afgeboekt; zo'n product staat voortaan bij *Handmatig bekijken*. Op de pc geldt dat ook als niet zeker is hoeveel er in het vervallen doosje zit.
- **Koppelen met Ladescan voor pc** bij *Instellingen → Koppelen met de pc*. De telling gaat via internet naar de pc en is onderweg niet te lezen; telefoon en pc hoeven niet op hetzelfde netwerk te zitten. Valt het internet weg, dan komt alles daarna vanzelf. Foto's gaan niet mee. Zonder internet zet je de telling over met een **telbestand**.
- **Vervallen doosjes staan als af te boeken verschil in de vergelijking met Pharmacom.** Ze tellen niet mee bij *Geteld* en gaan van de doelstand af, met *vervallen* erbij. Ligt er ook iets klaar voor een recept, dan staat het product bij *Handmatig bekijken*. Een afgeronde telling rekent met de dag van afronden. De CSV heeft kolommen voor vervallen verpakkingen en losse stuks.
- **Lijst met GTIN als assortiment.** Bij *Instellingen → Producten → Assortiment* kun je nu ook een Excel-lijst met de kolommen GTIN, ZI-nummer en naam inlezen, zoals een Pharmacom-export met GTIN. De lijst vult het Pharmacom-assortiment aan (RVG en HPK blijven staan) en een gescand doosje met zo'n GTIN is daarna direct bekend, zonder koppelen. Een ongeldige of dubbele GTIN wordt weggelaten. De GTIN's gaan mee met *Delen met het team* en *Assortiment ophalen*; de Worker hoeft daarvoor niet bij.
- **Kolom live filmen.** Vanuit een lade film je de linker- of rechterkolom, met de codes naar boven. Elk doosje waarvan de code gelezen is, krijgt meteen een vinkje en telt als vol; een doosje met alleen een streepjescode ook. Van vakken waarvan nog geen code gelezen is, til je het voorste doosje op. Daarna wijs je de **aangebroken doosjes** aan: pak ze op en houd de code dicht bij de camera; het serienummer zegt precies welk doosje het is. Een doosje dat bij het filmen met de code omlaag lag, telt dan alsnog mee. Meteen daarna tel je de **tabletten** in dat doosje: strips onder de camera, één foto, en de AI telt; zonder AI vul je het aantal zelf in. Wat je overslaat met *Later tellen*, tel je na het opslaan in **Strips tellen**. Daarna controleer je de aantallen per vak en sla je op. Opnieuw filmen telt niet dubbel. De herkenning gebeurt op het toestel; alleen een stripfoto gaat naar de Worker, na een tik op *Foto maken*. *Scan deze lade* (foto per vak, met AI) blijft bestaan.
- **Productlijst exporteren als CSV** (Instellingen → Producten), met je eigen aanvullingen. Het bestand is op een ander toestel weer te importeren.
- **Grotere ladekast**: tot 14 rijen hoog (was 12) en 26 kolommen breed (was 8). Boven de 8 kolommen veeg je in het overzicht opzij; de app onthoudt waar je was.
- **Naam van een ladekast aanpassen** bij Instellingen, bijvoorbeeld *Balie*. De ladenummers en tellingen blijven gelijk.
- **Ladekast verwijderen** bij Instellingen, met een bevestiging. De laden, de vakindeling en de foto verdwijnen; tellingen blijven bewaard, met *(oude kast)* achter het ladenummer.
- Onbekend doosje na het filmen: met **Product kiezen** koppel je het aan een artikel uit het assortiment.
- **Ladenummering met een letter per kolom**, nu de standaard voor een nieuwe ladekast: A is de linkerkolom, 01 bovenaan. Een volgende kast gaat verder met de volgende vrije letter. Een bestaande kast zet je om bij *Raster aanpassen*; de tellingen verhuizen mee.

### Gewijzigd

- **Ladescan voor pc is overzichtelijker.** Vier genummerde stappen in eigen kaarten, een vaste balk met de stand van de telefoon, rustiger tabellen en vragen midden in het venster. Aan het rekenen en de autorunner is niets veranderd.
- **Van opzij filmen geeft nu de goede volgorde.** Wie naast de lade staat, filmt de kolom van links naar rechts; de app sorteerde dan op hoogte in het vak. Hij herkent nu zelf de richting. Bij het nakijken staat wat achterin en voorin ligt, met **Omdraaien** als dat andersom is. Heen of terug filmen maakt niet uit.
- **Onbekend vak in de lade koppelen.** Tik op een vak "Onbekend (GTIN …)" en kies het product. Zo'n vak krijgt nu ook echt de naam van het product; eerder bleef het "Onbekend" heten.
- **De volgorde in de lade klopt met de echte lade.** Na het filmen berekent de app een ruimtelijke kaart uit welke codes samen in beeld waren; ook na een snelle beweging komt de volgorde goed. Bestaande vakken gaan mee naar hun echte plek en kolom. Een opgepakt doosje dat niet gefilmd is, komt niet meer vanzelf bovenaan.
- **Aanpassen in een vak** wijzigt meteen het aantal vol, aangebroken en losse tabletten, zonder omweg via *Telling*.
- **Vervallen** in plaats van *verlopen*, in de hele app.
- **Het scherm blijft altijd aan** zolang de app open is, niet alleen bij het scannen.
- **De kopieerknoppen kopiëren de doelstand** als er een Pharmacom-stand is ingelezen, en niet meer het getelde aantal. Dat staat erboven. Is er geen betrouwbare doelstand, dan valt er niets te kopiëren. In de CSV heten de getelde aantallen nu *Geteld volle verpakkingen* en *Geteld losse stuks*.
- **De vakindeling maakt de app nu zelf** zodra je een gefilmde kolom opslaat of een lade met foto's afrondt. Bij een volgende scan komen alleen nieuwe middelen erbij; bestaande vakken en je eigen aanpassingen blijven staan. Ligt een middel in beide kolommen, dan tellen de doosjes in de tweede kolom gewoon mee.
- De knop **Scan deze lade** is weg: in een lade film je de kolommen. *Volgende lade* opent nu die lade. Een foto per vak maken kan nog via *Telling*.
- **Vervaldatum: geel binnen de termijn, rood alleen als het vervallen is.** In de ladekast, het nakijken, *Lade klaar*, het vak-detail en het scanscherm. Bij het filmen meldt de app een verlopen of bijna verlopen doosje meteen: een geluid, een label bij het doosje (*Verlopen* of *Binnen termijn*) en onderin de naam en de vervaldatum.
- De app zegt overal **vervaldatum** in plaats van *THT*. Op het front van een lade staat een klokje (vervalt binnen de termijn) of een verbodsteken (verlopen).
- De keuze tussen **snelle en volledige telling** is weg. De tabletten in een aangebroken doosje tel je nu meteen nadat je het hebt aangewezen.
- **Strips tellen alleen met een foto.** *Live tellen* (de AI telde vanzelf zodra het beeld stilstond) is weg: je tikt op *Foto maken*. Zo gaat er alleen een beeld naar buiten als jij dat wilt, en telt de AI één scherpe foto.
- Kolom filmen: de app merkt nu ook op een trage telefoon of bij wazig beeld dat je bent doorgeschoven; *Gelukt* bleef soms staan.
- Strips tellen: springt de app naar het doosje dat je oppakt, dan hoef je de code niet nog eens voor de camera te houden.
- **Kolom filmen leest uit scherpe foto's.** Houd de telefoon even stil: de app maakt vanzelf een foto in hoge resolutie, leest daar de codes uit en zegt wanneer je kunt doorschuiven. In bewegend beeld waren codes vaak te wazig. Kan de browser geen losse foto maken, dan neemt de app het scherpste videobeeld en vergroot dat. De foto's blijven op het toestel en worden niet bewaard.
- Kolom filmen zoekt niet meer zelf naar elastiekjes. Op echte lades zat het elastiekje vaak aan de onderkant, of was het beige of zwart op een wit doosje; dan gaf de app te vaak een verkeerd antwoord. Aangebroken wijs je nu zelf aan met de code (zie *Kolom live filmen*).
- Kolom filmen: ziet de app een schotje, dan volgt de vakindeling dat schotje, en krijgt een aangetikt doosje zonder code nooit het product van een doosje aan de andere kant. Eerste versie: werkt op een testbeeld, maar herkent de doorzichtige schotjes van echte lades nog niet.
- Lang vasthouden selecteert geen tekst meer. In invoervelden en het logboek kan dat nog wel.
- Vak-detail en nakijken tonen de datum als *Vroegste gescande datum: 03-2027*: hij geldt voor de gescande doosjes.
- **De lade schuift echt uit de kast.** Front en bak komen samen naar voren uit een donkere opening, daarna kijk je er van boven in; sluiten is precies dezelfde weg terug. Het front is nergens meer doorzichtig, en de aantallen liggen meteen in de vakken in plaats van achteraf op te komen. Openen duurt 0,64 seconde (was 0,47), sluiten 0,6 (was 0,72). Achter de kop van een open lade schemert de kast niet meer door. Bijstellen kan in `src/ui/kast/ladeWaarden.ts`.
- **De voorraad ligt nu echt in de lade.** De bak is twee keer zo diep, met wanden die naar de bodem toe donkerder worden, en elk vak heeft een verzonken bodem met tussenschotten eromheen; eerder leken de vakken bovenop de lade te liggen.

## [0.3.0] – 2026-12-21

De app opent nu op de **ladekast** in BENU-huisstijl, met een lade die soepel open- en dichtschuift. Je telt lade voor lade, met één foto per vak die meteen op de achtergrond wordt geanalyseerd, en de vakindeling houdt stofnaam en sterkte uit elkaar. Nieuw zijn de vergelijking met de Pharmacom-voorraad, het Brocacef-assortiment, het gedeelde assortiment voor het team en live strips tellen. Voor GTIN's koppelen met foto's, het gedeelde assortiment en schotjes herkennen is een nieuwe Worker-versie nodig.

### Gewijzigd

- **De lade schuift veel soepeler.** Openen en sluiten lopen op een veer en haperen niet meer als de app even druk is. Tik je tijdens het schuiven, dan keert de lade om; omlaag vegen volgt je vinger precies, en tijdens het terugschuiven kun je al een andere lade aantikken. Het echte ladefront beweegt mee, ook bij een kast met foto. Bijstellen kan in `src/ui/kast/ladeWaarden.ts`.
- **Vakindeling per stofnaam/merknaam én sterkte.** Levothyroxine 25, 50 en 75 microgram kwamen in één vak terecht, omdat de app "microgram" voluit niet als sterkte herkende. Nu krijgt elke sterkte (per fabrikant) een eigen vak, en zijn *0,025 mg*, *25 mcg* en *25 microgram* gelijk. Een vak dat eerder sterktes had samengevoegd, trekt ze niet meer aan. Een doosje met een andere sterkte wordt ook niet meer gekoppeld op RVG-nummer of naam, en *Telling* houdt de sterktes uit elkaar.
- **Elk doosje telt één keer per lade.** Staat een doosje op de foto's van twee vakken, met of zonder leesbare code, dan telt het één keer: per product geldt het hoogste aantal dat op één foto te zien is.
- **Schotjes herkennen.** De AI geeft op de vakfoto de vakken tussen de schotjes terug. *Vakindeling voorstellen* volgt dan de echte vakken (foto van het eerste vak eerst) in plaats van het alfabet. Hiervoor is een nieuwe versie van de Worker nodig; met de oude blijft het voorstel alfabetisch. De testpagina toont de herkende vakken.
- Letters op het ladefront hernoemen een vak uit de ladekast niet meer; de lade raakte daardoor zijn doosjes kwijt.
- **Minder instellingen.** Weg zijn: correcties bewaren als trainingsdata, scannerkeuze, eigen THT-termijn (de stappen bovenaan blijven), wachttijd na “+1?”, verzoeken verstuurd, om omdraaien vragen, zekerheidsdrempel, scheidingsteken en Worker-adres. Ze staan vast op de standaard, zodat elke telefoon hetzelfde oordeelt. **Kolommen kiezen** staat nu bij *Exporteren*, en de testpagina's bij *Diagnose*.
- **BENU-huisstijl en de ladekast.** De app opent nu op de **ladekast**: een raster van laden (A-01, A-02, …) met per lade de status (geteld, THT let op, nog niet geteld). Tik op een lade en die schuift als een echte lade uit de kast naar je toe en kantelt naar een bovenaanzicht: twee kolommen met vakken, per vak één middel + sterkte + merk, met volle (groen) en aangebroken (oranje) dozen en de geschatte tabletten. Omlaag vegen schuift de lade terug. Een kast maak je aan door zelf rijen × kolommen in te vullen of met een foto (hoeken verslepen, perspectief wordt rechtgetrokken). De vakindeling stelt de app voor na de eerste scan en is te bewerken. Scannen start vanuit de lade; na **Lade afronden** volgt *Lade klaar* en schuift de lade terug in de kast. Kleuren, letter (Nunito Sans) en vormen volgen de BENU-huisstijl in de hele app. Database-versie 6: stores `kasten` en `laden`. Zie `DESIGN.md` en `docs/design-plan.md`.
- **Tabbalk met drie knoppen, in de volgorde van het werk:** Ladekast · Let op · Telling. Scannen start vanuit een lade en vult het hele scherm, met een terugknop in plaats van de tabbalk. Stop je halverwege, dan staat op de ladekast **Verder met lade …** en ga je verder bij het vak waar je was. Een los vak scan je via *Telling* → *Per vak* → **Ander of nieuw vak scannen**. *Instellingen* zit achter het tandwiel op de ladekast; de knop *Nieuwe foto* staat nu alleen bij Instellingen. Het scherm achter *Let op* heet nu ook zo; bovenaan stond nog *Waarschuwingen*.
- **Instellingen:** THT-termijn per maand van 1 tot 12 maanden; *Trillen* heet *Haptiek*; per ladekast **Raster aanpassen**, **Vakindeling bewerken** en **Foto toevoegen/vervangen**.
- **Worker: Gemini eerst, Workers AI als reserve.** Met secret `GEMINI_API_KEY` analyseert de Worker met Google Gemini (`GEMINI_MODEL`, standaard `gemini-3.5-flash-lite`, gratis niveau); faalt Gemini of is de limiet op, dan Workers AI (en andersom). Gemini-vakjes ([ymin, xmin, ymax, xmax] op 0–1000) worden omgerekend naar procenten; bij een 503 probeert de Worker het na 2 s nog één keer. `AANBIEDER` kan nu ook `gemini` zijn; `/status` meldt de `reserve`. Testoptie: header `X-Aanbieder` (alleen met geldig token) en `scripts/test-aanbieder.ps1`.
- **Vakfoto meteen analyseren; elastiekje → direct tellen.** Een vakfoto wordt nu direct na het maken op de achtergrond geanalyseerd (één tegelijk), niet pas bij **Lade klaar**. Ziet de AI een elastiekje, dan toont de app een kaart *aangebroken doosje* met **Nu tellen** (live strips tellen) en **Later**. Na het tellen gaat de app vanzelf terug naar de lade (`#/controleren?tellen=…&terug=scan`). **Lade klaar** wacht op lopende analyses, doet alleen de foto's die nog wachten en toont het overzicht van de hele lade.
- **Worker: gratis Cloudflare Workers AI.** Zonder `ANTHROPIC_API_KEY` analyseert de Worker met Workers AI (`[ai]`-binding, model `@cf/meta/llama-4-scout-17b-16e-instruct`, JSON-schema uit `aiSchema.ts`). Nieuwe vars `AANBIEDER` (`auto` / `claude` / `workers-ai`) en `WORKERS_AI_MODEL`. Daglimiet op geeft `api_limiet` (429). `/status` meldt de `aanbieder`.
- **Mislukte AI-analyse bij Lade klaar** (bijv. geen API-sleutel in de Worker) telt niet meer als geanalyseerd: het vak staat op *mislukt*, de vakfoto blijft bewaard en **Opnieuw proberen** werkt. Codes in de foto waren al geteld en tellen bij opnieuw proberen niet dubbel.
- **Analyse standaard naar de Worker van de apotheek.** Het Worker-adres is vooraf ingevuld (ook bij bestaande installaties met een leeg adres); alleen het toegangstoken vul je nog eenmalig in. **Lade klaar** zonder token gaat niet meer stil door zonder analyse: de app vraagt eerst om het token (de vakfoto's blijven bewaard), met **Zonder analyse verder** als uitweg.
- **Na Lade klaar: aangebroken doosjes meteen tellen.** Het overzicht van de lade toont hoeveel aangebroken doosjes nog geteld moeten worden, met **Nu tellen**. Waarschuwingen opent dan alleen de doosjes van die lade, één voor één, met **Volgende lade** om verder te scannen (`#/controleren?tellen=…`, `#/scan?volgende=lade`).
- **Live tellen van strips.** In het telscherm telt de AI vanzelf zodra het camerabeeld even stilstaat en anders is dan bij de vorige telling (hoogstens eens per 3,5 s; na een limiet 20 s pauze). Het aantal staat groot in beeld; met de hand aanpassen gaat voor. De foto en het AI-aantal worden pas bij **Aantal opslaan** bewaard. Uit te zetten met **Live tellen**; **Foto maken** werkt zoals voorheen.
- **Vakfoto's van een lade blijven bewaard** als de app sluit vóór **Lade klaar**. Ze staan in de database (database-versie 5, store `ladeFotos`) tot de analyse van dat vak gelukt is; een mislukte analyse blijft dus ook bewaard voor **Opnieuw proberen**. Bij het openen meldt de app hoeveel vakfoto's nog wachten. Ze verdwijnen mee met hun vak of telling, en bij het terugzetten van een back-up.
- **Per lade: één foto per vak, analyse bij Lade klaar.** In een ladevak (*Lade A–C – vak 2*) telt de app niet meer live en is er geen **Vak klaar** meer. Je tikt op **Foto vak N**; de app bewaart de foto en gaat vanzelf naar het volgende vak. **Lade klaar** analyseert daarna alle vakfoto's van de lade na elkaar en toont per vak het aantal doosjes en de THT-waarschuwingen, met **Opnieuw proberen** als een analyse mislukt. Het lege vak na de laatste foto wordt weer opgeruimd. Vakken met een eigen naam werken zoals voorheen.

### Toegevoegd

- **Eerste start: wachtwoord invullen en meteen het assortiment.** Een lege app vraagt eerst om het wachtwoord van de apotheek en haalt daarmee het gedeelde assortiment op. Met het toegangstoken staat de analyse ook meteen aan. Is de Worker niet bereikbaar, dan kun je zonder assortiment verder. Wie de app al gebruikt, krijgt de vraag niet.
- **Zoeken naar updates** onder Diagnose (en als link onderaan Instellingen), met **Nu bijwerken** als er een nieuwe versie is. De app kijkt nu ook naar updates zodra hij weer op het scherm komt, en onderaan Instellingen staat de buildtijd.
- **Gedeeld assortiment**: de beheerder deelt het ingelezen Pharmacom- en Brocacef-assortiment via de Worker met de knop **Delen met het team**, en haalt het op een andere telefoon op met **Assortiment ophalen**. Beide vragen het wachtwoord van de beheerder, dat nergens wordt bewaard; het Worker-adres zit in de app. Worker: `GET /assortiment`, `PUT`/`DELETE /assortiment/{pharmacom|brocacef}`, opslag in Cloudflare KV, met een limiet per IP-adres tegen raden.
- **Brocacef-assortiment inlezen.** Het **Lokaal assortiment** uit Brokis (Excel, `.xlsx`) kan nu ook bij Instellingen → Producten → Assortiment. Het artikelnummer is het ZI-nummer (gecontroleerd met de elfproef); eigen Brocacef-nummers en EAN's zonder ZI worden overgeslagen. Het staat naast het Pharmacom-assortiment: Pharmacom gaat voor bij hetzelfde ZI-nummer (RVG, HPK en intern nummer), Brocacef vult aan. Een nieuwe Brocacef-import vervangt alleen de vorige Brocacef-import. Zonder RVG-nummers in de Brocacef-lijst koppelt de AI daarmee niet automatisch, maar komen er wel voorstellen op naam. Geen nieuwe afhankelijkheid: de app leest `.xlsx` zelf.
- **Vergelijken met de voorraad in Pharmacom.** Lees het Pharmacom-rapport **Inventarisatie-overzicht** in bij Lades → Per product. Per product zie je de Pharmacom-stand en het verschil (telling min Pharmacom, in volle verpakkingen en los). "Op recept" staat ernaast en telt niet mee. Je kiest welke lokaties de telling dekt; de app stelt een keuze voor. Er is een filter **Verschil Pharmacom** en een lijst **In Pharmacom, niet geteld**. Koppelen gaat via het interne Pharmacom-nummer en het assortiment, anders via RVG + verpakking, anders via de exacte naam. De stand en het verschil kunnen mee in de CSV-export. Hiervoor komt er in database-versie 4 de store `inventarisatie` bij.
- **GTIN's koppelen met foto's.** Bij doosjes met een onbekende GTIN leest de AI de opdruk (naam, sterkte, verpakking, RVG) en zoekt de app het middel op in het Pharmacom-assortiment. Wijzen RVG-nummer en verpakkingsgrootte naar één artikel, dan wordt de GTIN vanzelf gekoppeld (zichtbaar onder **Automatisch gekoppeld**, terug te draaien); anders komt er een voorstel dat je met één tik bevestigt. Dit gebeurt bij elke vakfoto tijdens het tellen, en in de nieuwe modus **Koppelen met foto's** (Instellingen → Producten) waarin je veel foto's tegelijk kiest. Vraagt een nieuwe Worker-versie (`worker-v*`); met de oude Worker blijft alles werken, maar wordt er niets gekoppeld.
- Scannen begint met een foto van de **voorkant van de lade**: de AI leest de letters en maakt de lade aan met vak 1. Overslaan kan met **Zelf kiezen**.
- **Vak klaar** gaat door naar het volgende vak in dezelfde lade; **Lade klaar** vraagt om de voorkant van de volgende lade.
- Elk vak krijgt minstens één vakfoto: heeft het vak er nog geen, dan maakt **Vak klaar** die eerst.

### Hersteld

- **Assortiment delen kan ook later nog.** De knop *Delen met het team* verdween zodra je het scherm verliet, waardoor je het rapport opnieuw moest inlezen. Hij blijft nu staan zolang er een assortiment op het toestel staat.
- **Tekst op *Lade klaar* bij de eerste scan.** Zonder vakindeling staat er nu bijvoorbeeld *2 merken gevonden · nog geen vakindeling* in plaats van *0 van 0 vakken gevuld · 2 nieuw merk*. Enkelvoud en meervoud kloppen nu ook.
- **THT-waarschuwing bij de eerste scan.** *Lade klaar* waarschuwt nu ook voor doosjes zonder vak in de indeling; bij de eerste scan van een lade bleef een verlopen doosje daar onvermeld.
- **Lade bleef soms hangen bij het terugschuiven.** Chromium meldde het einde van de animatie soms niet, waardoor een onzichtbare laag over de ladekast bleef liggen. De app wacht nu nooit langer dan de animatie duurt. Ook hebben de tabletstippen in het doos-detail nu een label dat schermlezers voorlezen.
- Vergelijken met Pharmacom: een lokatie aan- of uitvinken sprong soms terug (vooral in Safari); het vinkje volgt nu meteen je tik.
- De knoppen bij het fotograferen van een label lagen onder de scanbediening en waren niet aan te tikken.
- De melding na het lezen van een label verdween meteen weer doordat het vak wisselde.
- Kopieerknoppen in het overzicht (ZI-nummer, aantallen): de naam voor schermlezers bevat nu de zichtbare tekst (WCAG 2.5.3).

### Technisch

- E2e-tests voor de ladekast (`e2e/ladekast.spec.ts`): van lege kast tot getelde lade, terugschuiven, vakindeling en raster, met axe.
- `ScanScherm.tsx` opgesplitst in kleinere onderdelen, zonder gedragsverandering.
- De ongebruikte opzet `vergelijkMetVoorraad` (stuks per ZI) is vervangen.

## [0.2.0] – 2026-12-16

### Toegevoegd

- Import van het Pharmacom-rapport **Apotheek assortiment** of **Overzicht taxebestand** (tekstbestand). Een onbekend doosje zoek je daarna op naam, ZI-, HPK- of RVG-nummer en koppel je aan een ZI-nummer. De koppeling wordt onthouden. Hiervoor komt er in database-versie 3 de store `assortiment` bij.
- Productimport in de achtergrond (Web Worker) met voortgang, importrapport (nieuw / gewijzigd / vervallen / ongeldige en dubbele GTIN's) en conflicten tussen import en handmatige wijzigingen.
- Productimport sluit aan op de G-Standaard: nieuwe velden PRK en datum uit de handel, kolomnamen zoals HPK-code, PRK-code, Inkoophoeveelheid en HPK-eenheid worden herkend, en een hoeveelheid met eenheid in één cel ("100 ST", "150 ML") wordt goed gelezen. "Aantal deelverpakkingen" en "Hoeveelheid per deelverpakking" worden niet meer per ongeluk als verpakkingsgrootte gekozen.
- Waarschuwing als de laatste productimport ouder is dan 45 dagen.
- Scherm **Gegevens**: opslaggebruik, vaste opslag aanvragen, back-up maken en terugzetten (zonder API-token), oude foto's opruimen.
- Telling **afronden** (daarna alleen-lezen) en weer heropenen, met historie.
- Herinnering om een back-up te maken.
- Scherm **Diagnose**: versie, database-versie, AI-wachtrij en logboek (maximaal 500 regels, zonder foto's of tokens) om te kopiëren.
- Melding "Nieuwe versie beschikbaar — Bijwerken". De app werkt zichzelf niet meer stilletjes bij en nooit tijdens het scannen.
- Versienummer onderaan Instellingen.
- Schermafbeeldingen in de handleiding, ook van het Pharmacom-assortiment.

### Gewijzigd

- Tabbalk: **Lades · Scannen · Waarschuwingen · Instellingen**. Scannen staat onder de duim en is de enige gevulde knop.
- Scannen: grote teller per vak (ook aangebroken, THT en omdraaien), een gekleurde rand na elke scan, "Al gescand · telt niet dubbel", **Ongedaan** binnen 8 seconden, een grote knop **Vak klaar**, geluid en trillen direct aan of uit, en "Camera starten…" zolang de camera opstart. De scankop laat zien als je offline bent en hoeveel foto's er wachten.
- Waarschuwingen als één kaart van onderen, met THT groot en het lot. Nieuw **THT-overzicht** over alle vakken: eerst verlopen, dan binnen de termijn, vroegste datum eerst.
- Lades-overzicht: waarschuwingen eerst, filterchips, statuslabels met tekst, en per vak vol, aangebroken en tijd van de laatste scan, met onderin **Verder scannen in …**.
- Export in drie stappen: controleren, voorbeeld (met kopieerknop per regel) en downloaden. De CSV-indeling is niet veranderd.
- Instellingen opgeruimd: vervaltermijn met − en +, AI-status in gewone taal (Aan / Offline / Niet ingesteld), technische instellingen onder **Geavanceerd**.
- Foutmeldingen in gewone taal, met wat je nu kunt doen. Technische details gaan naar het logboek.
- Vaste kleuren, tekstmaten en ruimtes (`DESIGN.md`); tapdoelen minimaal 48 px, en knoppen stapelen bij grote tekst.

### Hersteld

- Een doosje kon dubbel geteld worden als twee scans vlak na elkaar binnenkwamen.
- Wijzigingen aan doosjes (AI-uitslag, strips, verplaatsen) konden elkaar overschrijven, en een verwijderd doosje kon terugkomen.
- De AI-wachtrij voor offline vakfoto's is begrensd (50), probeert opnieuw met oplopende wachttijd en blijft niet eindeloos hangen.
- Als de camera wegvalt (ander programma, scherm uit), kun je opnieuw proberen. De barcodelezer herstart bij een crash.
- Het scherm blijft aan tijdens het scannen.
- Bij een fout verschijnt een melding ("Je telling is bewaard") in plaats van een leeg scherm.
- De barcodelezer kon in Safari (WebKit) de eerste opdracht missen bij het opstarten; de lezer meldt nu eerst dat hij klaar is.
- In een privévenster van Safari kon het bewaren van foto's mislukken en het tellen blokkeren. Foto's worden nu bewaard als het lukt, en tellen gaat altijd door.
- De deploy naar GitHub Pages vond het websitepakket niet.

### Technisch

- Database-migraties per versienummer, met tests.
- ESLint, Prettier, strikte typecheck, unittests met dekking, e2e-tests (Chromium en WebKit) met nagebootste camera en toegankelijkheidscontrole (axe).
- CI op elke push en pull request; deploy naar GitHub Pages alleen vanaf `main` na groene CI; aparte workflow om de Worker te deployen; Dependabot.
- Workflow **Release**: na groene CI op main worden de tag en de GitHub-release vanzelf gemaakt.
- Bijgewerkt: zxing-wasm 3.1.9, lucide-preact 1.90.0, Playwright 1.66.0, wrangler 4.173.1 en workers-types (Worker), en de GitHub Action upload-artifact naar v7.

## [0.1.0]

Eerste versie: lade voor lade tellen met DataMatrix-codes, vakfoto's met AI-analyse, strips tellen, overzicht en export.
