// Lists and headings in a table cell (D-3608): what FR-EDT-02 AC-41, AC-43 and AC-44 ask to stay as it is. These hold
// before the build too, so they are not in table_cells_lists.ac.test.ts (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { open } from './helpers';
import { HEAD, cellAt, keys, openCell, put, putEmpty, savedCell } from './cell-blocks';

test('fr_edt_02_ac41_guard_tags_that_do_not_match_stay_source', async () => {
  for (const [src, want] of [
    ['<ul class="x"><li>Hala</li></ul>', 'p[{<ul class="x">}{<li>}Hala{</li>}{</ul>}]'],
    ['<h2 id="p">Plán</h2>', 'p[{<h2 id="p">}Plán{</h2>}]'],
    ['<ul><li>Hala', 'p[{<ul>}{<li>}Hala]'],
    ['<ul>Hala<li>Sál</li></ul>', 'p[{<ul>}Hala{<li>}Sál{</li>}{</ul>}]'],
    ['<h2><ul><li>Hala</li></ul></h2>', 'p[{<h2>}{<ul>}{<li>}Hala{</li>}{</ul>}{</h2>}]'],
  ]) {
    const ed = await openCell(src);
    assert.equal(cellAt(ed), want, src);
    assert.equal(await ed.save(), null, `${src}: nothing written`);
    put(ed, src.includes('Hala') ? 'Hala' : 'Plán');
    keys(ed, 'X');
    assert.equal(await savedCell(ed, src), src.replace(/Hala|Plán/, '$&X'), `${src}: an edit keeps the tags`);
  }
});

test('fr_edt_02_ac41_guard_outside_a_table_nothing_changes', async () => {
  const text = `${HEAD}Úvod <ul><li>Hala</li></ul>\n`;
  const ed = await open(text);
  assert.equal(ed.view.dom.textContent, 'Úvod <ul><li>Hala</li></ul>', 'shown as source');
  assert.equal(ed.view.dom.querySelector('ul, li'), null, 'no list');
  assert.equal(await ed.save(), null, 'nothing written');
});

test('fr_edt_02_ac43_guard_other_shortcuts_and_the_middle_of_a_line_stay_text', async () => {
  for (const typed of ['[ ] x', '> x', 'Hala - x', 'Hala # x']) {
    const ed = await openCell('');
    putEmpty(ed);
    keys(ed, typed);
    assert.equal(cellAt(ed), `p[${typed}^]`, typed);
    await savedCell(ed, typed);
  }
});

test('fr_edt_02_ac44_guard_backspace_at_the_start_of_a_cell_changes_nothing', async () => {
  const ed = await openCell('Hala');
  put(ed, 'Hala', 'start');
  keys(ed, '⌫');
  assert.equal(cellAt(ed), 'p[^Hala]');
  assert.equal(await ed.save(), null, 'nothing written');
});
