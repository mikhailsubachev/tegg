// Slice EX-1, L5 (WebKit + fake core): the print page `/export.html` (docs/contracts/v1-export.md §6.3), which the PDF is made
// from, in a window as wide as the text area. docs/acceptance/export.md FR-EXP-02 AC-6 (what is on it), AC-8 (ready only with
// its images), AC-11 (a missing file), AC-12 (nothing from the web), AC-13 (an object's file); FR-EXP-03 AC-1, AC-3…AC-6; FR-EXP-04 AC-2, AC-4;
// FR-EXP-05 AC-2 (always light), AC-3 (page breaks, measured from the marks and the page's height), AC-4 (wide content),
// AC-5 (no controls). The PDF itself is app/e2e/export.ac.test.ts. The page gets its note from `FakeOptions.export.page`
// (packages/doc/test/export-data.ts). Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  AREA, EX, MEDIA, PLANTS, QUERIES, allPlants, assertNothingCut, chybiObrazek, dlouha, dotazy, eventually, exportVault, flat, inOrder, layout, must, needReady, nfc, noteOf, openPrint,
  pageText, pagesOf, paper, planZahrady, readyCalls, rozbita, seen, sirokaMapa, sleep, vaultFile, vlozeni, type ExportDoc, type Paper,
} from './export-helpers';
import { axeContrast } from './read-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const SIZES: Paper[] = ['a4', 'letter'];
const DOCS: [string, () => ExportDoc][] = [['Plán zahrady', planZahrady], ['Vložení', vlozeni], ['Dotazy', dotazy], ['Široká mapa', sirokaMapa], ['Dlouhá', dlouha]];

// ------------------------------------------------------------------------------------------------ FR-EXP-02

test('fr_exp_02_ac6_the_page_has_the_note_in_order', async ({ page }) => {
  await openPrint(page, planZahrady());
  assert.equal(flat(await (await must(page.locator('h1.export-title'), 'h1.export-title')).innerText()), 'Plán zahrady');
  const text = await pageText(page);
  inOrder(text, [
    'Plán zahrady', 'Úvodní odstavec o záhonech, trávníku, plotu, slunci a kódu.', 'Jarní práce', 'Přečíst Nákup sazenic, druhý odkaz, seznam nákupů a Štědrý den, štítek #zahrada.',
    'Katalog semen', 'Úkoly', 'Vyčistit jezírko', 'popínavá', 'Koupit hlínu', 'Objednat sazenice', 'Natřít plot', 'Rostlina', 'Šalvěj', 'u plotu', 'Zálivka', 'Zalévat ráno, viz Nákup sazenic.',
    'Hadice je ve sklepě.', 'sází budoucnost.', 'const počet = 5 * 3 // %%tohle zůstane%%', 'a \\cdot b', 'S = \\pi r^2', 'Rozpočet.pdf', 'https://example.com/mapa.png',
    'https://example.com/bez-popisu.png', 'Kompost je hotový.', 'Cena je 5 * 3 = 15, proměnná snake_case a znak # zůstávají.', 'třetí řádek', 'Pozemek měří 400 metrů.', 'Důležitý odstavec.',
    'Podle katastru.',
  ], 'the page');
  for (const hidden of ['nikdo nemá vidět', 'Skrytá poznámka', '01JBEX', 'dulezite', '[[', '**']) assert.ok(!text.includes(hidden), `not on the page: ${hidden}`);
  const web = paper(page).locator('a[href="https://example.com/semena?a=1"]');
  assert.equal(await web.count(), 1, 'a web link stays a link');
});

test('fr_exp_02_ac6_nothing_of_a_comment_is_on_the_page', async ({ page }) => {
  const inner = 'Vložený text%%TAJNÉ v poznámce%% končí.\n\n%%\nTAJNÉ v bloku\n\n![[Záhon.png]]\n%%\n\nPo bloku.\n';
  const text = [
    '## Nadpis%%TAJNÉ v nadpisu%% první', '- Položka%%TAJNÉ v seznamu%% jedna\n- Položka dvě', '> [!tip] Rada%%TAJNÉ v názvu%% dne\n> Text rady%%TAJNÉ v rámečku%% končí.',
    '| Klíč%%TAJNÉ v hlavičce%% | Text |\n| --- | --- |\n| hlína%%TAJNÉ v buňce%% | písek |', '![[Cíl]]', 'Sleva 5 %% z ceny.',
  ].join('\n\n') + '\n';
  const files = { links: { 'Záhon.png': { kind: 'file' as const, path: '_attachments/Záhon.png' } } };
  const cil = { ...noteOf(inner, files), path: 'Pages/Cíl.md', title: 'Cíl' };
  const line = text.slice(0, text.indexOf('![[Cíl]]')).split('\n').length;
  await openPrint(page, noteOf(text, { links: { Cíl: { kind: 'note' } }, linkTitles: { Cíl: 'Cíl' }, embeds: [{ value: 'Cíl', line, show: 'full', title: 'Cíl', properties: [], body: cil }] }));
  const got = await pageText(page);
  inOrder(got, ['Zkouška', 'Nadpis první', 'Položka jedna', 'Položka dvě', 'Rada dne', 'Text rady končí.', 'Klíč', 'Text', 'hlína', 'písek', 'Cíl', 'Vložený text končí.', 'Po bloku.', 'Sleva 5 %% z ceny.'], 'the text around the comments');
  assert.ok(!got.includes('TAJNÉ'), `nothing of a comment: ${got}`);
  assert.equal(got.split('%%').length, 2, 'the marks are gone too; only the unclosed one stays');
  assert.equal(await paper(page).locator('img').count(), 0, 'no image of a comment');
});

test('fr_exp_02_ac8_ready_only_with_its_images', async ({ page }) => {
  let open = () => {};
  const gate = new Promise<void>((r) => { open = r; });
  let asked = 0;
  const core = await openPrint(page, planZahrady(), {
    wait: false,
    beforeGoto: async () => { await page.route(/\/__media\//, async (route) => { asked++; await gate; await route.fallback(); }); },
  });
  await must(page.locator('h1.export-title'), 'the page is drawn (h1.export-title)', 8000);
  assert.ok((await eventually(async () => asked, (n) => n > 0)) > 0, 'the images are asked for');
  await sleep(300); // fixed-wait: nothing may happen while the images are on their way
  assert.deepEqual([(await readyCalls(core)).length, await page.locator('main[data-ready]').count()], [0, 0], 'not ready without its images');
  open();
  await needReady(page, core);
  const images = await paper(page).locator('img').evaluateAll((l) => (l as HTMLImageElement[]).map((i) => i.complete && i.naturalWidth > 0));
  assert.deepEqual(images, [true, true], 'both images are drawn');
  await sleep(300); // fixed-wait: a second call would come after the first
  assert.equal((await readyCalls(core)).length, 1, 'export_page_ready is called once');
});

test('fr_exp_02_ac8_an_image_that_cannot_be_read_becomes_its_name', async ({ page }) => {
  const core = await openPrint(page, planZahrady(), { vault: exportVault((_, bin) => { delete bin[nfc('_attachments/Záhon.png')]; }) });
  assert.equal(await paper(page).locator('img').count(), 1, 'only the other image is drawn');
  assert.ok((await pageText(page)).includes('Záhon.png'), 'its name is in its place');
  assert.equal((await readyCalls(core)).length, 1);
});

test('fr_exp_02_ac11_a_missing_file_is_its_name', async ({ page }) => {
  await openPrint(page, chybiObrazek());
  inOrder(await pageText(page), ['Chybí obrázek', 'Před obrázkem.', 'Ztracený obrázek.png', 'Za obrázkem.'], 'the page');
  assert.equal(await paper(page).locator('img').count(), 0);
});

for (const { path, title, name } of MEDIA) {
  test(`fr_exp_02_ac13_an_objects_file_comes_before_its_text (${title})`, async ({ page }) => {
    const doc = { ...noteOf('Popis souboru.\n'), path, title, properties: [{ name: 'Tags', value: 'zahrada' }], file: { name, target: { kind: 'file' as const, path: `_attachments/${name}` } } };
    await openPrint(page, doc, { properties: true });
    const own = paper(page).locator('.export-file');
    await must(own, '.export-file');
    assert.equal(await own.count(), 1, 'one file');
    const text = await pageText(page);
    if (name.endsWith('.pdf')) {
      assert.equal(flat(await own.innerText()), name, 'a PDF is its file name');
      inOrder(text, [title, 'Tags', 'zahrada', name, 'Popis souboru.'], 'the page');
      assert.equal(await paper(page).locator('img').count(), 0, 'no picture');
      return;
    }
    inOrder(text, [title, 'Tags', 'zahrada', 'Popis souboru.'], 'the page');
    const l = await layout(page);
    const images = l.boxes.filter((b) => b.kind === 'image');
    assert.equal(images.length, 1, 'the picture is drawn once');
    assert.equal(await paper(page).locator('img').evaluate((i) => (i as HTMLImageElement).naturalWidth), 64, 'it is the file (64 × 48)');
    assert.ok(Math.abs((images[0].right - images[0].left) / (images[0].bottom - images[0].top) - 64 / 48) < 0.05, 'in its proportions');
    const line = (t: string) => l.boxes.find((b) => b.kind === 'line' && b.text.includes(t))!;
    assert.ok(line('zahrada').bottom <= images[0].top + 3 && images[0].bottom <= line('Popis souboru.').top + 3, 'it is between the properties and the text');
  });
}

test('fr_exp_02_ac12_nothing_is_asked_from_the_web', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => { if (new URL(r.url()).hostname !== 'localhost') asked.push(r.url()); });
  await openPrint(page, planZahrady());
  inOrder(await pageText(page), ['https://example.com/mapa.png', 'https://example.com/bez-popisu.png'], 'the addresses of the web images');
  assert.deepEqual(asked, [], 'no request leaves the page');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-03

test('fr_exp_03_ac1_embedded_notes_on_the_page', async ({ page }) => {
  await openPrint(page, vlozeni());
  assert.ok(await seen(paper(page).locator('section.export-embed')), 'embeds are section.export-embed');
  const text = await pageText(page);
  inOrder(text, [
    'Vložení', 'Celá poznámka:', 'Postup zalévání', 'Zalévat podle počasí, viz Jen text.', 'Ráno', 'Konev naplnit večer předem.', 'Večer', 'Zalít záhony u plotu.', 'Jen sekce:', 'Zalít záhony u plotu.',
    'Jen blok:', 'Konev naplnit večer předem.', 'Karta:', 'Jana Zahradníková', 'Firma', 'Zahrady Kopretina', 'Město', 'Říčany', 'Jen odkaz:', 'Nákup sazenic', 'Kruh:', 'Zpátky na začátek:', 'Vložení',
    'Hloubka:', 'Hloubka 1', 'Text první.', 'Hloubka 2', 'Text druhý.', 'Hloubka 3', 'Text třetí.', 'Hloubka 4', 'Chybí:', 'Neexistující poznámka', 'V koši:', 'Stará zahrada',
  ], 'the page');
  assert.equal(text.split('Zalévat podle počasí').length - 1, 1, 'a section and a block embed show only their part');
  assert.ok(!text.includes('01JBEX') && !text.includes('ranni'), 'no headers and no block ids');
  assert.equal(await paper(page).locator('img').count(), 2, 'the image of the full embed and of the section');
});

const cells = (page: Page, nth: number) => paper(page).locator('section.export-query').nth(nth).locator('tr').evaluateAll((l) => (l as HTMLTableRowElement[]).map((r) => [...r.cells].map((c) => c.innerText.trim())));
const isHead = (row: string[]) => row[0] === 'Title';
/** A grouped table block: the group names (the last text before a row that is in no table) with their rows, header rows
 *  aside, however many tables they are drawn in. */
async function tableByGroup(page: Page, nth: number): Promise<[string, string[][]][]> {
  const rows = await paper(page).locator('section.export-query').nth(nth).evaluate((s) => {
    const out: { group: string; cells: string[] }[] = [];
    let group = '';
    for (const e of s.querySelectorAll('*')) {
      if (e instanceof HTMLTableRowElement) out.push({ group, cells: [...e.cells].map((c) => c.innerText.trim()) });
      else if (!e.closest('table') && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) group = e.textContent!.trim();
    }
    return out;
  });
  const groups = new Map<string, string[][]>();
  for (const r of rows) if (!isHead(r.cells)) groups.set(r.group, [...(groups.get(r.group) ?? []), r.cells]);
  return [...groups];
}

test('fr_exp_03_ac3_query_blocks_on_the_page', async ({ page }) => {
  await openPrint(page, dotazy());
  const blocks = paper(page).locator('section.export-query');
  assert.equal(await blocks.count(), 9, 'one section.export-query per block');
  const texts = (await blocks.allInnerTexts()).map(flat);
  inOrder(texts[0], ['Záhony podle názvu', 'Jižní záhon', 'Pod ořechem', 'Severní záhon', 'U plotu', 'Za domem'], 'the list');
  assert.equal(await blocks.nth(0).locator('ul > li').count(), 5, 'a real list');
  const rows = await cells(page, 1);
  assert.deepEqual(rows[0], ['Title', 'Světlo', 'Výška'], 'the table starts with its columns');
  assert.deepEqual(rows.filter((r) => !isHead(r)).map((r) => r[0]), PLANTS.slice(0, 50), 'fifty rows, in order');
  assert.deepEqual(rows.filter((r) => !isHead(r))[49], ['Rostlina 50', 'Polostín', '59']);
  inOrder(texts[1], ['Všechny rostliny', 'Rostlina 50', '25 more not shown'], 'the table');
});

test('fr_exp_03_ac4_other_displays_on_the_page', async ({ page }) => {
  await openPrint(page, dotazy());
  const blocks = paper(page).locator('section.export-query');
  const texts = (await blocks.allInnerTexts()).map(flat);
  const byLight = ['Slunce', 'Jižní záhon', 'U plotu', 'Polostín', 'Pod ořechem', 'Stín', 'Severní záhon', 'No Světlo', 'Za domem'];
  const all = ['Jižní záhon', 'Pod ořechem', 'Severní záhon', 'U plotu', 'Za domem'];
  const want: [number, string, string[]][] = [
    [2, 'Záhony podle světla', byLight], [3, 'Tabulka podle světla', byLight], [4, 'Zeď záhonů', all], [5, 'Zeď podle světla', byLight], [6, 'Graf záhonů', all],
    [7, 'Obří záhony', ['No objects match.']], [8, 'Neexistující dotaz', ['The query “Neexistující dotaz” doesn\'t exist.']],
  ];
  for (const [i, title, parts] of want) inOrder(texts[i] ?? '', [title, ...parts], title);
  for (const i of [2, 4, 5, 6]) assert.equal(await blocks.nth(i).locator('ul > li').count(), 5, `${texts[i].slice(0, 20)}: a real list`);
  assert.deepEqual(await tableByGroup(page, 3), [
    ['Slunce', [['Jižní záhon', '12'], ['U plotu', '20']]], ['Polostín', [['Pod ořechem', '6']]], ['Stín', [['Severní záhon', '8']]], ['No Světlo', [['Za domem', '15']]],
  ], 'a grouped table: the rows of each group, under its name');
  assert.equal(await paper(page).locator('canvas').count(), 0, 'no graph is drawn');
});

test('fr_exp_03_ac4_a_message_comes_before_the_rows', async ({ page }) => {
  const [, table, list] = QUERIES();
  const queries = [
    { ...table, groups: [{ name: null, rows: table.groups[0].rows.slice(0, 2) }], message: 'The filter “Barva” isn\'t used here, so it is ignored.' },
    { ...list, message: 'The sort “Barva” isn\'t used here, so it is ignored.' },
  ];
  await openPrint(page, noteOf('```query\nsaved: a\n```\n\nMezi bloky.\n\n```query\nsaved: b\n```\n\nKonec.\n', { queries }));
  inOrder(await pageText(page), [
    'Všechny rostliny', 'The filter “Barva” isn\'t used here, so it is ignored.', 'Title', 'Rostlina 01', 'Rostlina 02', '25 more not shown', 'Mezi bloky.',
    'Záhony podle světla', 'The sort “Barva” isn\'t used here, so it is ignored.', 'Slunce', 'Jižní záhon', 'U plotu', 'Polostín', 'Pod ořechem', 'Stín', 'Severní záhon', 'No Světlo', 'Za domem', 'Konec.',
  ], 'the page');
});

test('fr_exp_03_ac1_an_embed_in_a_quote_or_a_list_is_its_title', async ({ page }) => {
  const text = 'Úvod.\n\n> V citaci:\n>\n> ![[Postup zalévání]]\n\n- V seznamu: ![[Kruh]]\n- ![[Nákup sazenic]]\n\nKonec.\n';
  const names = ['Postup zalévání', 'Kruh', 'Nákup sazenic'];
  await openPrint(page, noteOf(text, {
    links: Object.fromEntries(names.map((n) => [n, { kind: 'note' as const }])), linkTitles: Object.fromEntries(names.map((n) => [n, n])),
    embeds: names.map((n) => ({ value: n, line: text.slice(0, text.indexOf(`![[${n}]]`)).split('\n').length, show: 'title' as const, title: n, properties: [], body: null })),
  }));
  const got = await pageText(page);
  inOrder(got, ['Úvod.', 'V citaci:', 'Postup zalévání', 'V seznamu:', 'Kruh', 'Nákup sazenic', 'Konec.'], 'the page');
  for (const n of names) assert.equal(got.split(n).length, 2, `${n} once`);
  assert.ok(!/\[\[|\]\]/.test(got), `no brackets: ${got}`);
  assert.ok((await paper(page).locator('blockquote').innerText()).includes('Postup zalévání'), 'the first is in the quote');
  assert.deepEqual((await paper(page).locator('li').allInnerTexts()).map(flat), ['V seznamu: Kruh', 'Nákup sazenic'], 'the others are in the list');
});

test('fr_exp_03_ac5_all_seventy_five_rows', async ({ page }) => {
  await openPrint(page, allPlants());
  assert.deepEqual((await cells(page, 0)).filter((r) => !isHead(r)).map((r) => r[0]), PLANTS, 'every row, once, in order');
});

const NODES = vaultFile('Pages/Široká mapa.md').split('\n').flatMap((l) => /^> +- (.*)$/.exec(l)?.[1] ?? []);
const solid = (s: string) => nfc(s).replace(/\s+/g, '');
const folded = () => { const d = sirokaMapa(); const text = d.text.replace('> [!mindmap]', '> [!mindmap]-'); assert.notEqual(text, d.text); return { ...d, text, to: text.length }; };
for (const [what, doc] of [['as written', sirokaMapa], ['folded', folded]] as const) {
  for (const size of SIZES) {
    test(`fr_exp_03_ac6_a_map_whole_on_one_page (${what}, ${size})`, async ({ page }) => {
      assert.equal(NODES.length, 61, 'setup: the nodes of the fixture');
      await openPrint(page, doc(), { page: size });
      const svg = page.locator('figure.export-map > svg');
      await must(svg, 'figure.export-map > svg');
      assert.equal(await svg.count(), 1, 'one drawing');
      const got = await svg.evaluate((e) => {
        const s = e.getBoundingClientRect();
        const out = [...e.querySelectorAll('text, foreignObject')].map((t) => ({ t: t.textContent ?? '', r: t.getBoundingClientRect() }))
          .filter(({ r }) => r.left < s.left - 1 || r.right > s.right + 1 || r.top < s.top - 1 || r.bottom > s.bottom + 1 || r.width === 0);
        return { text: e.textContent ?? '', width: s.width, height: s.height, out: out.map((x) => x.t) };
      });
      const text = solid(got.text);
      assert.deepEqual(NODES.filter((n) => !text.includes(solid(n))), [], 'every node is in the drawing');
      assert.deepEqual(got.out, [], 'no node is cut off by the drawing\'s edge');
      assert.ok(got.width <= AREA[size].w + 1 && got.height <= AREA[size].h + 1, `it fits the text area: ${Math.round(got.width)} × ${Math.round(got.height)} px`);
      assertNothingCut(await layout(page), size);
    });
  }
}

// ------------------------------------------------------------------------------------------------ FR-EXP-04

const plot = (): ExportDoc => {
  const text = vaultFile(EX.plot);
  const from = text.indexOf('Plot kolem');
  return { ...noteOf(text), path: EX.plot, title: 'Nový plot', from, properties: [{ name: 'Stav', value: 'Aktivní' }, { name: 'Začátek', value: '2027-03-08' }, { name: 'Vedoucí', value: 'Jana Zahradníková' }] };
};
test('fr_exp_04_ac2_properties_follow_the_title', async ({ page }) => {
  await openPrint(page, plot(), { properties: true });
  assert.ok(await seen(paper(page).locator('dl.export-properties')), 'dl.export-properties');
  inOrder(await pageText(page), ['Nový plot', 'Stav', 'Aktivní', 'Začátek', '2027-03-08', 'Vedoucí', 'Jana Zahradníková', 'Plot kolem celé zahrady.'], 'the page');
  const other = await page.context().newPage();
  await openPrint(other, plot(), { properties: false });
  assert.equal(await other.locator('dl.export-properties').count(), 0, 'off: no properties');
  assert.equal(await pageText(other), 'Nový plot Plot kolem celé zahrady.');
});

test('fr_exp_04_ac4_a_broken_header_is_shown_as_source', async ({ page }) => {
  await openPrint(page, rozbita());
  inOrder(await pageText(page), ['Rozbitá hlavička', '---', 'title: "Rozbitá hlavička', 'stav: hotovo', '---', 'Text pod rozbitou hlavičkou s *kurzívou*.'], 'the page');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-05 AC-2

/** The colours of every element on the page, and the background behind `main` (white when nothing paints one). */
const colours = (page: Page) => paper(page).evaluate((root) => {
  const all = [root, ...root.querySelectorAll('*')].map((e) => { const s = getComputedStyle(e); return `${e.tagName} ${s.color} ${s.backgroundColor} ${s.borderTopColor} ${s.fill} ${s.stroke}`; });
  let behind = 'rgb(255, 255, 255)';
  for (let e: Element | null = root; e; e = e.parentElement) { const b = getComputedStyle(e).backgroundColor; if (b !== 'rgba(0, 0, 0, 0)' && b !== 'transparent') { behind = b; break; } }
  const p = [...root.querySelectorAll('p')].find((e) => e.textContent?.startsWith('Úvodní'));
  return { all, behind, text: p ? getComputedStyle(p).color : null, scheme: matchMedia('(prefers-color-scheme: dark)').matches };
});
test('fr_exp_05_ac2_light_under_a_dark_theme', async ({ page }) => {
  await openPrint(page, planZahrady(), { dark: true });
  const dark = await colours(page);
  assert.equal(dark.scheme, true, 'setup: the system is dark');
  assert.equal(dark.behind, 'rgb(255, 255, 255)', 'on white');
  const rgb = (/^rgb\((\d+), (\d+), (\d+)\)$/.exec(dark.text ?? '') ?? []).slice(1).map(Number);
  assert.ok(rgb.length === 3 && Math.max(...rgb) < 100, `dark text: ${dark.text}`);
  assert.deepEqual(await axeContrast(page), [], 'enough contrast');
  const other = await page.context().newPage();
  await openPrint(other, planZahrady());
  assert.deepEqual(dark.all, (await colours(other)).all, 'the same colours as with the light theme');
});

// ------------------------------------------------------------------------------------------------ FR-EXP-05 AC-3 (page breaks)

for (const size of SIZES) {
  test(`fr_exp_05_ac3_the_page_breaks_itself (${size})`, async ({ page }) => {
    await openPrint(page, dlouha(), { page: size });
    assert.equal(await paper(page).getAttribute('data-page'), size);
    const l = await layout(page);
    assert.ok(Math.abs(l.width - AREA[size].w) <= 1, `as wide as the text area: ${l.width}`);
    const pages = pagesOf(l);
    assert.ok(pages.length > 10, `over 10 pages: ${pages.length}`);
    assertNothingCut(l, size);
    const breaks = await paper(page).locator('[data-page-start]').evaluateAll((e) => e.map((x) => getComputedStyle(x).breakBefore));
    assert.deepEqual([...new Set(breaks)], ['page'], 'each marked element breaks the page');
    // A heading keeps the first two lines after it (each chapter starts with a paragraph of several lines).
    const alone = pages.flatMap((p) => p.boxes.filter((b) => b.kind === 'line' && b.heading).filter((h) => new Set(p.boxes.filter((b) => b.kind === 'line' && !b.heading && b.top >= h.bottom - 4).map((b) => Math.round(b.top))).size < 2).map((h) => h.text));
    assert.deepEqual(alone, [], 'no heading is left behind');
    assert.equal(l.boxes.filter((b) => b.heading && b.text.startsWith('Kapitola')).length, 40, 'every chapter is there');
    // The table: every row once; on each page it starts with its header.
    const tabled = pages.map((p) => p.boxes.filter((b) => b.kind === 'row')).filter((r) => r.length);
    assert.ok(tabled.length >= 3, `the table runs over pages: ${tabled.length}`);
    for (const [i, rows] of tabled.entries()) assert.deepEqual([rows[0].head, rows[0].text], [true, 'Den Práce Poznámka'], `the header on page ${i + 1} of the table`);
    assert.deepEqual(tabled.flat().filter((r) => !r.head).map((r) => /^Den (\d+) /.exec(r.text)?.[1]), Array.from({ length: 120 }, (_, i) => String(i + 1)), 'every row once, in order');
  });

  test(`fr_exp_05_ac3_a_paragraph_keeps_two_lines_on_each_page (${size})`, async ({ page }) => {
    // Paragraphs of more than ten lines, far shorter than a page and of different lengths, so that breaks fall inside some.
    const source = Array.from({ length: 36 }, (_, i) => `Odstavec ${i + 1}: ${Array.from({ length: 13 + (i % 5) }, (_, k) => `Věta ${i + 1}.${k + 1} říká, že se záhon zalévá brzy ráno, než přijde žár, a večer znovu.`).join(' ')}`);
    await openPrint(page, noteOf(`${source.join('\n\n')}\n`), { page: size });
    const l = await layout(page);
    assert.ok(pagesOf(l).length >= 4, `setup: several pages: ${pagesOf(l).length}`);
    assertNothingCut(l, size);
    const paragraphs = source.map(solid);
    const all = solid(await pageText(page));
    assert.deepEqual(paragraphs.filter((p) => !all.includes(p)), [], 'every paragraph is whole, also over a break');
    const starts = await paper(page).locator('[data-page-start]').evaluateAll((l) => l.map((e) => {
      const lines = (x: Element | null) => { if (!x) return 0; const r = document.createRange(); r.selectNodeContents(x); return new Set([...r.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.bottom))).size; };
      return { text: e.textContent ?? '', lines: lines(e), before: e.previousElementSibling?.textContent ?? '', beforeLines: lines(e.previousElementSibling) };
    }));
    // A part that goes on: the end of a paragraph, whose beginning is the element before it.
    const parts = starts.filter((s) => paragraphs.some((p) => p !== solid(s.text) && p.endsWith(solid(s.text)) && solid(s.before) !== '' && p === solid(s.before) + solid(s.text)));
    assert.ok(parts.length > 0, 'some paragraph goes on over a page');
    assert.deepEqual(parts.filter((s) => s.lines < 2 || s.beforeLines < 2).map((s) => [s.beforeLines, s.lines, s.text.slice(0, 40)]), [], 'at least two lines on each side');
  });

  test(`fr_exp_05_ac3_lists_embeds_and_queries_are_not_cut (${size})`, async ({ page }) => {
    for (const [name, doc] of DOCS.slice(0, 3)) {
      const p = await page.context().newPage();
      await openPrint(p, doc(), { page: size });
      const l = await layout(p);
      assert.ok(l.boxes.length > 20, `${name}: it is drawn`);
      assertNothingCut(l, size);
      await p.close();
    }
  });

  test(`fr_exp_05_ac3_what_is_taller_than_a_page_is_split_between_lines (${size})`, async ({ page }) => {
    const code = Array.from({ length: 150 }, (_, i) => `řádek kódu ${i + 1}`).join('\n');
    const cell = Array.from({ length: 900 }, (_, i) => `slovo${i + 1}`).join(' ');
    await openPrint(page, noteOf(`Dlouhý kód:\n\n\`\`\`txt\n${code}\n\`\`\`\n\nDlouhý řádek:\n\n| Klíč | Text |\n| --- | --- |\n| a | ${cell} |\n`), { page: size });
    const l = await layout(page);
    assert.ok(pagesOf(l).length >= 4, `several pages: ${pagesOf(l).length}`);
    assertNothingCut(l, size, { tallRows: true });
    const text = await pageText(page);
    inOrder(text, ['řádek kódu 1 ', 'řádek kódu 75', 'řádek kódu 150', 'slovo1 ', 'slovo450', 'slovo900'], 'nothing is lost');
  });
}

// ------------------------------------------------------------------------------------------------ FR-EXP-05 AC-4, AC-5

for (const size of SIZES) {
  test(`fr_exp_05_ac4_wide_content_fits (${size})`, async ({ page }) => {
    const head = Array.from({ length: 14 }, (_, i) => `Sloupec${i + 1}`);
    const wide = noteOf(`Široká tabulka:\n\n| ${head.join(' | ')} |\n| ${head.map(() => '---').join(' | ')} |\n| ${head.map((_, i) => `nejneobhospodařovávatelnější${i}`).join(' | ')} |\n\nKonec.\n`);
    for (const [name, doc] of [['Dlouhá', dlouha()], ['Zkouška', wide], ['Plán zahrady', planZahrady()]] as const) {
      const p = await page.context().newPage();
      await openPrint(p, doc, { page: size });
      const l = await layout(p);
      assert.ok(l.boxes.length > 0, `${name}: it is drawn`);
      const over = l.boxes.filter((b) => b.right > l.width + 1 || b.left < -1).map((b) => `${b.kind} "${b.text.slice(0, 30)}" from ${Math.round(b.left)} to ${Math.round(b.right)}`);
      assert.deepEqual(over, [], `${name}: nothing is wider than ${Math.round(l.width)} px`);
      const hidden = await paper(p).locator('pre, table').evaluateAll((e) => e.filter((x) => x.scrollWidth > x.clientWidth + 1).length);
      assert.equal(hidden, 0, `${name}: nothing scrolls sideways`);
      if (name === 'Dlouhá') {
        const code = l.boxes.filter((b) => b.kind === 'line' && b.text.startsWith('zahrada-zahrada'));
        assert.ok(new Set(code.map((b) => Math.round(b.top))).size > 1, 'the long code line wraps');
        const images = l.boxes.filter((b) => b.kind === 'image').map((b) => (b.right - b.left) / (b.bottom - b.top));
        assert.equal(images.length, 3, 'the three images');
        assert.ok(Math.abs(images[0] - 3) < 0.05, `the wide image keeps its proportions (1200 × 400): ${images[0]}`);
      }
      await p.close();
    }
  });
}

for (const [name, doc] of DOCS) {
  test(`fr_exp_05_ac5_no_controls (${name})`, async ({ page }) => {
    await openPrint(page, doc());
    const found = await page.locator('body').evaluate((b) => [...b.querySelectorAll('button, input, select, textarea, summary, [contenteditable], [draggable="true"], [aria-haspopup], [role="button"], [role="menu"], [role="toolbar"], [role="switch"], [role="checkbox"][tabindex], [tabindex="0"]')].map((e) => e.outerHTML.slice(0, 80)));
    assert.deepEqual(found, [], 'no control');
    const text = await pageText(page);
    assert.ok(text.includes(name), 'the note is drawn');
    assert.ok(!/Show more|Show all|Load more/.test(text), 'no Show more');
  });
}
