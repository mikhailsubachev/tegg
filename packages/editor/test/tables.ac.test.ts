// Table editing (D-3607), L1 on real ProseMirror transactions: FR-EDT-02 AC-29 (rows), AC-30 (the header), AC-31
// (columns), AC-32 (align), AC-33 (sort), AC-34 (several cells), AC-35 (keys in a cell), AC-36 (`<br>` in a cell).
// docs/acceptance/editor.md; docs/contracts/tables.md §1. Written from the ACs and the contract only (D-61).
// The L5 parts (menus, drag, toolbar, read view) are not here. New commands are looked up at run time (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { CellSelection } from '@tiptap/pm/tables';
import { TextSelection } from '@tiptap/pm/state';
import { blocksRaw, body, editorModule, open, press, type, type TeggEditor } from './helpers';

type TableAction =
  | 'addRowAbove' | 'addRowBelow' | 'moveRowUp' | 'moveRowDown' | 'duplicateRow' | 'clearRow' | 'deleteRow'
  | 'sortAscending' | 'sortDescending'
  | 'addColumnLeft' | 'addColumnRight' | 'moveColumnLeft' | 'moveColumnRight'
  | 'alignLeft' | 'alignCenter' | 'alignRight' | 'duplicateColumn' | 'clearColumn' | 'deleteColumn'
  | 'appendRow' | 'appendColumn';
type Align = 'left' | 'center' | 'right' | null;
type TableInfo = { pos: number; row: number; rowTo: number; column: number; columnTo: number; rows: number; columns: number; align: Align[] };

// ---------------------------------------------------------------------------------------------------- the note Tabulka

const HEAD = '---\nid: 01JB0ZTABULKA0000000000000\ntype: page\nmodified: 2026-10-01T08:00:00+02:00\n---\n';
/** Source lines: header, delimiter row, then rows 1–4. */
const [H, D, CASA, ZIZKOV, CASLAV, HALA] = [
  '| Místo | Kapacita | Cena | Termín |',
  '|:---|---:|---|---|',
  '| Casa  | 40 | €1,250 | 2026-11-03 |',
  '| Žižkov | 120 |  | 2026-10-28 |',
  '| Čáslav | 9 | €980 | |',
  '| Hala | 80 | €2,100 | 2027-01-05 |',
];
const LINES = [H, D, CASA, ZIZKOV, CASLAV, HALA];
/** The same table as cells, row 0 the header. */
const CELLS = [
  ['Místo', 'Kapacita', 'Cena', 'Termín'],
  ['Casa', '40', '€1,250', '2026-11-03'],
  ['Žižkov', '120', '', '2026-10-28'],
  ['Čáslav', '9', '€980', ''],
  ['Hala', '80', '€2,100', '2027-01-05'],
];
const ALIGN: Align[] = ['left', 'right', null, null];
const EMPTY = ['', '', '', ''];
const note = (lines: string[]) => `${HEAD}Úvod.\n\n${lines.join('\n')}\n\nKonec.\n`;
const openTable = (lines: string[] = LINES) => open(note(lines));

// ------------------------------------------------------------------------------------------------------------ helpers

/** A command of the contract; a missing one, or one that throws, is a failed assertion. */
function command(ed: TeggEditor, name: string, ...args: unknown[]): unknown {
  const f = (ed.commands as unknown as Record<string, unknown>)[name];
  assert.equal(typeof f, 'function', `TeggEditor.commands.${name} exists (tables.md §1)`);
  try {
    return (f as (...a: unknown[]) => unknown).apply(ed.commands, args);
  } catch (e) {
    return assert.fail(`${name}(${args.join(', ')}) threw ${String(e)}`);
  }
}
const act = (ed: TeggEditor, a: TableAction) => command(ed, 'tableAction', a);
const can = (ed: TeggEditor, a: TableAction) => command(ed, 'canTableAction', a);
function run(ed: TeggEditor, a: TableAction) {
  assert.equal(act(ed, a), true, `tableAction(${a}) applies`);
}
/** Not available: false from both commands and an unchanged document. */
async function refused(ed: TeggEditor, a: TableAction, where: string) {
  const before = ed.view.state.doc;
  assert.equal(act(ed, a), false, `${where}: tableAction(${a}) returns false`);
  assert.ok(ed.view.state.doc.eq(before), `${where}: ${a} changes nothing`);
  assert.equal(can(ed, a), false, `${where}: canTableAction(${a})`);
}
function info(ed: TeggEditor): TableInfo | null {
  const f = (ed as unknown as { tableInfo?: () => TableInfo | null }).tableInfo;
  assert.equal(typeof f, 'function', 'TeggEditor.tableInfo exists (tables.md §1)');
  return f!.call(ed);
}

function tablePos(ed: TeggEditor): number {
  let at = -1;
  ed.view.state.doc.forEach((n: any, p: number) => { if (at < 0 && n.type.name === 'table') at = p; });
  assert.ok(at >= 0, 'the note has an editable table');
  return at;
}
/** Position before cell (row, column). */
function cellPos(ed: TeggEditor, row: number, column: number): number {
  const at = tablePos(ed);
  const table = ed.view.state.doc.nodeAt(at);
  assert.ok(row < table.childCount && column < table.child(row).childCount, `cell (${row}, ${column}) exists`);
  let p = at + 1;
  for (let r = 0; r < row; r++) p += table.child(r).nodeSize;
  p += 1;
  for (let c = 0; c < column; c++) p += table.child(row).child(c).nodeSize;
  return p;
}
const cellNode = (ed: TeggEditor, row: number, column: number) => ed.view.state.doc.nodeAt(cellPos(ed, row, column));
/** Puts a collapsed caret into cell (row, column), at its end or at a text offset. */
function put(ed: TeggEditor, row: number, column: number, offset: number | 'end' = 'end') {
  const start = cellPos(ed, row, column) + 2; // into the cell, into its paragraph
  const size = cellNode(ed, row, column).firstChild.content.size;
  const at = start + (offset === 'end' ? size : offset);
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, at)));
}
/** Selects the cells from (r1, c1) to (r2, c2). */
function select(ed: TeggEditor, r1: number, c1: number, r2: number, c2: number) {
  const s = CellSelection.create(ed.view.state.doc, cellPos(ed, r1, c1), cellPos(ed, r2, c2));
  ed.view.dispatch(ed.view.state.tr.setSelection(s as any));
}
/** [row, column] of the cell the selection's head is in. */
function where(ed: TeggEditor): [number, number] | null {
  const $p = ed.view.state.selection.$head;
  for (let d = $p.depth; d > 1; d--) {
    if (/^table(Cell|Header)$/.test($p.node(d).type.name)) return [$p.index(d - 2), $p.index(d - 1)];
  }
  return null;
}
function caretIn(ed: TeggEditor, row: number, column: number, what: string, offset?: number) {
  const s = ed.view.state.selection;
  assert.ok(s instanceof TextSelection && s.empty, `${what}: the selection is a caret`);
  assert.deepEqual(where(ed), [row, column], `${what}: the caret's cell`);
  if (offset !== undefined) assert.equal(s.$head.parentOffset, offset, `${what}: the caret's place in the cell`);
}
function covers(ed: TeggEditor, rows: [number, number], columns: [number, number], what: string) {
  assert.ok(ed.view.state.selection instanceof CellSelection, `${what}: cells stay selected`);
  const i = info(ed)!;
  assert.deepEqual([[i.row, i.rowTo], [i.column, i.columnTo]], [rows, columns], `${what}: the selected rows and columns`);
}

async function cellsOf(raw: string): Promise<{ align: Align[]; rows: string[][] }> {
  const { tableCells } = (await import('@tegg/doc')) as unknown as { tableCells(raw: string): { align: Align[]; rows: string[][] } };
  return tableCells(raw);
}
/** The saved body, or a failed assertion when nothing was written. */
async function saved(ed: TeggEditor, what: string): Promise<string> {
  const out = await ed.save().catch((e: unknown) => assert.fail(`${what}: save() refused: ${String(e)}`));
  assert.ok(out !== null, `${what}: the note is written`);
  return body(out!);
}
/** The table's lines of a saved body, with `Úvod.` and `Konec.` checked to be byte-identical around them. */
function tableLines(b: string, what: string): string[] {
  assert.ok(b.startsWith('Úvod.\n\n') && b.endsWith('\n\nKonec.\n'), `${what}: the other blocks keep their bytes:\n${b}`);
  return b.slice('Úvod.\n\n'.length, -'\n\nKonec.\n'.length).split('\n');
}
/** Each wanted line is its exact source (string) or the cells it must read back as (array). */
async function hasLines(b: string, want: (string | string[])[], what: string) {
  const got = tableLines(b, what);
  assert.equal(got.length, want.length, `${what}: number of lines:\n${got.join('\n')}`);
  const read = await cellsOf(got.join('\n'));
  const shown = got.map((l, i) => (typeof want[i] === 'string' ? l : read.rows[i === 0 ? 0 : i - 1]));
  assert.deepEqual(shown, want, `${what}: the table's lines`);
}
async function hasTable(b: string, align: Align[], rows: string[][], what: string) {
  const t = await cellsOf(tableLines(b, what).join('\n'));
  assert.deepEqual(t, { align, rows }, `${what}: the saved table`);
}
/** One ⌘Z restores the note: nothing left to write. */
async function undone(ed: TeggEditor, what: string) {
  assert.equal(ed.commands.undo(), true, `${what}: undo`);
  assert.equal(await ed.save(), null, `${what}: one undo restores the note exactly`);
}
/** Column `c` of every row, in the order `cols`; -1 is an empty column. */
const pick = (cols: number[], rows = CELLS) => rows.map((r) => cols.map((c) => (c < 0 ? '' : r[c])));
const pickAlign = (cols: number[], align = ALIGN) => cols.map((c) => (c < 0 ? null : align[c]));

/** `Mod-` as prosemirror-keymap resolves it: ⌘ where the platform is a Mac, Ctrl elsewhere (this file runs on both). */
const MAC = /Mac|iP(hone|[oa]d)/.test(navigator.platform);
function pressMod(ed: TeggEditor, key: string) {
  const ev = new KeyboardEvent('keydown', { key, metaKey: MAC, ctrlKey: !MAC, bubbles: true, cancelable: true });
  ed.view.someProp('handleKeyDown', (f: any) => f(ed.view, ev));
}

// ------------------------------------------------------------------------------------------------------- AC-29, rows

test('fr_edt_02_ac29_table_info_gives_the_place_and_the_size', async () => {
  const ed = await openTable();
  put(ed, 2, 1);
  const base = { pos: tablePos(ed), rows: 5, columns: 4, align: ALIGN };
  assert.deepEqual(info(ed), { ...base, row: 2, rowTo: 2, column: 1, columnTo: 1 }, 'a caret');
  select(ed, 3, 2, 1, 1); // dragged up and left
  assert.deepEqual(info(ed), { ...base, row: 1, rowTo: 3, column: 1, columnTo: 2 }, 'cells selected backwards');
  assert.equal(command(ed, 'selectTableRow', base.pos, 3), true, 'selectTableRow');
  covers(ed, [3, 3], [0, 3], 'selectTableRow');
  assert.equal(command(ed, 'selectTableColumn', base.pos, 2), true, 'selectTableColumn');
  covers(ed, [0, 4], [2, 2], 'selectTableColumn');
  assert.equal(await ed.save(), null, 'selecting writes nothing');
});

test('fr_edt_02_ac29_nothing_is_available_outside_a_table', async () => {
  const ed = await openTable();
  ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, 2)));
  assert.equal(info(ed), null, 'tableInfo is null in a paragraph');
  for (const a of ['addRowAbove', 'deleteRow', 'sortAscending', 'addColumnLeft', 'alignCenter', 'appendRow', 'appendColumn'] as const) {
    await refused(ed, a, 'in a paragraph');
  }
  assert.equal(await ed.save(), null, 'nothing written');
});

for (const [action, row, want, caretRow] of [
  ['addRowAbove', 2, [H, D, CASA, EMPTY, ZIZKOV, CASLAV, HALA], 2],
  ['addRowAbove', 1, [H, D, EMPTY, CASA, ZIZKOV, CASLAV, HALA], 1],
  ['addRowBelow', 2, [H, D, CASA, ZIZKOV, EMPTY, CASLAV, HALA], 3],
  ['addRowBelow', 4, [H, D, CASA, ZIZKOV, CASLAV, HALA, EMPTY], 5],
] as const) {
  test(`fr_edt_02_ac29_${action === 'addRowAbove' ? 'insert_row_above' : 'insert_row_below'}_row_${row}`, async () => {
    const what = `${action} in row ${row}`;
    const ed = await openTable();
    put(ed, row, 1);
    run(ed, action);
    caretIn(ed, caretRow, 1, what);
    const b = await saved(ed, what);
    await hasLines(b, want as unknown as (string | string[])[], what);
    const again = await open(HEAD + b);
    assert.equal(ed.view.state.doc.child(1).childCount, again.view.state.doc.child(1).childCount, `${what}: reads back with as many rows`);
    assert.equal(await again.save(), null, `${what}: the written table is stable`);
    await undone(ed, what);
  });
}

for (const [action, row, want, caretRow] of [
  ['moveRowUp', 3, [H, D, CASA, CASLAV, ZIZKOV, HALA], 2],
  ['moveRowUp', 2, [H, D, ZIZKOV, CASA, CASLAV, HALA], 1],
  ['moveRowDown', 1, [H, D, ZIZKOV, CASA, CASLAV, HALA], 2],
  ['moveRowDown', 3, [H, D, CASA, ZIZKOV, HALA, CASLAV], 4],
] as const) {
  test(`fr_edt_02_ac29_${action === 'moveRowUp' ? 'move_up' : 'move_down'}_row_${row}`, async () => {
    const what = `${action} in row ${row}`;
    const ed = await openTable();
    put(ed, row, 0, 2);
    run(ed, action);
    caretIn(ed, caretRow, 0, what, 2);
    await hasLines(await saved(ed, what), [...want], what);
    await undone(ed, what);
  });
}

test('fr_edt_02_ac29_duplicate_row', async () => {
  const ed = await openTable();
  put(ed, 1, 2);
  run(ed, 'duplicateRow');
  caretIn(ed, 2, 2, 'duplicateRow');
  await hasLines(await saved(ed, 'duplicateRow'), [H, D, CELLS[1], CELLS[1], ZIZKOV, CASLAV, HALA], 'duplicateRow');
  await undone(ed, 'duplicateRow');
});

test('fr_edt_02_ac29_clear_row', async () => {
  const ed = await openTable();
  put(ed, 3, 0);
  run(ed, 'clearRow');
  await hasLines(await saved(ed, 'clearRow'), [H, D, CASA, ZIZKOV, EMPTY, HALA], 'clearRow');
  await undone(ed, 'clearRow');
});

for (const [row, want, caretRow] of [
  [1, [H, D, ZIZKOV, CASLAV, HALA], 1],
  [2, [H, D, CASA, CASLAV, HALA], 2],
  [4, [H, D, CASA, ZIZKOV, CASLAV], 3],
] as const) {
  test(`fr_edt_02_ac29_delete_row_${row}`, async () => {
    const what = `deleteRow in row ${row}`;
    const ed = await openTable();
    put(ed, row, 3);
    run(ed, 'deleteRow');
    caretIn(ed, caretRow, 3, what);
    await hasLines(await saved(ed, what), [...want], what);
    await undone(ed, what);
  });
}

test('fr_edt_02_ac29_append_row_from_any_row', async () => {
  const ed = await openTable();
  put(ed, 1, 1);
  run(ed, 'appendRow');
  await hasLines(await saved(ed, 'appendRow'), [...LINES, EMPTY], 'appendRow');
  await undone(ed, 'appendRow');
});

test('fr_edt_02_ac29_several_rows_move_together_and_stay_selected', async () => {
  const ed = await openTable();
  select(ed, 1, 0, 2, 3);
  run(ed, 'moveRowDown');
  covers(ed, [2, 3], [0, 3], 'moveRowDown');
  await hasLines(await saved(ed, 'moveRowDown'), [H, D, CASLAV, CASA, ZIZKOV, HALA], 'moveRowDown');
  await undone(ed, 'moveRowDown');
  // Not whole rows: the rows of the selected cells.
  select(ed, 3, 1, 4, 1);
  run(ed, 'moveRowUp');
  covers(ed, [2, 3], [1, 1], 'moveRowUp');
  await hasLines(await saved(ed, 'moveRowUp'), [H, D, CASA, CASLAV, HALA, ZIZKOV], 'moveRowUp');
  await undone(ed, 'moveRowUp');
});

test('fr_edt_02_ac29_several_rows_are_duplicated_cleared_and_deleted_together', async () => {
  const cases: [TableAction, (string | string[])[]][] = [
    ['duplicateRow', [H, D, CASA, CELLS[2], CELLS[3], CELLS[2], CELLS[3], HALA]],
    ['clearRow', [H, D, CASA, EMPTY, EMPTY, HALA]],
    ['deleteRow', [H, D, CASA, HALA]],
  ];
  for (const [a, want] of cases) {
    const ed = await openTable();
    select(ed, 2, 0, 3, 3);
    run(ed, a);
    if (a === 'clearRow') covers(ed, [2, 3], [0, 3], a);
    else assert.ok(ed.view.state.selection instanceof TextSelection, `${a} on whole rows leaves a caret`);
    await hasLines(await saved(ed, a), want, `${a} on rows 2–3`);
    await undone(ed, a);
  }
});

test('fr_edt_02_ac29_rows_are_inserted_above_the_first_and_below_the_last_selected', async () => {
  for (const [a, want] of [
    ['addRowAbove', [H, D, CASA, EMPTY, ZIZKOV, CASLAV, HALA]],
    ['addRowBelow', [H, D, CASA, ZIZKOV, CASLAV, EMPTY, HALA]],
  ] as [TableAction, (string | string[])[]][]) {
    const ed = await openTable();
    select(ed, 2, 0, 3, 3);
    run(ed, a);
    await hasLines(await saved(ed, a), want, `${a} on rows 2–3 adds one row`);
    await undone(ed, a);
  }
});

test('fr_edt_02_ac29_move_table_row_to_an_index', async () => {
  const ed = await openTable();
  const pos = tablePos(ed);
  for (const [from, to, want] of [
    [4, 1, [H, D, HALA, CASA, ZIZKOV, CASLAV]],
    [1, 3, [H, D, ZIZKOV, CASLAV, CASA, HALA]],
    [2, 4, [H, D, CASA, CASLAV, HALA, ZIZKOV]],
  ] as const) {
    const what = `moveTableRow ${from} → ${to}`;
    assert.equal(command(ed, 'moveTableRow', pos, from, to), true, what);
    await hasLines(await saved(ed, what), [...want], what);
    await undone(ed, what);
  }
  for (const [from, to] of [[0, 2], [2, 0]]) {
    assert.equal(command(ed, 'moveTableRow', pos, from, to), false, `the header neither moves nor is a target: ${from} → ${to}`);
  }
  assert.equal(command(ed, 'moveTableRow', pos, 2, 2), false, 'moveTableRow 2 → 2 returns false');
  assert.equal(await ed.save(), null, 'dropped where it was: nothing to write');
});

// ------------------------------------------------------------------------------------------------- AC-30, the header

test('fr_edt_02_ac30_row_actions_are_not_available_in_the_header', async () => {
  const ed = await openTable();
  put(ed, 0, 1);
  for (const a of ['addRowAbove', 'moveRowUp', 'moveRowDown', 'duplicateRow', 'deleteRow'] as const) await refused(ed, a, 'row 0');
  for (const a of ['addRowBelow', 'clearRow'] as const) assert.equal(can(ed, a), true, `row 0: canTableAction(${a})`);
  // The header among several selected rows is no less the header.
  select(ed, 0, 0, 1, 3);
  for (const a of ['addRowAbove', 'moveRowUp', 'moveRowDown', 'duplicateRow', 'deleteRow'] as const) await refused(ed, a, 'rows 0–1');
  assert.equal(await ed.save(), null, 'nothing written');
});

test('fr_edt_02_ac30_insert_below_and_clear_work_in_the_header', async () => {
  const ed = await openTable();
  put(ed, 0, 2);
  run(ed, 'addRowBelow');
  caretIn(ed, 1, 2, 'addRowBelow in the header');
  await hasLines(await saved(ed, 'addRowBelow'), [H, D, EMPTY, CASA, ZIZKOV, CASLAV, HALA], 'addRowBelow in the header');
  await undone(ed, 'addRowBelow');
  put(ed, 0, 2);
  run(ed, 'clearRow');
  await hasLines(await saved(ed, 'clearRow'), [EMPTY, D, CASA, ZIZKOV, CASLAV, HALA], 'clearRow in the header');
  await undone(ed, 'clearRow');
});

test('fr_edt_02_ac30_moves_end_at_the_first_and_last_row', async () => {
  const ed = await openTable();
  put(ed, 1, 0);
  await refused(ed, 'moveRowUp', 'row 1');
  assert.equal(can(ed, 'moveRowDown'), true, 'row 1 can move down');
  put(ed, 4, 0);
  await refused(ed, 'moveRowDown', 'the last row');
  assert.equal(can(ed, 'moveRowUp'), true, 'the last row can move up');
  select(ed, 1, 0, 2, 0);
  await refused(ed, 'moveRowUp', 'rows 1–2');
  select(ed, 3, 0, 4, 0);
  await refused(ed, 'moveRowDown', 'rows 3–4');
});

test('fr_edt_02_ac30_a_table_may_be_left_with_only_its_header', async () => {
  const ed = await openTable();
  put(ed, 1, 1);
  for (let n = 0; n < 4; n++) run(ed, 'deleteRow');
  caretIn(ed, 0, 1, 'the last row deleted');
  await refused(ed, 'deleteRow', 'only the header left');
  await hasLines(await saved(ed, 'deleteRow'), [H, D], 'only the header left');
  assert.equal(ed.view.state.doc.child(1).type.name, 'table', 'it is still a table');
});

// ------------------------------------------------------------------------------------------------------ AC-31, columns

const COLUMN_CASES: [string, TableAction, number, number[], number | null][] = [
  // name, action, caret column, the columns after it (-1: a new empty one), the caret's column after it
  ['insert_column_left', 'addColumnLeft', 1, [0, -1, 1, 2, 3], 1],
  ['insert_column_left_of_the_first', 'addColumnLeft', 0, [-1, 0, 1, 2, 3], 0],
  ['insert_column_right', 'addColumnRight', 1, [0, 1, -1, 2, 3], 2],
  ['insert_column_right_of_the_last', 'addColumnRight', 3, [0, 1, 2, 3, -1], 4],
  ['move_left', 'moveColumnLeft', 1, [1, 0, 2, 3], 0],
  ['move_right', 'moveColumnRight', 1, [0, 2, 1, 3], 2],
  ['duplicate_column', 'duplicateColumn', 1, [0, 1, 1, 2, 3], null],
  ['delete_column', 'deleteColumn', 1, [0, 2, 3], 1],
  ['delete_the_last_column', 'deleteColumn', 3, [0, 1, 2], 2],
  ['append_column', 'appendColumn', 1, [0, 1, 2, 3, -1], null],
];
for (const [name, action, column, cols, caretColumn] of COLUMN_CASES) {
  test(`fr_edt_02_ac31_${name}`, async () => {
    const ed = await openTable();
    put(ed, 3, column);
    run(ed, action);
    if (caretColumn !== null) caretIn(ed, 3, caretColumn, name);
    const align = ed.view.state.doc.child(1).attrs.align;
    assert.deepEqual(align, pickAlign(cols), `${name}: one alignment per column`);
    await hasTable(await saved(ed, name), pickAlign(cols), pick(cols), name);
    await undone(ed, name);
  });
}

test('fr_edt_02_ac31_clear_column_empties_the_header_too', async () => {
  const ed = await openTable();
  put(ed, 2, 1);
  run(ed, 'clearColumn');
  await hasTable(await saved(ed, 'clearColumn'), ALIGN, CELLS.map((r) => [r[0], '', r[2], r[3]]), 'clearColumn');
  await undone(ed, 'clearColumn');
});

test('fr_edt_02_ac31_columns_work_in_a_table_without_alignment', async () => {
  for (const [action, cols] of [['addColumnLeft', [-1, 0, 1]], ['moveColumnRight', [1, 0]], ['duplicateColumn', [0, 0, 1]], ['deleteColumn', [1]]] as const) {
    const ed = await openTable(['| Č | D |', '|---|---|', '| ž | 1 |']);
    put(ed, 1, 0);
    run(ed, action);
    await hasTable(await saved(ed, action), cols.map(() => null), pick([...cols], [['Č', 'D'], ['ž', '1']]), action);
    await undone(ed, action);
  }
});

test('fr_edt_02_ac31_moves_and_delete_end_at_the_edges', async () => {
  const ed = await openTable();
  put(ed, 2, 0);
  await refused(ed, 'moveColumnLeft', 'the first column');
  put(ed, 2, 3);
  await refused(ed, 'moveColumnRight', 'the last column');
  select(ed, 0, 0, 4, 1);
  await refused(ed, 'moveColumnLeft', 'columns 0–1');
  select(ed, 1, 0, 1, 3);
  await refused(ed, 'deleteColumn', 'every column selected');
  const one = await openTable(['| Sál |', '|---|', '| Hala |']);
  put(one, 1, 0);
  await refused(one, 'deleteColumn', 'the only column');
});

test('fr_edt_02_ac31_several_columns_act_together', async () => {
  const cases: [TableAction, number[]][] = [
    ['moveColumnRight', [0, 3, 1, 2]], ['moveColumnLeft', [1, 2, 0, 3]],
    ['duplicateColumn', [0, 1, 2, 1, 2, 3]], ['deleteColumn', [0, 3]],
    ['addColumnLeft', [0, -1, 1, 2, 3]], ['addColumnRight', [0, 1, 2, -1, 3]], // one column, however many are selected
  ];
  for (const [a, cols] of cases) {
    const ed = await openTable();
    select(ed, 0, 1, 4, 2);
    run(ed, a);
    if (a === 'moveColumnRight') covers(ed, [0, 4], [2, 3], a);
    else if (a === 'moveColumnLeft') covers(ed, [0, 4], [0, 1], a);
    else assert.ok(ed.view.state.selection instanceof TextSelection, `${a} on whole columns leaves a caret`);
    await hasTable(await saved(ed, a), pickAlign(cols), pick(cols), `${a} on columns 1–2`);
    await undone(ed, a);
  }
  const ed = await openTable();
  select(ed, 2, 1, 2, 2); // one row's cells: still their columns
  run(ed, 'clearColumn');
  await hasTable(await saved(ed, 'clearColumn'), ALIGN, CELLS.map((r) => [r[0], '', '', r[3]]), 'clearColumn on columns 1–2');
  await undone(ed, 'clearColumn');
});

test('fr_edt_02_ac31_move_table_column_to_an_index', async () => {
  const ed = await openTable();
  const pos = tablePos(ed);
  for (const [from, to, cols] of [[0, 2, [1, 2, 0, 3]], [3, 0, [3, 0, 1, 2]], [1, 3, [0, 2, 3, 1]]] as const) {
    const what = `moveTableColumn ${from} → ${to}`;
    assert.equal(command(ed, 'moveTableColumn', pos, from, to), true, what);
    await hasTable(await saved(ed, what), pickAlign([...cols]), pick([...cols]), what);
    await undone(ed, what);
  }
  assert.equal(command(ed, 'moveTableColumn', pos, 1, 1), false, 'moveTableColumn 1 → 1 returns false');
  assert.equal(await ed.save(), null, 'dropped where it was: nothing to write');
});

// -------------------------------------------------------------------------------------------------------- AC-32, align

test('fr_edt_02_ac32_align_sets_the_delimiter_row_only', async () => {
  for (const [a, value] of [['alignLeft', 'left'], ['alignCenter', 'center'], ['alignRight', 'right']] as const) {
    const ed = await openTable();
    put(ed, 2, 2);
    run(ed, a);
    const align: Align[] = ['left', 'right', value, null];
    assert.deepEqual(info(ed)!.align, align, `${a}: tableInfo().align`);
    const b = await saved(ed, a);
    await hasTable(b, align, CELLS, a);
    assert.deepEqual(tableLines(b, a).filter((_, i) => i !== 1), LINES.filter((_, i) => i !== 1), `${a}: every other line keeps its bytes`);
    await undone(ed, a);
  }
});

test('fr_edt_02_ac32_the_alignment_in_force_chosen_again_is_removed', async () => {
  for (const [a, column] of [['alignLeft', 0], ['alignRight', 1]] as const) {
    const ed = await openTable();
    put(ed, 1, column);
    run(ed, a);
    const align = ALIGN.map((x, i) => (i === column ? null : x));
    assert.deepEqual(info(ed)!.align, align, `${a} again: tableInfo().align`);
    const b = await saved(ed, a);
    await hasTable(b, align, CELLS, `${a} again`);
    assert.deepEqual(tableLines(b, a).filter((_, i) => i !== 1), LINES.filter((_, i) => i !== 1), `${a} again: every other line keeps its bytes`);
    await undone(ed, a);
  }
});

test('fr_edt_02_ac32_align_in_a_table_without_alignment_and_on_several_columns', async () => {
  const lines = ['| Č | D | E |', '|---|---|---|', '| ž  | 1 |2 |'];
  const ed = await openTable(lines);
  select(ed, 0, 1, 1, 2);
  run(ed, 'alignCenter');
  covers(ed, [0, 1], [1, 2], 'alignCenter');
  const b = await saved(ed, 'alignCenter');
  await hasTable(b, [null, 'center', 'center'], [['Č', 'D', 'E'], ['ž', '1', '2']], 'alignCenter on two columns');
  assert.deepEqual(tableLines(b, 'alignCenter').filter((_, i) => i !== 1), [lines[0], lines[2]], 'every other line keeps its bytes');
  await undone(ed, 'alignCenter');
});

// --------------------------------------------------------------------------------------------------------- AC-33, sort

const ROW_LINES = [H, CASA, ZIZKOV, CASLAV, HALA];
const SORTS: [string, number, number[], number[]][] = [
  // column, its index, the rows smallest first, largest first (empty last both ways)
  ['misto', 0, [1, 3, 4, 2], [2, 4, 3, 1]],
  ['kapacita', 1, [3, 1, 4, 2], [2, 4, 1, 3]],
  ['cena', 2, [3, 1, 4, 2], [4, 1, 3, 2]],
  ['termin', 3, [2, 1, 4, 3], [4, 1, 2, 3]],
];
for (const [name, column, up, down] of SORTS) {
  for (const [action, order] of [['sortAscending', up], ['sortDescending', down]] as const) {
    test(`fr_edt_02_ac33_sort_by_${name}_${action === 'sortAscending' ? 'smallest' : 'largest'}_first`, async () => {
      const ed = await openTable();
      put(ed, 1, column, 1);
      run(ed, action);
      caretIn(ed, order.indexOf(1) + 1, column, action, 1);
      await hasLines(await saved(ed, action), [H, D, ...order.map((r) => ROW_LINES[r])], `${action} by ${name}`);
      assert.equal(act(ed, action), false, 'sorting a sorted table returns false');
      await undone(ed, action);
    });
  }
}

test('fr_edt_02_ac33_sort_with_the_caret_in_the_header', async () => {
  const ed = await openTable();
  put(ed, 0, 1, 3);
  run(ed, 'sortAscending');
  caretIn(ed, 0, 1, 'sortAscending', 3);
  await hasLines(await saved(ed, 'sortAscending'), [H, D, CASLAV, CASA, HALA, ZIZKOV], 'the header stays first');
});

test('fr_edt_02_ac33_sorting_a_sorted_table_changes_nothing', async () => {
  const ed = await openTable([H, D, CASLAV, CASA, HALA, ZIZKOV]);
  put(ed, 2, 1);
  const before = ed.view.state;
  assert.equal(act(ed, 'sortAscending'), false, 'returns false');
  assert.equal(ed.view.state, before, 'no transaction');
  assert.equal(await ed.save(), null, 'nothing to write');
  assert.equal(act(ed, 'sortDescending'), true, 'the other direction sorts');
});

test('fr_edt_02_ac33_equal_values_keep_their_order_both_ways', async () => {
  const [h, d, a, b, c, e, f] = ['| Kdo | Kolik |', '|---|---|', '| první | 10 |', '| druhá |  |', '|třetí|2|', '| čtvrtý  | 10,0 |', '| pátá | |'];
  for (const [action, want] of [['sortAscending', [h, d, c, a, e, b, f]], ['sortDescending', [h, d, a, e, c, b, f]]] as const) {
    const ed = await openTable([h, d, a, b, c, e, f]);
    put(ed, 3, 1);
    run(ed, action);
    await hasLines(await saved(ed, action), [...want], action);
    await undone(ed, action);
  }
});

test('fr_edt_02_ac33_marks_and_link_chips_count_as_their_text', async () => {
  const rows = ['| [[Žába]] | **30** |', '| **Buk** | 4 |', '| Čáp | *200* |', '| *Anna* | `7` |'];
  for (const [column, order] of [[0, [3, 1, 2, 0]], [1, [1, 3, 0, 2]]] as const) {
    const ed = await openTable(['| Kdo | Kolik |', '|---|---|', ...rows]);
    put(ed, 1, column, 0);
    run(ed, 'sortAscending');
    await hasLines(await saved(ed, 'sortAscending'), ['| Kdo | Kolik |', '|---|---|', ...order.map((i) => rows[i])], `by column ${column}`);
    await undone(ed, 'sortAscending');
  }
});

async function compare(): Promise<(a: string, b: string) => number> {
  const f = ((await editorModule()) as unknown as Record<string, unknown>).compareCells;
  assert.equal(typeof f, 'function', '@tegg/editor exports compareCells (tables.md §1)');
  return f as (a: string, b: string) => number;
}
/** Every pair in both directions; the failures together. */
async function ordered(pairs: [string, '<' | '=', string][]) {
  const cmp = await compare();
  const bad = pairs.filter(([a, op, b]) => {
    const [x, y] = [Math.sign(cmp(a, b)), Math.sign(cmp(b, a))];
    return op === '=' ? x !== 0 || y !== 0 : x !== -1 || y !== 1;
  });
  assert.deepEqual(bad.map(([a, op, b]) => `${a} ${op} ${b}`), [], 'pairs compared wrongly');
}

test('fr_edt_02_ac33_compare_cells_reads_numbers', async () => {
  await ordered([
    ['9', '<', '40'], ['-3', '<', '0'], ['-3', '<', '-2'], ['+5', '=', '5'],
    ['1 250,50 Kč', '=', '1250.5'], ['1 250', '<', '1 250,50 Kč'], ['1\u00a0250 Kč', '=', '1250'],
    ['€1,250', '=', '1250'], ['€980', '<', '€1,250'], ['€1,250', '<', '€2,100'],
    ['1.250,50', '=', '1250.5'], ['1,250.50', '=', '1250.5'], ['1,250', '=', '1250'], ['0,250', '=', '0.25'], ['1,25', '=', '1.25'],
    ['1.250', '=', '1.25'], ['1.250.000', '=', '1250000'], ['1,250,000', '=', '1250000'],
    ['12 %', '=', '12'], ['9 %', '<', '12 %'],
    ['100 Kč', '=', '100'], ['CZK 100', '=', '100'], ['100 EUR', '=', '100'], ['USD 100', '=', '$100'], ['100 GBP', '=', '£100'],
    ['-3 €', '=', '-3'],
  ]);
});

test('fr_edt_02_ac33_compare_cells_reads_dates', async () => {
  await ordered([
    ['2026-10-28', '<', '2026-11-03'], ['2026-12-31', '<', '2027-01-05'],
    ['28. 10. 2026', '=', '2026-10-28'], ['28.10.2026', '=', '2026-10-28'], ['28. 10. 2026', '<', '3. 11. 2026'], ['28.10.2026', '<', '3.11.2026'],
    ['2026-10-28 09:00', '<', '2026-10-28 10:30'], ['2026-10-28 23:00', '<', '2026-10-29'],
  ]);
});

test('fr_edt_02_ac33_compare_cells_orders_text_in_czech', async () => {
  await ordered([
    ['Sál 2', '<', 'Sál 10'], ['Hala', '<', 'Chata'], ['Cukr', '<', 'Čáp'], ['Čáslav', '<', 'Dům'], ['Zeman', '<', 'Žába'],
    ['hala', '=', 'HALA'], ['chata', '<', 'Iva'], ['HALA', '<', 'chata'],
  ]);
});

test('fr_edt_02_ac33_compare_cells_puts_numbers_before_dates_before_text', async () => {
  await ordered([
    ['999999999', '<', '1999-01-01'], ['999999999', '<', '1. 1. 1999'], ['2999-12-31', '<', 'Aaa'], ['31.12.2999', '<', 'Aaa'], ['5', '<', 'a'],
    ['2999-12-31', '<', '12 osob'], ['5', '<', 'Kč'], ['5', '<', '-'],
  ]);
});

// ------------------------------------------------------------------------------------------------ AC-34, several cells

for (const [mark, wrap] of [['bold', '**'], ['italic', '*'], ['strike', '~~'], ['code', '`'], ['highlight', '==']] as const) {
  test(`fr_edt_02_ac34_${mark}_acts_on_all_selected_cells`, async () => {
    const ed = await openTable();
    select(ed, 3, 0, 4, 1);
    assert.equal(ed.commands.toggleMark(mark), true, `toggleMark(${mark}) applies`);
    const w = (s: string) => `${wrap}${s}${wrap}`;
    await hasLines(await saved(ed, mark), [H, D, CASA, ZIZKOV, [w('Čáslav'), w('9'), '€980', ''], [w('Hala'), w('80'), '€2,100', '2027-01-05']], mark);
    await undone(ed, mark);
  });
}

test('fr_edt_02_ac34_a_mark_on_some_of_the_cells_is_set_on_all', async () => {
  const ed = await openTable(['| Č | D |', '|---|---|', '| **ž** | š |']);
  select(ed, 1, 0, 1, 1);
  assert.equal(ed.commands.toggleMark('bold'), true, 'toggleMark applies');
  await hasLines(await saved(ed, 'bold'), ['| Č | D |', '|---|---|', ['**ž**', '**š**']], 'bold on a mixed selection');
});

test('fr_edt_02_ac34_shift_arrow_past_the_cells_edge_selects_cells', async () => {
  const ed = await openTable();
  put(ed, 2, 0, 'end');
  press(ed, 'ArrowRight', { shift: true });
  assert.ok(ed.view.state.selection instanceof CellSelection, 'cells are selected');
  covers(ed, [2, 2], [0, 1], '⇧→');
});

for (const key of ['Backspace', 'Delete']) {
  test(`fr_edt_02_ac34_${key.toLowerCase()}_empties_the_selected_cells`, async () => {
    const ed = await openTable();
    select(ed, 3, 0, 4, 1);
    press(ed, key);
    await hasLines(await saved(ed, key), [H, D, CASA, ZIZKOV, ['', '', '€980', ''], ['', '', '€2,100', '2027-01-05']], key);
    await undone(ed, key);
  });
  test(`fr_edt_02_ac34_${key.toLowerCase()}_empties_the_whole_table_and_keeps_it`, async () => {
    const ed = await openTable();
    select(ed, 0, 0, 4, 3);
    press(ed, key);
    assert.equal(ed.view.state.doc.child(1).type.name, 'table', 'the table stays');
    await hasTable(await saved(ed, key), ALIGN, CELLS.map(() => EMPTY), key);
    await undone(ed, key);
  });
}

test('fr_edt_02_ac34_mod_backspace_deletes_whole_rows', async () => {
  const ed = await openTable();
  select(ed, 2, 0, 3, 3);
  pressMod(ed, 'Backspace');
  await hasLines(await saved(ed, '⌘⌫'), [H, D, CASA, HALA], '⌘⌫ on rows 2–3');
  await undone(ed, '⌘⌫');
});

test('fr_edt_02_ac34_mod_backspace_keeps_the_header_row', async () => {
  for (const [last, want] of [[1, [H, D, ZIZKOV, CASLAV, HALA]], [0, [EMPTY, D, CASA, ZIZKOV, CASLAV, HALA]]] as [number, (string | string[])[]][]) {
    const what = `⌘⌫ on rows 0–${last}`;
    const ed = await openTable();
    select(ed, 0, 0, last, 3);
    pressMod(ed, 'Backspace');
    await hasLines(await saved(ed, what), want, what);
    await undone(ed, what);
  }
});

test('fr_edt_02_ac34_mod_backspace_deletes_whole_columns', async () => {
  const ed = await openTable();
  select(ed, 0, 1, 4, 2);
  pressMod(ed, 'Backspace');
  await hasTable(await saved(ed, '⌘⌫'), ['left', null], pick([0, 3]), '⌘⌫ on columns 1–2');
  await undone(ed, '⌘⌫');
});

test('fr_edt_02_ac34_mod_backspace_deletes_the_table_when_every_cell_is_selected', async () => {
  const ed = await openTable();
  select(ed, 0, 0, 4, 3);
  pressMod(ed, 'Backspace');
  assert.equal(await saved(ed, '⌘⌫'), 'Úvod.\n\nKonec.\n', 'only the other blocks are left');
  await undone(ed, '⌘⌫');
});

test('fr_edt_02_ac34_mod_backspace_empties_other_selections', async () => {
  const ed = await openTable();
  select(ed, 3, 0, 4, 1);
  pressMod(ed, 'Backspace');
  await hasLines(await saved(ed, '⌘⌫'), [H, D, CASA, ZIZKOV, ['', '', '€980', ''], ['', '', '€2,100', '2027-01-05']], '⌘⌫ on some cells');
  await undone(ed, '⌘⌫');
});

// ------------------------------------------------------------------------------------------------ AC-35, keys in a cell

test('fr_edt_02_ac35_enter_goes_to_the_end_of_the_cell_below', async () => {
  const ed = await openTable();
  put(ed, 0, 0, 2);
  press(ed, 'Enter');
  caretIn(ed, 1, 0, '⏎ in the header', 'Casa'.length);
  press(ed, 'Enter');
  caretIn(ed, 2, 0, '⏎ in row 1', 'Žižkov'.length);
  put(ed, 1, 2, 1);
  press(ed, 'Enter');
  caretIn(ed, 2, 2, '⏎ above an empty cell', 0);
  put(ed, 4, 0, 2);
  press(ed, 'Enter');
  caretIn(ed, 4, 0, '⏎ in the last row stays', 2);
  assert.equal(await ed.save(), null, 'nothing written');
});

test('fr_edt_02_ac35_tab_and_shift_tab_go_to_the_next_and_previous_cell', async () => {
  const ed = await openTable();
  put(ed, 1, 2);
  for (const [shift, to] of [[false, [1, 3]], [false, [2, 0]], [true, [1, 3]], [true, [1, 2]]] as const) {
    press(ed, 'Tab', { shift });
    assert.deepEqual(where(ed), [...to], `${shift ? '⇧Tab' : 'Tab'} goes to ${to.join(', ')}`);
  }
  assert.equal(await ed.save(), null, 'nothing written');
});

test('fr_edt_02_ac35_tab_in_the_last_cell_adds_a_row', async () => {
  const ed = await openTable();
  put(ed, 4, 3);
  press(ed, 'Tab');
  caretIn(ed, 5, 0, 'Tab in the last cell');
  await hasLines(await saved(ed, 'Tab'), [...LINES, EMPTY], 'Tab in the last cell');
  await undone(ed, 'Tab');
});

test('fr_edt_02_ac35_shift_enter_starts_a_new_line_in_the_cell', async () => {
  const ed = await openTable();
  put(ed, 4, 0);
  press(ed, 'Enter', { shift: true });
  type(ed, 'patro');
  const b = await saved(ed, '⇧⏎');
  await hasLines(b, [H, D, CASA, ZIZKOV, CASLAV, '| Hala<br>patro | 80 | €2,100 | 2027-01-05 |'], '⇧⏎ then patro');
  assert.equal(await (await open(HEAD + b)).save(), null, 'read back, nothing to write');
});

test('fr_edt_02_ac35_shift_enter_in_a_header_cell_and_inside_a_text', async () => {
  const ed = await openTable();
  put(ed, 0, 0);
  press(ed, 'Enter', { shift: true });
  type(ed, 'konání');
  await hasLines(await saved(ed, '⇧⏎'), ['| Místo<br>konání | Kapacita | Cena | Termín |', D, CASA, ZIZKOV, CASLAV, HALA], '⇧⏎ in the header');
  const mid = await openTable();
  put(mid, 4, 0, 2);
  press(mid, 'Enter', { shift: true });
  await hasLines(await saved(mid, '⇧⏎'), [H, D, CASA, ZIZKOV, CASLAV, '| Ha<br>la | 80 | €2,100 | 2027-01-05 |'], '⇧⏎ inside a text');
});

// --------------------------------------------------------------------------------------- AC-36, `<br>` is a line break

const BR = ['<br>', '<br/>', '<BR />', '<br />'];
const brNote = (br: string) => ['| Č | D |', '|---|---|', `| á${br}b | ž |`];

test('fr_edt_02_ac36_br_in_a_cell_is_two_lines_in_the_editor', async () => {
  for (const br of BR) {
    for (const [lines, row] of [[brNote(br), 1], [[`| á${br}b | D |`, '|---|---|', '| ž | 1 |'], 0]] as const) {
      const at = `${br} in row ${row}`;
      const ed = await openTable([...lines]);
      const kinds: string[] = [];
      cellNode(ed, row, 0).firstChild.forEach((n: any) => kinds.push(n.isText ? n.text : n.type.name));
      assert.deepEqual(kinds, ['á', 'hardBreak', 'b'], `${at}: the cell holds a line break`);
      const cell = ed.view.dom.querySelectorAll('tr')[row].children[0];
      assert.equal(cell.textContent, 'áb', `${at}: the text <br> isn't shown`);
      assert.equal(cell.querySelectorAll('br:not(.ProseMirror-trailingBreak)').length, 1, `${at}: one line break is drawn`);
      assert.equal(await ed.save(), null, `${at}: opening and closing writes nothing`);
    }
  }
});

test('fr_edt_02_ac36_an_edit_in_the_row_keeps_the_tag_as_written', async () => {
  for (const br of BR) {
    for (const [column, line] of [[1, `| á${br}b | žX |`], [0, `| á${br}bX | ž |`]] as const) {
      const ed = await openTable(brNote(br));
      assert.equal(cellNode(ed, 1, 0).firstChild.childCount, 3, 'setup: text, line break, text');
      assert.equal(cellNode(ed, 1, 0).firstChild.child(1).type.name, 'hardBreak', `${br} is a line break`);
      put(ed, 1, column);
      type(ed, 'X');
      await hasLines(await saved(ed, br), ['| Č | D |', '|---|---|', line], `${br}, typed in column ${column}`);
    }
  }
});

test('fr_edt_02_ac36_br_at_the_edge_of_a_cell_writes_nothing', async () => {
  const lines = ['| Č | D |', '|---|---|', '| <br>á | b<br> |', '| <br> | **č<br/>d** |'];
  const ed = await openTable(lines);
  let breaks = 0;
  ed.view.state.doc.child(1).descendants((n: any) => { if (n.type.name === 'hardBreak') breaks++; });
  assert.equal(breaks, 4, 'four line breaks');
  assert.equal(await ed.save(), null, 'opening and closing writes nothing');
});

test('fr_edt_02_ac36_br_outside_a_table_stays_source', async () => {
  const text = `${HEAD}á<br>b\n`;
  const ed = await open(text);
  let breaks = 0;
  ed.view.state.doc.descendants((n: any) => { if (n.type.name === 'hardBreak') breaks++; });
  assert.equal(breaks, 0, 'no line break in a paragraph');
  assert.equal(ed.view.dom.textContent, 'á<br>b', 'shown as source');
  assert.equal(await ed.save(), null, 'nothing written');
});

test('fr_edt_02_ac29_31_33_every_block_reads_back_the_same', async () => {
  // Every action once from cell (2, 1): the note always parses to paragraph, table, paragraph and is stable.
  const all: TableAction[] = [
    'addRowAbove', 'addRowBelow', 'moveRowUp', 'moveRowDown', 'duplicateRow', 'clearRow', 'deleteRow', 'sortAscending', 'sortDescending',
    'addColumnLeft', 'addColumnRight', 'moveColumnLeft', 'moveColumnRight', 'alignLeft', 'alignCenter', 'alignRight', 'duplicateColumn',
    'clearColumn', 'deleteColumn', 'appendRow', 'appendColumn',
  ];
  for (const a of all) {
    const ed = await openTable();
    put(ed, 2, 1);
    assert.equal(can(ed, a), true, `canTableAction(${a})`);
    run(ed, a);
    const b = await saved(ed, a);
    const raw = await blocksRaw(HEAD + b);
    assert.equal(raw.length, 3, `${a}: three blocks`);
    const again = await open(HEAD + b);
    assert.deepEqual(again.readonlyBlocks(), [], `${a}: the table stays editable`);
    assert.equal(await again.save(), null, `${a}: reading it back writes nothing`);
    await undone(ed, a);
  }
});
