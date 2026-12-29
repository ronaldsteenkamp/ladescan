# Ladescan

Mobiele webapp (PWA) om in de apotheek lade voor lade de voorraad te tellen met de GS1 DataMatrix-codes (FMD) op de doosjes.

**Live:** https://ronaldsteenkamp.github.io/ladescan/

**Status:** in gebruik (versie 0.5). Ladekast, kolommen filmen, strips tellen met AI-hulp, overzicht per ZI-nummer, vergelijking met de Pharmacom-voorraad, export en back-up werken. Zie [CHANGELOG.md](CHANGELOG.md).

## Wat het doet

- **Ladekast:** de app opent op een raster van laden met per lade de status. Een lade schuift open naar een bovenaanzicht met de vakken, volle en aangebroken dozen.
- **Kolommen filmen** met de achtercamera, meerdere DataMatrix-codes per beeld (plus EAN). Elk doosje (GTIN + serienummer) telt één keer.
- **Vervaldatum:** waarschuwing bij vervallen of bijna vervallen doosjes.
- **AI-hulp** (via een eigen Cloudflare Worker, met Gemini, Workers AI of Claude): elastiekjes (aangebroken), doosjes zonder leesbare code, strips tellen met één foto en onbekende GTIN's koppelen aan het assortiment.
- **Assortiment** uit Pharmacom en Brocacef (Brokis), te delen met het team via de Worker.
- **Overzicht per ZI-nummer** met volle verpakkingen en losse stuks, en het verschil met de voorraadstand uit het Pharmacom-rapport *Inventarisatie-overzicht*. Ook als CSV.
- **Ladescan voor pc**: telling controleren naast het overzicht uit Pharmacom, en goedgekeurde correcties laten boeken. Downloaden: [laatste versie](https://github.com/ronaldsteenkamp/ladescan/releases/latest).
- **Offline**, en alle tellingen staan alleen op het toestel. Back-up en terugzetten via een bestand.

## Documentatie

| Voor | Document |
| --- | --- |
| Gebruikers | [Handleiding](docs/handleiding.md): installeren, taxe importeren, tellen, aangebroken doosjes, Pharmacom, back-up, problemen |
| Assistentes, pc | [Korte handleiding voor de pc](docs/pc-assistentes.md): installeren, tellen, goedkeuren, verwerken, herstellen |
| ICT | [Ladescan voor pc](docs/pc-ict.md): wat het doet, netwerkverbindingen, waar gegevens staan |
| Iedereen | [Wat nog niet is getest](docs/pc-niet-getest.md) |
| Beheerder | [Beheer](docs/beheer.md): Worker, tokens wisselen, model, kosten, nieuwe versie uitbrengen |
| Ontwikkelaars | [Architectuur](docs/architectuur.md): modules, IndexedDB en migraties, gegevensstroom |
| Privacy / BENU | [Privacy](docs/privacy.md) |
| Achtergrond | [Audit](docs/audit.md) |

## Ontwikkelen

Node 24.

```bash
npm install
npm --prefix worker install
```

| Commando | Wat |
| --- | --- |
| `npm run dev` | dev-server op http://localhost:5184 |
| `npm run dev:telefoon` | dev-server met HTTPS op het netwerk, voor de camera op je telefoon |
| `npm run lint` / `npm run format` | ESLint / Prettier |
| `npm run typecheck` | strikte typecheck van app en Worker |
| `npm test` / `npm run test:dekking` | unittests (met dekking) |
| `npm run test:worker` | tests van de Worker |
| `npm run e2e` | Playwright (Chromium en WebKit) met nagebootste camera en Worker |
| `npm run build` | productiebuild in `dist/` |
| `npm run controleer` | alles achter elkaar, zoals CI |
| `npm run controleer:geheimen` | zoekt sleutels, tokens en taxe-bestanden in build, repo en historie |

Lokaal alleen Chromium voor de e2e-tests: `npx playwright test --project=chromium`.

> **Taxe-bestanden** vallen onder de licentie van Z-Index en mogen nooit in de repo, ook niet als testbestand. `taxe-voorbeeld/` staat in `.gitignore`. De tests gebruiken verzonnen producten.

## CI/CD

- **CI** (`.github/workflows/ci.yml`) op elke push en pull request: lint, format, typecheck, unittests met dekking, Worker-tests, build, geheimencontrole, e2e met axe. Is op `main` precies dezelfde code al op de tak getest, dan slaat hij de e2e over; de uitgave gebruikt dan ook de al geteste `Ladescan.exe` (`.github/eerder-getest.sh`).
- **Deploy** naar GitHub Pages alleen vanaf `main`, na groene CI.
- **Worker** (`.github/workflows/worker.yml`) alleen handmatig of via een tag `worker-v*`. Zie [beheer.md](docs/beheer.md).

---

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="src/design/rs-badge-donker.svg">
  <img src="src/design/rs-badge.svg" alt="Gemaakt door Ronald Steenkamp. Vraag of probleem? Laat het me weten." width="360">
</picture>
