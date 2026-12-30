/** Uitlopend op de pc: een Excel-lijst inlezen, eerst controleren en dan rubriek 10 op U laten zetten. Alles is verzonnen. */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { inventarisatieRapport, maakXlsx } from '../src/test/fixtures';
import { nepStam } from '../src/pc/runner/nepstam';
import { PC_HERKOMST } from '../worker/src/koppel';
import { animatiesKlaar } from './hulp';
import { zetNepHost } from './nephost';
import { openPcContext } from './pc';

const ZI = ['90000013', '90000021', '90000048', '90000056', '90000064'];

test('lijst inlezen, controleren en op uitlopend zetten', async ({ browser }, info) => {
  const { pcContext, naarBuiten } = await openPcContext(browser);
  const pc = await pcContext.newPage();
  const art = (nr: string, naam: string, indikatie: string) => ({
    nr,
    naam,
    verpakking: 30,
    verp: 4,
    los: 0,
    stam: nepStam({ indikatie }),
  });
  const nep = await zetNepHost(pc, [
    art('T0001', 'TESTAMOL TABLET 500MG', 'J'),
    art('T0002', 'VEELOL TABLET 20MG', 'U'),
    art('T0003', 'FICTIVA CAPSULE 10MG', 'T'),
    art('T0008', 'KLUISOL TABLET 5MG', 'J'),
  ]);
  const profiel = JSON.parse(readFileSync('src/pc/runner/pharmacom.json', 'utf8')) as { parameters: { uitlopend: object } };
  profiel.parameters.uitlopend = { ...profiel.parameters.uitlopend, bekend: true };
  nep.profiel = JSON.stringify({ ...profiel, uiterlijk: 3000 });
  await pc.goto(`${PC_HERKOMST}/`);
  await expect(pc.getByText('Er is nog geen telling.')).toBeVisible();
  await pc.evaluate(
    (rijen) =>
      new Promise<void>((ok) => {
        const v = indexedDB.open('ladescan');
        v.onsuccess = () => {
          const tx = v.result.transaction('assortiment', 'readwrite');
          for (const r of rijen) tx.objectStore('assortiment').put(r);
          tx.oncomplete = () => (v.result.close(), ok());
        };
      }),
    ['T0001', 'T0002', 'T0008', undefined, 'T0003']
      .flatMap((intnr, n) => (intnr ? [{ intnr, n }] : []))
      .map(({ intnr, n }) => ({ zi: ZI[n], naam: `Middel ${n}`, intnr })),
  );
  await pc.reload();
  const regel = (lokatie: string, intnr: string, naam: string) => ({
    lokatie,
    intnr,
    kontr: '99001',
    naam,
    verpakking: '30ST',
    vol: 1,
    min: 1,
    wijze: 'H',
    hoeveelheid: 2,
  });
  nep.overzicht = Buffer.from(
    inventarisatieRapport([
      regel('LK', 'T0001', 'TESTAMOL TABLET 500MG'),
      regel('LK', 'T0002', 'VEELOL TABLET 20MG'),
      regel('LK', 'T0003', 'FICTIVA CAPSULE 10MG'),
      regel('OW', 'T0008', 'KLUISOL TABLET 5MG'),
    ]),
    'latin1',
  );
  await pc.getByRole('button', { name: 'Overzicht kiezen' }).click();
  await expect(pc.getByText(/4 artikelen op 2 lokaties/)).toBeVisible();

  await pc.getByRole('navigation', { name: 'Onderdelen' }).getByRole('button', { name: 'Uitlopend' }).click();
  const bestand = async (rijen: string[][]) =>
    pc.getByLabel('Lijst met uitlopende artikelen kiezen').setInputFiles({
      name: 'lijst.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await maakXlsx(rijen)),
    });
  await bestand([['Naam'], ['Testamol']]);
  await expect(pc.getByRole('alert')).toContainText('geen kolom ZI-nummer');
  await bestand([['ZI-nummer', 'Artikelomschrijving'], ...ZI.map((z, n) => [z, `Lijstnaam ${n}`]), ['123', 'Fout']]);
  await expect(pc.getByText('5 artikelen gelezen, 5 nieuw in de lijst. 1 regel zonder geldig ZI-nummer overgeslagen.')).toBeVisible();

  const rij = (n: RegExp) => pc.getByRole('table', { name: 'Uitlopende artikelen' }).getByRole('row', { name: n });
  const knop = (n: string) => pc.getByRole('button', { name: n });
  const status = pc.getByRole('group', { name: 'Uitlopend in Pharmacom' }).getByRole('status');
  await expect(rij(/Lijstnaam 3/)).toContainText('Niet in assortiment');
  await expect(rij(/KLUISOL/)).toContainText('opiaat: zelf doen in Pharmacom');
  await expect(knop('Op uitlopend zetten (0)')).toBeDisabled();

  await knop('Alleen controleren (3)').click();
  expect(nep.toetsen).toEqual([]);
  await knop('Ja, 3 artikelen controleren').click();
  await expect(status).toHaveText('Klaar.', { timeout: 30_000 });
  expect(nep.opgeslagen).toEqual([]);
  await expect(rij(/VEELOL/)).toContainText('Uitlopend');
  await expect(rij(/TESTAMOL/)).toContainText('Kan op uitlopend');
  await rij(/FICTIVA/)
    .getByRole('button', { name: 'FICTIVA CAPSULE 10MG goedkeuren' })
    .click();
  await expect(rij(/FICTIVA/)).toContainText('goedgekeurd: T wordt U');
  await knop('Goedkeuring van FICTIVA CAPSULE 10MG intrekken').click();
  await expect(rij(/FICTIVA/)).toContainText('rubriek 10 staat op "T"');
  await pc.getByRole('tab', { name: /Handmatig bekijken/ }).click();
  await knop('1 artikel goedkeuren').click();
  await knop('Zeker? T mag U worden').click();
  await expect(rij(/FICTIVA/)).toHaveCount(0);
  await pc.getByRole('tab', { name: /Alle/ }).click();
  await animatiesKlaar(pc);
  const axe = await new AxeBuilder({ page: pc }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
  await pc.screenshot({ path: info.outputPath('gecontroleerd.png'), fullPage: true });

  await knop('Op uitlopend zetten (2)').click();
  await knop('Ja, 2 artikelen op uitlopend zetten').click();
  await expect(rij(/TESTAMOL/)).toContainText('gezet door Ladescan', { timeout: 30_000 });
  await expect(status).toHaveText('Klaar.');
  expect([...nep.opgeslagen].sort()).toEqual(['T0001 1 H 2 U', 'T0003 1 H 2 U']);
  await pc.screenshot({ path: info.outputPath('gezet.png'), fullPage: true });

  // blijft staan, en is weg te halen
  await pc.reload();
  await pc.getByRole('navigation', { name: 'Onderdelen' }).getByRole('button', { name: 'Uitlopend' }).click();
  await rij(/Lijstnaam 3/)
    .getByRole('checkbox')
    .check();
  await knop('1 artikel uit de lijst halen').click();
  await knop('Zeker? In Pharmacom verandert niets').click();
  await expect(rij(/Lijstnaam 3/)).toHaveCount(0);
  await expect(rij(/TESTAMOL/)).toContainText('Uitlopend');
  expect(naarBuiten).toEqual([]);
  await pcContext.close();
});
