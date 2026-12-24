/* global document -- deze functies draaien in de pagina (page.evaluate) */
/**
 * Testdata voor screenshots en animatiebeelden: Ladekast A (7×4), lade A-14 met indeling en telling, een paar andere
 * laden geteld. `veel`: 8 + 14 vakken in A-14. Werkt alleen op de dev-server (importeert de bronbestanden).
 */
export async function zetTestdata(veel = false) {
  const kast = await import('/src/lib/kast.ts');
  const c = await import('/src/lib/counting.ts');
  const { getDb } = await import('/src/lib/db.ts');
  const S = await import('/src/lib/settings.ts');
  const k = await kast.maakKast({ rijen: 7, kolommen: 4, nummering: 'rij' });
  const t = await c.nieuweTelling('Telling 18 dec');
  S.setInstellingen({ actieveKastId: k.id, actieveTellingId: t.id });
  const db = await getDb();
  const prod = [
    'OMEPRAZOL SANDOZ CAPSULE MSR 20MG',
    'OMEPRAZOL TEVA CAPSULE MSR 20MG',
    'OMEPRAZOL AUROBINDO CAPSULE MSR 20MG',
    'MELOXICAM AUROBINDO TABLET 15MG',
    'MELOXICAM SANDOZ TABLET 7,5MG',
    'METFORMINE ACCORD TABLET 500MG',
    'METOPROLOLSUCCINAAT TEVA TABLET MGA 47,5MG',
    'MIRTAZAPINE AUROBINDO TABLET 15MG',
    'NAPROXEN CF TABLET 500MG',
    'OLANZAPINE SANDOZ TABLET 5MG',
    'METOCLOPRAMIDE CF TABLET 10MG',
    'METHYLFENIDAAT SANDOZ TABLET 10MG',
    'MOMETASON TEVA NEUSSPRAY 50MCG/DO',
    'MONTELUKAST ACCORD TABLET 10MG',
    'MORFINE SANDOZ TABLET MGA 10MG',
    'MOXONIDINE TEVA TABLET 0,2MG',
    'MYCOFENOLAATMOFETIL ACCORD TABLET 500MG',
    'NADROPARINE AUROBINDO INJVLST 9500IE/ML',
    'NAPROXEN SANDOZ TABLET 250MG',
    'NEBIVOLOL ACCORD TABLET 5MG',
    'NIFEDIPINE TEVA TABLET MGA 30MG',
    'NITROFURANTOINE SANDOZ CAPSULE 100MG',
  ];
  const gtin = (i) => String(8710000000000 + i).padStart(14, '0');
  for (let i = 0; i < prod.length; i++) await db.put('productEdits', { gtin: gtin(i), naam: prod[i], bijgewerkt: Date.now() });
  let n = 0;
  async function vul(nummer, lijst) {
    const v = await c.nieuwVak(t.id, `Lade ${nummer} – vak 1`);
    for (const [i, status, aantal, exp] of lijst)
      await db.put('dozen', {
        id: crypto.randomUUID(),
        tellingId: t.id,
        vakId: v.id,
        soort: 'gs1',
        gtin: gtin(i),
        status,
        aantal,
        expiry: exp ?? '2029-01-31',
        telStatus: 'niet_nodig',
        gescand: Date.now() + n++,
      });
    return v;
  }
  const a14 = veel
    ? prod.map((_, i) => [i, i % 5 === 0 ? 'aangebroken' : 'vol', i % 5 === 0 ? 10 + i : undefined, i === 7 ? '2027-02-28' : undefined])
    : [
        [0, 'vol'],
        [0, 'vol'],
        [0, 'vol'],
        [0, 'aangebroken', 12],
        [1, 'vol'],
        [1, 'vol'],
        [2, 'vol'],
        [3, 'vol'],
        [3, 'aangebroken', 18],
        [4, 'vol', undefined, '2027-02-28'],
        [5, 'vol'],
        [5, 'vol'],
        [6, 'vol'],
        [7, 'vol'],
      ];
  const v14 = await vul('A-14', a14);
  for (const nr of ['A-01', 'A-02', 'A-03', 'A-05', 'A-06', 'A-07', 'A-09'])
    await vul(nr, [
      [8, 'vol'],
      [9, 'vol'],
    ]);
  await vul('A-10', [[9, 'vol', undefined, '2027-01-31']]);
  const laden = await kast.ladenVan(k.id);
  const l14 = laden.find((l) => l.nummer === 'A-14');
  const dz = (await c.dozenInTelling(t.id)).filter((d) => d.vakId === v14.id);
  const namen = new Map(prod.map((p, i) => [gtin(i), { naam: p }]));
  let indeling = kast.voorstelIndeling(dz, (d) => namen.get(d.gtin));
  if (veel) {
    // 8 + 14 vakken
    const alle = [...indeling[0].vakken, ...indeling[1].vakken];
    indeling = [{ vakken: alle.slice(0, 8) }, { vakken: alle.slice(8) }];
  }
  await kast.bewaarLade({ ...l14, kolommen: indeling });
}

export async function vulTestdata(page, veel = false) {
  await page.evaluate(zetTestdata, veel);
  await page.reload();
  await page.waitForTimeout(600);
}

/** Nagemaakte foto bij de kast (houten fronten), zodat je ziet of er iets door een front heen schemert. */
export async function zetFoto() {
  // nagemaakte kastfoto: houten fronten met verloop, zodat je ziet of er iets doorheen schemert
  const kast = await import('/src/lib/kast.ts');
  const { getDb } = await import('/src/lib/db.ts');
  const db = await getDb();
  const k = (await db.getAll('kasten'))[0];
  const c = Object.assign(document.createElement('canvas'), { width: 1000, height: 1300 });
  const g = c.getContext('2d');
  g.fillStyle = '#6b4a2f';
  g.fillRect(0, 0, 1000, 1300);
  const laden = await kast.ladenVan(k.id);
  for (const l of laden) {
    const [x, y, b, h] = [20 + (l.kolom * 960) / k.kolommen, 20 + (l.rij * 1260) / k.rijen, 960 / k.kolommen - 12, 1260 / k.rijen - 12];
    g.fillStyle = `hsl(${28 + l.kolom * 4} 45% ${58 + ((l.rij * 7) % 12)}%)`;
    g.fillRect(x, y, b, h);
    g.fillStyle = '#333';
    g.fillRect(x + b * 0.35, y + h * 0.72, b * 0.3, 14);
    const [x0, y0, x1, y1] = [x / 10, y / 13, (x + b) / 10, (y + h) / 13];
    l.kaderInFoto = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    await db.put('laden', l);
  }
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  await db.put('kasten', { ...k, bron: 'foto', foto: await blob.arrayBuffer(), fotoType: 'image/jpeg', fotoDatum: Date.now() });
}
