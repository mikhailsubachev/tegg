// Lists and headings in a table cell on the Mac, L5 (WebKit + fake core): docs/acceptance/editor.md FR-EDT-02 AC-41 (the
// read view), AC-43 (the typed list), AC-45 (the `/` menu), AC-46 (links and tags); D-3608. Contract
// docs/contracts/tables.md §4. The rules themselves are L1: packages/editor/test/table_cells_lists.ac.test.ts.
// Written from the ACs and the contract only (D-61). Every lookup is an assertion (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  bodyOf, caretIn, editorBody, editorVault, eventually, fileText, linkSuggestions, must, openEditor, seen, slashMenu, tagSuggestions, writes, type FakeCoreHandle,
} from './editor-helpers';
import { mustBeOn, start } from './helpers';
import { chipNames, gotoNote, mustPanel } from './links-helpers';

const PATH = 'Pages/Tabulka.md';
const ID = '01JB0E0000000000000000T368';
const HEAD = '| Místo | Kapacita | Cena |';
const RULE = '|:---|---:|---|';
const CASA = '| Casa  | 40 | €1,250 |';
const ZIZKOV = '| Žižkov | 120 |  |';
const front = `---\nid: ${ID}\ntype: page\ntitle: Tabulka\ncreated: 2026-10-01T09:00:00+02:00\nmodified: 2026-10-01T09:00:00+02:00\n---\n`;
const note = (lines: string[]) => `${front}Úvod.\n\n${lines.join('\n')}\n\nKonec.\n`;
const vaultWith = (lines: string[]) => { const v = editorVault(); v.files[PATH] = note(lines); return v; };
const open = (page: Page, lines: string[]) => openEditor(page, PATH, { vault: vaultWith(lines) });
const cell = (page: Page, r: number, c: number) => editorBody(page).locator('table').first().locator('tr').nth(r).locator('th, td').nth(c);

/** Waits until the last column's cell of the last row is `want`; every other line and cell is as in `lines`. */
async function savesCell(core: FakeCoreHandle, lines: string[], want: string, what: string) {
  const cells = (l: string) => l.replace(/^\| ?/, '').replace(/ ?\|$/, '').split('|').map((x) => x.trim());
  const table = (t: string | undefined) => (t ?? '').split('\n').filter((l) => l.startsWith('|'));
  const t = await eventually(() => fileText(core, PATH), (x) => cells(table(x).at(-1) ?? '').at(-1) === want, 4000);
  const got = table(t);
  assert.equal(cells(got.at(-1) ?? '').at(-1), want, what);
  assert.deepEqual(cells(got.at(-1)!).slice(0, -1), cells(lines.at(-1)!).slice(0, -1), `${what}: the row's other cells`);
  assert.equal(await bodyOf(t!), `Úvod.\n\n${[...lines.slice(0, -1), got.at(-1)].join('\n')}\n\nKonec.\n`, `${what}: no other line changes`);
}
/** The names of a list's options, without icons and shortcuts. */
const names = (menu: Locator) => menu.getByRole('option').evaluateAll((os) => os.map((o) => {
  const c = o.cloneNode(true) as HTMLElement;
  c.querySelectorAll('[aria-hidden="true"], kbd').forEach((x) => x.remove());
  return (o.getAttribute('aria-label') ?? c.textContent ?? '').replace(/\s+/g, ' ').trim();
}));
const CELL_ROWS = ['Text', 'Heading 1', 'Heading 2', 'Heading 3', 'Bulleted list', 'Numbered list'];

test('fr_edt_02_ac41_lists_and_headings_in_the_read_view', async ({ page }) => {
  await page.addInitScript(() => { const w = window as any; w.__TEGG_TEST__ = { ...(w.__TEGG_TEST__ ?? {}), readView: true }; });
  const src = '<h3>Plán</h3><ul><li>**Hala** [Cíl](./Cíl.md)</li><li>Sál #projekt<ol start="3"><li>Dvůr</li></ol></li></ul>pak';
  const core = await start(page, { vault: vaultWith([HEAD, RULE, CASA, `| ${src} | <ul class="x"><li>Žofín</li></ul> | |`]), last: { path: PATH, id: ID } });
  await mustBeOn(page, 'Tabulka', 'landing on Tabulka', 5000);
  const row = (await must(page.getByRole('article', { name: 'Tabulka', exact: true }).locator('table'), 'the read view\'s table')).locator('tr').nth(2);
  const td = row.locator('td').first();
  const seenCell = await td.evaluate((e) => {
    const own = (li: Element) => { const c = li.cloneNode(true) as Element; c.querySelectorAll('ul, ol').forEach((x) => x.remove()); return (c.textContent ?? '').replace(/\s+/g, ' ').trim(); };
    return {
      headings: [...e.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')].map((h) => `${h.getAttribute('aria-level') ?? h.tagName.slice(1)} ${h.textContent!.trim()}`),
      bullets: [...e.querySelectorAll('ul > li')].map(own), numbers: [...e.querySelectorAll('ul > li > ol[start="3"] > li')].map(own),
      bold: [...e.querySelectorAll('ul strong')].map((b) => b.textContent), lines: (e as HTMLElement).innerText.split('\n').map((l) => l.trim()).filter(Boolean),
      tags: (e.textContent ?? '').includes('<'),
    };
  });
  assert.deepEqual(seenCell.headings, ['4 Plán'], 'a heading 3, one level down as every heading of the read view');
  assert.deepEqual([seenCell.bullets, seenCell.numbers, seenCell.bold], [['Hala Cíl', 'Sál #projekt'], ['Dvůr'], ['Hala']], 'the items, the nested list and the bold word');
  assert.equal(seenCell.tags, false, 'no tag is shown');
  assert.equal(seenCell.lines.at(-1), 'pak', 'the text after the list is a line of its own');
  assert.equal(await td.getByRole('link').filter({ hasText: 'Cíl' }).count(), 1, 'the link is a link');
  assert.equal((await row.locator('td').nth(1).textContent())?.trim(), '<ul class="x"><li>Žofín</li></ul>', 'a tag with another attribute is shown as source');
  assert.equal((await writes(core)).length, 0, 'nothing written');
});

test('fr_edt_02_ac43_a_list_typed_in_an_empty_cell', async ({ page }) => {
  const lines = [HEAD, RULE, CASA, ZIZKOV];
  const core = await open(page, lines);
  await caretIn(page, 2, '120');
  await page.keyboard.press('Tab');
  await page.keyboard.type('- Hala');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Sál');
  await savesCell(core, lines, '<ul><li>Hala</li><li>Sál</li></ul>', '- Hala ⏎ Sál');
  assert.deepEqual((await cell(page, 2, 2).locator('ul > li').allInnerTexts()).map((t) => t.trim()), ['Hala', 'Sál'], 'drawn as a list');
});

test('fr_edt_02_ac45_the_slash_menu_in_a_cell', async ({ page }) => {
  const lines = [HEAD, RULE, CASA, '| Žižkov | 120 | Hala |'];
  const core = await open(page, lines);
  await caretIn(page, 2, 'Hala');
  await page.keyboard.type(' /'); // after a space
  assert.deepEqual(await names(await must(slashMenu(page), 'the menu after a space')), CELL_ROWS, 'only the six rows');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('+'); // at the start of a line
  assert.equal(await seen(slashMenu(page), 500), false, '`+` opens nothing');
  assert.equal(await seen(page.getByRole('menu'), 200), false, '`+` opens no other menu');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('/hea');
  const menu = await must(slashMenu(page), 'the menu at the start of a line');
  assert.deepEqual(await eventually(() => names(menu), (n) => n.length === 3, 1000), ['Heading 1', 'Heading 2', 'Heading 3'], 'filtered');
  await menu.getByRole('option').nth(1).click();
  await page.keyboard.type('Plán');
  await savesCell(core, lines, 'Hala<h2>Plán</h2>', 'Heading 2 turns the caret\'s line');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('/num');
  await must(slashMenu(page), 'the menu under the heading');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Sál');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/'); // in an item
  assert.deepEqual(await names(await must(slashMenu(page), 'the menu in an item')), CELL_ROWS, 'the six rows in an item');
  await page.keyboard.type('bul');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Dvůr');
  await savesCell(core, lines, 'Hala<h2>Plán</h2><ul><li>Sál</li><li>Dvůr</li></ul>', 'another list kind changes the list');
});

test('fr_edt_02_ac46_links_and_tags_in_items_and_headings', async ({ page }) => {
  const lines = [HEAD, RULE, CASA, '| Žižkov | 120 | <h3>Plán</h3><ul><li>Hala</li></ul>pak |'];
  const core = await open(page, lines);
  const pick = async (list: Locator, what: string, text: string) => (await must(list.getByRole('option').filter({ hasText: text }), `${what}: ${text} is suggested`)).first().click();
  await caretIn(page, 2, 'pak');
  await page.keyboard.type(' [[Cíl');
  await pick(linkSuggestions(page), '[[ in a cell\'s text', 'Cíl');
  await savesCell(core, lines, '<h3>Plán</h3><ul><li>Hala</li></ul>pak [Cíl](./Cíl.md)', 'a link in the text');
  await caretIn(page, 2, 'Plán');
  await page.keyboard.type(' @Cíl');
  await pick(linkSuggestions(page), '@ in a heading', 'Cíl');
  await savesCell(core, lines, '<h3>Plán [Cíl](./Cíl.md)</h3><ul><li>Hala</li></ul>pak [Cíl](./Cíl.md)', 'a link in a heading');
  await caretIn(page, 2, 'Hala');
  await page.keyboard.press('Enter');
  await page.keyboard.type('[[C# tips');
  await pick(linkSuggestions(page), '[[ in an item', 'C# tips');
  await page.keyboard.press('Enter');
  await page.keyboard.type('#proj');
  await pick(tagSuggestions(page), '# in an item', 'projekt');
  await savesCell(core, lines, '<h3>Plán [Cíl](./Cíl.md)</h3><ul><li>Hala</li><li>[C# tips](./C%20tips.md)</li><li> #projekt</li></ul>pak [Cíl](./Cíl.md)', 'a link and a tag that start items');
  await gotoNote(page, 'C# tips');
  await page.keyboard.press('Meta+Backslash');
  await mustPanel(page);
  assert.ok((await eventually(() => chipNames(page), (n) => n.includes('Tabulka'), 3000)).includes('Tabulka'), 'the link counts in Backlinks of its target');
});
