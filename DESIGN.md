# Ladescan — ontwerpregels (BENU-huisstijl)

Ladescan wordt gebruikt bij de ladekast: één hand aan de telefoon, de andere aan de doosjes, onder tl-licht. De app volgt de BENU-huisstijl. Alle waarden staan als tokens in [`src/design/benu.css`](src/design/benu.css) (ladekast, lade, beweging) en [`src/design/tokens.css`](src/design/tokens.css) (de rest van de app, nu in BENU-kleuren). Componenten gebruiken alleen deze variabelen; kleine optische correcties (1–6 px) binnen een component mogen.

## Kleur heeft één betekenis

| Kleur | Token | Betekent | Nooit voor |
|---|---|---|---|
| BENU-groen `#58A618` | `--benu-groen` | Vlakken, statusrand "geteld", doosblokje "vol" | Kleine tekst (te weinig contrast) |
| Donkergroen `#437F12` | `--benu-groen-knop`, `--accent` | Knoppen, groene tekst (wit erop haalt 4.5:1) | — |
| Donkerder groen `#2E5A0B` | `--benu-groen-tekst` | Tekst op lichtgroen | — |
| Lichtgroen `#EEF4E8` | `--benu-lichtgroen` | Chips, secundaire knoppen, logo-vak | — |
| Oranje `#F39200` | `--benu-aangebroken` | Aangebroken doos (blokje, rand `#F3B566`, tekst `#8A4B00`) | THT |
| Rood `#E0566E` | `--benu-tht-rand` | Verlopen (chip `#FDE7EA`, tekst `#A3122B`) | Fouten in de app |
| Geel `#E2B900` | `--benu-binnen-rand` | THT binnen de ingestelde termijn (chip `#FFF4C2`, tekst `#6B5200`) | Aangebroken |
| Grijs `#C9D1C2` | `--benu-rand-open` | Nog niet geteld | — |

- Status staat nooit alleen in kleur: er is altijd een vorm of woord bij (de "THT"-chip, het oranje blokje, de gestippelde rand, "Nog niet geteld").
- Het filmscherm blijft donker (camera); de groene accenten komen uit dezelfde tokens.
- Tekst haalt minimaal 4.5:1.

## Type

- Nunito Sans (400, 700, 800, 900). Er zit geen BENU-letter in de repo; staat die in het merkpakket, dan vervangt die `--benu-font`.
- Koppen 900, labels 700–800, getallen altijd `tabular-nums`.
- Nooit kleiner dan 11 px (`--t-11`). Lange middelnamen lopen door op een volgende regel (met afbreking); ze worden niet afgekapt of kleiner.

## Vorm

- Kaarten 14–22 px rond (`--rond-kaart-*`), knoppen als pil, ladefronten 7, vakken 4–8.
- De koptekst is een witte kaart met onderhoeken van 22 en een zachte schaduw: het BENU-logo (woordmerk, 96 × 26) boven de titel (22 px), de actie rechts, en zo nodig het segment eronder.
- Segment: de gekozen optie is donkergroen met witte tekst.
- **Logo:** `src/design/benu-logo.png` (480 px breed, voor scherpe weergave op 96 px), in `BenuLogo` in `src/ui/kast/onderdelen.tsx`. Niet vervormen, verkleuren of op een gekleurd vlak zetten.
- **Badge van de maker:** `src/design/rs-badge.svg` en `rs-badge-donker.svg` (donkere stand), in `Badge` in `src/ui/Contact.tsx`. Alleen bij *Hulp en contact* en op het welkomstscherm; de kop is voor het BENU-logo.
- Tapdoelen minimaal 44 × 44 (`--benu-raak`).

## De ladekast en de lade

- **Ladekast:** lichtgrijs frame (`--benu-kastframe`, rond 16) met witte ladefronten van max. 64 px hoog: bovenaan nummer + groen stipje (geteld) of THT-chip, daaronder het bereik, onderaan het greepje. Op smalle fronten (< 58 px) valt het bereik weg en schuift de THT-chip onder het nummer; het nummer blijft.
- **Lade-kop:** geen kaart; titel en subtitel los op de scrim, met witte ronde knoppen (terug = chevron omhoog, vakindeling rechts).
- **Lade (bovenaanzicht):** bodem in de verdelerkleur, vakken verzonken: de voorraad ligt onder in het vak, met de binnenkant van de tussenschotten en hun schaduw eromheen (`--schaduw-vak-diep`), vier binnenwanden van 90 px in 3D, naar de bodem toe donkerder. Altijd twee kolommen; de vakken in een kolom delen de hoogte; bij veel vakken scrolt de lade binnen het paneel.
- **Vak:** regel 1 de volledige artikelnaam (vet, nooit afgekapt) + eventueel "THT"; regel 2 het merk als de productlijst het artikel niet kent, doosblokjes (8 × 13, groen = vol, oranje = aangebroken), aantal ("3+1") en schatting ("±12"). Rand oranje bij aangebroken, geel bij THT binnen de termijn, rood bij verlopen.
- Totalen per lade toont de app nergens.

## Beweging

- Alleen `transform` en `opacity`, via CSS of de Web Animations API (compositor). Geen JS per frame, behalve het volgen van de vinger.
- Springs als `linear()`-curves: `--spring-snappy` (damping 20, stiffness 300) voor indrukken, `--spring-smooth` (26/180) voor sheets, `--spring-bouncy` (12/220) voor ploppen. Vaste overgangen: `--ease-benu` `cubic-bezier(.32,.72,.18,1)`.
- **De lade schuift echt uit de kast** (`src/ui/kast/Lade3D.tsx`; bijstellen alleen in `ladeWaarden.ts`): loskomen, uittrekken, eroverheen kijken. Hij start precies op het front in de kast (een kopie van dat front beweegt mee) en schuift over zijn eigen diepte naar voren; front en bak blijven één geheel en niets wordt platgedrukt. Wat nog binnen is, valt weg achter de rand van een donkere opening. Rond het punt dat hij helemaal uit is, kantelt het beeld naar het bovenaanzicht. Sluiten is dezelfde weg terug. Openen 640 ms, sluiten 600 ms, zonder uitloop of stuiter.
- **Het front is altijd ondoorzichtig**, ook bij een kast met foto. Het verdwijnt alleen doordat je er recht overheen kijkt, nooit door te vervagen. De getallen liggen vanaf het begin in de vakken. De kast vervaagt pas bij het kantelen, onder een dichte sluier zonder blur.
- **Omkeren kan altijd:** tikken tijdens de beweging draait de lade om vanaf de huidige plek en snelheid. Omlaag vegen volgt de vinger 1:1, met rek voorbij de grens; bij het loslaten beslissen snelheid en plek, en de lade gaat met die snelheid verder.
- Overig: golf over de fronten bij laden (15 ms per stap), ploppen in het live voorbeeld (20 ms), blokjes vullen aan (30 ms), getallen rollen.
- **Beweging verminderen:** geen kanteling, puls of stuiter; de lade opent met een crossfade van 150 ms zonder front. De app luistert naar wijzigingen terwijl hij draait.
- Haptiek (instelling "Haptiek") via `navigator.vibrate`: werkt op Android, niet op iPhone.

## Schermpatronen

- **Tabbalk:** Ladekast · Telling · Instellingen (tandwiel): lade kiezen en filmen, resultaat en afmaken, instellen. Ladekast is het startscherm. De badge op Telling is het aantal doosjes dat nog open staat. Een tab heeft geen terugknop; de schermen eronder wel (Producten, Gegevens, Diagnose en Koppelen met de pc onder Instellingen, Nog afmaken onder Telling), met hun tab actief.
- **Filmen** start vanuit een lade en vult het hele scherm zonder tabbalk. Een kolom die nog niet is opgeslagen, staat op de ladekast, in de lade en bij Telling met de knop *Verder*.
- **Nog afmaken:** bovenaan Telling staat één kaart met het aantal en een korte uitsplitsing, alleen als er iets openstaat. In een open lade staat *2 doosjes nog tellen*; dat opent hetzelfde scherm met alleen die lade, en brengt je daarna terug. Badge, kaart en scherm tellen met dezelfde functie (`lib/nogafmaken.ts`). Een leeg onderdeel staat er niet.
- Eén primaire actie per scherm, onderin als pil over de volle breedte.
- Teksten in apotheektaal: ladekast, lade, kolom, vak, merk, doos, aangebroken, THT, strip, tabletten.

## Uitzonderingen

- `lib/beeld.ts` tekent gele nummers op de foto die bij Koppelen met foto's naar de AI gaat: dat is invoer voor het model, geen interface.
- De bestaande schermen (Telling, Nog afmaken, Instellingen) gebruiken de oude componentstijl met de nieuwe BENU-kleuren en -letter; ze zijn niet opnieuw ontworpen.
