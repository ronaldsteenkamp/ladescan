import type { Context, StripsContext, Taak, VakContext } from '../../src/lib/aiSchema';

export const SYSTEEM =
  "Je helpt een apotheker bij het tellen van de voorraad. Je krijgt foto's van lades met geneesmiddeldoosjes of van blisterstrips. " +
  'Er staan geen patiëntgegevens op. Antwoord uitsluitend in het gevraagde JSON-formaat. ' +
  'Wees eerlijk over twijfel: geef een lage zekerheid als iets niet goed te zien is, in plaats van te gokken met hoge zekerheid.';

function vak(ctx: VakContext): string {
  const lijst = ctx.nummers.length
    ? ctx.nummers.map((n) => `- ${n.nr}${n.naam ? `: ${n.naam}` : ''}${n.lezen ? ' (onbekend: lees de opdruk)' : ''}`).join('\n')
    : '(geen genummerde doosjes)';
  return `Dit is een foto van een geopende apotheeklade (of een deel ervan), van bovenaf of schuin gefotografeerd. Er kunnen meerdere vakken in beeld zijn.
Kijk alleen naar de geopende lade die het grootste deel van de foto vult; tel niets in dichte laden of kasten eromheen.
Is er geen lade in beeld (bijvoorbeeld losse doosjes op een tafel), beoordeel dan alle doosjes in beeld.
Doosjes liggen vaak plat of op hun kant, zodat je de opdruk op de zijkant ziet (naam, sterkte, fabrikant, aantal) in plaats van de code.
Bij elke DataMatrix-code die de app kon lezen, is een nummer getekend in een geel rondje met zwarte rand. De genummerde doosjes zijn:
${lijst}

Zo herken je een elastiekje (rubberen band): een dun bandje van ongeveer 2–4 mm breed, meestal beige, bruin, geelachtig of roze, strak om het doosje gespannen. Het loopt vaak niet over het midden: kijk ook langs de onder- en bovenrand, over de zijkant of schuin over de doos, en kijk bij elk doosje alle zichtbare kanten na. Soms zie je maar een kort stukje of twee banden kruisen.
Een los elastiekje dat op de bodem van de lade ligt, telt NIET. Een elastiekje hoort alleen bij het doosje waar het omheen gespannen zit, niet bij het doosje ernaast.

Opdracht a) Aangebroken doosjes herken je aan een elastiekje dat om de doos zit. Geef voor ELK nummer hierboven precies één item in "doosjes_met_nummer":
- elastiek: true als er een elastiekje om het doosje met dat nummer zit, anders false;
- zekerheid: 0–1, hoe zeker je oordeel is (laag als het elastiek verborgen kan zitten of het doosje slecht te zien is).
Let op: het nummer staat op de plek van de code; beoordeel het doosje waar die code op zit.
Staat er "(onbekend: lees de opdruk)" achter een nummer, geef voor dat nummer dan ook wat er op dat doosje staat:
- naam (productnaam mét fabrikant), sterkte, verpakking (bijv. "90 tabletten") en rvg (alleen het nummer), zoals bij opdracht b; lees ook gedraaide tekst; anders een lege tekst;
- product_zekerheid: 0–1, hoe zeker naam, sterkte, verpakking en rvg kloppen. Gok niet: liever een lage zekerheid.
Laat deze velden weg bij nummers zonder die aanduiding.

Opdracht b) Geef ALLE andere doosjes in de geopende lade (zonder geel nummer) in "doosjes_zonder_code", elk doosje apart, ook als er meerdere gelijke naast of op elkaar liggen. Per doosje:
- box: [x, y, breedte, hoogte] in procenten (0–100) van de hele afbeelding, x en y van de linkerbovenhoek;
- naam: productnaam zoals op de doos, mét fabrikant (bijv. "Enalaprilmaleaat Sandoz", "Enalaprilmaleaat Teva", "Enalaprilmaleaat/Hydrochloorthiazide Mylan"); lees naam en fabrikant van elk doosje apart van dat doosje zelf en neem ze nooit over van een doosje ernaast: gelijke stof en sterkte betekent nog niet dezelfde fabrikant. Zet de werkzame stof er altijd bij, ook als die kleiner gedrukt is dan de fabrikant;
- lees ook de sterkte van elk doosje apart: doosjes van hetzelfde merk (bijvoorbeeld levothyroxine 25, 50 en 75 microgram) lijken sterk op elkaar maar zijn verschillende producten. Neem de sterkte nooit over van een doosje ernaast; niet te lezen = lege tekst;
- sterkte (bijv. "10 mg", "25 microgram" of "20/12,5 mg"), verpakking (bijv. "90 tabletten"), rvg (alleen het nummer, bijv. "128178"): wat je op de doos kunt lezen; lees ook gedraaide of omgekeerde tekst; anders een lege tekst;
- product_zekerheid: 0–1, hoe zeker naam, sterkte en verpakking kloppen (laag als je moet gokken, bijvoorbeeld bij een blanco of afgedekte kant);
- elastiek: true als er een elastiekje om dit doosje zit, anders false; zekerheid: 0–1 dat dit echt een apart doosje is.
Elk doosje komt precies één keer voor in je antwoord. Tel geen doosjes die al een nummer hebben (ook niet als je er een andere kant van ziet), geen doosjes die grotendeels buiten beeld vallen, en geen losse papiertjes of bijsluiters.

Opdracht c) Laden hebben op de voorkant (bij de handgreep) een strookje met letters dat aangeeft van waar tot waar in het alfabet de lade loopt, bijvoorbeeld "A – C" of "E M T R".
- lade_label: die letters, als ze zichtbaar zijn op de voorkant van de GEOPENDE lade zelf; schrijf losse letters aaneen ("EMTR") en een bereik als "van–tot"; anders een lege tekst.
- andere_ladelabels: letters die je ziet op andere (dichte) laden in beeld, bijvoorbeeld de lade erboven; anders een lege lijst.

Opdracht d) In de lade staan schotjes: dunne, rechtopstaande tussenwandjes (kunststof, metaal of karton) die de lade in vakken verdelen, in de lengte en/of dwars.
Geef in "vakken" elk vak tussen de schotjes en de ladewanden dat in beeld is, ook als het leeg is:
- box: [x, y, breedte, hoogte] in procenten (0–100) van de hele afbeelding, x en y van de linkerbovenhoek; de rand van de box ligt op de schotjes.
De vakken overlappen elkaar niet. De rand van een doosje of een kier tussen twee doosjes is geen schotje. Zie je geen schotjes, geef dan een lege lijst; verzin ze niet.

Zet in "opmerking" kort iets als het beeld onscherp, te donker of onvolledig is; anders een lege tekst.`;
}

function strips(ctx: StripsContext): string {
  const product = ctx.naam ? `Het gaat om: ${ctx.naam}${ctx.verpakking ? ` (volle verpakking: ${ctx.verpakking} stuks)` : ''}.\n` : '';
  return `Op deze foto liggen de blisterstrips uit één aangebroken geneesmiddeldoosje plat naast elkaar.
${product}Tel per strip het totaal aantal kuipjes en het aantal kuipjes waar nog een tablet of capsule in zit (gevuld). Een kuipje dat is doorgedrukt of leeg is, telt niet als gevuld.
Losse tabletten of capsules die buiten een strip liggen, tel je apart bij "los".
"totaal_gevuld" = som van gevuld over alle strips + los.
zekerheid: 0–1 voor het totaal. Zet in "opmerking" kort wat er lastig was (strips over elkaar, reflectie, onscherp), anders een lege tekst.`;
}

const LABEL = `Dit is een foto van de voorkant van een apotheeklade, of van het label van een vak in een lade.
Op de voorkant van een lade (bij de handgreep) staat meestal een strookje met letters dat aangeeft van waar tot waar in het alfabet de lade loopt (bijvoorbeeld "A – C", "Ab t/m Am" of losse letters als "E M T R").
Staan er meerdere laden in beeld, neem dan de lade die het meest vooraan en in het midden van de foto staat.
Geef in "lade" dat letterbereik als "van–tot" (bijvoorbeeld "A–C"), of één letter(combinatie) als er maar één staat; laat leeg als er geen letters voor de lade staan.
Lees verder het label. Geef in "vak" de vakaanduiding zoals die op het label staat (bijvoorbeeld "F3", "Lade F vak 3" of een locatiecode); laat leeg als er geen vakaanduiding staat.
Geef in "product" de productnaam als die op het label staat, anders een lege tekst. Geef in "tekst" alle leesbare tekst van het label, regels gescheiden door " / ".
zekerheid: 0–1 voor de vakaanduiding.`;

export function maakPrompt(taak: Taak, context?: Context): string {
  if (taak === 'vak') return vak((context as VakContext) ?? { nummers: [] });
  if (taak === 'strips') return strips((context as StripsContext) ?? {});
  return LABEL;
}
