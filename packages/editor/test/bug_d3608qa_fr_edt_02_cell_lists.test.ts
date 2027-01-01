// D-3608's QA review (qa/reviews/table-editing.md): what a list or heading in a cell, or a cell read anew, must not break.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { cellAt, keys, openCell, openLines, put, savedCell, savedLines } from './cell-blocks';

test('bug_d3608qa_fr_edt_08_a_no_break_space_at_a_cells_edge_is_kept', async () => {
  for (const [src, text] of [['Hala', '\u00a0'], ['<ul><li>Hala</li></ul>', '\u00a0'], ['<h2>Hala</h2>', '\u00a0']]) {
    const ed = await openCell(src);
    put(ed, 'Hala');
    keys(ed, text);
    assert.match(await savedCell(ed, `${src} and a no-break space`), /Hala(\u00a0|&nbsp;)/i, src);
  }
  const ed = await openLines(['| Č | D | E |', '|---|---|---|', '| &nbsp; | \u00a0Sál | á |']);
  put(ed, 'á', 'end', 1, 2);
  keys(ed, 'x');
  const line = (await savedLines(ed, 'another cell'))[2];
  assert.match(line, /^\| (?:&nbsp;|\u00a0) \| (?:&nbsp;|\u00a0)Sál \| áx \|$/, line);
});

test('bug_d3608qa_fr_edt_02_a_break_at_the_edge_of_an_item_or_heading_keeps_the_table_editable', async () => {
  for (const [src, want] of [
    ['<ul><li>Hala<br></li></ul>', 'ul[li[p[Hala]]]'],
    ['<ul><li><br></li><li>Sál</li></ul>', 'ul[li[p[]] li[p[Sál]]]'],
    ['<h2>Hala<br></h2>', 'h2[Hala]'],
    ['<h2>Hala</h2><br><br>pak', 'h2[Hala] p[pak]'],
    ['Hala<br> <br/><ul><li>Sál</li></ul>', 'p[Hala] ul[li[p[Sál]]]'],
  ]) {
    const ed = await openCell(src);
    assert.deepEqual(ed.readonlyBlocks(), [], `${src}: editable`);
    assert.equal(cellAt(ed), want, src);
    put(ed, 'ž', 'end', 1, 1);
    keys(ed, 'x');
    assert.equal((await savedLines(ed, src))[2], `| ${src} | žx |`, `${src}: keeps its source`);
  }
});

test('bug_d3608qa_fr_edt_02_ac48_a_pasted_soft_line_break_is_a_line_of_the_cell', async () => {
  for (const [text, want] of [['a\nb\n\nc', 'Halaa<br>b<br>c'], ['a\nb', 'Halaa<br>b'], ['x\n\n- a\n  b', 'Halax<ul><li>a<br>b</li></ul>']]) {
    const ed = await openCell('Hala');
    put(ed, 'Hala');
    assert.equal(ed.commands.pasteText(text), true, text);
    assert.equal(await savedCell(ed, JSON.stringify(text)), want, JSON.stringify(text));
  }
});

test('bug_d3608qa_fr_edt_02_ac41_each_unedited_cell_keeps_its_own_source', async () => {
  const L = ['| Č | D |', '|---|---|', '| <UL><LI>Hala</LI></UL> | á |', '| <ul><li>Hala</li></ul> | ž |'];
  const ed = await openLines(L);
  put(ed, 'á', 'end', 1, 1);
  keys(ed, 'x');
  assert.deepEqual(await savedLines(ed, 'á'), [L[0], L[1], '| <UL><LI>Hala</LI></UL> | áx |', L[3]]);
});

test('bug_d3608qa_fr_edt_02_ac29_the_caret_stays_in_a_cleared_cell', async () => {
  for (const src of ['<ul><li>Hala</li><li>Sál</li></ul>', 'Hala Sál']) {
    const ed = await openCell(src);
    put(ed, 'Sál');
    assert.equal(ed.commands.tableAction('clearRow' as never), true, 'clearRow');
    keys(ed, 'x');
    assert.equal(cellAt(ed), 'p[x^]', `${src}: typed into the cleared cell`);
  }
});

test('bug_d3608qa_fr_edt_02_a_backslash_before_a_pipe_saves', async () => {
  const ed = await openCell('Hala');
  put(ed, 'Hala');
  keys(ed, '\\|x');
  await savedCell(ed, 'a backslash and a pipe');
});

test('bug_d3608qa_fr_edt_08_a_space_typed_as_code_at_a_cells_end_saves', async () => {
  for (const [open, close] of [['', ''], ['<h2>', '</h2>'], ['<ul><li>', '</li></ul>']]) for (const text of [' ', '- ', ' a']) {
    const ed = await openCell(`${open}Hala${close}`);
    put(ed, 'Hala');
    const { state } = ed.view;
    ed.view.dispatch(state.tr.insert(state.selection.from, state.schema.text(text, [state.schema.marks.code.create()])));
    assert.equal((await savedLines(ed, `${open} and code ${JSON.stringify(text)}`))[2], `| ${open}Hala\`${text}\`${close} | ž |`);
  }
});
