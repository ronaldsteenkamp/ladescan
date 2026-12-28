# Beheer

Voor wie Ladescan beheert: de Worker, tokens, het AI-model, kosten en nieuwe versies.

## Overzicht

| Onderdeel | Waar | Hoe bijwerken |
| --- | --- | --- |
| App (PWA) | GitHub Pages, `https://ronaldsteenkamp.github.io/ladescan/` | Merge naar `main` → CI → automatisch gedeployd |
| Worker (AI-doorgeefserver) | Cloudflare Workers, map `worker/` | Workflow **Worker deployen** (handmatig of tag `worker-v*`) |
| Geheimen | Cloudflare (Worker-secrets) en GitHub (repository-secret) | Zie hieronder; nooit in de code |

## Worker opzetten (eenmalig)

Benodigd: een Cloudflare-account. Een API-sleutel van Anthropic (console.anthropic.com) is optioneel: zonder sleutel gebruikt de Worker gratis AI, het liefst Google Gemini met Workers AI als reserve (zie [Gratis AI](#gratis-ai-cloudflare-workers-ai)).

```bash
cd worker
npm install
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY   # optioneel: zonder sleutel gratis Workers AI
npx wrangler secret put TOEGANGSTOKEN
npx wrangler secret put BEHEERTOKEN   # optioneel: wachtwoord voor het gedeelde assortiment
npm run deploy
```

- Een goed token maak je zo: `node -e "console.log(crypto.randomUUID()+crypto.randomUUID())"` (minstens 32 tekens).
- Pas in `worker/wrangler.toml` bij `TOEGESTANE_HERKOMST` de adressen aan waar de app draait. Alleen die adressen krijgen toegang vanuit de browser. Staat er niets, dan krijgt geen enkele browser toegang.
- Een eigen Worker? Zet het adres in `STANDAARD_WORKER` in `src/lib/settings.ts` en bouw de app opnieuw. Vul in de app bij **Instellingen → AI-hulp** het token in en tik op **Verbinding testen**.
- Draait de Worker niet op `*.workers.dev` maar op een eigen domein? Bouw de app dan met `LADESCAN_WORKER_HERKOMST=https://jouw.domein`. Anders blokkeert de Content-Security-Policy de verbinding.

Instellingen in `worker/wrangler.toml` (`[vars]`, geen geheimen):

| Variabele | Betekenis |
| --- | --- |
| `AANBIEDER` | `auto` (standaard): Claude als `ANTHROPIC_API_KEY` is gezet, anders Gemini als `GEMINI_API_KEY` is gezet, anders Workers AI; of `claude` / `gemini` / `workers-ai` |
| `MODEL` | Claude-model, standaard `claude-sonnet-5-5` |
| `WORKERS_AI_MODEL` | beeldmodel van Workers AI, standaard `@cf/meta/llama-4-scout-17b-16e-instruct` |
| `GEMINI_MODEL` | Gemini-model, standaard `gemini-3.5-flash-lite` (alleen met secret `GEMINI_API_KEY`) |
| `EFFORT` | leeg = standaard van het model, of `low` / `medium` / `high` / `xhigh` / `max` |
| `FALLBACK` | `default`: bij een weigering of overbelasting automatisch een ander model; `uit`: niet |
| `TOEGESTANE_HERKOMST` | komma-gescheiden lijst met adressen die de Worker vanuit de browser mogen aanroepen |
| `MAX_PER_MINUUT` | verzoeken per minuut per IP-adres (reserve; de `[[ratelimits]]`-binding gaat voor) |

## Worker deployen via GitHub

De workflow `.github/workflows/worker.yml` deployt de Worker met wrangler. Dat gebeurt:

- **vanzelf** bij een push naar `main` die iets verandert in `worker/`, `src/lib/aiSchema.ts` of de workflow zelf,
- **handmatig**: GitHub → Actions → **Worker deployen** → *Run workflow* (vink *forceren* aan om ook zonder wijzigingen te deployen), of
- **met een tag**: `git tag worker-v0.3.0 && git push origin worker-v0.3.0`.

Bij een tag of handmatig starten zonder *forceren* wordt alleen gedeployd als `worker/` (of het gedeelde schema `src/lib/aiSchema.ts`) is veranderd sinds de vorige `worker-v*`-tag. Vooraf draaien de typecheck en de tests van de Worker.

Eenmalig instellen:

1. Maak in Cloudflare een API-token met het sjabloon **Edit Cloudflare Workers**.
2. Zet het in GitHub als repository-secret `CLOUDFLARE_API_TOKEN` (Settings → Secrets and variables → Actions → *New repository secret*). Een secret met dezelfde naam bij de environment `cloudflare` mag ook; die gaat dan voor.
3. Maak in GitHub een environment `cloudflare` (Settings → Environments). Voeg eventueel *required reviewers* toe, zodat elke deploy eerst goedgekeurd moet worden.
4. Alleen als het token bij meer dan één Cloudflare-account hoort: zet het account-ID als repository-*variable* `CLOUDFLARE_ACCOUNT_ID` (zelfde pagina, tabblad *Variables*).

Ontbreekt het token, dan stopt de workflow meteen met de melding **CLOUDFLARE_API_TOKEN ontbreekt**. Zet het secret en start de workflow opnieuw (*Re-run jobs*), of push een nieuwe `worker-v*`-tag.

## Toegangstoken wisselen (zonder dat de app stopt)

De Worker accepteert tijdelijk twee tokens: `TOEGANGSTOKEN` (nieuw) en `TOEGANGSTOKEN_VORIG` (oud).

1. Maak een nieuw token (zie hierboven).
2. Zet het oude token apart als vorig token:
   ```bash
   cd worker
   npx wrangler secret put TOEGANGSTOKEN_VORIG   # plak het HUIDIGE token
   ```
3. Zet het nieuwe token:
   ```bash
   npx wrangler secret put TOEGANGSTOKEN         # plak het NIEUWE token
   ```
   Beide tokens werken nu.
4. Vul het nieuwe token op elk toestel in (**Instellingen → Geavanceerd → AI-koppeling**) en tik op **Verbinding testen**.
5. Werken alle toestellen met het nieuwe token? Haal dan het oude weg:
   ```bash
   npx wrangler secret delete TOEGANGSTOKEN_VORIG
   ```

Wissel het token als een toestel kwijt is, als een medewerker vertrekt, of minstens eens per jaar. Is een token uitgelekt, sla dan stap 2 over: zet direct het nieuwe token.

## Gedeeld assortiment

Zodat een telefoon met één knop het assortiment heeft, bewaart de Worker het gedeelde Pharmacom- en Brocacef-assortiment in Cloudflare KV (binding `ASSORTIMENT` in `worker/wrangler.toml`).

- Het **wachtwoord** van de beheerder is het Worker-geheim `BEHEERTOKEN`. Daarmee kun je ophalen (`GET /assortiment`), plaatsen (`PUT /assortiment/pharmacom` of `/assortiment/brocacef`) en wissen (`DELETE`). Ophalen kan ook met het toegangstoken van de AI-hulp; toestellen met dat token halen een nieuwe versie vanzelf op.
- Bij de **eerste start** vraagt de app om een wachtwoord en haalt dan meteen het assortiment op. Geef collega's daarvoor het **toegangstoken** (`TOEGANGSTOKEN`), niet het beheerderswachtwoord: met het beheerderswachtwoord kun je het assortiment ook overschrijven en wissen. Met het toegangstoken staat de analyse ook meteen aan; de app bewaart dat token op het toestel.
- De app bewaart het wachtwoord van de beheerder nergens. De beheerder tikt het in bij **Delen met het team** en, op andere telefoons, bij **Assortiment ophalen**.
- Het Worker-adres zit in de app (`STANDAARD_WORKER` in `src/lib/settings.ts`).
- Per IP-adres zijn maximaal 20 pogingen per minuut toegestaan. Kies toch een wachtwoord van minstens 12 tekens, bijvoorbeeld drie losse woorden.

Wachtwoord instellen of wijzigen:

```bash
cd worker
npx wrangler secret put BEHEERTOKEN
```

Wissen voor iedereen:

```bash
curl -X DELETE -H "Authorization: Bearer <wachtwoord>" https://<worker>/assortiment/brocacef
curl -X DELETE -H "Authorization: Bearer <wachtwoord>" https://<worker>/assortiment/pharmacom
```

Het assortiment bevat Z-Index-gegevens. Controleer of jullie Z-Index-licentie delen binnen de apotheek op deze manier toestaat.

## Gratis AI (Cloudflare Workers AI)

Zonder `ANTHROPIC_API_KEY` analyseert de Worker met **Workers AI** van Cloudflare, via de `[ai]`-binding in `wrangler.toml`. Er is geen sleutel of betaalgegeven voor nodig.

- **Gratis tot 10.000 neurons per dag.** Een vakfoto kost ongeveer 70–160 neurons, een stripfoto minder: genoeg voor zo'n 60–100 vakfoto's per dag. Is de daglimiet op, dan meldt de app *limiet bereikt* en blijven de vakfoto's bewaard; de volgende dag (00:00 UTC) werkt het weer.
- **Nauwkeurigheid:** het open model (Llama 4 Scout) leest namen, sterkte en verpakking goed, maar ziet elastiekjes en kleine doosjes minder betrouwbaar dan Claude en geeft vaak een te hoge zekerheid. Controleer de eerste lades dus extra.
- **Terug naar Claude:** `npx wrangler secret put ANTHROPIC_API_KEY` en deployen. Met `AANBIEDER = "workers-ai"` blijft de Worker Workers AI gebruiken, ook met een sleutel.
- **Verbruik:** dash.cloudflare.com → AI → Workers AI.

### Gemini (eerste keus) en Workers AI als reserve

Met een Gemini-sleutel analyseert de Worker eerst met Google **Gemini 3.5 Flash-Lite**, ook gratis. Getest op 18-12-2026 met een echte ladefoto (10 doosjes Enalapril): alle namen, fabrikanten en sterktes goed en 4 van de 5 elastiekjes, in 7 seconden. Llama 4 Scout (Workers AI) zag op dezelfde foto geen enkel elastiekje. Faalt Gemini of is de gratis limiet op, dan neemt Workers AI het over (en andersom). Google toont de precieze limiet per project in AI Studio (aistudio.google.com → *Rate limit*).

1. Maak een API-sleutel in Google AI Studio (aistudio.google.com → *Get API key*). Een betaalgegeven is niet nodig.
2. Zet hem in de Worker: `npx wrangler secret put GEMINI_API_KEY`. Opnieuw deployen hoeft niet.
3. Controleer: `/status` van de Worker meldt `"aanbieder": "gemini"` en als `reserve` het Workers AI-model. Of test met een echte foto: `powershell -ExecutionPolicy Bypass -File scripts\test-aanbieder.ps1` (vraagt het toegangstoken verborgen; `-Aanbieder workers-ai` test de reserve).

- Is Gemini overbelast (503), dan probeert de Worker het na 2 seconden nog één keer, en anders Workers AI.
- Gemini tekent vakjes als [ymin, xmin, ymax, xmax] op 0–1000; de Worker rekent dat om naar procenten.
- Op het gratis niveau mag Google de verzoeken (dus de vakfoto's, zonder patiëntgegevens) gebruiken om zijn modellen te verbeteren.
- Bij een ongeldig antwoord of een weigering valt de Worker níet terug op de reserve: dat is geen storing, en de app toont dan *mislukt* met **Opnieuw proberen**.
- Liever toch Workers AI eerst? Zet `AANBIEDER = "workers-ai"`; Gemini blijft dan de reserve.

## Ander AI-model kiezen

1. Pas `MODEL` (en eventueel `EFFORT`) aan in `worker/wrangler.toml`.
2. Test eerst met de testpagina's in de app (**Instellingen → Diagnose → Testen**) en een paar echte foto's.
3. Deploy de Worker (zie hierboven) en noteer het in `CHANGELOG.md`.

De antwoorden worden altijd gecontroleerd tegen het schema in `src/lib/aiSchema.ts`. Een model dat zich daar niet aan houdt, geeft "ongeldig antwoord" en geen verkeerde tellingen.

## Kosten in de gaten houden

- **Anthropic:** console.anthropic.com → *Usage* en *Cost*. Stel daar een maandlimiet (*spend limit*) en een e-mailwaarschuwing in.
- Elke vakfoto of stripfoto is één verzoek; een ongeldig antwoord kost hooguit één extra poging. Het antwoord van de Worker bevat het tokengebruik (`gebruik`).
- **Workers AI:** gratis tot de daglimiet (zie [Gratis AI](#gratis-ai-cloudflare-workers-ai)); Gemini is gratis tot de limiet in AI Studio. Daarboven alleen kosten op het betaalde Workers-plan.
- **Cloudflare:** dash.cloudflare.com → Workers → *ladescan* → *Metrics*. Het gratis plan is ruim voldoende voor één apotheek.
- Het aantal verzoeken is begrensd (`[[ratelimits]]` in `wrangler.toml`). Verlaag die grens als de kosten oplopen.
- Een kleiner of goedkoper model (`MODEL`) of een lagere `EFFORT` verlaagt de kosten. Test eerst of de herkenning goed genoeg blijft.

## Nieuwe versie van de app uitbrengen

1. Werk op een branch en open een pull request. CI draait lint, typecheck, unittests met dekking, Worker-tests, build, de geheimencontrole en de e2e-tests (Chromium en WebKit).
2. Kies het nieuwe versienummer volgens semver:
   - **patch** (0.2.**1**): alleen herstel;
   - **minor** (0.**3**.0): nieuwe functie;
   - **major** (**1**.0.0): wijziging die oude back-ups of werkwijzen breekt.
3. Pas `version` aan in `package.json` (`npm version minor --no-git-tag-version`) en zet de wijzigingen onder een nieuw kopje in `CHANGELOG.md`.
4. Merge naar `main`. Na groene CI wordt de app gedeployd naar GitHub Pages.
5. Daarna maakt de workflow **Release** vanzelf de tag (`v0.3.0`) en een GitHub-release met het kopje uit `CHANGELOG.md`. Staat er bij het kopje nog "nog niet uitgebracht", of bestaat de tag al, dan gebeurt er niets. Zet dus de datum in het kopje als je wilt uitbrengen.
   Bij de release horen ook `Ladescan.exe`, `Ladescan.exe.sha256` en `versie.txt`: de workflow bouwt en test het pc-programma eerst opnieuw. Lukt dat niet, dan komt er geen release.
6. Ladescan voor pc meldt de nieuwe versie binnen vier uur, of bij het openen. Wijzigt er alleen iets zonder nieuw versienummer, dan merkt de pc-versie dat niet.
7. Op de toestellen verschijnt **Nieuwe versie beschikbaar — Bijwerken** (niet op het scanscherm). Het versienummer staat onderaan Instellingen en bij Diagnose.

**Database veranderen?** Voeg een nieuwe stap toe aan `MIGRATIES` in `src/lib/migraties.ts`, met een test. Verander nooit een bestaande stap. Zie [architectuur.md](architectuur.md#indexeddb).

## Controle op geheimen

```bash
npm run controleer:geheimen
```

Dit script doorzoekt de build (`dist/`), alle bestanden in de repo en de hele git-historie naar API-sleutels, tokens en taxe-bestanden. Het **meldt** alleen wat het vindt en past niets aan. Het draait ook in CI.

### Er staat een geheim in de historie

1. **Trek het geheim direct in**: maak een nieuwe Anthropic-sleutel, of wissel het toegangstoken (zie hierboven). Dat is het belangrijkste. Een uitgelekte sleutel blijft uitgelekt, ook als je hem uit de historie haalt.
2. Haal het bestand uit de huidige versie en zet het in `.gitignore`.
3. Wil je het ook uit de historie halen (bijv. een taxe-bestand, vanwege de licentie)? Dat herschrijft de historie van iedereen. Overleg eerst, en gebruik dan `git filter-repo` volgens de GitHub-handleiding *Removing sensitive data from a repository*. Vraag GitHub Support daarna de gecachte weergaven te wissen.

## Hulp bij storingen

- Vraag de gebruiker om **Instellingen → Diagnose → Kopiëren**. Daarin staan de versie, de database-versie, de browser, de AI-wachtrij en de laatste 500 logregels (zonder foto's of tokens).
- Worker-logs: `cd worker && npx wrangler tail`. Daarin staat alleen het soort fout, nooit foto's of tokens.
- Foutcodes van de Worker:

| HTTP | `code` | Betekenis |
| --- | --- | --- |
| 401 | `token` | Toegangstoken ontbreekt of klopt niet |
| 403 | `herkomst` | De app draait op een adres dat niet in `TOEGESTANE_HERKOMST` staat |
| 404 / 405 | `pad` / `methode` | Verkeerd adres of verkeerde methode |
| 413 | `te_groot` | Foto groter dan ± 7,5 MB |
| 415 | `verzoek` | Geen JSON gestuurd |
| 422 | `ongeldig` / `geweigerd` | Het model gaf geen bruikbaar antwoord |
| 429 | `limiet` / `api_limiet` | Te veel verzoeken (Worker of Anthropic). De app probeert het later opnieuw |
| 500 / 502 | `sleutel` / `api` / `intern` | API-sleutel ontbreekt of is ongeldig, of een storing bij Anthropic |
