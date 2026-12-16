// docs/acceptance/property-links.md (RL1; D-3327…D-3332), L5 (WebKit + fake core): file: links in note text (FR-EDT-02
// AC-28), URLs in property values (FR-EDT-07 AC-35, AC-36), no `Properties` toggle (AC-37), relation lists and URLs in
// table cells (FR-TYP-09 AC-41, AC-42). `open_external` is docs/contracts/ms3-shell.md §11.1; the fake core records the
// URLs it accepts and refuses paths under /chybí/ with NotFound. The values are added at runtime to the types fixture's
// copy; the fixture files never change. Written from the ACs and the contract only (D-61).
// Red-test reading (reported): "a preview's properties" are the region `Properties` a preview shows for a note without a
// body (previews.md FR-LNK-10 AC-5); the strip above a body shows the object card's items (D-2068), where D-2085 rules.
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { mainName, mustBeOn, paletteDialog, previewDialog } from './helpers';
import {
  P, callsOf, control, eventually, fileText, main, must, nfc, nonReadCalls, noModified, openTypes, otherProps, props, seen, sleep, swap, typeFile,
  typesVault, type FakeCoreHandle,
} from './types-helpers';
import { caretIn, editorBody } from './editor-helpers';
import { toFormattedButton } from './read-helpers';
import { noteRoute, queryText, startQueries, writeCalls } from './queries-helpers';

const fm = (id: string, type: string, title: string, lines: string[], body = '') =>
  `---\nid: 01JB0T0000000000000000K${id}\ntype: ${type}\ntitle: ${title}\n${lines.map((l) => `${l}\n`).join('')}created: 2026-10-05T08:00:00+02:00\nmodified: 2026-10-05T08:00:00+02:00\n---\n${body}`;
const ext = (scope: Locator) => scope.locator('a[data-link-kind="external"], [role="link"][data-link-kind="external"]');
const linkNamed = (scope: Locator, name: string) => scope.getByRole('link', { name, exact: true });
const flat = (s: string | null | undefined) => nfc((s ?? '').replace(/\s+/g, ' ').trim());
/** Every `open_external` call so far (accepted or not), as its URL. */
const asked = async (core: FakeCoreHandle) => (await callsOf(core, 'open_external')).map((c) => String((c.args as any)?.url));
/** Asserts that the calls since `from` settle at exactly `want`. */
async function opens(core: FakeCoreHandle, from: number, want: string[], what: string) {
  await eventually(() => asked(core), (u) => u.length >= from + want.length, 2000);
  await sleep(250);
  assert.deepEqual((await asked(core)).slice(from), want, `${what}: open_external`);
}
/** Each start gets its own page: what an earlier start stored (the UI state) never reaches the next one. */
const fresh = (page: Page) => page.context().newPage();
/** D-215: the read view through the 3B tests' hook. */
const readView = (page: Page) => page.addInitScript(() => { const w = window as any; w.__TEGG_TEST__ = { ...(w.__TEGG_TEST__ ?? {}), readView: true }; });

// ------------------------------------------------------------------------------------------------ FR-EDT-02 AC-28

const F_SLOZKA = 'file:///Users/test/Podklady%20k%20v%C3%BDletu/';
const F_MAPA = 'file:///Users/test/mapa.pdf';
const F_JARO = 'file:///Users/test/Projekty/Jaro%202027/';
const TEXT = [
  'Úvodní odstavec.', '', 'Kontrola: [web](https://example.com/kontrola).', '', `[podklady](${F_SLOZKA})`, '', `<${F_MAPA}>`, '', `Viz ${F_JARO}, strana 2.`, '',
  '[x](file://server/share)', '', '[y](javascript:alert(1))', '', 'Kód `file:///Users/test/kod.txt` v řádku.', '', '```', 'file:///Users/test/blok.txt', '```', '',
  '[pryč](file:///chyb%C3%AD/Star%C3%A1%20slo%C5%BEka)', '',
].join('\n');
const SOUBORY = 'Pages/Odkazy na soubory.md';
const CHYBNA = 'Pages/Odkazy jen ke čtení.md';

test('fr_edt_02_ac28_file_links_in_note_text', async ({ page: first }) => {
  test.setTimeout(120_000);
  const vault = typesVault((f) => {
    f[SOUBORY] = fm('001', 'page', 'Odkazy na soubory', [], TEXT);
    f[CHYBNA] = `---\ntype: page\ntitle: "Neuzavřená uvozovka\n---\n${TEXT}`; // invalid frontmatter: read-only (NFR-REL-03 AC-6)
  });
  const before = { ...vault.files };
  for (const where of ['editor', 'read view'] as const) {
    const page = where === 'editor' ? first : await fresh(first);
    const core = await openTypes(page, where === 'editor' ? SOUBORY : CHYBNA, { vault });
    const scope = main(page);
    if (where === 'editor') {
      await mustBeOn(page, 'Odkazy na soubory', 'the note');
      await must(editorBody(page), 'editor: the Note body', 5000);
    } else {
      await (await must(toFormattedButton(page), 'read view: the read-only note\'s "Show formatted note" (it opens as source)', 5000)).click();
      await must(scope.getByText('Úvodní odstavec.', { exact: true }), 'read view: the read-only note', 5000);
      assert.equal(await editorBody(page).count(), 0, 'read view: setup, the note is not editable');
    }
    const route = await mainName(page);
    const from = (await asked(core)).length;
    const web = await must(linkNamed(scope, 'web'), `${where}: control, the https link`);
    await web.click();
    await opens(core, from, ['https://example.com/kontrola'], `${where}: control`);
    const links: [string, string][] = [['podklady', F_SLOZKA], [F_MAPA, F_MAPA], [F_JARO, F_JARO]];
    for (const [name, url] of links) {
      const l = await must(linkNamed(scope, name), `${where}: the link "${name}"`);
      assert.equal(await l.getAttribute('data-link-kind'), 'external', `${where}: "${name}" is an external link`);
      const n = (await asked(core)).length;
      await l.click();
      await opens(core, n, [url], `${where}: a click on "${name}"`);
      assert.equal(await mainName(page), route, `${where}: "${name}" keeps the route`);
    }
    // no links, and nothing to open
    const n = (await asked(core)).length;
    for (const text of ['x', 'y', 'file:///Users/test/kod.txt', 'file:///Users/test/blok.txt']) assert.equal(await linkNamed(scope, text).count(), 0, `${where}: "${text}" is no link`);
    for (const part of ['server', 'javascript', 'kod.txt', 'blok.txt']) assert.equal(await scope.getByRole('link').filter({ hasText: part }).count(), 0, `${where}: nothing with ${part} is a link`);
    for (const t of ['file:///Users/test/kod.txt', 'file:///Users/test/blok.txt']) await (await must(scope.getByText(t), `${where}: the text ${t}`)).click();
    await opens(core, n, [], `${where}: code`);
    // a path that isn't there
    await (await must(linkNamed(scope, 'pryč'), `${where}: the link "pryč"`)).click();
    await must(page.getByRole('status').filter({ hasText: /^\s*Not found on this Mac: \/chybí\/Stará složka\s*$/ }), `${where}: the status "Not found on this Mac: /chybí/Stará složka"`);
    assert.equal(await mainName(page), route, `${where}: the route stays`);
    assert.deepEqual(await nonReadCalls(core), [], `${where}: opening and clicking write nothing`);
    assert.deepEqual(await core.files(), before, `${where}: every file is as it was`);
  }
  // an edit of another paragraph
  const page = await fresh(first);
  const c2 = await openTypes(page, SOUBORY, { vault });
  await must(editorBody(page).getByText('Úvodní odstavec.', { exact: true }), 'the first paragraph', 5000);
  await caretIn(page, 1, 'odstavec.');
  await page.keyboard.type(' Žluťoučký.');
  const saved = await eventually(() => fileText(c2, SOUBORY), (t) => !!t?.includes('Žluťoučký'), 3000);
  assert.equal(noModified(saved), noModified(swap(before[SOUBORY], 'Úvodní odstavec.', 'Úvodní odstavec. Žluťoučký.')), 'only the edited paragraph (and modified) differs');
});

// ------------------------------------------------------------------------------------------------ FR-EDT-07 AC-35…AC-37

const SRC = 'https://example.com/browse/ABC-1';
const A_URL = 'https://example.com/a';
const WEB = 'https://example.com/rozpocet';
const DLOUHY = 'https://example.com/dlouhy';
const JINY = 'https://example.com/jiny';
const LONG = `https://example.com/velmi/${'dlouha-cesta/'.repeat(30)}konec`;
const TYPED = { value: `viz ${A_URL}, strana 2` };
const V = 'Projekty/Výlet s odkazy.md';
const VF = 'Projekty/Výlet se soubory.md';
const VP = 'Projekty/Výlet bez textu.md';
const VL = 'Projekty/Výlet s dlouhým odkazem.md';
const LIST = 'Pages/Rozcestník výletů.md';
/** Projekt with one more attribute, `místo` (Text). */
const projektWithText = (f: Record<string, string>) => { f[typeFile('projekt')] = `${f[typeFile('projekt')]}  - key: místo\n    name: Místo\n    type: text\n`; };
const VALUES = [
  'stav: Běží', `web: ${WEB}`, `místo: ${TYPED.value}`, 'poznámka: |-', '  První řádek.', `  Viz (${DLOUHY}) a [[Jana Nováková]].`, `source: ${SRC}`, `nálada: viz ${JINY}.`,
];
const linksVault = () => typesVault((f) => {
  projektWithText(f);
  f[V] = fm('011', 'projekt', 'Výlet s odkazy', VALUES, 'Tělo výletu.\n');
  f[VP] = fm('012', 'projekt', 'Výlet bez textu', VALUES);
  f[VF] = fm('013', 'projekt', 'Výlet se soubory', ['stav: Běží', 'web: file://server/share', 'místo: javascript:alert(1)', `source: ${F_SLOZKA}`], 'Tělo.\n');
  f[VL] = fm('014', 'projekt', 'Výlet s dlouhým odkazem', ['stav: Běží', `web: ${LONG}`, `místo: ${TYPED.value}`, `source: ${SRC}`], 'Tělo.\n');
  f[LIST] = fm('015', 'page', 'Rozcestník výletů', [], 'Viz [[Výlet bez textu]].\n');
});
/** Within `scope`: each URL is one external link named by it; a click and ⏎ ask `open_external` for it once each. */
async function linksOpen(page: Page, core: FakeCoreHandle, scope: Locator, urls: string[], where: string) {
  for (const url of urls) {
    const l = linkNamed(scope, url);
    await must(l, `${where}: a link named ${url}`);
    assert.equal(await l.count(), 1, `${where}: one link for ${url}`);
    assert.equal(await l.getAttribute('data-link-kind'), 'external', `${where}: ${url} is external`);
    const n = (await asked(core)).length;
    await l.click();
    await opens(core, n, [url], `${where}: a click on ${url}`);
    await l.focus();
    await page.keyboard.press('Enter');
    await opens(core, n, [url, url], `${where}: ⏎ on ${url}`);
  }
}

test('fr_edt_07_ac35_urls_in_property_values_are_links', async ({ page: first }) => {
  test.setTimeout(150_000);
  const vault = linksVault();
  const before = { ...vault.files };
  const all = [SRC, A_URL, WEB, DLOUHY];
  let page = first;
  let core = await openTypes(page, V, { vault });
  await mustBeOn(page, 'Výlet s odkazy', 'the note');
  let region = await must(props(page), 'the panel');
  await linksOpen(page, core, region, all, 'panel');
  assert.equal(await ext(region).count(), all.length, 'panel: no other external link');
  await must(linkNamed(region, 'Jana Nováková'), 'panel: the [[link]] stays a chip beside the URL');
  await (await must(otherProps(page), 'Other properties')).click();
  await linksOpen(page, core, await must(page.getByRole('list', { name: 'Other properties' }), 'list Other properties'), [JINY], 'Other properties');
  assert.equal(await mainName(page), 'Výlet s odkazy', 'the route stays');
  assert.deepEqual(await nonReadCalls(core), [], 'panel: nothing is written');
  assert.deepEqual(await core.files(), before, 'panel: every file is as it was');

  // file:, another host, another scheme
  page = await fresh(first);
  core = await openTypes(page, VF, { vault });
  await mustBeOn(page, 'Výlet se soubory', 'the note with file: values');
  region = await must(props(page), 'the panel (file:)');
  const f = await must(ext(region), 'panel: the file: link');
  assert.equal(await ext(region).count(), 1, 'panel: javascript: and file://server/share are no links');
  assert.deepEqual([flat(await f.innerText()), await f.getAttribute('title')], ['↗ Podklady k výletu', '/Users/test/Podklady k výletu/'], 'panel: the folder\'s name, the path as the tooltip');
  await f.click();
  await opens(core, 0, [F_SLOZKA], 'panel: the file: link');
  for (const [name, value] of [['Web', 'file://server/share'], ['Místo', 'javascript:alert(1)']]) {
    assert.equal(await (await must(control(page, 'textbox', name), `panel: ${name}`)).inputValue(), value, `${name} stays text`);
    assert.equal(await region.getByRole('link').filter({ hasText: value }).count(), 0, `${name} is no link`);
  }
  assert.deepEqual(await nonReadCalls(core), [], 'file: values: nothing is written');

  // a preview's properties (a note without a body)
  page = await fresh(first);
  core = await openTypes(page, LIST, { vault });
  await (await must(linkNamed(main(page), 'Výlet bez textu'), 'the link to Výlet bez textu', 5000)).click();
  const dlg = await must(previewDialog(page, 'Výlet bez textu'), 'its preview');
  const pr = await must(dlg.getByRole('region', { name: 'Properties', exact: true }), 'the preview\'s region Properties');
  await linksOpen(page, core, pr, [...all, JINY], 'preview');
  assert.ok(await seen(previewDialog(page, 'Výlet bez textu'), 500), 'the preview stays open');
  assert.deepEqual(await nonReadCalls(core), [], 'preview: nothing is written');

  // the read view's strip
  page = await fresh(first);
  await readView(page);
  core = await openTypes(page, V, { vault });
  region = await must(props(page), 'the read view\'s strip', 5000);
  assert.equal(await region.getByRole('textbox').count(), 0, 'setup: the strip has no fields');
  await linksOpen(page, core, region, all, 'strip');
  assert.deepEqual(await nonReadCalls(core), [], 'strip: nothing is written');
});

/** A point inside `field` where a click doesn't hit a link, or null (scans the field's box, the right end first). */
async function besideLink(field: Locator): Promise<{ x: number; y: number } | null> {
  await field.scrollIntoViewIfNeeded();
  return field.evaluate((e) => {
    const r = e.getBoundingClientRect();
    for (let y = r.top + r.height / 2; y < r.bottom - 1; y += 4) for (let x = r.right - 4; x > r.left + 2; x -= 4) {
      const t = document.elementFromPoint(x, y);
      if (t && !t.closest('a, [role="link"], button')) return { x, y };
    }
    return null;
  });
}
const isFocused = (field: Locator) => field.evaluate((e) => document.activeElement === e);

test('fr_edt_07_ac36_a_linked_value_is_still_editable', async ({ page }) => {
  test.setTimeout(90_000);
  const vault = linksVault();
  const core = await openTypes(page, VL, { vault });
  await mustBeOn(page, 'Výlet s dlouhým odkazem', 'the note');
  const region = await must(props(page), 'the panel');
  const cases: [string, string, string][] = [['Místo', TYPED.value, A_URL], ['Source', SRC, SRC], ['Web', LONG, LONG]];
  for (const [name, value, url] of cases) {
    const field = control(page, 'textbox', name);
    const l = await must(linkNamed(region, url), `${name}: its link`);
    await must(field, `${name}: keeps its textbox`);
    assert.equal(await field.inputValue(), value, `${name}: the textbox holds the whole value`);
    const pt = await besideLink(field);
    assert.ok(pt, `${name}: there is room beside the link to click`);
    await page.mouse.click(pt!.x, pt!.y);
    assert.equal(await eventually(() => isFocused(field), (x) => x, 1000), true, `${name}: a click beside the link focuses the field`);
    assert.equal(await eventually(() => l.isVisible(), (v) => !v, 1000), false, `${name}: the focused field shows plain text`);
    assert.equal(await field.inputValue(), value, `${name}: the same text`);
    // leaving without a change; then Esc after typing
    await (await must(editorBody(page), 'the body')).click();
    await must(l, `${name}: the link is back after leaving`);
    const again = await besideLink(field);
    assert.ok(again, `${name}: room beside the link again`);
    await page.mouse.click(again!.x, again!.y);
    await page.keyboard.type('X');
    assert.notEqual(await field.inputValue(), value, `${name}: typing changes the field`);
    await page.keyboard.press('Escape');
    assert.equal(await field.inputValue(), value, `${name}: Esc brings the value back`);
    await (await must(editorBody(page), 'the body')).click();
  }
  await sleep(1500);
  assert.deepEqual(await asked(core), [], 'no click beside a link opened it');
  assert.equal((await callsOf(core, 'note_write')).length, 0, 'Esc and leaving without a change write nothing');
  // Tab reaches the field
  await page.getByRole('textbox', { name: 'Title', exact: true }).focus();
  const misto = control(page, 'textbox', 'Místo');
  let reached = false;
  for (let i = 0; i < 40 && !reached; i++) { await page.keyboard.press('Tab'); reached = await isFocused(misto); }
  assert.ok(reached, 'Tab reaches Místo');
  // typing and ⏎: one write
  await misto.evaluate((e) => { const f = e as HTMLInputElement; f.setSelectionRange(f.value.length, f.value.length); }); // Tab may select the value
  await page.keyboard.type(' dole');
  await page.keyboard.press('Enter');
  const t = await eventually(() => fileText(core, VL), (x) => !!x?.includes('dole'), 3000);
  await sleep(1300);
  assert.equal((await callsOf(core, 'note_write')).length, 1, 'one note_write');
  assert.equal(noModified(t), noModified(swap(vault.files[VL], `místo: ${TYPED.value}\n`, `místo: ${TYPED.value} dole\n`)), 'only místo (and modified) differs');
});

test('fr_edt_07_ac37_properties_are_always_open', async ({ page: first }) => {
  const collapsed = { version: 1, theme: 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: false } as any;
  const got: Record<string, unknown> = {};
  for (const where of ['editor', 'read view'] as const) for (const stored of ['nothing', 'collapsed'] as const) {
    const page = await fresh(first);
    if (where === 'read view') await readView(page);
    const core = await openTypes(page, P.porada, stored === 'collapsed' ? { uiState: collapsed } : {});
    const region = await must(props(page), `${where}, ${stored} stored: region Properties`, 5000);
    const how = `${where}, ${stored} stored`;
    got[how] = {
      toggle: await region.getByRole('button', { name: 'Properties', exact: true }).count(),
      // the read view names attributes by their keys and lists every one, without `Other properties` (read-view.md FR-TYP-08 AC-3)
      rows: await seen(region.getByText(where === 'editor' ? 'Datum' : 'datum', { exact: true }), 1500) && await seen(linkNamed(region, 'Petr Dvořák'), 1500),
    };
    // `Other properties` still folds
    const other = where === 'editor' ? await must(otherProps(page), `${how}: Other properties (1)`) : null;
    const folds: (string | null)[] = [];
    if (other) for (let i = 0; i < 3; i++) { folds.push(await other.getAttribute('aria-expanded')); await other.click(); await sleep(100); }
    (got[how] as any).other = folds;
    await page.keyboard.press('Meta+k');
    await must(paletteDialog(page), `${how}: the command palette`);
    await page.getByRole('combobox', { name: 'Command query' }).fill('Toggle properties');
    await sleep(400);
    const options = await page.getByRole('listbox', { name: 'Commands' }).getByRole('option').allInnerTexts();
    (got[how] as any).command = options.map(flat).filter((o) => /Toggle properties/i.test(o));
    await page.getByRole('combobox', { name: 'Command query' }).fill('Edit properties');
    await must(page.getByRole('listbox', { name: 'Commands' }).getByRole('option').filter({ hasText: /\S/ }), `${how}: control, the palette lists commands`);
    await page.keyboard.press('Escape');
    assert.deepEqual(await nonReadCalls(core), [], `${how}: nothing is written`);
  }
  assert.deepEqual(got, Object.fromEntries(Object.keys(got).map((k) => [k, { toggle: 0, rows: true, other: k.startsWith('editor') ? ['false', 'true', 'false'] : [], command: [] }])), 'no toggle, the rows shown, Other properties folds, no command');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-09 AC-41, AC-42

/** The cell of the row `path` under the header `column` in the first table of `scope`. */
async function cellOf(scope: Locator, path: string, column: string, what: string): Promise<Locator> {
  const row = scope.getByRole('row').filter({ hasText: nfc(path.split('/').pop()!.replace(/\.md$/, '')) });
  await must(row, `${what}: the row ${path}`, 5000);
  const heads = (await scope.getByRole('columnheader').allInnerTexts()).map(flat);
  const i = heads.findIndex((h) => h.replace(/ [↑↓].*$/, '') === column);
  assert.ok(i >= 0, `${what}: the column ${column} (${heads.join(', ')})`);
  return row.first().locator('[role="cell"], [role="gridcell"], [role="rowheader"], td, th').nth(i);
}
/** The chips of a cell: text and link kind. */
const chipsOf = (cell: Locator) => cell.getByRole('link').evaluateAll((ls) => ls.map((l) => ({
  text: ((l as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'), kind: l.getAttribute('data-link-kind'),
})));
/** Icons of a cell outside its links (the invalid-value warning stands beside the value, FR-EDT-07 AC-7). */
const warnings = (cell: Locator) => cell.locator('svg, [role="img"]').evaluateAll((es) => es.filter((e) => !e.closest('a, [role="link"]') && !e.parentElement?.closest('svg')).length);

const SEZNAM: [string, string, string[], { text: string; kind: string }[]][] = [
  ['Dva projekty', '021', ['projekt: ["[[Rozpočet 2027]]", "[[Velká písmena]]"]'], [{ text: 'Rozpočet 2027', kind: 'note' }, { text: 'Velká písmena', kind: 'note' }]],
  ['Jeden v seznamu', '022', ['projekt:', '  - "[[Velká písmena]]"'], [{ text: 'Velká písmena', kind: 'note' }]],
  ['Jeden chybí', '023', ['projekt:', '  - "[[Rozpočet 2027]]"', '  - "[[Neexistuje]]"'], [{ text: 'Rozpočet 2027', kind: 'note' }, { text: 'Neexistuje', kind: 'unresolved' }]],
];

test('fr_typ_09_ac41_single_relation_with_a_list_shows_chips', async ({ page: first }) => {
  test.setTimeout(120_000);
  const vault = typesVault((f) => {
    f[typeFile('schůzka')] = swap(f[typeFile('schůzka')], 'preview: [datum, účastníci]\n', 'preview: [datum, účastníci]\ncolumns: [projekt, modified]\n');
    for (const [title, id, lines] of SEZNAM) f[`Schůzky/${title}.md`] = fm(id, 'schůzka', title, lines);
    f['Schůzky/Smíšený seznam.md'] = fm('024', 'schůzka', 'Smíšený seznam', ['projekt: ["[[Rozpočet 2027]]", "bez odkazu"]']);
    f['.tegg/queries/Porady.yml'] = queryText({ title: 'Porady', types: ['schůzka'], view: 'table', columns: ['projekt'] });
    f['Pages/Přehled porad.md'] = fm('025', 'page', 'Přehled porad', [], '```query\nsaved: Porady\n```\n');
  });
  const before = { ...vault.files };
  for (const [where, route, name] of [['type page', 'type/schůzka', 'Schůzky'], ['query page', 'query/Porady', 'Porady'], ['query block', noteRoute('Pages/Přehled porad.md'), 'Přehled porad']] as const) {
    const page = await fresh(first);
    const core = await startQueries(page, { vault, route });
    await mustBeOn(page, name, where);
    const table = main(page).getByRole('table').first();
    // control: one link without a list, as before
    const plain = await cellOf(table, 'Schůzky/2026-10-07 Porada.md', 'Projekt', where);
    assert.deepEqual([await chipsOf(plain), await warnings(plain)], [[{ text: 'Rozpočet 2027', kind: 'note' }], 0], `${where}: control, a single link`);
    for (const [title, , , want] of SEZNAM) {
      const c = await cellOf(table, `Schůzky/${title}.md`, 'Projekt', where);
      await eventually(() => chipsOf(c), (x) => JSON.stringify(x) === JSON.stringify(want), 2000);
      const text = flat(await c.innerText());
      assert.deepEqual({ chips: await chipsOf(c), warnings: await warnings(c), raw: /\[\[|\]\]/.test(text) }, { chips: want, warnings: 0, raw: false }, `${where}: ${title} ("${text}")`);
    }
    const mixed = await cellOf(table, 'Schůzky/Smíšený seznam.md', 'Projekt', where);
    assert.ok(flat(await mixed.innerText()).includes('bez odkazu') && flat(await mixed.innerText()).includes('[[Rozpočet 2027]]'), `${where}: a list with an item that isn't a link stays raw ("${flat(await mixed.innerText())}")`);
    assert.equal(await warnings(mixed), 1, `${where}: with the warning`);
    assert.equal(await mixed.getByRole('link').count(), 0, `${where}: without a chip`);
    // a click opens that object, not the row's
    await (await must(linkNamed(await cellOf(table, 'Schůzky/Dva projekty.md', 'Projekt', where), 'Velká písmena'), `${where}: the second chip`)).click();
    await mustBeOn(page, 'Velká písmena', `${where}: the chip opens its object`);
    assert.deepEqual(await writeCalls(core), [], `${where}: no write command`);
    assert.deepEqual(await core.files(), before, `${where}: nothing is written`);
  }
});

test('fr_typ_09_ac42_urls_in_table_cells_are_links', async ({ page: first }) => {
  let page = first;
  test.setTimeout(120_000);
  const vault = typesVault((f) => {
    projektWithText(f);
    f[typeFile('projekt')] = swap(f[typeFile('projekt')], 'preview: [stav, období]\n', 'preview: [stav, období]\ncolumns: [source, web, místo, poznámka]\n');
    f[V] = fm('031', 'projekt', 'Výlet s odkazy', ['stav: Běží', `web: https://www.example.com/trasy/hlavn%C3%AD%20trasa?zdroj=rss#mapa`, `místo: ${TYPED.value}`, 'poznámka: |-', '  První řádek.', `  Viz ${DLOUHY}`, `source: ${SRC}`], 'Tělo.\n');
    f[VF] = fm('032', 'projekt', 'Výlet se soubory', ['stav: Běží', 'web: https://example.org', 'místo: javascript:alert(1)', `source: ${F_SLOZKA}`], 'Tělo.\n');
    // Shown without `www.`, so the written order (beta, www.alfa) is not the shown one (alfa, beta).
    f['Projekty/Pořadí A.md'] = fm('033', 'projekt', 'Pořadí A', ['source: https://www.alfa.example/x'], 'Tělo.\n');
    f['Projekty/Pořadí B.md'] = fm('034', 'projekt', 'Pořadí B', ['source: https://beta.example/x'], 'Tělo.\n');
    f['.tegg/queries/Procházení.yml'] = queryText({ title: 'Procházení', types: ['projekt'], view: 'table', columns: ['web'], filters: ['web: { contains: "com/trasy/" }'] });
  });
  const before = { ...vault.files };
  const core = await startQueries(page, { vault, route: 'type/projekt' });
  await mustBeOn(page, 'Projekty', 'the type page');
  const table = main(page).getByRole('table').first();
  const web = 'https://www.example.com/trasy/hlavn%C3%AD%20trasa?zdroj=rss#mapa';
  const cases: [string, string, string, string, string, string][] = [
    [V, 'Source', SRC, 'example.com/ABC-1', SRC, 'example.com/ABC-1'],
    [V, 'Web', web, 'example.com/hlavní trasa', web, 'example.com/hlavní trasa'],
    [V, 'Místo', A_URL, 'example.com/a', A_URL, 'viz example.com/a, strana 2'],
    [V, 'Poznámka', DLOUHY, 'example.com/dlouhy', DLOUHY, 'První řádek. Viz example.com/dlouhy'],
    [VF, 'Web', 'https://example.org', 'example.org', 'https://example.org', 'example.org'],
    [VF, 'Source', F_SLOZKA, '↗ Podklady k výletu', '/Users/test/Podklady k výletu/', '↗ Podklady k výletu'],
  ];
  for (const [path, column, url, shown, title, whole] of cases) {
    const what = `${path.split('/')[1]}, ${column}`;
    const c = await cellOf(table, path, column, what);
    const l = await must(ext(c), `${what}: the link`);
    assert.equal(await ext(c).count(), 1, `${what}: one link`);
    assert.deepEqual([flat(await l.innerText()), nfc(await l.getAttribute('title') ?? ''), flat(await c.innerText())], [shown, title, whole], `${what}: the link's text and tooltip, the cell's text`);
    const n = (await asked(core)).length;
    await l.click();
    await opens(core, n, [url], `${what}: a click`);
    assert.equal(await mainName(page), 'Projekty', `${what}: the click stays on the type page`);
  }
  const js = await cellOf(table, VF, 'Místo', 'javascript:');
  assert.deepEqual([await js.getByRole('link').count(), flat(await js.innerText())], [0, 'javascript:alert(1)'], 'javascript: stays text');
  // sorting by the value as written
  await (await must(table.getByRole('columnheader', { name: 'Source' }), 'the header Source')).click();
  const order = async () => (await table.getByRole('row').allInnerTexts()).map(flat).map((r) => /^Pořadí [AB]/.exec(r)?.[0]).filter(Boolean);
  assert.deepEqual(await eventually(order, (o) => o[0] === 'Pořadí B', 2000), ['Pořadí B', 'Pořadí A'], 'sorted as written: https://beta… before https://www.alfa…');
  assert.deepEqual(await writeCalls(core), [], 'no write command');
  assert.deepEqual(await core.files(), before, 'nothing is written');
  // filtering by the value as written (the shown text has no `trasy`)
  page = await fresh(first);
  await startQueries(page, { vault, route: 'query/Procházení' });
  await mustBeOn(page, 'Procházení', 'the query page');
  const rows = main(page).getByRole('table').first().locator('[data-query-result]');
  await must(rows, 'the query\'s rows', 5000);
  assert.deepEqual(await rows.evaluateAll((es) => [...new Set(es.map((e) => (e.getAttribute('data-query-result') ?? '').normalize('NFC')))]), [nfc(V)], 'contains "com/trasy/" finds the note');
});
