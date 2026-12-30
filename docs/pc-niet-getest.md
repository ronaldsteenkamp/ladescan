# Ladescan voor pc: wat nog niet is getest

_Stand 28 december 2026, versie 0.7.0. Werk deze lijst bij als iets in het echt is geprobeerd._

## In de apotheek bevestigd

- Overzicht ophalen, met Pharmacom Classic op de achtergrond en vanzelf inloggen en afsluiten.
- Een proefronde met 5 regels, en 5 echte correcties met **HI** in één opdracht.

## Wel getest met een nagemaakt Pharmacom, nog niet in het echt bevestigd

Doe deze de eerste keer met één regel en kijk het daarna zelf na in Pharmacom.

- **Vervallen doosjes (VV)** echt boeken, en HI en VV achter elkaar bij hetzelfde artikel.
- Een correctie met **losse stuks**.
- Een correctie waarbij de **voorraad omhoog** gaat.
- De noodstop met de toets **Pause**, en stroomuitval precies tijdens het opslaan.
- De melding als **Pharmacom Nieuw vergrendeld** is.
- Een artikel dat een ander tijdens de ronde in Pharmacom verandert.

## Alleen getest op een testcomputer van GitHub

- **Installeren** en **bijwerken**, ook met een beschadigde download en in de stand *Geen internet*.
- Bijwerken met de knop vanaf de echte uitgavepagina. Vanaf 0.4.1 en 0.5.0 lukt dat niet (opgelost in 0.5.1); het kan voor het eerst worden geprobeerd van 0.5.1 naar 0.6.0. Zoeken en ophalen zijn wel in de apotheek geprobeerd, met dezelfde Windows-onderdelen en via de proxy.

## Helemaal niet getest

- **Uitlopend** door Ladescan laten opslaan in het echte Pharmacom. Het lege formulier van een artikel zonder assortimentsgegevens is op 30-12-2026 met de hand ingevuld, opgeslagen en teruggelezen; Ladescan heeft dat formulier nog niet zelf ingevuld, ook niet na een U bij voorraad 0. Bij artikelen met voorraad lukte opslaan op 30-12-2026 vijf keer. Invullen van rubriek 10 en weggaan met Esc is op 30-12-2026 bij één artikel bekeken, en Ladescan las die schermen goed. Begin met één artikel en kijk het zelf na.
- **Meer artikelen achter elkaar instellen** bij Gewenste voorraad in het echte Pharmacom. Met één artikel is controleren en instellen op 29-12-2026 in het echt gedaan, en de waarden klopten. Begin met een paar artikelen en kijk ze zelf na.
- De **bewaking** van Gewenste voorraad. Of de bewaking klopt met echte overzichten van na het instellen, is nog niet gezien.
- Een **andere apotheek**, met andere rechten, menu's of instellingen in Pharmacom.
- Een opdracht met **meer dan 5 regels** echt boeken in Pharmacom. Er is geen grens; met het nagemaakte Pharmacom is het met 300 regels getest.
- Een proefronde met 10 regels in het echte Pharmacom.
- Een pc met streng beleid voor programma's (AppLocker, WDAC), een **Citrix- of terminalserver**, of een proxy die om een naam en wachtwoord vraagt.
- Twee pc's die tegelijk in dezelfde Pharmacom boeken met Ladescan.
- Schermvergroting anders dan op de pc waarop het is gemaakt.
- Wisselen naar een andere echte telefoon terwijl de oude nog is gekoppeld.
- De groothoekcamera op verschillende telefoons.
