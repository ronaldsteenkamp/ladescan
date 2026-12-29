/** Ladescan voor pc zonder telefoon: telbestand, controleren, goedkeuren, opdracht, geen internet en wissen. */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { Stand } from '../src/koppel/bericht';
import { inventarisatieRapport, pharmacomRapport } from '../src/test/fixtures';
import { PC_HERKOMST } from '../worker/src/koppel';
import { WORKER } from './hulp';
import { zetNepHost } from './nephost';
import { NepNieuw } from '../src/pc/runner/nep';
import { openPcContext } from './pc';

const NU = Date.now();
const GTIN = { testamol: '08712345000011', veelol: '08712345000028', slaap: '08712345000035' };
/** Verzonnen artikelen; de naam in het overzicht en in de telling komt via het interne nummer bij elkaar. */
const artikelen = [
  { lokatie: 'LK', intnr: 'T0001', kontr: '99001', naam: 'TESTAMOL TABLET 500MG', verpakking: '50ST', vol: 1 },
  { lokatie: 'LK', intnr: 'T0002', kontr: '99002', naam: 'VEELOL TABLET 20MG', verpakking: '30ST', vol: 9 },
  { lokatie: 'LK', intnr: 'T0003', kontr: '99003', naam: 'SLAAPVERZIN TABLET 5MG', verpakking: '20ST', vol: 2 },
  { lokatie: 'LK', intnr: 'T0007', kontr: '99007', naam: 'NERGENSOL TABLET 5MG', verpakking: '20ST', vol: 4 },
  { lokatie: 'OW', intnr: 'T0003', kontr: '99003', naam: 'SLAAPVERZIN TABLET 5MG', verpakking: '20ST' },
];

function telbestand(volgnr: number, testamol: number): Buffer {
  const doos = (id: string, gtin: string) =>
    ({ id, vakId: 'v1', soort: 'gs1', gtin, status: 'vol', telStatus: 'niet_nodig', gescand: NU }) as const;
  const product = (gtin: string, naam: string, zi: string, verpakking: number) =>
    ({ gtin, naam, zi, verpakking, eenheid: 'stuks', onbekend: false }) as const;
  const s: Stand = {
    v: 1,
    soort: 'stand',
    volgnr,
    telling: { id: 't1', naam: 'Proefkast', gemaakt: NU },
    vakken: [{ id: 'v1', naam: 'Lade A-1 – vak 1', volgorde: 1, gemaakt: NU }],
    dozen: [
      ...Array.from({ length: testamol }, (_, i) => doos(`t${i}`, GTIN.testamol)),
      doos('v', GTIN.veelol),
      { ...doos('o', GTIN.veelol), expiry: '2020-01-31' },
      doos('s', GTIN.slaap),
    ],
    producten: [
      product(GTIN.testamol, 'Testamol tablet 500mg', '90000011', 50),
      product(GTIN.veelol, 'Veelol tablet 20mg', '90000021', 30),
      product(GTIN.slaap, 'Slaapverzin tablet 5mg', '90000031', 20),
    ],
  };
  return Buffer.from(JSON.stringify(s));
}
const open = (pc: Page, volgnr: number, testamol: number) =>
  pc
    .getByLabel('Telbestand kiezen')
    .setInputFiles({ name: 'Proefkast-telbestand.json', mimeType: 'application/json', buffer: telbestand(volgnr, testamol) });

/** Interne nummers aan de ZI-nummers van de telling koppelen, zoals een ingelezen assortiment doet. */
async function koppelNummers(pc: Page): Promise<void> {
  await pc
    .getByLabel('Assortimentbestand kiezen')
    .setInputFiles({ name: 'assortiment.txt', mimeType: 'text/plain', buffer: Buffer.from(pharmacomRapport(), 'latin1') });
  await expect(pc.getByText(/Assortiment: \d+ interne nummers/)).toBeVisible();
  await pc.evaluate(
    (paren) =>
      new Promise<void>((ok, fout) => {
        const v = indexedDB.open('ladescan');
        v.onerror = () => fout(new Error('database'));
        v.onsuccess = () => {
          const tx = v.result.transaction('assortiment', 'readwrite');
          const s = tx.objectStore('assortiment');
          s.clear();
          for (const [intnr, zi] of paren) s.put({ zi, naam: 'x', intnr });
          tx.oncomplete = () => (v.result.close(), ok());
        };
      }),
    [
      ['T0001', '90000011'],
      ['T0002', '90000021'],
      ['T0003', '90000031'],
    ],
  );
  await pc.reload();
}

test('zonder internet: controleren, goedkeuren, opdracht maken en alles wissen', async ({ browser }, info) => {
  const { pcContext, naarBuiten } = await openPcContext(browser);
  const pc = await pcContext.newPage();
  const fouten: string[] = [];
  pc.on('pageerror', (e) => fouten.push(e.message));
  await pc.goto(`${PC_HERKOMST}/`);

  // stand Geen internet: koppelen en ophalen zijn er niet meer
  await pc.getByText('Instellingen', { exact: true }).click();
  await pc.getByRole('switch', { name: 'Geen internet' }).click();
  await expect(pc.getByText('Zet de telling over met een telbestand.')).toBeVisible();
  await expect(pc.getByRole('button', { name: 'Telefoon koppelen' })).toHaveCount(0);
  await expect(pc.getByRole('button', { name: 'Assortiment ophalen met wachtwoord' })).toHaveCount(0);
  expect(await pc.evaluate((w) => fetch(`${w}/status`).then(String, (e: Error) => e.message), WORKER)).toContain('Geen internet');

  await koppelNummers(pc);
  await pc.getByLabel('Inventarisatie-overzicht kiezen').setInputFiles({
    name: 'LOG123',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(inventarisatieRapport(artikelen), 'latin1'),
  });
  await open(pc, 1, 2);
  await expect(pc.getByRole('heading', { name: 'Proefkast · 5 doosjes' })).toBeVisible();
  // het verzonnen overzicht is van 16-12-2026: ouder dan de telling. Dat staat pas bij het maken van de opdracht
  await expect(pc.getByText('Dit overzicht is gemaakt voordat de telling begon.')).toHaveCount(0);

  // tabbladen
  const tab = (naam: string) => pc.getByRole('tab', { name: new RegExp(`^${naam}`) });
  // de getelde lokaties bepaalt Ladescan zelf; op twee lokaties is niet te zeggen waar het verschil zit, dus handmatig
  await expect(tab('Handmatig')).toHaveText('Handmatig bekijken1');
  await expect(pc.getByText('Getelde lokaties')).toHaveCount(0);
  await expect(tab('Verschillen')).toHaveText('Verschillen2');
  await tab('Niet geteld').click();
  await expect(pc.getByRole('row', { name: /NERGENSOL/ })).toContainText('4 verp.');
  await expect(pc.getByText('nooit vanzelf op 0 gezet')).toBeVisible();
  await tab('Verschillen').click();

  // sorteren op voorraad in Pharmacom: hoogste, laagste, weer op naam; het blijft staan op een ander tabblad
  const kop = pc.getByRole('columnheader', { name: /^Pharmacom/ });
  const stand = async () =>
    (await pc.getByRole('table', { name: 'Regels' }).locator('tbody tr td:nth-child(4)').allTextContents()).map((s) => parseInt(s, 10));
  const opNaam = await stand();
  const oplopend = [...opNaam].sort((a, b) => a - b);
  expect(oplopend[0]).toBeLessThan(oplopend.at(-1)!);
  await kop.getByRole('button').click();
  await expect(kop).toHaveAttribute('aria-sort', 'descending');
  expect(await stand()).toEqual([...oplopend].reverse());
  await tab('Niet geteld').click();
  await expect(kop).toHaveAttribute('aria-sort', 'descending');
  await pc.screenshot({ path: info.outputPath('sorteren.png') });
  await tab('Verschillen').click();
  await kop.getByRole('button').click();
  await expect(kop).toHaveAttribute('aria-sort', 'ascending');
  expect(await stand()).toEqual(oplopend);
  await kop.getByRole('button').click();
  await expect(kop).not.toHaveAttribute('aria-sort');
  expect(await stand()).toEqual(opNaam);

  // één regel goedkeuren; een nieuwe stand laat de goedkeuring vervallen, ook als het aantal daarna weer klopt
  const testamol = pc.getByRole('row', { name: /Testamol/ });
  await testamol.getByRole('button', { name: /goedkeuren/ }).click();
  await expect(testamol).toContainText('Goedgekeurd');
  await open(pc, 2, 3);
  await expect(testamol).toContainText('Goedkeuring vervallen');
  await open(pc, 3, 2);
  await expect(testamol).toContainText('1 verp.');
  await expect(testamol).toContainText('Goedkeuring vervallen');

  // selectie: het grote verschil vraagt een aparte bevestiging
  await pc.getByRole('checkbox', { name: 'Alles selecteren' }).check();
  await pc.getByRole('button', { name: 'Selectie goedkeuren (2)' }).click();
  const groot = pc.getByRole('dialog', { name: 'Groot verschil: klopt dit?' });
  await expect(groot.getByRole('listitem')).toHaveCount(1);
  await expect(groot).toContainText('Veelol');
  await groot.getByRole('button', { name: 'Klopt, goedkeuren' }).click();
  await expect(pc.getByText('✓ Goedgekeurd')).toHaveCount(2);

  // één middel afwijzen: niet meer in de opdracht en niet te selecteren, tot het wordt teruggezet
  await testamol.getByRole('button', { name: /afwijzen/ }).click();
  await expect(testamol).toContainText('Afgewezen');
  await expect(testamol.getByRole('checkbox')).toBeDisabled();
  await expect(pc.getByRole('button', { name: 'Opdracht maken (1)' })).toBeVisible();
  const axeAf = await new AxeBuilder({ page: pc }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axeAf.violations.map((v) => v.id)).toEqual([]);
  await pc.screenshot({ path: test.info().outputPath('afgewezen.png'), fullPage: true });
  await pc.reload();
  await expect(testamol).toContainText('Afgewezen');
  await testamol.getByRole('button', { name: /terugzetten/ }).click();
  await expect(testamol).not.toContainText('Goedgekeurd');
  await testamol.getByRole('button', { name: /goedkeuren/ }).click();
  await expect(pc.getByText('✓ Goedgekeurd')).toHaveCount(2);

  // OW staat vanzelf aan; zonder opiatengegeven geen opdracht
  await pc.getByText('Instellingen', { exact: true }).click();
  const ow = pc.getByRole('group', { name: 'Lokaties met opiaten' }).getByRole('checkbox', { name: /^OW/ });
  await expect(ow).toBeChecked();
  await ow.click();
  await expect(ow).not.toBeChecked();
  await pc.getByRole('button', { name: 'Opdracht maken (2)' }).click();
  const maken = pc.getByRole('dialog', { name: 'Opdracht maken' });
  await expect(maken.getByText('welke artikelen opiaten zijn')).toBeVisible();
  await expect(maken.getByRole('button', { name: 'Vastleggen' })).toBeDisabled();
  await expect(maken.getByText(/voordat de telling begon.*ouder dan 2 uur\. Maak liefst een nieuw overzicht\.$/)).toBeVisible();
  await maken.getByRole('button', { name: 'Annuleren' }).click();
  await ow.click();
  await expect(ow).toBeChecked();
  await pc.getByRole('button', { name: 'Opdracht maken (2)' }).click();
  await maken.getByRole('button', { name: 'Vastleggen' }).click();
  await expect(testamol).toContainText(/in opdracht \d{8}-\d{4}-[0-9A-F]{6}/);

  // toegankelijkheid, met alles open
  await pc.locator('summary', { hasText: /^Opdracht/ }).click();
  const opdracht = pc.getByRole('table', { name: /^Opdracht/ });
  await expect(opdracht.getByRole('row', { name: /TESTAMOL/ })).toContainText('2 verp.');
  await expect(opdracht.getByRole('row', { name: /VEELOL/ })).toContainText('HI 2 verp., dan VV 1 verp.');
  await expect(opdracht).not.toContainText('SLAAPVERZIN');
  const axe = await new AxeBuilder({ page: pc }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);

  // alles staat er na opnieuw openen nog
  await pc.reload();
  await expect(pc.locator('summary', { hasText: /^Opdracht/ })).toBeVisible();
  await expect(testamol).toContainText('in opdracht');

  // autorunner: zonder het programma kan er niets
  const runner = pc.getByRole('group', { name: /^Verwerken van opdracht/ });
  await pc.locator('summary', { hasText: /^Opdracht/ }).click();
  await expect(runner.getByRole('button', { name: 'Proefronde' })).toBeDisabled();
  await expect(runner).toContainText('Dit werkt alleen in het programma');
  // met het programma en een nagemaakt Pharmacom; van VEELOL is de voorraad intussen veranderd
  const nep = await zetNepHost(pc, [
    { nr: 'T0001', naam: 'TESTAMOL TABLET 500MG', verpakking: 50, verp: 1, los: 0 },
    { nr: 'T0002', naam: 'VEELOL TABLET 20MG', verpakking: 30, verp: 8, los: 0 },
  ]);
  // een lagere grens dan de meegeleverde, om te zien dat Start dan niet kan
  const profiel = JSON.parse(readFileSync('src/pc/runner/pharmacom.json', 'utf8'));
  nep.profiel = JSON.stringify({ ...profiel, boeken: { ...profiel.boeken, maxRegels: 1 } });
  await pc.reload();
  await pc.locator('summary', { hasText: /^Opdracht/ }).click();
  // het programma laat het overzicht zelf kiezen (in C:\\PPCOMM) en geeft de inhoud door
  nep.overzicht = Buffer.from(inventarisatieRapport(artikelen.slice(0, 4)), 'latin1');
  await pc.getByRole('button', { name: 'Overzicht kiezen' }).click();
  await expect(pc.getByText(/4 artikelen op 1 lokaties/)).toBeVisible();
  nep.overzicht = Buffer.from(inventarisatieRapport(artikelen), 'latin1');
  await pc.getByRole('button', { name: 'Overzicht kiezen' }).click();
  await expect(pc.getByText(/5 artikelen op 2 lokaties/)).toBeVisible();
  nep.fout = 'geen_venster';
  await runner.getByRole('button', { name: 'Proefronde' }).click();
  await expect(runner).toContainText('Gestopt: Pharmacom Classic is niet open.');
  nep.fout = undefined;
  await runner.getByRole('button', { name: 'Proefronde' }).click();
  await expect(runner).toContainText('Proefronde klaar.', { timeout: 30_000 });
  await expect(runner).toContainText('Proefronde geslaagd: 1 van 2 regels klopten.');
  expect(nep.toetsen).toEqual(['T0001', 'M', '{ESC}', '{ESC}', 'T0002', 'M', '{ESC}', '{ESC}']);
  await runner.getByText('Uitslag per regel').click();
  await expect(runner.getByRole('listitem').filter({ hasText: /VEELOL/ })).toContainText('opnieuw tellen');
  // meer regels dan de grens
  await expect(runner.getByRole('button', { name: 'Start' })).toBeDisabled();
  await expect(runner).toContainText('Echt boeken kan nu met hooguit 1 regel per opdracht');
  await pc.screenshot({ path: test.info().outputPath('autorunner.png'), fullPage: true });
  // met de meegeleverde grens: alleen wat in de proefronde klopte wordt geboekt
  nep.profiel = undefined;
  await pc.reload();
  await pc.locator('summary', { hasText: /^Opdracht/ }).click();
  await runner.getByRole('button', { name: 'Start' }).click();
  await expect(runner).toContainText('Ronde klaar.', { timeout: 30_000 });
  expect(nep.geboekt).toEqual(['T0001 HI 2+0']);
  // verwerkt: weg uit Verschillen, en terug te vinden bij Verwerkt; wat niet is geboekt blijft staan
  await expect(tab('Verschillen')).toHaveText('Verschillen1');
  await expect(testamol).toHaveCount(0);
  await expect(tab('Verwerkt')).toHaveText('Verwerkt1');
  await runner.getByText('Uitslag per regel').click();
  await expect(runner.getByRole('listitem').filter({ hasText: /TESTAMOL/ })).toContainText('Verwerkt');
  // eigen code bij Instellingen: het scherm krijgt hem niet terug
  await pc.getByText('Instellingen', { exact: true }).click();
  await pc.getByLabel('Jouw code in Pharmacom').fill('Xx');
  await pc.getByRole('button', { name: 'Code bewaren' }).click();
  await expect(pc.getByLabel('Er is een code bewaard')).toHaveValue('');
  expect(nep.code).toBe('Xx');
  await expect(runner).toContainText('logt in met jouw code');
  expect(await pc.evaluate(() => JSON.stringify(localStorage))).not.toContain('Xx');
  nep.dicht = true;
  await runner.getByRole('button', { name: 'Proefronde' }).click();
  await expect(runner).toContainText('Proefronde klaar.', { timeout: 30_000 });
  expect([nep.ingelogd, nep.dicht]).toEqual([1, true]);
  await pc.getByRole('button', { name: 'Code wissen' }).click();
  await expect(pc.getByLabel('Jouw code in Pharmacom')).toBeVisible();
  expect(nep.code).toBeUndefined();
  await pc.getByText('Instellingen', { exact: true }).click();
  await pc.evaluate(() => delete (window as unknown as { chrome: { webview?: object } }).chrome.webview);

  // verwijderen: uit de lijst, maar wat is geboekt blijft bij Verwerkt staan
  await pc.getByRole('button', { name: 'Opdracht verwijderen' }).click();
  await pc.getByRole('button', { name: 'Echt verwijderen?' }).click();
  await expect(pc.locator('summary', { hasText: /^Opdracht/ })).toHaveCount(0);
  await pc.getByRole('tab', { name: /^Verwerkt/ }).click();
  const verwerkt = pc.getByRole('table', { name: 'Verwerkt' }).getByRole('row', { name: /TESTAMOL/ });
  await verwerkt.getByText('TESTAMOL').click();
  const wens = pc.getByRole('dialog', { name: 'TESTAMOL TABLET 500MG' });
  await wens.getByLabel('Minimum').fill('1');
  await wens.getByLabel('Aanvullen tot', { exact: true }).last().fill('3');
  await wens.getByRole('button', { name: 'Opslaan' }).click();
  await expect(wens).toHaveCount(0);
  await expect(verwerkt).toContainText('1–3Nieuw');

  // alles wissen; de stand Geen internet blijft
  await pc.getByText('Instellingen', { exact: true }).click();
  await pc.getByRole('button', { name: /Alles wissen/ }).click();
  await pc.getByRole('dialog', { name: 'Alles wissen?' }).getByRole('button', { name: 'Alles wissen' }).click();
  await expect(pc.getByText('Er is nog geen telling.')).toBeVisible();
  await expect(pc.getByText('Nog niet ingelezen.')).toBeVisible();
  await expect(pc.getByText('Zet de telling over met een telbestand.')).toBeVisible();
  expect(await pc.evaluate(() => Object.keys(localStorage))).toEqual(['ladescan.pc.geeninternet']);

  // en in al die tijd is er geen enkel verzoek naar buiten gegaan
  expect(naarBuiten).toEqual([]);
  expect(fouten).toEqual([]);
  await pcContext.close();
});

test('vanuit de telling een gewenste voorraad invullen en wijzigen', async ({ browser }, info) => {
  const { pcContext, naarBuiten } = await openPcContext(browser);
  const pc = await pcContext.newPage();
  await pc.goto(`${PC_HERKOMST}/`);
  await koppelNummers(pc);
  await pc.getByLabel('Inventarisatie-overzicht kiezen').setInputFiles({
    name: 'LOG123',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(inventarisatieRapport(artikelen), 'latin1'),
  });
  await open(pc, 1, 1);
  // bij Verschillen niet: daar gaat het eerst om de voorraad
  await expect(pc.getByRole('row', { name: /Veelol/ })).toBeVisible();
  await expect(pc.getByRole('columnheader', { name: 'Gewenste voorraad' })).toHaveCount(0);
  await pc.getByRole('tab', { name: /^Gelijk/ }).click();
  const rij = pc.getByRole('row', { name: /Testamol/ });
  const venster = pc.getByRole('dialog', { name: 'TESTAMOL TABLET 500MG' });

  // ergens op de regel klikken; annuleren bewaart niets
  await rij.getByText('Testamol').click();
  await expect(venster.getByText('Nu in Pharmacom:')).toBeVisible();
  await venster.getByRole('button', { name: 'Annuleren' }).click();
  await expect(rij).toContainText('Invullen');

  // met het toetsenbord kan het ook
  await rij.getByRole('button', { name: /^Gewenste voorraad van Testamol.* invullen$/ }).press('Enter');
  await venster.getByLabel('Minimum').fill('2');
  await venster.getByLabel('Aanvullen tot', { exact: true }).last().fill('5');
  await venster.getByRole('button', { name: 'Opslaan' }).click();
  await expect(venster).toHaveCount(0);
  await expect(rij).toContainText('2–5Nieuw');
  const axe = await new AxeBuilder({ page: pc }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await pc.screenshot({ path: info.outputPath('gelijk.png'), fullPage: true });

  // nog een keer: dan de bestaande wens, en er komt geen tweede bij
  await rij.getByText('Testamol').click();
  await expect(venster.getByRole('button', { name: 'Wens intrekken' })).toBeVisible();
  await venster.getByLabel('Minimum').fill('3');
  await venster.getByRole('button', { name: 'Opslaan' }).click();
  await expect(rij).toContainText('3–5Nieuw');

  // wat niet geteld is, kan net zo goed een andere voorraad nodig hebben
  const nietGeteld = pc.getByRole('tab', { name: /^Niet geteld/ });
  const aantal = await nietGeteld.textContent();
  await nietGeteld.click();
  const nergens = pc.getByRole('row', { name: /NERGENSOL/ });
  const ander = pc.getByRole('dialog', { name: 'NERGENSOL TABLET 5MG' });
  await nergens.getByText('NERGENSOL').click();
  await ander.getByLabel('Minimum').fill('1');
  await ander.getByLabel('Aanvullen tot', { exact: true }).last().fill('4');
  await ander.getByRole('button', { name: 'Opslaan' }).click();
  await expect(ander).toHaveCount(0);
  await expect(nergens).toContainText('1–4Nieuw');
  // het blijft niet geteld, met de voorraad van Pharmacom
  await expect(nergens).toContainText('4 verp.');
  await expect(nietGeteld).toHaveText(aantal!);
  const axeNiet = await new AxeBuilder({ page: pc }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axeNiet.violations.map((v) => v.id)).toEqual([]);
  await pc.screenshot({ path: info.outputPath('nietgeteld.png') });
  await nergens.getByRole('button', { name: /^Gewenste voorraad van NERGENSOL.* bekijken of wijzigen$/ }).press('Enter');
  await expect(ander.getByRole('button', { name: 'Wens intrekken' })).toBeVisible();
  await pc.keyboard.press('Escape');
  await expect(ander).toHaveCount(0);
  await pc
    .getByRole('navigation', { name: 'Onderdelen' })
    .getByRole('button', { name: /^Gewenste voorraad/ })
    .click();
  const wensen = pc.getByRole('table', { name: 'Gewenste voorraad' });
  await expect(wensen.getByRole('row')).toHaveCount(3);
  await expect(wensen.getByRole('row', { name: /TESTAMOL/ })).toContainText('minimum 3aanvullen tot 5');
  expect(naarBuiten.filter((u) => /testamol|T0001/i.test(u))).toEqual([]);
  await pcContext.close();
});

test('een plek die er later bij komt: met één klik ook geteld', async ({ browser }) => {
  const { pcContext } = await openPcContext(browser);
  const pc = await pcContext.newPage();
  await pc.goto(`${PC_HERKOMST}/`);
  await koppelNummers(pc);
  const overzicht = (a: typeof artikelen) =>
    pc.getByLabel('Inventarisatie-overzicht kiezen').setInputFiles({
      name: 'LOG123',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(inventarisatieRapport(a), 'latin1'),
    });
  const lk = artikelen.filter((a) => a.lokatie === 'LK');
  await overzicht(lk);
  await open(pc, 1, 2);
  // goedkeuren legt de getelde lokaties vast
  await pc
    .getByRole('row', { name: /Testamol/ })
    .getByRole('button', { name: /goedkeuren/ })
    .click();
  await expect(pc.getByText('✓ Goedgekeurd')).toBeVisible();
  await overzicht(lk.map((a) => (a.intnr === 'T0002' ? { ...a, lokatie: 'KK' } : a)));
  await pc.getByRole('tab', { name: /^Handmatig/ }).click();
  await expect(pc.getByText('1 product staat in Pharmacom alleen op KK.')).toBeVisible();
  await pc.getByRole('button', { name: 'KK is ook geteld' }).click();
  await expect(pc.getByRole('button', { name: 'KK is ook geteld' })).toHaveCount(0);
  await pc.getByRole('tab', { name: /^Verschillen/ }).click();
  await expect(pc.getByRole('row', { name: /Veelol/ })).toContainText('KK');
  await pcContext.close();
});

test('overzicht ophalen: Classic maakt het, Pharmacom Nieuw downloadt het', async ({ browser }) => {
  const { pcContext } = await openPcContext(browser);
  const pc = await pcContext.newPage();
  const nep = await zetNepHost(pc, []);
  nep.sessie = 'hoofd';
  await pc.goto(`${PC_HERKOMST}/`);
  const knop = pc.getByRole('button', { name: 'Overzicht ophalen' });

  // vergrendeld: een duidelijke melding, en niets ingelezen
  nep.nieuwFout = 'nieuw_slot';
  await knop.click();
  await expect(pc.getByText(/Pharmacom Nieuw is vergrendeld of nog niet ingelogd/)).toBeVisible({ timeout: 30_000 });
  await expect(pc.getByText('Nog niet ingelezen.')).toBeVisible();

  nep.nieuwFout = undefined;
  const p2 = (n: number) => String(n).padStart(2, '0');
  const nu = new Date();
  const datum = `${p2(nu.getDate())}-${p2(nu.getMonth() + 1)}-${nu.getFullYear()}`;
  const dag = Math.round(
    (new Date(nu.getFullYear(), nu.getMonth(), nu.getDate()).getTime() - new Date(nu.getFullYear(), 0, 0).getTime()) / 86_400_000,
  );
  nep.maakOverzicht = () => {
    const t = new Date();
    const tijd = 1e8 - (t.getHours() * 1e6 + t.getMinutes() * 1e4 + t.getSeconds() * 100 + 1);
    nep.nieuw = Object.assign(new NepNieuw(datum), {
      regels: [
        {
          datum: datum.replaceAll('-', ''),
          lijst: 'LOG020',
          naam: 'Inventarisatie-overzicht',
          printer: 'FILE',
          bestand: {
            naam: `LOG020${p2(t.getFullYear() % 100)}${String(dag).padStart(3, '0')}${String(tijd).padStart(8, '0')}001`,
            inhoud: new Uint8Array(Buffer.from(`${inventarisatieRapport(artikelen)}\r\n\f`, 'latin1')),
          },
        },
      ],
    });
  };
  await knop.click();
  await expect(pc.getByText(/^Overzicht opgehaald in \d+ seconden/)).toBeVisible({ timeout: 30_000 });
  await expect(pc.getByText(/5 artikelen op 2 lokaties/)).toBeVisible();
  expect(nep.nieuw.toetsen).toEqual(['{ENTER}', 'D', 'J', '{F8}']);
  expect(nep.sessie).toBe('hoofd');
});

test('installeren en bijwerken: alleen na een klik, en nooit in de stand Geen internet', async ({ browser }) => {
  const { pcContext, naarBuiten } = await openPcContext(browser);
  const pc = await pcContext.newPage();
  const nep = await zetNepHost(pc, []);
  nep.programma = { staat: { geinstalleerd: false }, zoek: { staat: 'actueel' } };
  await pc.goto(`${PC_HERKOMST}/`);

  // los gestart: aanbieden om te installeren, en onthouden dat het niet hoeft
  await expect(pc.getByText('nog niet op deze pc geïnstalleerd')).toBeVisible();
  await pc.getByRole('button', { name: 'Niet installeren' }).click();
  await pc.reload();
  await expect(pc.getByRole('button', { name: 'Overzicht ophalen' })).toBeVisible();
  await expect(pc.getByText('nog niet op deze pc geïnstalleerd')).toHaveCount(0);

  // een nieuwe versie wordt gemeld; zonder klik gebeurt er niets
  nep.programma = {
    staat: { geinstalleerd: true },
    zoek: { staat: 'nieuw', versie: '99.1.0' },
    bijwerken: { staat: 'fout', fout: 'controlewaarde' },
  };
  await pc.reload();
  const melding = pc.getByRole('status').filter({ hasText: 'staat klaar. Je hebt nu' });
  await expect(melding).toContainText('99.1.0');
  expect(nep.gevraagd).not.toContain('bijwerken');
  const axe = await new AxeBuilder({ page: pc }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await pc.screenshot({ path: test.info().outputPath('bijwerken.png') });
  await melding.getByRole('button', { name: 'Bijwerken' }).click();
  await expect(melding).toContainText('de controlewaarde klopt niet');
  await melding.getByRole('button', { name: 'Later' }).click();
  await expect(melding).toHaveCount(0);

  // Geen internet: ook niet zoeken naar updates
  nep.gevraagd.length = 0;
  await pc.goto(`${PC_HERKOMST}/?geeninternet=1`);
  // eerst het verzoek van deze pagina binnen, anders telt het mee bij de volgende
  await expect.poll(() => nep.gevraagd).toEqual(['staat']);
  nep.gevraagd.length = 0;
  await pc.reload();
  await pc.getByText('Instellingen', { exact: true }).click();
  await expect(pc.getByText('In de stand Geen internet zoekt Ladescan niet naar updates.')).toBeVisible();
  await expect(pc.getByRole('button', { name: 'Zoeken naar updates' })).toHaveCount(0);
  expect(nep.gevraagd).toEqual(['staat']);
  expect(naarBuiten).toEqual([]);
  await pcContext.close();
});
