# Design-plan: Ladescan in BENU-stijl met ladekast en 3D-lade

Stand: 18-12-2026, branch `benu-ladekast` (worktree `ladescan-benu`). Stap 0 van de opdracht.

## Wat er nu is

**Stack.** Statische PWA: Vite 8, TypeScript 7, Preact 11, IndexedDB via `idb` (migraties in `src/lib/migraties.ts`), zxing-wasm in een Web Worker voor DataMatrix/EAN, Lucide-iconen, IBM Plex via @fontsource. Herkenning van opdruk, elastiekjes en strips gaat via een eigen Cloudflare Worker (AI). Tests: vitest (`src/**`), Playwright e2e met axe, deploy via GitHub Actions bij push naar `main`.

**Schermen** (hash-router in `src/app.tsx`, tabbalk onderin): Scannen (`ScanScherm`), Waarschuwingen (`Controleren`), Lades (`TellingScherm` + `Overzicht`), Instellingen, en daaronder Productbestand, Gegevens, Diagnose, Stijlgids en testpagina's.

**Stijl.** Tokens in `src/design/tokens.css`, regels in `DESIGN.md`: teal accent, IBM Plex, 4 tekstmaten, overgangen 120–160 ms, "geen decoratieve animatie". De BENU-opdracht vervangt dat bewust (groen, Nunito Sans, springs, 3D-lade). `DESIGN.md` wordt herschreven.

**Huidig datamodel.** `Telling` → `Vak` (vrije naam, bijv. "Lade A–C – vak 2") → `Doos` (GTIN, serienummer, THT, status vol/aangebroken/twijfel, geteld `aantal`). Een vak is nu een *plek waar je scant*, geen vast product. Er is geen kast, geen raster en geen vaste vakindeling.

## Nieuw datamodel

Nieuwe stores via een additieve migratie (v-volgende), de bestaande stores blijven:

| Store | Sleutel | Inhoud |
| --- | --- | --- |
| `kasten` | `id` | `Kast` { naam, bron 'foto'\|'handmatig', foto?, fotoDatum?, rijen, kolommen, nummering 'rij'\|'kolom' } |
| `laden` | `id` ("A-14") | `Lade` { kastId, bereik, rij, kolom, kaderInFoto?, kolommen: [Kolom, Kolom] } — de vaste indeling |

- `Kolom` { vakken: `LadeVak`[] }, altijd precies 2.
- `LadeVak` { id, volgorde, middel, sterkte, merk, zi?, hpk?, gtins[] }: de vaste indeling. Eén middel + sterkte + merk per vak.
- **Tellingen blijven waar ze zijn.** Per lade en telling maakt de app één bestaand scan-`Vak` aan per `LadeVak` (koppeling `Vak.ladeVakId`, nieuw optioneel veld). Zo blijven `registreerScan`, de AI-analyse, strips tellen, het overzicht en de Pharmacom-export ongewijzigd werken.
- Afgeleid, niet opgeslagen: per `LadeVak` `vol`, `aangebroken: [{ geschatAantal }]`, `tht`, `thtWaarschuwing`; per lade `laatstGeteld` en `status` (`nietGeteld` | `half` | `geteld` | `thtLetOp`). Een functie `ladeStand(lade, dozen, termijn)` in `lib/` rekent dat uit, met unittests.
- **Ladenummer.** A-01 … in de gekozen nummering (rij voor rij of kolom voor kolom). Het bereik ("Mel–Ome") komt uit het bestaande `normLadeBereik`.
- **Eerste scan stelt een indeling voor:** de doosjes van de eerste telling, gegroepeerd op middel + sterkte + merk (uit productnaam/HPK), verdeeld over twee kolommen in volgorde van scannen. Een eenvoudige editor (toevoegen, verwijderen, merk wijzigen, slepen) past dat aan.
- **Scan → vak:** een gescande doos zoekt het `LadeVak` met dezelfde GTIN, anders hetzelfde ZI/HPK, anders hetzelfde middel + sterkte + merk. Geen match: voorstel voor een nieuw vak. Dit is een **nieuwe hook rond** `registreerScan`, de herkenning zelf verandert niet.

## Schermen en routes

| Route | Scherm |
| --- | --- |
| `#/kast` (nieuwe start) | Ladekast-overzicht (G1) |
| `#/kast/nieuw` | Nieuwe ladekast (G0): Zelf invullen / Foto of video |
| `#/lade/A-14` | Lade-bovenaanzicht (G3), geopend via de uitschuif-animatie |
| `#/lade/A-14/scan` | Live-scan voor deze lade (bestaand `ScanScherm`, nieuwe kaders/sheet) |
| `#/lade/A-14/vak/<id>` | Doos-detail / bevestigen |
| `#/lade/A-14/klaar` | Lade klaar |
| `#/instellingen` | Instellingen (+ THT-termijn 1–12 mnd, haptiek, per kast raster/indeling/foto) |

De tabbalk wordt Kast · Waarschuwingen · Overzicht · Instellingen. Productbestand, Diagnose, export en Pharmacom-vergelijking blijven onder Instellingen/Overzicht.

## Tokens en componenten

- `src/design/tokens.css` krijgt de BENU-waarden uit de opdracht (groen `#58A618`, knop `#437F12`, tekst op lichtgroen `#2E5A0B`, …, lade-binnenkant, THT, aangebroken), radii (kaart 14–22, front 7, vak 4–8, pil), schaduwen, springs als CSS-`linear()`-curves en de easing `cubic-bezier(.32,.72,.18,1)`.
- Lettertype: Nunito Sans via `@fontsource/nunito-sans` (400–900); er staat geen BENU-letter in de repo.
- **Logo:** niet in de repo. Er komt een duidelijke placeholder (`BenuLogo`), te vervangen door een SVG uit het merkpakket.
- Herbruikbare componenten in `src/ui/kast/`: `LadeFront`, `Lade3D`, `Vak`, `DoosBlokjes`, `Stapper`, `StatusChip`, `KastRaster`, `KopKaart`.

## De 3D-lade technisch

Web, dus geen Reanimated/Skia. Alles met CSS 3D en de **Web Animations API** (draait op de compositor, onderbreekbaar via `animation.currentTime`).

- `Lade3D` heeft `transform-style: preserve-3d`: bodem met verzonken vakken, vier binnenwanden (`rotateX(-90deg)` / `rotateY(±90deg)`, 90px hoog) en een front. Het perspectief zit in de transform van de lade zelf (`perspective()`), want kijkafstand en verdwijnpunt veranderen mee.
- **Start/eind exact op de plek in de kast:** `getBoundingClientRect()` van het aangetikte ladefront, één keer gemeten. Zo werkt het vanuit elke rij en kolom, ook na scrollen of zoomen.
- **Eén ruimte met één kijker** (`ladeGeometrie.ts`): eerst staat de kijker recht voor de kast met de ogen boven de lade, en schuift de lade over zijn eigen diepte naar voren; daarna buigt de kijker eroverheen (90° → 0°). De bak zit tijdens het uittrekken vast aan de rand van de opening.
- **Masker:** `.lade-masker` (overflow hidden) zakt tot de bovenrand van de opening, `.lade-tegen` schuift even ver terug, zodat alleen de rand beweegt. Het staat om de 3D-scène heen: overflow binnen de scène maakt 3D plat.
- **Verloop:** één voortgang voor openen en sluiten, een vijfdegraads kromme (`glij` in `ladeFysica.ts`) die precies stil eindigt, vooraf uitgerekend als keyframes. Gat in de kast (`#2B3127`, inset-schaduw) en een dichte scrim (`#ecf1e7`), zonder `backdrop-filter`: die werd elk frame opnieuw berekend. Geen `visibility` in keyframes: dan draait de animatie op de hoofdthread.
- **Terug en omkeren** = een nieuwe beweging vanaf de plek en snelheid van dat moment (uit de formule, zonder de layout te lezen). Geen negatieve `playbackRate`: die draaide in Chrome op de hoofdthread. **Veeg omlaag:** de lade volgt de vinger 1:1, hoogstens één keer per frame en zonder setState.
- **Voorbereiden:** bij pointerdown op een front wordt de lade al net boven het scherm opgebouwd (`start: 'wacht'`).
- Indrukken: `scale(.95)` met een spring-curve + `navigator.vibrate(8)` als haptiek aanstaat (iOS heeft geen vibrate; daar alleen het visuele).
- Alleen `transform` en `opacity`. Vakken en wanden krijgen `will-change` alleen tijdens de animatie.
- **Beweging verminderen:** `matchMedia('(prefers-reduced-motion: reduce)')` met een change-listener; dan een crossfade van 150 ms zonder front of kanteling, geen scanlijn, puls of stuiter.

## Grenzen in een webapp (eerlijk)

- **Haptiek:** alleen Android (`navigator.vibrate`). iOS Safari heeft geen haptiek-API.
- **Foto van de kast:** perspectief rechttrekken (homografie op 4 hoeken) en een raster bevestigen kan in canvas/WebGL zonder nieuwe dependency. Automatische rechthoek-/lijndetectie en OCR van de labels zijn zwaar (OpenCV.js ≈ 8 MB). Voorstel: eerst handmatige hoeken + raster verslepen, labels via de bestaande AI-Worker. Video-pan met panorama-stitching laat ik voorlopig weg (scherpste frame kiezen uit een korte opname wel).
- **120 fps** volgt de browser zelf op 120Hz-schermen; meten gaat met de Performance-paneel/`requestAnimationFrame`-teller in e2e.
- **Camera-kaders:** de bestaande overlay tekent al op canvas; daar komen low-pass-gladstrijken en de nieuwe chips bij.

## Volgorde van commits

1. Datamodel + migratie + `ladeStand` met tests
2. Tokens + Nunito Sans + DESIGN.md
3. Componenten (`LadeFront`, `Vak`, `DoosBlokjes`, `Stapper`, `StatusChip`)
4. Nieuwe ladekast (G0, handmatig)
5. Ladekast-overzicht (G1)
6. 3D-lade + uitschuif-/terugveeg-animatie (G2, G3)
7. Scan-koppeling, doos-detail, lade klaar, instellingen
8. Foto van de kast (hoeken + raster)
9. Polish, e2e, screenshots in `docs/screenshots/`, opname

---

## Stand na het bouwen (18-12-2026)

Eerst gebouwd zonder `docs/referentie/` (die map bestond nog niet). De referentie kwam later op main (PR #20); daarna is de app ernaast gelegd en rechtgezet.

### Vergelijking met `docs/referentie/`

Overgenomen uit de referentie:

- Kop: logo boven de titel, titel 22 px; bij *Nieuwe ladekast* het segment in de kop, gekozen optie donkergroen met witte tekst.
- Ladefronten compacter (max. 64 px): groen stipje bij geteld, THT-chip naast het nummer, bereik eronder; kastframe rond 16 met 10 px rand.
- Legenda met kleine vierkantjes; voortgang als één regel met het percentage rechts in groen.
- Nieuwe ladekast: label *Nummering* voor de chips, voorbeeld met kop "Voorbeeld · Ladekast A / 28 laden" en gecentreerde nummers, uitleg boven de knop.
- Foto-flow: *Video-pan* (omlijnd) links, *Foto maken* rechts; het camerabeeld is lager zodat de knoppen op een klein scherm in beeld blijven.
- Lade-kop zonder kaart, witte ronde knoppen; lade breder (20 px vanaf de rand); vakken compact: middel + sterkte op één regel, merk + blokjes + aantal op de tweede, alles 11–12 px.

Bewust anders gelaten:

- **Tabbalk:** de referentie toont geen tabbalk; de app houdt hem, anders zijn Scannen, Let op en Telling niet bereikbaar.
- **Lange namen** worden in de referentie afgekapt (…); in de app lopen ze door op een tweede regel, zodat je altijd het hele middel ziet.
- **Tekst ≥ 11 px:** de referentie gebruikt 9–10 px voor de THT-chip en het bereik; de app houdt 11 px aan.
- **Voortgangsbalk** onder de regel gehouden: in één oogopslag zichtbaar hoe ver je bent.
- **Bereik op een front** staat er alleen als de lade een vakindeling heeft; de app verzint geen bereik.
- *Raster aanpassen* en *Nieuwe ladekast* staan niet meer onder de kast maar in Instellingen, zoals in de referentie (geen links onder de kast).

### Wat er is

| Onderdeel | Waar |
| --- | --- |
| Datamodel, nummering, ladestand, indelingsvoorstel | `src/lib/kast.ts` (+ tests) |
| Productnaam → middel / sterkte / merk | `src/lib/middelnaam.ts` (+ tests) |
| Homografie, warp, scherpte (beste videoframe) | `src/lib/homografie.ts` (+ tests) |
| Tokens | `src/design/benu.css`, BENU-kleuren in `src/design/tokens.css` |
| Onderdelen `LadeFront`, `Lade3D`, `VakTegel` (= Vak), `DoosBlokjes`, `Stapper`, `StatusChip`, `Pil`, `KopKaart`, `RolGetal` | `src/ui/kast/` |
| Schermen | `KastScherm` (routes), `NieuweKast`, `KastFoto`, `LadeOpen`, `DoosDetail`, `LadeKlaar`, `IndelingEditor`, `RasterAanpassen`, `KastInstellingen` |
| Koppeling met het scanscherm | `src/ui/kast/ScanLade.tsx` + 4 regels in `ScanScherm.tsx` |
| Screenshots, opname en fps-meting | `scripts/benu-screenshots.mjs` → `docs/screenshots/` (`--film`: alleen de opname, `--fps [--cpu 4]`: alleen meten) |
| Lade-animatie beeld voor beeld | `scripts/lade-beelden.mjs` |

### Wijzigingen aan bestaande logica (gemeld)

- **Herkenning en telling: niets veranderd.** Een lade scannen maakt gewone scan-vakken "Lade A-14 – vak N" aan; `registreerScan`, de AI-analyse en strips tellen zijn ongewijzigd.
- `ScanScherm.tsx`: op de drie plekken waar de app na **Lade klaar** naar de foto van de volgende ladevoorkant ging, gaat hij nu naar *Lade klaar* in de kast **als de scan vanuit de kast gestart is** (`actieveLadeId`). Daarnaast de strook "Lade A-14 · 12 dozen · 5 van 7 vakken" met **Lade afronden** (roept dezelfde `ladeKlaar()` aan) en de scanlijn.
- `DoosDetail` → **Klopt** zet `aantalHandmatig: true` op de aangebroken dozen van het vak (met de bestaande `updateDoos`), net als bevestigen in het telscherm.
- Instellingen: nieuwe velden `actieveKastId`, `actieveLadeId`. Database-versie 6 (additief).

### Verschillen met de opdracht, met reden

- **Lade-id:** intern `${kastId}:${rij}:${kolom}`, het nummer ("A-14") is een apart veld. Zo blijft een lade dezelfde als je het raster of de nummering wijzigt (de scan-vakken verhuizen mee).
- **Geen Skia, Reanimated of Vision Camera:** de app is een PWA (Preact). De 3D-lade is CSS 3D + Web Animations API; geen nieuwe dependencies behalve het lettertype.
- **Foto van de kast:** hoeken verslepen + raster bevestigen + perspectief rechttrekken werkt. **Niet gebouwd:** automatische rechthoek-/lijndetectie, OCR van de labels en een panorama uit video (te zwaar voor een PWA zonder OpenCV; de labels kunnen later via de bestaande AI-Worker). *Video-pan* kiest het scherpste frame uit 3 s video. Bij een foto krijgt de kast een gelijk verdeeld raster; per lade hoekpunten verslepen kan nog niet.
- **Camera-kaders in de live-scan:** de bestaande canvas-overlay is gebleven (met de groene tokens). Nieuwe chips per doos ("VOL", "±18 TABL"), pop-in per kader, low-pass-gladstrijken en de toast "Herkend: …" zijn **niet gebouwd**: dat zit diep in `ScanScherm` en `scan/overlay.ts` en raakt de herkenning. "12 van 14 dozen" werd "12 dozen · 5 van 7 vakken": een verwacht aantal dozen kent de app niet.
- **"Stippen per strip"** in het doos-detail: de app weet niet hoeveel tabletten er in een strip zitten. Het zijn stippen per tablet in groepjes van 10.
- **Haptiek:** `navigator.vibrate`, dus alleen Android; iPhone heeft in de browser geen haptiek.
- **Startpositie van de lade:** het front valt precies op het front in de kast; de lade staat daar op 90° in plaats van de ~84° uit de opdracht.
- **Tabbalk:** sinds 19-12 drie tabs: *Ladekast*, *Let op* (was *Waarschuwingen*) en *Telling* (was *Lades*). Scannen start vanuit de lade, Instellingen zit achter het tandwiel op de ladekast. Sinds 28-12: *Ladekast*, *Telling* en *Instellingen*; foto per vak en *Lade klaar* bestaan niet meer, zie [DESIGN.md](../DESIGN.md).
- **Shared-element** vak → doos-detail via de View Transitions API (Chrome/Android, Safari 18+); waar die ontbreekt schuift de sheet gewoon omhoog.

### Gemeten

- Framerate (headless Chromium, 375 × 667, 28 laden, 14 dozen in de lade): uitschuiven, terugvegen en terugschuiven elk **60 fps, 0 frames boven 25 ms**. Op een echte telefoon nog meten (Chrome DevTools → Performance); live blur (`backdrop-filter`) is de zwaarste laag.
- Startpositie vanuit alle vier de hoeken van een 7 × 4-kast en vanaf een foto-kast: binnen 1–4 px.
- 12 × 8 en 1 × 1: past, nummers niet afgekapt; bij < 58 px breed valt het bereik op het front weg.
- Lade met 8 + 14 vakken: de lade scrolt binnen het paneel, tekst ≥ 11 px.
- Beweging verminderen: crossfade 150 ms, geen front, geen kanteling.
- Unit-tests 339/339 (waarvan 27 nieuw), e2e Chromium 14/14 incl. axe.

### Nog te doen / te testen op een toestel

- Echte foto van een ladekast (scheef, slecht licht).
- Fps op een echte (oudere) telefoon en een 120 Hz-scherm.
- Het BENU-logo uit het merkpakket (eerst navragen of het in een openbare app mag).
- E2e-test voor de ladekast-flow (nu alleen handmatig en met het screenshotscript getest).
