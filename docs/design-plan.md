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
- Afgeleid, niet opgeslagen: per `LadeVak` `vol`, `aangebroken: [{ geschatAantal }]`, `tht`, `thtWaarschuwing`; per lade `laatstGeteld` en `status` (`nietGeteld` | `geteld` | `thtLetOp`). Een functie `ladeStand(lade, dozen, termijn)` in `lib/` rekent dat uit, met unittests.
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

- Eén `perspective: 1100px` op de laag over het scherm; `Lade3D` heeft `transform-style: preserve-3d`: bodem met verzonken vakken, vier binnenwanden (`rotateX(-90deg)` / `rotateY(±90deg)`, ~46px hoog) en een groot front.
- **Start/eind exact op de plek in de kast:** `getBoundingClientRect()` van het aangetikte ladefront → transform-origin op de voorrand van de lade, beginschaal = frontbreedte / ladebreedte (≈0.22). Zo werkt het vanuit elke rij en kolom, ook na scrollen of zoomen.
- Keyframes (≈950 ms): 0% rotateX 84°, scale 0.22 → 32% rotateX 80°, scale 0.31, translateY +36px → 100% rotateX 0°, scale 1. Front-opacity 1 → 0 tussen 28% en 55%. Gat in de kast (`#2B3127`, inset-schaduw) en scrim (`rgba(236,241,231,.88)` + blur 5px; valt terug op alleen de scrim als `backdrop-filter` hapert). Kop, legenda en knop faden in vanaf 700 ms.
- **Terug** = dezelfde animatie met `playbackRate = -1`. **Veeg omlaag** op het bovenaanzicht: pointer-events zetten `currentTime` direct (geen setState per frame), bij loslaten beslissen snelheid en positie, de animatie loopt verder vanaf waar je losliet.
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
