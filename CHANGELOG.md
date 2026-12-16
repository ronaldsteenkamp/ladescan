# Wijzigingen

Alle noemenswaardige wijzigingen in Ladescan. Versienummers volgen [semver](https://semver.org/lang/nl/):
`MAJOR.MINOR.PATCH`: major bij wijzigingen die gegevens of werkwijze breken, minor bij nieuwe functies, patch bij herstel.

De Worker (`/worker`) heeft eigen tags: `worker-vX.Y.Z`.

## [0.2.0] – nog niet uitgebracht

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

### Hersteld

- Een doosje kon dubbel geteld worden als twee scans vlak na elkaar binnenkwamen.
- Wijzigingen aan doosjes (AI-uitslag, strips, verplaatsen) konden elkaar overschrijven, en een verwijderd doosje kon terugkomen.
- De AI-wachtrij voor offline vakfoto's is begrensd (50), probeert opnieuw met oplopende wachttijd en blijft niet eindeloos hangen.
- Als de camera wegvalt (ander programma, scherm uit), kun je opnieuw proberen. De barcodelezer herstart bij een crash.
- Het scherm blijft aan tijdens het scannen.
- Bij een fout verschijnt een melding ("Je telling is bewaard") in plaats van een leeg scherm.

### Technisch

- Database-migraties per versienummer, met tests.
- ESLint, Prettier, strikte typecheck, unittests met dekking, e2e-tests (Chromium en WebKit) met nagebootste camera en toegankelijkheidscontrole (axe).
- CI op elke push en pull request; deploy naar GitHub Pages alleen vanaf `main` na groene CI; aparte workflow om de Worker te deployen; Dependabot.

## [0.1.0]

Eerste versie: lade voor lade tellen met DataMatrix-codes, vakfoto's met AI-analyse, strips tellen, overzicht en export.
