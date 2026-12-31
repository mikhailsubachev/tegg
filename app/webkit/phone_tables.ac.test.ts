// Table editing on the phone, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-edit.md FR-EDT-02
// AC-40 (the bar's `Table` button and the sheet `Table`), D-3607. Contract docs/contracts/tables.md §3, §2 (names);
// android-phone.md §8.4 (`Sheet`).
// Red-test readings (reported): the highlighted cells are those with the class `selectedCell`, as on the Mac.
// Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  EDIT_NOW, PE, bodyFocused, caretInfo, controls, editVault, eventually, formatBar, formatButton, keyboard, must, needBody, nfc, noteBody, rx, seen, setCaret, sheet, sidewaysOverflow,
  startPhone, systemBack, tap, tapToEdit, ui, writesSeen, type PhoneHandle,
} from './phone-helpers';
import { absent } from './helpers';
import { axeContrast } from './read-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const HEAD = '| Místo | Kapacita | Cena | Termín |';
const RULE = '|:---|---:|---|---|';
const CASA = '| Casa  | 40 | €1,250 | 2026-11-03 |';
const ZIZKOV = '| Žižkov | 120 |  | 2026-10-28 |';
const CASLAV = '| Čáslav | 9 | €980 | |';
const HALA = '| Hala | 80 | €2,100 | 2027-01-05 |';
const TABLE = [HEAD, RULE, CASA, ZIZKOV, CASLAV, HALA];
const note = (lines: string[]) => `---\nid: 01JBAN3000000000000000E003\ntype: page\ntitle: Tabulka\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\nÚvod.\n\n${lines.join('\n')}\n\nKonec.\n`;

const COLUMN = [
  ['Sort smallest first', 'sortAscending'], ['Sort largest first', 'sortDescending'], ['Insert column left', 'addColumnLeft'], ['Insert column right', 'addColumnRight'],
  ['Move left', 'moveColumnLeft'], ['Move right', 'moveColumnRight'], ['Align left', 'alignLeft'], ['Align center', 'alignCenter'], ['Align right', 'alignRight'],
  ['Duplicate column', 'duplicateColumn'], ['Clear contents', 'clearColumn'], ['Delete column', 'deleteColumn'],
].map(([n, a]) => `${n} | table.${a}`);
const ROW = [
  ['Insert row above', 'addRowAbove'], ['Insert row below', 'addRowBelow'], ['Move up', 'moveRowUp'], ['Move down', 'moveRowDown'], ['Duplicate row', 'duplicateRow'],
  ['Clear contents', 'clearRow'], ['Delete row', 'deleteRow'],
].map(([n, a]) => `${n} | table.${a}`);

async function open(page: Page, o: { lines?: string[]; theme?: 'light' | 'dark' } = {}): Promise<PhoneHandle> {
  const vault = editVault((files) => { files[nfc(PE.tabulka)] = note(o.lines ?? TABLE); });
  const core = await startPhone(page, { vault, route: `note/${PE.tabulka}`, now: EDIT_NOW, ...(o.theme ? { uiState: ui({ theme: o.theme }) } : {}) });
  await needBody(page, PE.tabulka);
  await tapToEdit(page, 'Úvod');
  await must(formatBar(page), 'the formatting bar');
  return core;
}
const tableSheet = (page: Page) => sheet(page, 'Table');
const tab = (page: Page, name: 'Row' | 'Column') => tableSheet(page).getByRole('tablist', { name: rx('Table') }).getByRole('tab', { name: rx(name) });
const action = (page: Page, name: string) => tableSheet(page).getByRole('button', { name: rx(name) });
const selected = (page: Page) => noteBody(page).locator('.selectedCell');
/** Puts the caret after `text` in the table and opens the sheet from the bar. */
async function openSheet(page: Page, text: string) {
  await keyboard(page, true);
  await setCaret(page, text);
  await tap(page, await must(formatButton(page, 'Table'), 'the bar\'s Table'), 'the bar\'s Table');
  await must(tableSheet(page), 'the sheet Table');
}
/** The sheet's actions in order, `<name> | <command>`. */
const actions = async (page: Page) => (await controls(page, tableSheet(page))).filter((c) => c.role === 'button' && /^table\.(?!tab)/.test(c.command ?? '')).map((c) => `${c.name} | ${c.command}`);
async function disabledActions(page: Page): Promise<string[]> {
  const out: string[] = [];
  for (const b of await tableSheet(page).locator('button[data-command^="table."]:not([role="tab"])').all()) if (await b.isDisabled()) out.push(((await b.getAttribute('aria-label')) ?? (await b.innerText())).trim());
  return out;
}
const tableLines = (t: string | undefined) => (t ?? '').split('\n').filter((l) => l.startsWith('|'));
const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
async function savedTable(core: PhoneHandle, ok: (l: string[]) => boolean, what: string): Promise<string[]> {
  const l = await eventually(async () => tableLines((await core.files())[nfc(PE.tabulka)]), ok, 5000);
  assert.ok(ok(l), `${what}; the file's table is\n${l.join('\n')}`);
  return l;
}
async function sheetClosed(page: Page, how: string) {
  assert.ok(await absent(tableSheet(page), 1500), `${how} closes the sheet`);
  assert.ok(await eventually(() => bodyFocused(page), (x) => x, 1000), `${how}: the focus is back in the body`);
}

test('fr_edt_02_ac40_tables_from_the_bar', async ({ page }) => {
  const core = await open(page);
  const names = () => formatBar(page).getByRole('button').evaluateAll((bs) => bs.map((b) => (b.getAttribute('aria-label') ?? (b as HTMLElement).innerText).trim()));
  assert.equal((await names())[0], 'Heading', 'outside a table the bar starts with Heading');
  assert.equal(await formatButton(page, 'Table').count(), 0, 'no Table button outside a table');
  await setCaret(page, 'Casa');
  const b = await must(formatButton(page, 'Table'), 'the bar\'s Table with the caret in a table');
  assert.deepEqual((await names()).slice(0, 2), ['Table', 'Heading'], 'Table is first, before Heading');
  assert.equal(await b.getAttribute('data-command'), 'edit.table', 'its command');
  for (const n of ['Column actions', 'Row actions', 'Add row', 'Add column']) assert.equal(await page.getByRole('button', { name: rx(n) }).count(), 0, `no ${n} on the phone (AC-37)`);
  await openSheet(page, '40');
  await keyboard(page, false);
  await must(tableSheet(page), 'the sheet stays when the keyboard goes');
  assert.equal(await tab(page, 'Column').getAttribute('aria-selected'), 'true', 'Column is shown first');
  assert.deepEqual(await tableSheet(page).getByRole('tab').evaluateAll((ts) => ts.map((t) => `${(t.getAttribute('aria-label') ?? (t as HTMLElement).innerText).trim()} | ${t.getAttribute('data-command')}`)), ['Row | table.tab:row', 'Column | table.tab:column'], 'the tabs');
  assert.deepEqual(await actions(page), COLUMN, 'the column\'s actions in order');
  assert.deepEqual(await disabledActions(page), [], 'Kapacita: every action is available');
  const pressed = await Promise.all(['Align left', 'Align center', 'Align right'].map((n) => action(page, n).getAttribute('aria-pressed')));
  assert.deepEqual(pressed, ['false', 'false', 'true'], 'Kapacita is right-aligned');
  const tops = await Promise.all(['Align left', 'Align center', 'Align right'].map(async (n) => Math.round((await action(page, n).boundingBox())!.y)));
  assert.equal(new Set(tops).size, 1, `Align is one row: ${tops.join(', ')}`);
  assert.equal(await selected(page).count(), 5, 'the caret\'s column is highlighted');
  await tab(page, 'Row').tap();
  assert.equal(await eventually(() => tab(page, 'Row').getAttribute('aria-selected'), (x) => x === 'true', 1000), 'true', 'Row is selected');
  assert.deepEqual(await actions(page), ROW, 'the row\'s actions in order');
  assert.deepEqual(await disabledActions(page), ['Move up'], 'row 1: the same disabled one as on the Mac (AC-30)');
  assert.equal(await eventually(() => selected(page).count(), (n) => n === 4, 1000), 4, 'the caret\'s row is highlighted');
  assert.deepEqual(await writesSeen(core), [], 'opening the sheet writes nothing');
});

test('fr_edt_02_ac40_tables_from_the_bar_actions', async ({ page }) => {
  const core = await open(page);
  await openSheet(page, '40');
  await tap(page, action(page, 'Sort smallest first'), 'Sort smallest first');
  await sheetClosed(page, 'an action');
  let l = await savedTable(core, (x) => x[2] !== CASA, 'Sort smallest first');
  assert.deepEqual(l, [HEAD, RULE, CASLAV, CASA, HALA, ZIZKOV], 'sorted by Kapacita, every line byte-identical');
  assert.equal((await caretInfo(page)).block, '40', 'the caret stays in its cell');
  assert.equal((await caretInfo(page)).collapsed, true, 'a caret, not a selection');
  await openSheet(page, '40');
  await tab(page, 'Row').tap();
  await tap(page, action(page, 'Insert row below'), 'Insert row below');
  await sheetClosed(page, 'Insert row below');
  await page.keyboard.type('Nový');
  l = await savedTable(core, (x) => x.some((y) => y.includes('Nový')), 'Insert row below, then Nový');
  assert.deepEqual([...l.slice(0, 4), ...l.slice(5)], [HEAD, RULE, CASLAV, CASA, HALA, ZIZKOV], 'the other lines are byte-identical');
  assert.deepEqual(cells(l[4]), ['', 'Nový', '', ''], 'the caret is in the same column of the new row');
  // the tab used last; the header's disabled actions
  await openSheet(page, 'Kapacita');
  assert.equal(await tab(page, 'Row').getAttribute('aria-selected'), 'true', 'the tab used last is shown');
  assert.deepEqual(await disabledActions(page), ['Insert row above', 'Move up', 'Move down', 'Duplicate row', 'Delete row'], 'the header row (AC-30)');
});

test('fr_edt_02_ac40_tables_from_the_bar_closing_changes_nothing', async ({ page }) => {
  const core = await open(page);
  for (const how of ['Close', 'the scrim', 'Esc', 'Back'] as const) {
    await openSheet(page, '120');
    if (how === 'Close') await tap(page, tableSheet(page).getByRole('button', { name: rx('Close') }), 'Close');
    else if (how === 'the scrim') {
      const s = await page.locator('.phone-scrim').boundingBox(); // it starts below the status bar (D-2467)
      await page.touchscreen.tap(206, s!.y + 10);
    }
    else if (how === 'Esc') await page.keyboard.press('Escape');
    else await systemBack(page);
    await sheetClosed(page, how);
    await needBody(page, `${how}: still on the note`);
  }
  // a later edit saves only itself
  assert.deepEqual(await writesSeen(core), [], 'opening and closing write nothing');
  await keyboard(page, true);
  await setCaret(page, 'Konec.');
  await page.keyboard.type(' Dál');
  const t = await eventually(async () => (await core.files())[nfc(PE.tabulka)], (x) => !!x?.includes('Konec. Dál'), 5000);
  assert.equal(t, note(TABLE).replace('Konec.', 'Konec. Dál').replace(/^modified: .*$/m, `modified: ${EDIT_NOW}`), 'the table is as it was');
});

for (const theme of ['light', 'dark'] as const) {
  test(`fr_edt_02_ac40_tables_from_the_bar_targets_and_contrast_${theme}`, async ({ page }) => {
    await open(page, { theme });
    await openSheet(page, 'Kapacita');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme, `the ${theme} theme`);
    for (const t of ['Column', 'Row'] as const) {
      await tab(page, t).tap();
      assert.equal(await eventually(() => tab(page, t).getAttribute('aria-selected'), (x) => x === 'true', 1000), 'true', `${t} is selected`);
      const all = await controls(page, tableSheet(page));
      assert.ok(all.length >= 10, `${t}: the sheet's controls are found (${all.length})`);
      assert.deepEqual(all.filter((c) => c.hitW < 47.5 || c.hitH < 47.5).map((c) => `${c.name} ${c.hitW} × ${c.hitH}`), [], `${t}: targets of at least 48 × 48 px`);
      assert.deepEqual(await axeContrast(page), [], `${t}: enough contrast`);
    }
  });
}

test('fr_edt_02_ac40_tables_from_the_bar_a_wide_table_scrolls_in_itself', async ({ page }) => {
  const wide = (x: string) => `| ${Array.from({ length: 9 }, (_, i) => `${x}${i + 1}nejdelší`).join(' | ')} |`;
  await open(page, { lines: [wide('Sloupec'), `|${' --- |'.repeat(9)}`, wide('Buňka')] });
  await setCaret(page, 'Buňka1');
  await must(formatButton(page, 'Table'), 'the bar\'s Table in the wide table');
  const o = await sidewaysOverflow(page);
  assert.ok(o.scrollWidth <= o.innerWidth, `the page doesn't scroll sideways (${o.scrollWidth} in ${o.innerWidth})`);
  assert.deepEqual(o.offenders, [], 'nothing sticks out of the page');
  const scrolled = await noteBody(page).locator('table').first().evaluate((t) => {
    for (let e: Element | null = t; e && e.tagName !== 'MAIN'; e = e.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1) { e.scrollLeft = 200; return { by: e.scrollLeft, body: e.getAttribute('role') === 'textbox' }; }
    }
    return null;
  });
  assert.deepEqual(scrolled, { by: 200, body: false }, 'the table scrolls sideways in its own box');
  assert.equal(await seen(formatButton(page, 'Table'), 500), true, 'the bar is still there');
});
