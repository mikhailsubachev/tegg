// Table editing on the Mac, L5 (WebKit + fake core): docs/acceptance/editor.md FR-EDT-02 AC-30 (menus of the header and
// the edge rows), AC-32 (align), AC-34 (several cells), AC-35 (keys), AC-36 (`<br>`), AC-37 (handles, menus, dragging,
// + bars), AC-38 (block menu, palette); D-3607. Contract docs/contracts/tables.md §1, §2.
// Red-test readings (reported): the selected cells are those with the class `selectedCell` (prosemirror-tables' own; the
// contract names no hook); an item's name is its text without `aria-hidden` parts and `kbd`; a drag is dropped inside
// the outer edge of a row or column, where "nearest edge" and "row under the pointer" mean the same place.
// Written from the ACs and the contract only (D-61). Every lookup is an assertion (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  block, blockMenu, bodyOf, caretIn, editorBody, editorVault, eventually, fileText, must, mustBeSaved, openEditor, seen, toolbar, writes, type FakeCoreHandle,
} from './editor-helpers';
import { absent, mustBeOn, paletteDialog, runCommand, start } from './helpers';
import { axeContrast, ui } from './read-helpers';

const PATH = 'Pages/Tabulka.md';
const ID = '01JB0E0000000000000000T361';
const HEAD = '| Místo | Kapacita | Cena | Termín |';
const RULE = '|:---|---:|---|---|';
const CASA = '| Casa  | 40 | €1,250 | 2026-11-03 |';
const ZIZKOV = '| Žižkov | 120 |  | 2026-10-28 |';
const CASLAV = '| Čáslav | 9 | €980 | |';
const HALA = '| Hala | 80 | €2,100 | 2027-01-05 |';
const TABLE = [HEAD, RULE, CASA, ZIZKOV, CASLAV, HALA];
/** AC-22's table, which can't be edited losslessly. */
const AC22 = ['| # | Projekt | Skóre |', '| --- | --- | --- |', '| 1 | [[Projekty/Alfa|Alfa]] · [ALF-7](https://example.com/ALF-7) | 74 |', '| 2 | Beta | 58 | navíc |', '| 3 | Gama |'];
const front = (title: string) => `---\nid: ${ID}\ntype: page\ntitle: ${title}\ncreated: 2026-10-01T09:00:00+02:00\nmodified: 2026-10-01T09:00:00+02:00\n---\n`;
const note = (lines: string[]) => `${front('Tabulka')}Úvod.\n\n${lines.join('\n')}\n\nKonec.\n`;
const TEXT = note(TABLE);

const COLUMN_ITEMS = ['Sort smallest first', 'Sort largest first', 'Insert column left', 'Insert column right', 'Move left', 'Move right', 'Align left', 'Align center', 'Align right', 'Duplicate column', 'Clear contents', 'Delete column'];
const ROW_ITEMS = ['Insert row above', 'Insert row below', 'Move up', 'Move down', 'Duplicate row', 'Clear contents', 'Delete row'];
const PALETTE = ['Insert row above', 'Insert row below', 'Move row up', 'Move row down', 'Duplicate row', 'Clear row', 'Delete row', 'Sort smallest first', 'Sort largest first',
  'Insert column left', 'Insert column right', 'Move column left', 'Move column right', 'Align left', 'Align center', 'Align right', 'Duplicate column', 'Clear column', 'Delete column',
  'Add row at the end', 'Add column at the end'].map((t) => `Table: ${t}`);

type Kind = 'Column actions' | 'Row actions';
type Bar = 'Add row' | 'Add column';

// ------------------------------------------------------------------------------------------------ helpers

function open(page: Page, text = TEXT, o: Parameters<typeof openEditor>[2] = {}): Promise<FakeCoreHandle> {
  const vault = editorVault();
  vault.files[PATH] = text;
  return openEditor(page, PATH, { vault, ...o });
}
const table = (page: Page) => editorBody(page).locator('table').first();
/** The cell in row `r` (0 = the header) and column `c`. */
const cell = (page: Page, r: number, c: number) => table(page).locator('tr').nth(r).locator('th, td').nth(c);
const handleOf = (page: Page, name: Kind | Bar) => page.getByRole('button', { name, exact: true });
const menuOf = (page: Page, name: Kind) => page.getByRole('menu', { name, exact: true });
const anyItem = (scope: Locator | Page, name: string) => scope.getByRole('menuitem', { name, exact: true }).or(scope.getByRole('menuitemradio', { name, exact: true }));
const selectedCells = (page: Page) => table(page).locator('.selectedCell');
const bodyFocused = (page: Page) => editorBody(page).first().evaluate((e) => e === document.activeElement || e.contains(document.activeElement));

async function box(loc: Locator, what: string) {
  const b = await (await must(loc, what)).boundingBox();
  assert.ok(b, `${what} has a box`);
  return b!;
}
async function hoverCell(page: Page, r: number, c: number) {
  const b = await box(cell(page, r, c), `cell ${r},${c}`);
  await page.mouse.move(b.x + b.width / 2 - 2, b.y + b.height / 2);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
}
/** Hovers the cell, clicks the handle of its column or row and returns the menu. */
async function openMenu(page: Page, name: Kind, r: number, c: number): Promise<Locator> {
  await hoverCell(page, r, c);
  await (await must(handleOf(page, name), `the handle ${name} over cell ${r},${c}`)).click();
  return must(menuOf(page, name), `the menu ${name}`);
}
/** The items of `menu` in order: name, disabled, checked. */
const itemsOf = (menu: Locator) => menu.evaluate((m) => [...m.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')].map((e) => {
  const c = e.cloneNode(true) as HTMLElement;
  c.querySelectorAll('[aria-hidden="true"], kbd').forEach((x) => x.remove());
  return {
    name: (e.getAttribute('aria-label') ?? c.textContent ?? '').replace(/\s+/g, ' ').trim(),
    role: e.getAttribute('role'), disabled: e.getAttribute('aria-disabled') === 'true', checked: e.getAttribute('aria-checked'),
  };
}));
const disabledIn = async (menu: Locator) => (await itemsOf(menu)).filter((i) => i.disabled).map((i) => i.name);
/** The name of the menu item the keyboard is on (focus, or `aria-activedescendant`). */
const activeItem = (page: Page) => page.evaluate(() => {
  const a = document.activeElement;
  const id = a?.getAttribute('aria-activedescendant');
  const e = id ? document.getElementById(id) : a;
  if (!e || !/^menuitem/.test(e.getAttribute('role') ?? '')) return '';
  const c = e.cloneNode(true) as HTMLElement;
  c.querySelectorAll('[aria-hidden="true"], kbd').forEach((x) => x.remove());
  return (e.getAttribute('aria-label') ?? c.textContent ?? '').replace(/\s+/g, ' ').trim();
});

/** The note's table lines in the file. */
const tableLines = (text: string | undefined) => (text ?? '').split('\n').filter((l) => l.startsWith('|'));
/** A table line's cells, trimmed (no cell of these tests holds an escaped `|`). */
const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const aligns = (rule: string) => cells(rule).map((c) => (/^:-+:$/.test(c) ? 'center' : /^-+:$/.test(c) ? 'right' : /^:-+$/.test(c) ? 'left' : /^-+$/.test(c) ? null : `? ${c}`));
/** Waits until the saved table satisfies `ok`, then returns its lines; the rest of the note must be as it was. */
async function savedTable(core: FakeCoreHandle, ok: (l: string[]) => boolean, what: string, ms = 5000): Promise<string[]> {
  const t = await eventually(() => fileText(core, PATH), (x) => ok(tableLines(x)), ms);
  const l = tableLines(t);
  assert.ok(ok(l), `${what}; the file's table is\n${l.join('\n')}`);
  assert.equal(await bodyOf(t!), `Úvod.\n\n${l.join('\n')}\n\nKonec.\n`, `${what}: the other blocks keep their bytes`);
  return l;
}
const isTable = (want: string[]) => (l: string[]) => JSON.stringify(l) === JSON.stringify(want);
const saves = (core: FakeCoreHandle, want: string[], what: string) => savedTable(core, isTable(want), what);
/** ⌘S writes what is pending at once (FR-EDT-08 AC-9): nothing was. */
async function nothingWritten(page: Page, core: FakeCoreHandle, what: string, text = TEXT) {
  await caretIn(page, 1);
  await page.keyboard.press('Meta+s');
  await mustBeSaved(page);
  assert.equal((await writes(core)).length, 0, `${what}: no note_write`);
  assert.equal(await fileText(core, PATH), text, `${what}: the file is unchanged`);
}
/** Drags the handle of cell `from`'s row or column to `to`; checks the drop line while dragging. */
async function dragHandle(page: Page, name: Kind, from: [number, number], to: { x: number; y: number }, line = true) {
  await hoverCell(page, ...from);
  const h = await box(handleOf(page, name), `the handle ${name}`);
  const s = { x: h.x + h.width / 2, y: h.y + h.height / 2 };
  await page.mouse.move(s.x, s.y);
  await page.mouse.down();
  await page.mouse.move(s.x + Math.sign(to.x - s.x) * 6, s.y + Math.sign(to.y - s.y) * 6, { steps: 2 });
  await page.mouse.move(to.x, to.y, { steps: 10 });
  if (line) await must(page.locator('.table-drop-line'), 'the drop line while dragging', 1000);
  await page.mouse.up();
  assert.ok(await absent(page.locator('.table-drop-line'), 1000), 'no drop line after the drop');
  assert.equal(await menuOf(page, name).count(), 0, 'a drag opens no menu');
}
/** Drags the mouse from one cell to another, which selects the cells between them. */
async function selectCells(page: Page, from: [number, number], to: [number, number], count: number) {
  const a = await box(cell(page, ...from), 'the first cell');
  const b = await box(cell(page, ...to), 'the last cell');
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  assert.equal(await eventually(() => selectedCells(page).count(), (n) => n === count), count, `dragging selects ${count} cells`);
}

// ------------------------------------------------------------------------------------------------ AC-30

test('fr_edt_02_ac30_menus_disable_what_the_header_and_the_edges_cannot_do', async ({ page }) => {
  const core = await open(page);
  let m = await openMenu(page, 'Row actions', 0, 1);
  assert.deepEqual(await disabledIn(m), ['Insert row above', 'Move up', 'Move down', 'Duplicate row', 'Delete row'], 'the header row');
  await anyItem(m, 'Delete row').click({ force: true });
  await page.keyboard.press('Escape');
  m = await openMenu(page, 'Row actions', 1, 1);
  assert.deepEqual(await disabledIn(m), ['Move up'], 'row 1');
  await page.keyboard.press('Escape');
  m = await openMenu(page, 'Row actions', 4, 1);
  assert.deepEqual(await disabledIn(m), ['Move down'], 'the last row');
  await page.keyboard.press('Escape');
  // the columns' edges (AC-31) in the same menus
  m = await openMenu(page, 'Column actions', 2, 0);
  assert.deepEqual(await disabledIn(m), ['Move left'], 'the first column');
  await page.keyboard.press('Escape');
  m = await openMenu(page, 'Column actions', 2, 3);
  assert.deepEqual(await disabledIn(m), ['Move right'], 'the last column');
  await page.keyboard.press('Escape');
  await nothingWritten(page, core, 'a disabled item');
  // what the header can do
  m = await openMenu(page, 'Row actions', 0, 1);
  await anyItem(m, 'Insert row below').click();
  const l = await savedTable(core, (x) => x.length === 7, 'Insert row below the header');
  assert.deepEqual([...l.slice(0, 2), ...l.slice(3)], TABLE, 'every other line is byte-identical');
  assert.deepEqual(cells(l[2]), ['', '', '', ''], 'the new row is empty');
});

// ------------------------------------------------------------------------------------------------ AC-32

test('fr_edt_02_ac32_align_shows_checks_and_removes', async ({ page }) => {
  const core = await open(page);
  const alignOf = (r: number, c: number) => cell(page, r, c).evaluate((e) => {
    const inner = e.querySelector('p') ?? e;
    return getComputedStyle(inner).textAlign;
  });
  const checked = async (m: Locator) => (await itemsOf(m)).filter((i) => i.role === 'menuitemradio').map((i) => `${i.name}: ${i.checked}`);
  let m = await openMenu(page, 'Column actions', 1, 1);
  assert.deepEqual(await checked(m), ['Align left: false', 'Align center: false', 'Align right: true'], 'Kapacita is right-aligned');
  await anyItem(m, 'Align center').click();
  let l = await savedTable(core, (x) => aligns(x[1] ?? '')[1] === 'center', 'Align center');
  assert.deepEqual(aligns(l[1]), ['left', 'center', null, null], 'only this column\'s alignment');
  assert.deepEqual([l[0], ...l.slice(2)], [HEAD, CASA, ZIZKOV, CASLAV, HALA], 'every line but the delimiter row is byte-identical');
  for (const r of [0, 1, 4]) assert.equal(await alignOf(r, 1), 'center', `row ${r} is centred on screen`);
  m = await openMenu(page, 'Column actions', 1, 1);
  assert.deepEqual(await checked(m), ['Align left: false', 'Align center: true', 'Align right: false'], 'the one in force is checked');
  await anyItem(m, 'Align center').click();
  l = await savedTable(core, (x) => aligns(x[1] ?? '')[1] === null, 'Align center again');
  assert.deepEqual(aligns(l[1]), ['left', null, null, null], 'the alignment is removed');
  assert.deepEqual([l[0], ...l.slice(2)], [HEAD, CASA, ZIZKOV, CASLAV, HALA], 'removing: every line but the delimiter row is byte-identical');
  assert.equal(await alignOf(1, 1), await alignOf(1, 2), 'on screen as a column without alignment');
});

// ------------------------------------------------------------------------------------------------ AC-34

test('fr_edt_02_ac34_dragged_cells_are_formatted_and_emptied', async ({ page }) => {
  const core = await open(page);
  await selectCells(page, [1, 0], [2, 1], 4);
  const bar = await must(toolbar(page), 'the toolbar Formatting on selected cells');
  await (await must(bar.getByRole('button', { name: 'Bold', exact: true }), 'Bold')).click();
  let l = await savedTable(core, (x) => /\*\*Casa\*\*/.test(x[2] ?? ''), 'Bold on four cells');
  assert.deepEqual(l.map(cells).slice(2), [['**Casa**', '**40**', '€1,250', '2026-11-03'], ['**Žižkov**', '**120**', '', '2026-10-28'], cells(CASLAV), cells(HALA)], 'all four cells are bold, no other');
  assert.deepEqual([l[0], l[1], l[4], l[5]], [HEAD, RULE, CASLAV, HALA], 'the other lines are byte-identical');
  await selectCells(page, [3, 0], [4, 1], 4);
  await (await must((await must(toolbar(page), 'the toolbar')).getByRole('button', { name: 'Highlight', exact: true }), 'Highlight')).click();
  l = await savedTable(core, (x) => /==Čáslav==/.test(x[4] ?? ''), 'Highlight on four cells');
  assert.deepEqual(l.slice(4).map(cells), [['==Čáslav==', '==9==', '€980', ''], ['==Hala==', '==80==', '€2,100', '2027-01-05']], 'all four cells are highlighted, no other');
  await selectCells(page, [3, 0], [4, 1], 4);
  await page.keyboard.press('Backspace');
  l = await savedTable(core, (x) => cells(x[4] ?? '')[0] === '', '⌫ on four cells');
  assert.deepEqual(l.slice(4).map(cells), [['', '', '€980', ''], ['', '', '€2,100', '2027-01-05']], '⌫ empties the selected cells');
});

test('fr_edt_02_ac34_shift_arrow_past_the_edge_selects_cells_for_the_shortcut', async ({ page }) => {
  const core = await open(page);
  await caretIn(page, 2, 'Casa');
  await page.keyboard.press('Shift+ArrowRight');
  // the first press may select only the caret's own cell
  if (await eventually(() => selectedCells(page).count(), (n) => n === 2, 500) < 2) await page.keyboard.press('Shift+ArrowRight');
  assert.equal(await eventually(() => selectedCells(page).count(), (n) => n === 2, 1000), 2, '⇧→ at the cell\'s end selects two cells');
  await must(toolbar(page), 'the toolbar Formatting on selected cells');
  await page.keyboard.press('Meta+b');
  const l = await savedTable(core, (x) => /\*\*Casa\*\*/.test(x[2] ?? ''), '⌘B on two cells');
  assert.deepEqual(cells(l[2]), ['**Casa**', '**40**', '€1,250', '2026-11-03'], 'both cells are bold');
  assert.deepEqual([l[0], l[1], ...l.slice(3)], [HEAD, RULE, ZIZKOV, CASLAV, HALA], 'the other lines are byte-identical');
});

// ------------------------------------------------------------------------------------------------ AC-35

test('fr_edt_02_ac35_shift_enter_enter_and_tab', async ({ page }) => {
  const core = await open(page);
  await caretIn(page, 2, 'Hala');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('patro');
  await saves(core, [HEAD, RULE, CASA, ZIZKOV, CASLAV, '| Hala<br>patro | 80 | €2,100 | 2027-01-05 |'], '⇧⏎ starts a new line in the cell');
  await caretIn(page, 2, 'Casa');
  await page.keyboard.press('Enter');
  await page.keyboard.type('X');
  let l = await savedTable(core, (x) => x.some((y) => y.includes('X')), '⏎ then X');
  assert.deepEqual(cells(l[3]), ['ŽižkovX', '120', '', '2026-10-28'], '⏎ goes to the end of the cell below');
  await caretIn(page, 2, '2027-01-05');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Nový');
  l = await savedTable(core, (x) => x.some((y) => y.includes('Nový')), 'Tab in the last cell then Nový');
  assert.equal(l.length, 7, 'Tab in the last cell adds a row');
  assert.deepEqual(cells(l[6]), ['Nový', '', '', ''], 'and goes to its first cell');
});

// ------------------------------------------------------------------------------------------------ AC-36

const BR = [HEAD, RULE, '| první<br>druhý | 1 | | |', '| první<br/>druhý | 2 | | |', '| první<BR />druhý | 3 | | |'];
const brLines = (c: Locator) => c.evaluate((e) => (e as HTMLElement).innerText.split('\n').map((s) => s.trim()).filter(Boolean));

test('fr_edt_02_ac36_br_in_a_cell_is_a_line_break_in_the_editor', async ({ page }) => {
  const core = await open(page, note(BR));
  await must(table(page), 'the table');
  for (const r of [1, 2, 3]) assert.deepEqual(await brLines(cell(page, r, 0)), ['první', 'druhý'], `row ${r}: two lines, no <br> text`);
  await nothingWritten(page, core, 'showing <br>', note(BR));
});

test('fr_edt_02_ac36_br_in_a_cell_is_a_line_break_in_the_read_view', async ({ page }) => {
  await page.addInitScript(() => { const w = window as any; w.__TEGG_TEST__ = { ...(w.__TEGG_TEST__ ?? {}), readView: true }; });
  const vault = editorVault();
  vault.files[PATH] = note(BR);
  const core = await start(page, { vault, last: { path: PATH, id: ID } });
  await mustBeOn(page, 'Tabulka', 'landing on Tabulka', 5000);
  const t = await must(page.getByRole('article', { name: 'Tabulka', exact: true }).locator('table'), 'the read view\'s table');
  for (const r of [1, 2, 3]) assert.deepEqual(await brLines(t.locator('tr').nth(r).locator('td').first()), ['první', 'druhý'], `row ${r}: two lines, no <br> text`);
  assert.equal((await writes(core)).length, 0, 'nothing written');
});

// ------------------------------------------------------------------------------------------------ AC-37

test('fr_edt_02_ac37_handles_and_bars_follow_the_pointer', async ({ page }) => {
  const core = await open(page);
  await must(table(page), 'the table');
  for (const [r, c] of [[2, 1], [4, 3]] as const) {
    await hoverCell(page, r, c);
    await must(handleOf(page, 'Column actions'), 'the handle Column actions');
    // the handles move to the hovered cell's column and row
    const at = await eventually(async () => {
      const [col, row, ce, tb] = [await handleOf(page, 'Column actions').first().boundingBox(), await handleOf(page, 'Row actions').first().boundingBox({ timeout: 1000 }).catch(() => null), await cell(page, r, c).boundingBox(), await table(page).boundingBox()];
      if (!col || !row || !ce || !tb) return { column: false, row: false };
      const [cx, cy, rx, ry] = [col.x + col.width / 2, col.y + col.height / 2, row.x + row.width / 2, row.y + row.height / 2];
      return {
        column: cx > ce.x && cx < ce.x + ce.width && Math.abs(cy - tb.y) <= 16,
        row: ry > ce.y && ry < ce.y + ce.height && Math.abs(rx - tb.x) <= 16,
      };
    }, (v) => v.column && v.row, 1500);
    assert.deepEqual(at, { column: true, row: true }, `cell ${r},${c}: Column actions on the column's top edge, Row actions on the row's left edge`);
  }
  const tb = await box(table(page), 'the table');
  const addRow = await box(handleOf(page, 'Add row'), 'Add row');
  const addColumn = await box(handleOf(page, 'Add column'), 'Add column');
  assert.ok(addRow.width >= tb.width * 0.9 && Math.abs(addRow.y - (tb.y + tb.height)) <= 16, `Add row spans the bottom edge: ${JSON.stringify([addRow, tb])}`);
  assert.ok(addColumn.height >= tb.height * 0.9 && Math.abs(addColumn.x - (tb.x + tb.width)) <= 16, `Add column spans the right edge: ${JSON.stringify([addColumn, tb])}`);
  // they stay while the pointer is on them, and go when it leaves
  const h = await box(handleOf(page, 'Column actions'), 'Column actions');
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2, { steps: 4 });
  await must(handleOf(page, 'Column actions'), 'Column actions under the pointer');
  await page.mouse.move(1430, 890);
  for (const n of ['Column actions', 'Row actions', 'Add row', 'Add column'] as const) assert.ok(await absent(handleOf(page, n), 2000), `${n} goes away with the pointer`);
  await nothingWritten(page, core, 'hovering');
});

test('fr_edt_02_ac37_no_handles_on_what_is_read_only', async ({ page }) => {
  const controls = ['Column actions', 'Row actions', 'Add row', 'Add column'] as const;
  // guard: the same table, editable, has them
  await open(page);
  await hoverCell(page, 2, 1);
  for (const n of controls) await must(handleOf(page, n), `${n} on an editable table`);
  // a table that can't be edited losslessly (AC-22)
  const p2 = await page.context().newPage();
  await open(p2, note(AC22));
  await must(editorBody(p2).locator('[data-table-readonly] table, table[data-table-readonly]'), 'the read-only table');
  await hoverCell(p2, 1, 1);
  for (const n of controls) assert.equal(await seen(handleOf(p2, n), 300), false, `${n} on a read-only table`);
  await p2.close();
  // the read view of a note (invalid frontmatter shows the source and a note in .trash/ doesn't open: neither draws a table)
  const p3 = await page.context().newPage();
  const vault = editorVault();
  vault.files[PATH] = TEXT;
  await p3.addInitScript(() => { const w = window as any; w.__TEGG_TEST__ = { ...(w.__TEGG_TEST__ ?? {}), readView: true }; });
  await start(p3, { vault, last: { path: PATH, id: ID } });
  await mustBeOn(p3, 'Tabulka', 'landing on Tabulka', 5000);
  assert.equal(await editorBody(p3).count(), 0, 'the note is shown without the editor');
  const c = await box(p3.getByRole('cell', { name: 'Žižkov', exact: true }), 'the cell Žižkov');
  await p3.mouse.move(c.x + 5, c.y + 5);
  await p3.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  for (const n of controls) assert.equal(await seen(handleOf(p3, n), 300), false, `${n} in the read view`);
  await p3.close();
});

test('fr_edt_02_ac37_menus_items_keys_and_closing', async ({ page }) => {
  const core = await open(page);
  await must(table(page), 'the table');
  let m = await openMenu(page, 'Column actions', 2, 2);
  assert.deepEqual((await itemsOf(m)).map((i) => i.name), COLUMN_ITEMS, 'Column actions in order');
  assert.equal(await selectedCells(page).count(), 5, 'the click selects the whole column');
  for (let r = 0; r < 5; r++) assert.match(await cell(page, r, 2).getAttribute('class') ?? '', /\bselectedCell\b/, `row ${r} of the column is selected`);
  await page.keyboard.press('Escape');
  assert.ok(await absent(m, 1000), 'Esc closes the menu');
  assert.ok(await eventually(() => bodyFocused(page), (x) => x, 1000), 'Esc returns the focus to the text');
  m = await openMenu(page, 'Row actions', 2, 2);
  assert.deepEqual((await itemsOf(m)).map((i) => i.name), ROW_ITEMS, 'Row actions in order');
  assert.equal(await selectedCells(page).count(), 4, 'the click selects the whole row');
  await page.mouse.click(1430, 890);
  assert.ok(await absent(m, 1000), 'a click elsewhere closes the menu');
  assert.ok(await eventually(() => bodyFocused(page), (x) => x, 1000), 'and returns the focus to the text');
  await nothingWritten(page, core, 'opening and closing the menus');
  // ↑/↓ move, ⏎ runs
  m = await openMenu(page, 'Column actions', 2, 2);
  for (let i = 0; i < COLUMN_ITEMS.length && (await activeItem(page)) !== 'Sort largest first'; i++) await page.keyboard.press('ArrowDown');
  assert.equal(await activeItem(page), 'Sort largest first', '↓ reaches Sort largest first');
  await page.keyboard.press('ArrowDown');
  assert.equal(await activeItem(page), 'Insert column left', '↓ goes to the next item');
  await page.keyboard.press('ArrowUp');
  assert.equal(await activeItem(page), 'Sort largest first', '↑ goes back');
  await page.keyboard.press('Enter');
  assert.ok(await absent(m, 1000), '⏎ closes the menu');
  await saves(core, [HEAD, RULE, HALA, CASA, CASLAV, ZIZKOV], 'Sort largest first by Cena');
  assert.ok(await eventually(() => bodyFocused(page), (x) => x, 1000), 'the focus is in the text');
  await page.keyboard.press('Meta+z');
  await saves(core, TABLE, '⌘Z undoes the sort');
});

test('fr_edt_02_ac37_dragging_a_row', async ({ page }) => {
  const core = await open(page);
  let to = await box(cell(page, 2, 0), 'Žižkov');
  await dragHandle(page, 'Row actions', [4, 1], { x: to.x + 4, y: to.y + 3 });
  await saves(core, [HEAD, RULE, CASA, HALA, ZIZKOV, CASLAV], 'Hala dropped above Žižkov');
  to = await box(cell(page, 3, 0), 'Žižkov');
  await dragHandle(page, 'Row actions', [1, 1], { x: to.x + 4, y: to.y + to.height - 3 });
  await saves(core, [HEAD, RULE, HALA, ZIZKOV, CASA, CASLAV], 'Casa dropped below Žižkov');
});

test('fr_edt_02_ac37_dragging_a_row_above_the_header_stops_at_row_1', async ({ page }) => {
  const core = await open(page);
  const head = await box(cell(page, 0, 0), 'the header');
  await dragHandle(page, 'Row actions', [3, 1], { x: head.x + 4, y: head.y + 2 });
  await saves(core, [HEAD, RULE, CASLAV, CASA, ZIZKOV, HALA], 'Čáslav dropped above the header becomes row 1');
});

test('fr_edt_02_ac37_dragging_a_column', async ({ page }) => {
  const core = await open(page);
  const to = await box(cell(page, 0, 1), 'Kapacita');
  await dragHandle(page, 'Column actions', [2, 3], { x: to.x + 4, y: to.y + 4 });
  const l = await savedTable(core, (x) => cells(x[0] ?? '')[1] === 'Termín', 'Termín dropped before Kapacita');
  assert.deepEqual(aligns(l[1]), ['left', null, 'right', null], 'the alignments move with their columns');
  assert.deepEqual([l[0], ...l.slice(2)].map(cells), [HEAD, CASA, ZIZKOV, CASLAV, HALA].map(cells).map(([a, b, c, d]) => [a, d, b, c]), 'every cell moves with its column');
});

test('fr_edt_02_ac37_drops_that_change_nothing', async ({ page }) => {
  const core = await open(page);
  // where it was: down 8 px and back
  await hoverCell(page, 2, 1);
  const h = await box(handleOf(page, 'Row actions'), 'the row\'s handle');
  const s = { x: h.x + h.width / 2, y: h.y + h.height / 2 };
  await page.mouse.move(s.x, s.y);
  await page.mouse.down();
  await page.mouse.move(s.x, s.y + 8, { steps: 4 });
  await page.mouse.move(s.x, s.y, { steps: 4 });
  await page.mouse.up();
  assert.equal(await menuOf(page, 'Row actions').count(), 0, 'a drag back opens no menu');
  await nothingWritten(page, core, 'dropped where it was');
  // up to 4 px is a click
  await hoverCell(page, 2, 1);
  await page.mouse.move(s.x, s.y);
  await page.mouse.down();
  await page.mouse.move(s.x, s.y + 3);
  await page.mouse.up();
  await must(menuOf(page, 'Row actions'), 'the menu after a move of 3 px');
  await page.keyboard.press('Escape');
  // the header doesn't move
  const last = await box(cell(page, 4, 0), 'Hala');
  await dragHandle(page, 'Row actions', [0, 1], { x: last.x + 4, y: last.y + last.height - 3 }, false);
  await nothingWritten(page, core, 'the header dragged down');
});

test('fr_edt_02_ac37_plus_bars_add_at_the_end', async ({ page }) => {
  const core = await open(page);
  await hoverCell(page, 1, 1);
  await (await must(handleOf(page, 'Add row'), 'Add row')).click();
  let l = await savedTable(core, (x) => x.length === 7, 'Add row');
  assert.deepEqual(l.slice(0, 6), TABLE, 'the other lines are byte-identical');
  assert.deepEqual(cells(l[6]), ['', '', '', ''], 'an empty row at the end');
  await hoverCell(page, 1, 1);
  await (await must(handleOf(page, 'Add column'), 'Add column')).click();
  l = await savedTable(core, (x) => cells(x[0] ?? '').length === 5, 'Add column');
  assert.deepEqual(aligns(l[1]), ['left', 'right', null, null, null], 'a column without alignment at the end');
  assert.deepEqual([l[0], ...l.slice(2, 6)].map(cells), [HEAD, CASA, ZIZKOV, CASLAV, HALA].map((x) => [...cells(x), '']), 'its cells are empty, the others unchanged');
});

for (const theme of ['light', 'dark'] as const) {
  test(`fr_edt_02_ac37_contrast_in_${theme}`, async ({ page }) => {
    await open(page, TEXT, { uiState: ui(theme) });
    await hoverCell(page, 2, 1);
    for (const n of ['Column actions', 'Row actions', 'Add row', 'Add column'] as const) await must(handleOf(page, n), n);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme, `the ${theme} theme`);
    assert.deepEqual(await axeContrast(page), [], 'handles and + bars');
    for (const [kind, r] of [['Column actions', 2], ['Row actions', 0]] as const) {
      await openMenu(page, kind, r, 1);
      assert.deepEqual(await axeContrast(page), [], `the menu ${kind}`);
      await page.keyboard.press('Escape');
      assert.ok(await absent(menuOf(page, kind), 1000), `${kind} is closed`);
    }
  });
}

// ------------------------------------------------------------------------------------------------ AC-38

test('fr_edt_02_ac38_block_menu_row_and_column', async ({ page }) => {
  const core = await open(page);
  await caretIn(page, 2, '40');
  await page.keyboard.press('Meta+/');
  await must(blockMenu(page), 'the block menu');
  const names = (await itemsOf(blockMenu(page))).map((i) => i.name);
  const from = names.indexOf('Add row below');
  assert.deepEqual(names.slice(from, from + 6), ['Add row below', 'Add column right', 'Delete row', 'Delete column', 'Row', 'Column'], 'Row and Column after AC-20\'s four items');
  for (const [entry, items] of [['Row', ROW_ITEMS], ['Column', COLUMN_ITEMS]] as const) {
    await anyItem(blockMenu(page), entry).click();
    await must(anyItem(page, items[0]), `${entry} opens its items (${items[0]})`);
    const shown = await page.getByRole('menu').evaluateAll((ms) => ms.flatMap((m) => [...m.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')].map((e) => {
      const c = e.cloneNode(true) as HTMLElement;
      c.querySelectorAll('[aria-hidden="true"], kbd').forEach((x) => x.remove());
      return (e.getAttribute('aria-label') ?? c.textContent ?? '').replace(/\s+/g, ' ').trim();
    })));
    assert.deepEqual(shown.filter((n) => (items as readonly string[]).includes(n)), items, `${entry}: AC-37's items in order`);
    assert.equal(await page.getByRole('menu').count(), 1, `${entry}: in the same menu`);
    await page.keyboard.press('Escape');
    await must(anyItem(blockMenu(page), entry), `Esc goes back to the block menu (${entry})`);
    assert.equal(await anyItem(page, items[0]).count(), 0, `Esc leaves ${entry}`);
  }
  await anyItem(blockMenu(page), 'Column').click();
  await (await must(anyItem(page, 'Sort smallest first'), 'Sort smallest first')).click();
  await saves(core, [HEAD, RULE, CASLAV, CASA, HALA, ZIZKOV], 'sorted by the caret\'s column, Kapacita');
});

/** For each `Table: …` title the palette lists: disabled or not, and its text. */
async function paletteEntries(page: Page) {
  await page.keyboard.press('Meta+k');
  await must(paletteDialog(page), 'the command palette');
  const out: { title: string; disabled: boolean; text: string }[] = [];
  for (const title of PALETTE) {
    await page.getByRole('combobox', { name: 'Command query' }).fill(title);
    const o = await must(page.getByRole('listbox', { name: 'Commands' }).getByRole('option').filter({ hasText: title }), `the palette's ${title}`);
    out.push({ title, ...(await o.evaluate((e) => ({ disabled: e.getAttribute('aria-disabled') === 'true', text: (e.textContent ?? '').replace(/\s+/g, ' ').trim() }))) });
  }
  await page.keyboard.press('Escape');
  assert.ok(await absent(paletteDialog(page)), 'the palette is closed');
  return out;
}

test('fr_edt_02_ac38_palette_lists_the_actions', async ({ page }) => {
  const core = await open(page);
  await caretIn(page, 1);
  for (const e of await paletteEntries(page)) {
    assert.ok(e.disabled, `${e.title} is disabled outside a table`);
    assert.ok(e.text.includes('Put the cursor in a table first'), `${e.title} gives its reason: ${e.text}`);
  }
  await caretIn(page, 2, '120'); // row 2, column 1: every action is available
  for (const e of await paletteEntries(page)) assert.equal(e.disabled, false, `${e.title} is enabled in a table`);
  await caretIn(page, 2, '120');
  await runCommand(page, 'Table: Sort smallest first');
  await saves(core, [HEAD, RULE, CASLAV, CASA, HALA, ZIZKOV], 'Table: Sort smallest first by Kapacita');
  await caretIn(page, 2, 'Casa');
  await runCommand(page, 'Table: Clear row');
  const l = await savedTable(core, (x) => x.length === 6 && !x.some((y) => y.includes('Casa')), 'Table: Clear row');
  assert.deepEqual([l[0], l[1], l[2], l[4], l[5]], [HEAD, RULE, CASLAV, HALA, ZIZKOV], 'the other lines are byte-identical');
  assert.deepEqual(cells(l[3]), ['', '', '', ''], 'the row is empty');
});
