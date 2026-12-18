# Ladescan — ontwerpregels

Ladescan wordt gebruikt bij de ladekast: één hand aan de telefoon, de andere aan de doosjes, soms met handschoenen. Elke keuze hieronder volgt daaruit. Alle waarden staan in [`src/design/tokens.css`](src/design/tokens.css). Componenten gebruiken alleen deze variabelen: geen losse hex-, rgba- of pixelwaarden voor kleur, tekstgrootte of ruimte. De levende voorbeelden staan in de app onder Instellingen → Geavanceerd → Stijlgids.

## Kleur heeft één betekenis

| Kleur | Token | Betekent | Nooit gebruiken voor |
|---|---|---|---|
| Teal | `--accent` | Een actie: knop, link, actieve tab | Status of "gelukt" |
| Groen | `--ok` | Gescand, in orde | Knoppen |
| Rood | `--verlopen` | THT verstreken | Fouten in de app |
| Amber | `--binnenkort` | THT binnen de termijn | Andere waarschuwingen |
| Blauwgrijs | `--aangebroken` | Aangebroken doosje (elastiekje) | — |
| Neutraal + stippellijn + vraagteken | `--twijfel` | De AI twijfelt: zelf beoordelen | — |
| Neutraal + gestippeld kader + draai-icoon | `--zonder-code` | Code niet leesbaar: omdraaien | — |

- Kleur staat nooit alleen: er staat altijd een icoon en een woord bij ("Verlopen 11-2026", "2 aangebr.").
- Het scanscherm is altijd donker (`.thema-donker`, grafiet-tokens). De kaders over het camerabeeld gebruiken de `--overlay-*`-tokens; `scan/overlay.ts` leest ze uit de stylesheet.
- Licht en donker gebruiken dezelfde tokennamen. Tekst haalt minimaal 4.5:1, metadata (`--tekst-2`) 7:1.

## Tekst: vier maten

| Token | Maat | Voor |
|---|---|---|
| `--t-13` | 13 px | Meta, codes (ZI, RVG, lot), hints, tablabels |
| `--t-16` | 16 px | Gewone tekst, productnamen, knoppen |
| `--t-20` | 20 px | Schermtitels |
| `--t-28` | 28 px | Getallen die tellen: aantal doosjes, THT op de kaart |

- IBM Plex Sans voor tekst, IBM Plex Mono (tabular) voor codes, data en aantallen.
- Maten in rem: grotere systeemtekst schaalt mee. Bij 200 % mag niets horizontaal scrollen; knoppenparen gaan dan onder elkaar.
- Lange productnamen: maximaal 2 regels (`.naam-2`), uitgeklapt volledig.

## Ruimte en maat

- Schaal: 4 · 8 · 12 · 16 · 24 · 32 · 48 (`--r-1` … `--r-12`). Kleine optische correcties (1–6 px) binnen een component mogen.
- Zijmarge van een scherm: `--rand` (16 px).
- Tapdoel minimaal `--raak` (48 px). Is iets kleiner om te zien (vinkje, kopieerknop), dan krijgt het een groter onzichtbaar tapvlak (`::before`).
- Knoppen zijn 48 px hoog (`--knop-h`); de hoofdknoppen op het scanscherm 56 px.

## Schermpatronen

- **Eén primaire actie per scherm**, onderin in de duimzone (de actiebalk): "Exporteren", "Verder scannen in …", "Lade scannen", "Foto vak N".
- **Tabbalk:** **Scannen** · Waarschuwingen · Lades · Instellingen. Scannen staat links en is de enige gevulde knop.
- **Scannen:** het camerabeeld blijft vrij. Feedback komt als korte rand rond het beeld (groen, amber, rood), een grote teller bovenin, één kaart van onderen voor een waarschuwing of instructie, en een strip met de laatste scan en 8 s **Ongedaan**.
- **Waarschuwingen eerst:** lijsten sorteren verlopen → THT binnen termijn → alfabetisch.
- **Filters** zijn chips met een aantal, geen tabs.
- **Instellingen:** wat je dagelijks nodig hebt bovenaan; techniek onder "Geavanceerd" (ingeklapt, er verdwijnt niets).

## Teksten

- Gewone taal, actief, kort. Zeg wat er gebeurd is en wat je nu doet: "Analyse lukt nu niet. De doosjes zijn wel geteld; maak straks opnieuw een vakfoto."
- Geen technische foutnamen in beeld; die gaan naar het logboek (Instellingen → Diagnose).
- Bevestigingen kort en onderin ("Gekopieerd: ZI-nummer …"); geen pop-ups die je moet wegklikken, behalve bij verlopen doosjes.

## Beweging en geluid

- Overgangen 120–160 ms (`--duur`, `--duur-kort`), de scanrand 600 ms. Geen decoratieve animatie.
- Geluid en trillen staan rechtsboven op het scanscherm aan/uit. Per scan een tik; verlopen klinkt anders dan in orde.

## Uitzonderingen

- `lib/beeld.ts` tekent gele nummers op de vakfoto die naar de AI gaat. Dat is invoer voor het model, geen interface, en blijft dus buiten de tokens.
- De stijlgids toont de hexwaarden van het palet als documentatie.
