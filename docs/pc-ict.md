# Ladescan voor pc: informatie voor ICT

_Stand: versie 0.7.0. Broncode en bouwproces zijn openbaar: https://github.com/ronaldsteenkamp/ladescan_

## Wat het programma doet

- Leest een inventarisatie-overzicht uit Pharmacom en vergelijkt het met een telling die op een telefoon is gemaakt.
- Laat een medewerker verschillen goedkeuren.
- Voert goedgekeurde correcties in Pharmacom Classic in, na een proefronde en alleen na een klik op **Start**. Dat gaat met toetsaanslagen naar het venster, onder de Pharmacom-code van de medewerker. Er is geen koppeling met de database of server van Pharmacom.
- Kan voor goedgekeurde wensen het minimum, de bestelwijze en de bestelhoeveelheid (rubriek 12, 13 en 14 van Stamgegevens) aanpassen, op dezelfde manier en alleen na een klik op **Instellen in Pharmacom**. Dat kan voor meer artikelen achter elkaar; bij iets onverwachts stopt de hele ronde.
- Kan het overzicht zelf ophalen: het opent Pharmacom Classic voor het rapport en de *Print- en filemanager* van Pharmacom Nieuw voor de download.
- Verwerkt geen patiëntgegevens. Het leest schermen van Pharmacom Classic, en van Pharmacom Nieuw alleen de menubalk en de *Print- en filemanager*.

Het is één bestand, `Ladescan.exe`: AutoHotkey v2 (64-bit) met een venster van Microsoft Edge WebView2. Het scherm zit in het programma; er wordt geen website geladen. Er is geen dienst, geen geplande taak en het start niet met Windows mee.

## Nodig op de pc

| Wat | Waarvoor |
| --- | --- |
| Windows 10 of 11, 64-bit, met de WebView2 Runtime (zit standaard in Windows 11) | Het programma zelf |
| Een snelkoppeling **Pharmacom Classic** op het bureaublad die naar `Anita.exe` wijst | Pharmacom Classic vanzelf openen |
| De Java Access Bridge aan voor Pharmacom Nieuw: `jabswitch -enable`, uit de map `bin` van de Java van Pharmacom, onder het account van de gebruiker. Daarna Pharmacom Nieuw opnieuw starten | Overzicht ophalen |
| Schrijfrechten in `C:\PPCOMM`, de downloadmap van Pharmacom | Overzicht ophalen |

Zonder de laatste drie werkt de rest gewoon: Pharmacom open je dan zelf en het overzicht kies je zelf.

## Installeren en bijwerken

- **Geen beheerdersrechten nodig.** *Installeren* kopieert het programma naar `%LOCALAPPDATA%\Ladescan\programma` en maakt twee snelkoppelingen: op het bureaublad en in het startmenu. Er wordt niets in het register gezet.
- **Een nieuwe versie wordt alleen gemeld.** Pas na een klik op *Bijwerken* wordt hij opgehaald. Ladescan plaatst hem alleen als de controlewaarde (SHA-256) en het versienummer kloppen. Anders blijft de huidige versie staan.
- **Zelf nakijken:** bij elke uitgave staat `Ladescan.exe.sha256`. Vergelijk die met `Get-FileHash Ladescan.exe`. Met `gh attestation verify Ladescan.exe --repo ronaldsteenkamp/ladescan` zie je dat het bestand door GitHub uit deze broncode is gebouwd.
- **Het programma is niet digitaal ondertekend.** SmartScreen of een beleid voor programma's (AppLocker, WDAC) kan het daarom tegenhouden. Geef het dan vrij op controlewaarde; dat moet bij elke versie opnieuw.
- De controlewaarde komt van dezelfde plek als het programma. Hij beschermt tegen een beschadigde download, niet tegen iemand die het GitHub-account van de maker overneemt.
- **Verwijderen:** sluit Ladescan, kies eerst *Alles wissen* bij Instellingen, en verwijder dan de map `%LOCALAPPDATA%\Ladescan` en de twee snelkoppelingen.

## Netwerkverbindingen

Alles gaat over HTTPS (poort 443), van de pc naar buiten. Het programma opent zelf geen poort.

| Adres | Wanneer | Wat er gaat |
| --- | --- | --- |
| `github.com`, dat doorverwijst naar `*.githubusercontent.com` | Bij het openen en elke vier uur; en na een klik op *Bijwerken* | Alleen de vraag om `versie.txt`, of om het programma. Geen gegevens van de pc of de apotheek |
| `ladescan.ladescan-worker.workers.dev` (Cloudflare) | Zolang er een telefoon is gekoppeld | De telling, van telefoon naar pc, versleuteld met AES-256-GCM. De sleutel staat alleen in de QR-code en op de twee apparaten |
| Hetzelfde adres | Alleen als de apotheek een assortiment deelt: bij het openen en elk uur | Ophalen van de assortimentslijst, met een toegangstoken of wachtwoord |

GitHub en Cloudflare zien daarbij, zoals bij elke verbinding, het internetadres van de apotheek en het tijdstip.

**Nooit via internet:** het inventarisatie-overzicht, voorraadstanden, verschillen, opdrachten, logboek en de Pharmacom-code. Er zijn geen statistieken of automatische foutmeldingen. Een Content-Security-Policy laat het scherm alleen met het doorgeefpunt praten, en een automatische test keurt elke versie af die iets anders verstuurt.

**De stand *Geen internet*** (Instellingen) zet alles hierboven uit, ook de updatecontrole. De telling gaat dan over met een bestand. De WebView2 Runtime zelf wordt door Microsoft bijgewerkt; dat staat los van Ladescan.

Blokkeer je `github.com` of `*.githubusercontent.com`, dan werkt alles behalve de updates. De updatecontrole gebruikt de proxy uit de instellingen van Windows (vast adres, script of automatisch). Een proxy die zelf om een naam en wachtwoord vraagt, is niet getest.

## Waar gegevens staan

Alles staat in het Windows-profiel van de gebruiker, in `%LOCALAPPDATA%\Ladescan`:

| Plek | Inhoud |
| --- | --- |
| `programma\` | `Ladescan.exe` |
| `scherm\`, `WebView2Loader.dll`, `NieuwKlik.ahk` | Uitgepakte onderdelen van het programma |
| `WebView2\` | De gegevens: overzicht, assortiment, tellingen, goedkeuringen, opdrachten, logboek van boekingen, opiatenlijst, instellingen en het toegangstoken |
| `inlog.bin` | De Pharmacom-code, als de gebruiker die bewaart. Versleuteld met Windows DPAPI voor dit account |
| `geen-internet.txt` | Bestaat alleen als die stand aan staat |

- De map gaat niet mee met een zwervend profiel. Er is geen back-up en geen gedeelde map: elke pc en elk Windows-account heeft eigen gegevens.
- De gegevens in `WebView2\` zijn niet apart versleuteld. Een beheerder van de pc kan erbij; gebruik eventueel BitLocker.
- Tellingen, overzicht, opdrachten en logboek worden na 30 dagen gewist (instelbaar van 1 tot 365).
- Het overzicht dat Pharmacom maakt, blijft in `C:\PPCOMM` staan. Ladescan ruimt daar niets op.

**Let op bij gedeelde Windows-accounts:** wie onder hetzelfde account werkt, kan met een bewaarde Pharmacom-code onder andermans naam boeken. Bewaar de code dan niet.

## Gebruiken in een andere apotheek

In het programma zit niets van de apotheek van de maker: geen wachtwoord, assortiment, voorraad of Pharmacom-code. Een nieuwe installatie begint leeg.

- **Assortiment:** lees een eigen lijst in, op de telefoon (*Instellingen → Producten*) en op de pc (*Instellingen → Assortiment uit een bestand inlezen*). Er is geen wachtwoord nodig.
- **Koppelen** kan zonder wachtwoord. De versleutelde telling loopt dan via het doorgeefpunt van de maker, die hem niet kan lezen. Wil je dat niet, gebruik dan het telbestand met de stand *Geen internet*.
- **AI-hulp en een gedeeld assortiment** vragen een eigen doorgeefpunt met een eigen wachtwoord. Dat betekent een eigen versie van de app bouwen; zie [beheer](beheer.md). Zonder die twee werkt het tellen ook.
- **Opiaten:** alleen lokatie `OW` staat vooraf aan. Wijs andere lokaties zelf aan.
- **Pharmacom-schermen:** het programma is gemaakt op de schermen van één apotheek. Wijken ze ergens af, dan stopt Ladescan en boekt het niets. Begin met een proefronde en daarna één correctie. Zie ook [wat nog niet is getest](pc-niet-getest.md).
