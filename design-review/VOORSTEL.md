# Ladescan — design-review (stap 1–3)

Datum: 14-12-2026. Er is nog niets aan de app veranderd.

- Screenshots NU: `design-review/voor/` (38 stuks: 390×844 licht en donker, 360×800 licht). Ze zijn gemaakt met `design-review/screenshots.mjs voor`.
- Vergelijking NU vs VOORSTEL: open `/design-lab.html` op de dev-server (`npm run dev`, poort 5184).
- Gemeten: geen console-errors, en bij 200% tekst scrolt het overzicht niet horizontaal.

## Uitgangspunt

Ladescan heeft sinds 11-12 al een design system: `src/design/tokens.css` en `src/ui/ds.tsx`, IBM Plex Sans/Mono, Lucide-iconen, dark mode, een teal accent, een warm-neutrale basis, `:focus-visible` en `prefers-reduced-motion`. Daarom gaat deze review vooral over het **scangedrag, de duimzone en de leesbaarheid**, en niet over een nieuwe huisstijl.

Op een paar punten past de brief niet op hoe de app werkt:
- De app werkt met een **telling → vakken** ("Lade F – vak 3"), niet met losse lades. Ik gebruik hieronder "vak" waar de brief "lade" zegt.
- **Controleren** (aangebroken doosjes tellen, twijfel en zonder code) is een werklijst die de brief niet noemt, maar die onmisbaar is. Die tab blijft.
- De brief vraagt om een scankader. Er worden echter meerdere codes tegelijk gelezen over het hele vak. Daarom stel ik een **rand rond het hele beeld** voor in plaats van een klein kader.

## Analyse per scherm (kort)

| Scherm | Hiërarchie | Duimbereik | Tapdoelen | Feedback / overig |
|---|---|---|---|---|
| Scannen | De teller is 13 px grijs bovenin en valt weg | Waarschuwingen, vak wisselen en teller zitten allemaal bovenin; onderin staat alleen de vakfoto-knop | Vaknaam 126×44, prullenbak 40×44 | OK-scan: alleen een tik + 70 ms piep. "Al gescand" is stil. Tot 3 gekleurde balken bedekken het bovenste derde van het beeld (07). Debugtekst "zxing" in beeld. Geen undo. Geen tekst terwijl de camera start (04) |
| Overzicht per product | Goed: aantallen groot en mono | Exporteren staat onderin ✓ | Vinkje 22×22, kopieer 32 hoog, segment 40 hoog, tab "Alles" 45 breed | Namen tot 3 regels. Status alleen als iconen zonder tekst. Alfabetisch, waarschuwingen niet eerst. "20 bijna verlopen" in de kop is niet tikbaar |
| Per vak | Rustig | Geen primaire actie onderin behalve Exporteren | "Wissen" 62×44 | Geen vol/aangebroken-split en geen tijd van de laatste scan |
| Controleren | Duidelijk | "Tellen starten" onderin ✓ | Vol/Aangebroken 44 hoog | Lange namen worden niet afgekapt (de Amoxicilline-naam 4× onder elkaar op 2 regels) |
| Exporteren | 4 gelijkwaardige opties | Sheet onderin ✓ | ok | Geen voorbeeld vóór de download |
| Instellingen | Dagelijkse en technische opties door elkaar | — | THT-getalveld 72×44, segment 40, schakelaar 44×26 | THT is een vrij getalveld. Geen datum van de laatste import. AI-status pas na "Verbinding testen" |
| Leeg / fout | Eén zin + knop ✓ | Knop staat bovenin, niet in de duimzone | — | Camerafout zonder knop "Opnieuw proberen" |
| 200% tekst | — | — | — | Geen horizontaal scrollen. Wel lopen sheetknoppen op 3 regels ("Naar Lade G – vak 1"), zie 21-scan-tekst-200 |
| Consistentie | 23 losse hex-waarden in `style.css` en 12 in `overlay.ts`. 6 tekstgroottes (brief: max 4). Spacing heeft 20 px (niet in de schaal). Er is geen groen voor "gescand/ok": de app gebruikt teal (accent) als ok-kleur. Twijfel (oker) lijkt veel op amber (THT) | | | |

## Verbeterlijst, gesorteerd op impact

Elk punt is los te kiezen. ⚠ = raakt opgeslagen data (alleen toevoegen, nooit wijzigen).

1. **Scanfeedback die je zonder te kijken herkent.**
   *Probleem:* een geslaagde scan is alleen een korte tik. Een dubbele scan geeft niets, dus je twijfelt of hij meetelt. De teller is klein en grijs.
   *Oplossing:* een groene rand van 200 ms rond het hele camerabeeld (amber bij THT, rood bij verlopen). "Al gescand" wordt een neutrale chip van 1,5 s, zonder trilling of foutgeluid. De teller wordt groot in mono: `8 doosjes · ⧈ 2 · ◷ 1` (icoon + getal).
   *Bestanden:* `src/ui/ScanScherm.tsx`, `src/scan/feedback.ts` (eigen signaal 'al'), `src/style.css`, `src/design/tokens.css` (token `--ok`).

2. **Waarschuwingen als kaart van onderen in plaats van balken bovenin.**
   *Probleem:* tot 3 volle oranje/rode balken plus de omdraaibalk dekken het beeld af en zitten buiten duimbereik.
   *Oplossing:* één kaart onderin met productnaam (2 regels), THT groot, lot en "Doorgaan". Bij THT binnen termijn sluit de kaart na 3 s vanzelf. Bij verlopen blijft hij staan tot je tikt. Meerdere waarschuwingen gaan in een wachtrij ("+1"). "Verkeerd om" wordt een instructiekaart met groot draai-icoon: "Draai het doosje om". Scannen loopt intussen door.
   *Bestanden:* `ScanScherm.tsx`, `style.css`.

3. **Strip "laatst gescand" met Ongedaan maken.**
   *Probleem:* het paneel is dicht nietszeggend ("Laatst gescand 8") en open dekt het de camera af. Een vergissing herstellen kan alleen met een prullenbak van 40 px en twee tikken.
   *Oplossing:* één regel met de laatste scan (naam + THT) en de knop "Ongedaan" (48 px, 5 s zichtbaar). Die gebruikt het bestaande `verwijderDoos`. Het volledige paneel blijft bereikbaar met een tik of door te vegen.
   *Bestanden:* `ScanScherm.tsx`, `style.css`.

4. **"Vak klaar" groot onderin.**
   *Probleem:* naar het volgende vak gaan kan alleen via de vaknaam linksboven.
   *Oplossing:* een grote knop "Vak klaar →" onderin naast de vakfoto-knop. Die opent de bestaande vakkiezer met het volgende vak ingevuld. "zxing" verdwijnt uit beeld.
   *Bestanden:* `ScanScherm.tsx`, `VakKiezer.tsx`, `style.css`.

5. **Geluid/trillen direct aan/uit op het scanscherm.** Een knop rechtsboven (luidspreker / doorgestreept). De instelling staat al in `settings`, dus er komt geen nieuwe data bij.
   *Bestanden:* `ScanScherm.tsx`.

6. **Lange namen: maximaal 2 regels + ellips, overal.** Dat geldt voor het overzicht, Controleren, de strip, sheets en de waarschuwingskaart. De volledige naam staat bij het uitklappen en in de `title`. Knoppen in sheets wrappen niet meer naar 3 regels bij 200% tekst, maar stapelen.
   *Bestanden:* `style.css`, `common.tsx` (Sheet-knoppen).

7. **Overzicht: waarschuwingen eerst, filterchips en statuslabels met tekst.** De sortering wordt verlopen → THT → alfabetisch. De chips zijn Alles / THT / Aangebroken / Te verwerken (de Pharmacom-vinkjes blijven). Status wordt een label met icoon + woord + datum in plaats van losse iconen.
   *Bestanden:* `Overzicht.tsx`, `TellingScherm.tsx`, `ds.tsx`, `style.css`. `lib/overzicht.ts` alleen voor de sorteervolgorde; de exportvolgorde blijft gelijk.

8. **Tapdoelen naar 48 px.** Dat gaat om het vinkje (22→48 tapvlak), de kopieerknoppen (32→48), segment en tabs (40→48), prullenbak (36/40→48), schakelaar (26→32 hoog met tapvlak 48) en de "Wissen"-tekstknop. Het token `--raak` wordt 48. De toast "Gekopieerd" komt onderin in plaats van tekst op de knop zelf.
   *Bestanden:* `tokens.css`, `style.css`, `ds.tsx` (Kopieer).

9. **THT-overzicht over alle vakken.** Variant **a** (aanbevolen): de THT-chip uit punt 7 is dit overzicht, gesorteerd op THT. Er komt geen nieuwe tab. Variant **b**: een eigen scherm met per doosje "Gecontroleerd" of "Verwijderd uit lade". ⚠ Dat vraagt een nieuw optioneel veld per telling (zoals `verwerkt` nu). Zie vraag C.

10. **Tabbalk: Scannen in het midden en prominent.** De volgorde wordt Overzicht · **Scannen** · Controleren · Instellingen, met Scannen als enige gevulde knop. De namen blijven.
   *Bestanden:* `app.tsx`, `style.css`.

11. **Per vak, lege staat en laden.** Per vak komen vol · aangebroken · tijd van de laatste scan (uit de bestaande `gescand`-tijden) en een waarschuwingsbadge met tekst. Onderin komt de primaire actie "Verder scannen in …". De lege staat wordt één zin met de knop "Lade scannen" in de actiebalk onderin. Terwijl de camera start, staat "Camera starten…" in de zoeker, met bediening en teller al op hun plek, zodat er niets verspringt.
   *Bestanden:* `TellingScherm.tsx`, `ScanScherm.tsx`, `style.css`.

12. **Instellingen opgeruimd.** De THT-termijn krijgt een stepper (−/+ met vaste stappen, opgeslagen als waarde + eenheid zoals nu). De AI-koppeling krijgt een status in gewone taal (Verbonden / Niet ingesteld / Offline) en de wachtrij. Bij Productbestand komt de datum van de laatste CSV-import ⚠ (één extra instelling, zie vraag B). Scanner, camera, drempel, Worker, export-kolommen, verzoeken en testen komen ingeklapt onder "Geavanceerd"; er verdwijnt niets.
   *Bestanden:* `InstellingenScherm.tsx`, `ProductenScherm.tsx`, `settings.ts`, `style.css`.

13. **Export in 3 stappen met voorbeeld.** Stap 1: controleren (open punten met link). Stap 2: voorbeeld van de eerste regels (ZI · product · verp. · los) met een kopieerknop per regel. Stap 3: CSV downloaden of kopiëren. "Alle doosjes" en "Delen" gaan onder "Meer opties". De CSV-indeling verandert niet.
   *Bestanden:* `Overzicht.tsx` (ExportSheet), `style.css`.

14. **Fouten in gewone taal met een oplossing, en offline zichtbaar.** Bijvoorbeeld "Vakfoto mislukt: TypeError…" → "Analyse lukt nu niet. De doosjes zijn wel geteld; de foto wacht in de wachtrij." En "Tellen mislukt: …" → "Tellen lukt nu niet. Doosje is als aangebroken opgeslagen; tel later opnieuw." Bij een camerafout komt de knop "Opnieuw proberen". In de scankop staat een offline-label en het aantal wachtende foto's.
   *Bestanden:* `ScanScherm.tsx`, `TelScherm.tsx`, `lib/vakfoto.ts` (alleen meldtekst), `scan/camera.ts`.

15. **Tokens aanscherpen + DESIGN.md.**
   - Alle losse hex-waarden uit `style.css` en `overlay.ts` naar tokens.
   - Tekstgroottes van 6 naar 4 (13 / 16 / 20 / 28).
   - Spacing volgens de schaal 4-8-12-16-24-32-48 (20 eruit, 48 erbij).
   - Een eigen groen `--ok` voor "gescand", zodat teal alleen voor acties is.
   - Twijfel van oker naar een vorm die niet op amber lijkt (stippellijn + vraagteken in neutraal), zie vraag D.
   - DESIGN.md met de regels.
   *Bestanden:* `tokens.css`, `style.css`, `scan/overlay.ts`, `DESIGN.md`.

## Open vragen (alleen relevant als je het punt kiest)

- **A (punt 10):** de brief noemt de tabs Lades / Scannen / Waarschuwingen / Instellingen. Ik stel voor om Overzicht en Controleren te houden en alleen de volgorde en nadruk te veranderen. Akkoord, of toch hernoemen?
- **B (punt 12):** voor "datum laatste import" moet de importdatum worden opgeslagen. Dat is één nieuwe instelling; bestaande data blijft ongemoeid. Mag dat?
- **C (punt 9):** variant a (filterchip, geen nieuwe data) of b (eigen scherm met Gecontroleerd/Verwijderd, nieuw optioneel veld)?
- **D (punt 15):** mag "twijfel" zijn okergele kleur kwijt (vorm + tekst in neutraal), zodat amber alleen THT betekent?
