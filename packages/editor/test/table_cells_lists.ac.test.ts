// Lists and headings in a table cell (D-3608), L1 on real ProseMirror transactions: docs/acceptance/editor.md FR-EDT-02
// AC-41 (shown, nothing written), AC-42 (written form), AC-43 (shortcuts), AC-44 (keys), AC-45 (the commands), AC-48 (rows
// and several cells); docs/contracts/tables.md §4. What holds before the build too is in table_cells_lists-guards.test.ts.
// Red-test readings (reported): the caret comes to the end of a joined line; "ends the list" and "one level up" are
// tested on the last item only; an empty paragraph the editor may keep at a cell's edge is ignored (AC-42).
// Written from the ACs and the contract only (D-61). New commands are looked up at run time (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { editorModule, type TeggEditor } from './helpers';
import { cellAt, keys, openCell, openLines, put, putEmpty, savedCell, savedLines, selectCells, textPos } from './cell-blocks';

const EXAMPLE = '<h3>Plán</h3><ul><li>**Hala** [Cíl](./Cíl.md)</li><li>Sál #projekt</li></ul>pak';
const EXAMPLE_SHOWN = 'h3[Plán] ul[li[p[*Hala* @Cíl]] li[p[Sál #projekt]]] p[pak]';

function command(ed: TeggEditor, name: string, ...args: unknown[]): unknown {
  const f = (ed.commands as unknown as Record<string, unknown>)[name];
  assert.equal(typeof f, 'function', `TeggEditor.commands.${name} exists`);
  try {
    return (f as (...a: unknown[]) => unknown).apply(ed.commands, args);
  } catch (e) {
    return assert.fail(`${name}(${args.join(', ')}) threw ${String(e)}`);
  }
}
/** The whole document as JSON, to see that nothing changed. */
const whole = (ed: TeggEditor) => JSON.stringify(ed.view.state.doc.toJSON());
/** [row, column] of the cell the caret is in. */
function where(ed: TeggEditor): number[] {
  const $p = ed.view.state.selection.$head;
  for (let d = $p.depth; d > 1; d--) if (/^table(Cell|Header)$/.test($p.node(d).type.name)) return [$p.index(d - 2), $p.index(d - 1)];
  return [];
}

// ------------------------------------------------------------------------------------------------------------- AC-41

test('fr_edt_02_ac41_headings_and_lists_are_shown_and_nothing_is_written', async () => {
  for (const [src, want] of [
    [EXAMPLE, EXAMPLE_SHOWN],
    ['<H1>Plán</H1><OL START="3"><LI>Hala</LI></OL>', 'h1[Plán] ol3[li[p[Hala]]]'],
    ['<ol><li>Hala<ul><li>Sál</li></ul></li></ol>', 'ol1[li[p[Hala] ul[li[p[Sál]]]]]'],
    ['Úvod<br><h6>Plán</h6> <ul> <li>Hala<br/>patro</li> </ul><br />pak', 'p[Úvod] h6[Plán] ul[li[p[Hala/patro]]] p[pak]'],
  ]) {
    const ed = await openCell(src);
    assert.equal(cellAt(ed), want, src);
    assert.equal(ed.view.dom.textContent!.includes('<'), false, `${src}: no tag is shown`);
    assert.deepEqual(ed.readonlyBlocks(), [], `${src}: the table is editable`);
    assert.equal(await ed.save(), null, `${src}: opening and closing writes nothing`);
  }
  const ed = await openLines([`| ${EXAMPLE} | D |`, '|---|---|', '| á | ž |']);
  assert.equal(cellAt(ed, 0, 0), EXAMPLE_SHOWN, 'in a header cell');
  const th = ed.view.dom.querySelector('th')!;
  assert.deepEqual([th.querySelectorAll('h3').length, th.querySelectorAll('ul > li').length], [1, 2], 'drawn as a heading and items');
  assert.equal(await ed.save(), null, 'a header cell: nothing written');
});

test('fr_edt_02_ac41_an_edit_in_the_row_keeps_the_cells_source', async () => {
  const src = '<H2>Plán</H2> <UL> <LI>Hala</LI><li>Sál</li></UL><br>pak';
  const ed = await openCell(src);
  assert.equal(cellAt(ed), 'h2[Plán] ul[li[p[Hala]] li[p[Sál]]] p[pak]', 'shown');
  put(ed, 'ž', 'end', 1, 1);
  keys(ed, 'X');
  assert.equal((await savedLines(ed, 'the other cell'))[2], `| ${src} | žX |`, 'the cell keeps its source');
});

// ------------------------------------------------------------------------------------------------------------- AC-42

test('fr_edt_02_ac42_an_edited_cell_is_written_in_the_canonical_form', async () => {
  for (const [src, after, typed, want] of [
    [EXAMPLE, 'pak', 'X', `${EXAMPLE}X`],
    ['<H2>Plán</H2> <UL> <LI>Hala</LI></UL><br>pak', 'Hala', 'X', '<h2>Plán</h2><ul><li>HalaX</li></ul>pak'],
    ['<OL START="3"><LI>Hala</LI></OL>', 'Hala', 'X', '<ol start="3"><li>HalaX</li></ol>'],
    ['<ol start="1"><li>Hala</li></ol>', 'Hala', 'X', '<ol><li>HalaX</li></ol>'],
    ['<UL><LI>Hala<OL><LI>Sál</LI></OL></LI></UL>', 'Sál', 'X', '<ul><li>Hala<ol><li>SálX</li></ol></li></ul>'],
    ['<ul><li>Hala</li></ul>', 'Hala', ' | patro', '<ul><li>Hala \\| patro</li></ul>'],
    ['<ul><li> #projekt</li><li>Sál</li></ul>', 'Sál', 'X', '<ul><li> #projekt</li><li>SálX</li></ul>'],
    ['<h3> #projekt</h3>Sál<br> #projekt', 'Sál', 'X', '<h3> #projekt</h3>SálX<br> #projekt'],
  ]) {
    const ed = await openCell(src);
    put(ed, after);
    keys(ed, typed);
    assert.equal(await savedCell(ed, src), want, `${src}, then ${typed} after ${after}`);
  }
});

test('fr_edt_02_ac42_empty_text_around_is_not_written_and_a_tag_gets_its_space', async () => {
  const ed = await openCell('');
  putEmpty(ed);
  keys(ed, '## ', 'Plán', '⇧⏎'); // an empty line under the heading
  assert.equal(await savedCell(ed, 'an empty line after'), '<h2>Plán</h2>');
  const tag = await openCell('<ul><li>Hala</li></ul>');
  put(tag, 'Hala');
  keys(tag, '⏎');
  assert.equal(command(tag, 'insertTag', 'projekt'), true, 'insertTag in an item');
  assert.equal(await savedCell(tag, 'a tag that starts an item'), '<ul><li>Hala</li><li> #projekt</li></ul>');
});

// ------------------------------------------------------------------------------------------------------------- AC-43

test('fr_edt_02_ac43_typed_shortcuts_from_an_empty_cell', async () => {
  for (const [typed, want] of [
    ['- ', '<ul><li>Hala</li></ul>'], ['* ', '<ul><li>Hala</li></ul>'], ['+ ', '<ul><li>Hala</li></ul>'],
    ['1. ', '<ol><li>Hala</li></ol>'], ['1) ', '<ol><li>Hala</li></ol>'], ['4. ', '<ol start="4"><li>Hala</li></ol>'],
    ...[1, 2, 3, 4, 5, 6].map((n) => [`${'#'.repeat(n)} `, `<h${n}>Hala</h${n}>`]),
  ]) {
    const ed = await openCell('');
    putEmpty(ed);
    keys(ed, typed, 'Hala');
    assert.equal(await savedCell(ed, typed), want, JSON.stringify(typed));
  }
});

test('fr_edt_02_ac43_a_list_typed_with_enter', async () => {
  const ed = await openCell('');
  putEmpty(ed);
  keys(ed, '- Hala', '⏎', 'Sál');
  assert.equal(cellAt(ed), 'ul[li[p[Hala]] li[p[Sál^]]]');
  assert.equal(await savedCell(ed, '- Hala ⏎ Sál'), '<ul><li>Hala</li><li>Sál</li></ul>');
});

test('fr_edt_02_ac43_only_the_carets_line_changes_and_joins_a_list_above', async () => {
  for (const [src, before, typed, want] of [
    ['Úvod<br>Hala<br>pak', 'Hala', '- ', 'Úvod<ul><li>Hala</li></ul>pak'],
    ['Úvod<br>Hala<br>pak', 'Hala', '## ', 'Úvod<h2>Hala</h2>pak'],
    ['Úvod<br>Hala', 'Úvod', '- ', '<ul><li>Úvod</li></ul>Hala'],
    ['<ul><li>Sál</li></ul>Hala', 'Hala', '- ', '<ul><li>Sál</li><li>Hala</li></ul>'],
    ['<ol><li>Sál</li></ol>Hala<br>pak', 'Hala', '2. ', '<ol><li>Sál</li><li>Hala</li></ol>pak'],
    ['<ul><li>Sál</li></ul>Hala', 'Hala', '1. ', '<ul><li>Sál</li></ul><ol><li>Hala</li></ol>'],
  ]) {
    const ed = await openCell(src);
    put(ed, before, 'start');
    keys(ed, typed);
    assert.equal(await savedCell(ed, src), want, `${JSON.stringify(typed)} before ${before} in ${src}`);
  }
  const ed = await openCell('Úvod');
  put(ed, 'Úvod');
  keys(ed, '⇧⏎', '- Hala');
  assert.equal(await savedCell(ed, 'after ⇧⏎'), 'Úvod<ul><li>Hala</li></ul>');
});

test('fr_edt_02_ac43_undo_gives_the_typed_characters_back', async () => {
  for (const [typed, made] of [['- ', 'ul[li[p[^]]]'], ['1. ', 'ol1[li[p[^]]]'], ['### ', 'h3[^]']]) {
    const ed = await openCell('');
    putEmpty(ed);
    keys(ed, typed);
    assert.equal(cellAt(ed), made, JSON.stringify(typed));
    keys(ed, '⌘Z', 'x');
    assert.equal(cellAt(ed), `p[${typed}x^]`, `${JSON.stringify(typed)}, ⌘Z, x`);
    await savedCell(ed, `${typed}x as text`); // reads back as text
  }
});

// ------------------------------------------------------------------------------------------------------------- AC-44

test('fr_edt_02_ac44_enter_and_shift_enter', async () => {
  const nested = '<ul><li>Hala<ul><li>Sál</li></ul></li></ul>';
  for (const [src, after, steps, want] of [
    ['<ul><li>Hala</li></ul>', 'Hala', ['⏎'], 'ul[li[p[Hala]] li[p[^]]]'],
    ['<ol start="3"><li>HalaSál</li></ol>', 'Hala', ['⏎'], 'ol3[li[p[Hala]] li[p[^Sál]]]'],
    ['<ul><li>Hala</li></ul>', 'Hala', ['⏎', '⏎'], 'ul[li[p[Hala]]] p[^]'],
    [nested, 'Sál', ['⏎', '⏎'], 'ul[li[p[Hala] ul[li[p[Sál]]]] li[p[^]]]'],
    [nested, 'Sál', ['⏎', '⏎', '⏎'], 'ul[li[p[Hala] ul[li[p[Sál]]]]] p[^]'],
    ['<ul><li>Hala</li><li>Sál</li></ul>', 'Hala', ['⇧⏎'], 'ul[li[p[Hala/^]] li[p[Sál]]]'],
    ['<h2>Plán</h2>', 'Plán', ['⇧⏎'], 'h2[Plán] p[^]'],
  ] as [string, string, string[], string][]) {
    const ed = await openCell(src);
    put(ed, after);
    keys(ed, ...steps);
    assert.equal(cellAt(ed), want, `${steps.join(' ')} after ${after} in ${src}`);
    assert.deepEqual(where(ed), [1, 0], `${src}: the caret stays in the cell`);
  }
  const ed = await openCell('<h2>Plán</h2>');
  put(ed, 'Plán');
  keys(ed, '⇧⏎', 'pod');
  assert.equal(await savedCell(ed, '⇧⏎ then text'), '<h2>Plán</h2>pod');
});

test('fr_edt_02_ac44_keys_between_the_cells', async () => {
  const LINES = ['| Č | D |', '|---|---|', '| <h2>Plán</h2>pak | á |', '| <ul><li>Hala</li><li>Sál</li></ul> | ž |', '| <h3>Dvůr</h3> | š |'];
  const ed = await openLines(LINES);
  for (const [r, c, after, step, to, want] of [
    [1, 0, 'Plán', '⏎', [2, 0], 'ul[li[p[Hala]] li[p[Sál^]]]'], // the end of the cell below
    [1, 0, 'pak', '⏎', [2, 0], 'ul[li[p[Hala]] li[p[Sál^]]]'],
    [3, 0, 'Dvůr', '⏎', [3, 0], 'h3[Dvůr^]'], // the last row
    [2, 0, 'Hala', '⇥', [2, 1], null], [2, 0, 'Hala', '⇧⇥', [1, 1], null], [1, 0, 'Plán', '⇥', [1, 1], null],
    [1, 1, 'á', '⇥', [2, 0], null], [2, 1, 'ž', '⇧⇥', [2, 0], null],
  ] as [number, number, string, string, number[], string | null][]) {
    const what = `${step} after ${after}`;
    put(ed, after, 'end', r, c);
    const before = whole(ed);
    keys(ed, step);
    assert.deepEqual(where(ed), to, `${what}: the caret's cell`);
    if (want) assert.equal(cellAt(ed, to[0], to[1]), want, `${what}: the caret's place`);
    assert.equal(whole(ed), before, `${what}: nothing changes`);
  }
});

test('fr_edt_02_ac44_backspace_and_delete', async () => {
  const two = '<ul><li>Hala</li><li>Sál</li></ul>';
  for (const [src, text, side, steps, want] of [
    ['<h2>Plán</h2>', 'Plán', 'start', ['⌫'], 'p[^Plán]'],
    ['<h2>Plán</h2>', 'Plán', 'start', ['⌫', '⌫'], 'p[^Plán]'], // nothing leaves the cell
    [two, 'Hala', 'start', ['⌫'], 'p[^Hala] ul[li[p[Sál]]]'],
    [two, 'Sál', 'start', ['⌫'], 'ul[li[p[Hala]]] p[^Sál]'],
    [two, 'Sál', 'start', ['⌫', '⌫'], 'ul[li[p[Hala^Sál]]]'],
    ['<h2>Plán</h2>pak', 'pak', 'start', ['⌫'], 'h2[Plán^pak]'],
    [two, 'Sál', 'end', ['⌦'], 'ul[li[p[Hala]] li[p[Sál^]]]'], // nor comes in from the next one
  ] as [string, string, 'start' | 'end', string[], string][]) {
    const what = `${steps.join(' ')} at the ${side} of ${text} in ${src}`;
    const ed = await openCell(src);
    put(ed, text, side);
    keys(ed, ...steps.slice(0, -1));
    const event = new KeyboardEvent('keydown', { key: steps.at(-1) === '⌫' ? 'Backspace' : 'Delete', bubbles: true, cancelable: true });
    assert.equal(!!ed.view.someProp('handleKeyDown', (f: any) => f(ed.view, event)), true, `${what}: the editor's own key, never the browser's`);
    assert.equal(cellAt(ed), want, what);
    assert.deepEqual([cellAt(ed, 0, 1), cellAt(ed, 1, 1), cellAt(ed, 2, 0)], ['p[D]', 'p[ž]', 'p[Žižkov]'], `${what}: the cells around`);
  }
});

// ------------------------------------------------------------------------------------------------------------- AC-45

test('fr_edt_02_ac45_slash_insert_turns_the_carets_line', async () => {
  const LINES = 'Úvod<br>/naHala<br>pak';
  const LIST = '<ul><li>Sál</li><li>/naHala</li><li>Dvůr</li></ul>';
  for (const [src, kind, level, want] of [
    [LINES, 'heading', 2, 'Úvod<h2>Hala</h2>pak'],
    [LINES, 'bulletList', undefined, 'Úvod<ul><li>Hala</li></ul>pak'],
    [LINES, 'orderedList', undefined, 'Úvod<ol><li>Hala</li></ol>pak'],
    ['Úvod<h3>/naHala</h3>', 'heading', 1, 'Úvod<h1>Hala</h1>'],
    ['Úvod<h3>/naHala</h3>pak', 'paragraph', undefined, 'Úvod<br>Hala<br>pak'],
    [LIST, 'orderedList', undefined, '<ol><li>Sál</li><li>Hala</li><li>Dvůr</li></ol>'],
    [LIST, 'paragraph', undefined, '<ul><li>Sál</li></ul>Hala<ul><li>Dvůr</li></ul>'],
    [LIST, 'heading', 3, '<ul><li>Sál</li></ul><h3>Hala</h3><ul><li>Dvůr</li></ul>'],
  ] as [string, string, number | undefined, string][]) {
    const what = `slashInsert ${kind} ${level ?? ''} in ${src}`;
    const ed = await openCell(src);
    put(ed, '/na');
    assert.equal(command(ed, 'slashInsert', textPos(ed, '/na', 'start'), textPos(ed, '/na', 'end'), kind, { level }), true, what);
    assert.equal(await savedCell(ed, what), want, what);
    keys(ed, '⌘Z');
    assert.equal(await ed.save(), null, `${what}: one undo step`);
  }
});

test('fr_edt_02_ac45_other_blocks_are_refused_in_a_cell', async () => {
  const ed = await openCell('<ul><li>/naHala</li></ul>');
  assert.equal(cellAt(ed), 'ul[li[p[/naHala]]]', 'shown');
  put(ed, '/na');
  const before = whole(ed);
  for (const kind of ['checklist', 'quote', 'callout', 'codeBlock', 'divider', 'table', 'mindmap']) {
    assert.equal(command(ed, 'slashInsert', textPos(ed, '/na', 'start'), textPos(ed, '/na', 'end'), kind, {}), false, `slashInsert(${kind}) returns false`);
    assert.equal(whole(ed), before, `${kind}: nothing changes`);
  }
  assert.equal(command(ed, 'toggleChecklistBlock'), false, 'toggleChecklistBlock returns false');
  assert.equal(whole(ed), before, 'toggleChecklistBlock: nothing changes');
});

test('fr_edt_02_ac45_the_block_commands_act_on_the_carets_line', async () => {
  for (const [src, name, args, want] of [
    ['Úvod<br>Hala<br>pak', 'setBlock', ['heading', 2], 'Úvod<h2>Hala</h2>pak'],
    ['<h2>Hala</h2>', 'setBlock', ['paragraph'], 'Hala'],
    ['<ul><li>Sál</li><li>Hala</li></ul>', 'setBlock', ['heading', 1], '<ul><li>Sál</li></ul><h1>Hala</h1>'],
    ['Úvod<br>Hala<br>pak', 'toggleBulletList', [], 'Úvod<ul><li>Hala</li></ul>pak'],
    ['<ul><li>Sál</li><li>Hala</li></ul>', 'toggleBulletList', [], '<ul><li>Sál</li></ul>Hala'],
    ['<ul><li>Sál</li><li>Hala</li></ul>', 'indent', [], '<ul><li>Sál<ul><li>Hala</li></ul></li></ul>'],
    ['<ul><li>Sál<ul><li>Hala</li></ul></li></ul>', 'outdent', [], '<ul><li>Sál</li><li>Hala</li></ul>'],
  ] as [string, string, unknown[], string][]) {
    const what = `${name}(${args.join(', ')}) in ${src}`;
    const ed = await openCell(src);
    put(ed, 'Hala');
    assert.equal(command(ed, name, ...args), true, what);
    assert.equal(await savedCell(ed, what), want, what);
    keys(ed, '⌘Z');
    assert.equal(await ed.save(), null, `${what}: one undo step`);
  }
});

test('fr_edt_02_ac45_format_state_in_a_cell', async () => {
  const m = (await editorModule()) as unknown as { formatState?: (s: unknown) => Record<string, unknown> };
  assert.equal(typeof m.formatState, 'function', '@tegg/editor exports formatState');
  const ed = await openCell('Úvod<h2>Plán</h2><ul><li>Hala</li><li>Sál</li></ul><ol><li>Dvůr</li></ol>');
  const state = () => { const s = m.formatState!(ed.view.state); return [s.block, s.level, s.inCell, s.canIndent, s.canOutdent]; };
  for (const [after, want] of [
    ['Úvod', ['paragraph', null, true, false, false]],
    ['Plán', ['heading', 2, true, false, false]],
    ['Hala', ['bulletList', null, true, false, true]],
    ['Sál', ['bulletList', null, true, true, true]],
    ['Dvůr', ['orderedList', null, true, false, true]],
  ] as [string, unknown[]][]) {
    put(ed, after);
    assert.deepEqual(state(), want, `after ${after}: block, level, inCell, canIndent, canOutdent`);
  }
  ed.view.dispatch(ed.view.state.tr.setSelection((ed.view.state.selection.constructor as any).near(ed.view.state.doc.resolve(1))));
  assert.deepEqual(state().slice(0, 3), ['paragraph', null, false], 'outside the table');
});

// ------------------------------------------------------------------------------------------------------------- AC-48

const [H, D, A, B, C] = ['| Č | D |', '|---|---|', '| <UL><LI>Žofín</LI> <li>Sál</li></UL> | 1 |', '| <h2>Brno</H2>pak | 2 |', '| Casa  | 3 |'];

test('fr_edt_02_ac48_rows_move_duplicate_and_sort_with_their_content', async () => {
  for (const [action, row, text, want] of [
    ['moveRowDown', 1, 'Sál', [H, D, B, A, C]],
    ['sortAscending', 1, 'Sál', [H, D, B, C, A]], // Brno, Casa, Žofín
    ['deleteRow', 2, 'Brno', [H, D, A, C]],
  ] as [string, number, string, string[]][]) {
    const ed = await openLines([H, D, A, B, C]);
    assert.deepEqual([1, 2, 3].map((r) => cellAt(ed, r, 0)), ['ul[li[p[Žofín]] li[p[Sál]]]', 'h2[Brno] p[pak]', 'p[Casa]'], 'shown');
    put(ed, text, 'end', row, 0);
    assert.equal(command(ed, 'tableAction', action), true, action);
    assert.deepEqual(await savedLines(ed, action), want, `${action}: every line byte-identical`);
    keys(ed, '⌘Z');
    assert.equal(await ed.save(), null, `${action}: one undo step`);
  }
  const ed = await openLines([H, D, A, B, C]);
  put(ed, 'Sál', 'end', 1, 0);
  assert.equal(command(ed, 'tableAction', 'duplicateRow'), true, 'duplicateRow');
  assert.deepEqual([1, 2].map((r) => cellAt(ed, r, 0).replace('^', '')), Array(2).fill('ul[li[p[Žofín]] li[p[Sál]]]'), 'an equal row below');
  const got = await savedLines(ed, 'duplicateRow');
  assert.deepEqual([...got.slice(0, 2), ...got.slice(4)], [H, D, B, C], 'duplicateRow: the other lines');
  const again = await openLines(got);
  assert.equal(cellAt(again, 2, 0), 'ul[li[p[Žofín]] li[p[Sál]]]', 'reads back');
});

test('fr_edt_02_ac48_columns_move_and_duplicate_with_their_content', async () => {
  const SHOWN = ['ul[li[p[Žofín]] li[p[Sál]]]', 'h2[Brno] p[pak]', 'p[Casa]'];
  for (const [action, columns] of [['moveColumnRight', [1]], ['duplicateColumn', [0, 1]]] as [string, number[]][]) {
    const ed = await openLines([H, D, A, B, C]);
    put(ed, 'Sál', 'end', 1, 0);
    assert.equal(command(ed, 'tableAction', action), true, action);
    const shown = (e: TeggEditor, c: number) => [1, 2, 3].map((r) => cellAt(e, r, c).replace('^', ''));
    for (const c of columns) assert.deepEqual(shown(ed, c), SHOWN, `${action}: column ${c}`);
    const again = await openLines(await savedLines(ed, action));
    for (const c of columns) assert.deepEqual(shown(again, c), SHOWN, `${action}: column ${c} reads back`);
    keys(ed, '⌘Z');
    assert.equal(await ed.save(), null, `${action}: one undo step`);
  }
});

test('fr_edt_02_ac48_bold_and_delete_on_selected_cells', async () => {
  const src = '<h2>Plán</h2><ul><li>Hala</li><li>Sál<ul><li>Dvůr</li></ul></li></ul>pak';
  const ed = await openLines([H, D, `| ${src} | ž |`, C]);
  selectCells(ed, 1, 0, 1, 1);
  assert.equal(ed.commands.toggleMark('bold'), true, 'toggleMark(bold)');
  assert.deepEqual(await savedLines(ed, 'bold'), [H, D, '| <h2>**Plán**</h2><ul><li>**Hala**</li><li>**Sál**<ul><li>**Dvůr**</li></ul></li></ul>**pak** | **ž** |', C], 'bold in every line of the cells');
  keys(ed, '⌘Z');
  assert.equal(await ed.save(), null, 'one undo step');
  selectCells(ed, 1, 0, 1, 1);
  keys(ed, '⌫');
  assert.deepEqual([cellAt(ed, 1, 0), cellAt(ed, 1, 1), cellAt(ed, 2, 0)], ['', '', 'p[Casa]'], 'the cells are empty');
});

test('fr_edt_02_ac48_pasted_blocks_keep_their_text_in_the_cell', async () => {
  const TEXT = '> Citát\n\n- [ ] Nákup\n\n```\nkód\n```\n\n| X |\n|---|\n| buňka |\n';
  const HTML = '<blockquote><p>Citát</p></blockquote><ul><li><input type="checkbox">Nákup</li></ul><pre><code>kód</code></pre><p>buňka</p>';
  for (const [what, run] of [['pasteText', (ed: TeggEditor) => command(ed, 'pasteText', TEXT)], ['pasteHtml', (ed: TeggEditor) => command(ed, 'pasteHtml', HTML)]] as [string, (ed: TeggEditor) => unknown][]) {
    const ed = await openCell('<h2>Plán</h2><ul><li>Hala</li></ul>pak');
    put(ed, 'pak');
    assert.equal(run(ed), true, what);
    const shown = cellAt(ed);
    assert.ok(shown.startsWith('h2[Plán] ul[li[p[Hala]]'), `${what}: what was there stays: ${shown}`);
    assert.equal(/\?|checklist-/.test(shown), false, `${what}: only text, headings and lists: ${shown}`);
    assert.equal(/p\[[^\]]*\] p\[/.test(shown), false, `${what}: no two paragraphs next to each other: ${shown}`);
    const at = ['pak', 'Citát', 'Nákup', 'kód', 'buňka'].map((w) => shown.indexOf(w));
    assert.ok(at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])), `${what}: the texts, in order: ${shown}`);
    await savedCell(ed, what); // the other cells and lines are as they were, and it reads back
  }
});
