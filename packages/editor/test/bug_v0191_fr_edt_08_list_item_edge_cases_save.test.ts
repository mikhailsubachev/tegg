// The editing cases left after 0.19.1 (found by the search over editing steps, 2026-12-16): a save was refused, rewrote
// list markers, or left out a line of text. FR-EDT-08 (autosave), FR-FMT-07, FR-SYN-06; D-1428, D-3334, D-3335.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { body, open, type TeggEditor } from './helpers'

const FM = '---\nid: 01JB0Z00000000000000000099\ntype: page\ntitle: Seznam\ncreated: 2026-10-01T09:00:00+02:00\nmodified: 2026-10-01T09:00:00+02:00\n---\n'

async function saved(ed: TeggEditor, text: string): Promise<string> {
  let out: string | null = null
  let err: unknown = null
  try { out = await ed.save() } catch (e) { err = e }
  assert.equal(err, null, `the save is verified, not refused: ${String(err)}`)
  return body(out ?? FM + text)
}
function find(ed: TeggEditor, word: string): number {
  let at = -1
  ed.view.state.doc.descendants((n: any, p: number) => { if (n.isText && n.text === word) at = p })
  assert.ok(at >= 0, `"${word}" is editable text`)
  return at
}
const replace = (ed: TeggEditor, word: string, by: string) => {
  const at = find(ed, word)
  const tr = ed.view.state.tr
  ed.view.dispatch(by ? tr.insertText(by, at, at + word.length) : tr.delete(at, at + word.length))
  return at
}

// An item's text cleared while a block other than a list is under it: a bare marker over the block, as over a list
// (D-3335). Such items (`- > q` too) open editable, with an empty line for the text (as D-3337's items with a list).
for (const [name, text, written] of [
  ['a_quote', '- A\n- B\n  > q\n- C\n', '- A\n-\n  > q\n- C\n'],
  ['code', '- A\n- B\n  ```js\n  if (a)\n    b\n  ```\n- C\n', '- A\n-\n  ```js\n  if (a)\n    b\n  ```\n- C\n'],
  ['a_quote_in_a_numbered_item', '1. A\n2. B\n   > q\n', '1. A\n2.\n   > q\n'],
  ['a_quote_and_a_list', '- B\n  > q\n\n  - c\n', '-\n  > q\n\n  - c\n'],
  ['a_quote_and_a_paragraph', '- B\n\n  > q\n\n  c\n', '-\n  > q\n\n  c\n'],
  ['a_table', '- B\n\n  | a |\n  | --- |\n  | b |\n', '-\n  | a |\n  | - |\n  | b |\n'],
  ['a_heading', '- B\n  # h\n', '-\n  # h\n'],
] as const) {
  test(`bug_v0191_fr_edt_08_an_item_cleared_over_${name}_saves`, async () => {
    const ed = await open(FM + text)
    const at = replace(ed, 'B', '')
    const out = await saved(ed, text)
    assert.equal(out, written)
    const again = await open(FM + out)
    assert.deepEqual(again.readonlyBlocks(), [], 'it can still be edited')
    assert.equal(again.view.state.doc.textContent, ed.view.state.doc.textContent, 'no text is lost')
    assert.equal(await again.save(), null, 'opening it writes nothing')
    ed.view.dispatch(ed.view.state.tr.insertText('B', at))
    const back = await open(FM + await saved(ed, text))
    assert.equal(back.view.state.doc.textContent, ed.view.state.doc.textContent, 'text typed again is written')
  })
}

test('bug_v0191_fr_fmt_07_an_item_that_holds_only_a_quote_opens_editable_and_keeps_its_bytes', async () => {
  for (const [text, after] of [
    ['- > q\n- y\n', '- > q\n- yy\n'],
    ['- ```js\n  x\n  ```\n- y\n', '- ```js\n  x\n  ```\n- yy\n'],
    ['1. # h\n2. y\n', '1. # h\n2. yy\n'],
  ] as const) {
    const ed = await open(FM + text)
    assert.deepEqual(ed.readonlyBlocks(), [], `${JSON.stringify(text)} is editable`)
    assert.equal(await ed.save(), null, 'opening it writes nothing')
    replace(ed, 'y', 'yy')
    assert.equal(await saved(ed, text), after, 'an edit next to it leaves it alone')
  }
})

// A numbered list that doesn't start at 1 can't follow text directly (it reads as more text): a blank line goes between.
for (const [name, text, from, to, written] of [
  ['a_start_other_than_1', '- a\n  1. x\n  2. y\n', 'start', '3', '- a\n\n  3. x\n  4. y\n'],
  ['a_removed_paragraph', '- a\n\n  b\n\n  3. x\n- c\n', 'b', '', '- a\n\n  3. x\n- c\n'],
  ['a_checklist_item', '- [ ] a\n\n  b\n\n  0. x\n', 'b', '', '- [ ] a\n\n  0. x\n'],
] as const) {
  test(`bug_v0191_fr_edt_08_a_numbered_list_under_text_saves_${name}`, async () => {
    const ed = await open(FM + text)
    if (from === 'start') {
      let pos = -1
      ed.view.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'orderedList') pos = p })
      ed.view.dispatch(ed.view.state.tr.setNodeAttribute(pos, 'start', Number(to)))
    } else replace(ed, from, to)
    const out = await saved(ed, text)
    assert.equal(out, written)
    assert.equal(await (await open(FM + out)).save(), null, 'opening it writes nothing')
  })
}
test('bug_v0191_fr_edt_08_a_numbered_list_moved_under_text_saves', async () => {
  // The item holding the list is joined: its tight parent now has text right above `3.`.
  const text = '- a\n-\n  3. x\n- c\n'
  const ed = await open(FM + text)
  const item = ed.view.state.doc.child(0).child(1)
  let at = -1
  ed.view.state.doc.descendants((n: any, p: number) => { if (n === item) at = p })
  ed.view.dispatch(ed.view.state.tr.insertText('b', at + 2))
  assert.equal(await saved(ed, text), '- a\n- b\n\n  3. x\n- c\n')
})

// Text right after a quote, a list or a table would read as part of it: a blank line goes between, and nowhere else.
for (const [name, text, word, written] of [
  ['a_quote', '- a\n  > q\n- c\n', 'q', '- a\n  > q\n\n  x\n- c\n'],
  ['a_quote_in_an_item_without_text', '- > q\n- c\n', 'q', '-\n  > q\n\n  x\n- c\n'],
  ['a_list', '- a\n  - b\n- c\n', 'b', '- a\n  - b\n\n  x\n- c\n'],
  ['code', '- a\n  ```\n  q\n  ```\n- c\n', 'q', '- a\n  ```\n  q\n  ```\n  x\n- c\n'],
] as const) {
  test(`bug_v0191_fr_edt_08_text_after_${name}_in_an_item_saves`, async () => {
    const ed = await open(FM + text)
    const $at = ed.view.state.doc.resolve(find(ed, word))
    const end = $at.after(3) // the block under the item's text
    const x = ed.view.state.schema.nodes.paragraph.create(null, ed.view.state.schema.text('x'))
    ed.view.dispatch(ed.view.state.tr.insert(end, x))
    const out = await saved(ed, text)
    assert.equal(out, written)
    const again = await open(FM + out)
    assert.deepEqual([again.view.state.doc.child(0).child(0).lastChild.textContent, again.readonlyBlocks()], ['x', []])
  })
}

// The list's marker is what the file has, also when its first item has no text.
for (const [name, text, written] of [
  ['star', '*\n* b\n* c\n', '* a\n* b\n* c\n'],
  ['plus', '+\n+ b\n', '+ a\n+ b\n'],
  ['parenthesis', '1)\n2) b\n', '1) a\n2) b\n'],
] as const) {
  test(`bug_v0191_fr_fmt_07_typing_in_an_empty_first_item_keeps_the_marker_${name}`, async () => {
    const ed = await open(FM + text)
    ed.view.dispatch(ed.view.state.tr.insertText('a', 3))
    assert.equal(await saved(ed, text), written)
  })
  test(`bug_v0191_fr_fmt_07_moving_text_in_a_list_with_an_empty_first_item_keeps_the_marker_${name}`, async () => {
    const ed = await open(FM + text)
    replace(ed, 'b', 'bb')
    ed.view.dispatch(ed.view.state.tr.insertText('a', 3))
    assert.equal(await saved(ed, text), written.replace('b', 'bb'))
  })
}

// D-3334 for a line of the note itself: a no-break space is text (⌥Space types one), so the line is written.
test('bug_v0191_fr_edt_08_a_line_with_only_a_no_break_space_is_written', async () => {
  const text = 'a\n\nx\n\nb\n'
  const ed = await open(FM + text)
  replace(ed, 'x', ' ')
  const out = await saved(ed, text)
  assert.match(out, /^a\n\n(&nbsp;| )\n\nb\n$/)
  const spaces = await open(FM + text)
  replace(spaces, 'x', '  ')
  assert.equal(await saved(spaces, text), 'a\n\nb\n', 'spaces alone are still nothing to write')
})

// ------------------------------------------------------------------------------------------------ convert to object

async function unitAt(ed: any, at: number): Promise<string | null> {
  ed.editor.commands.setTextSelection(at)
  const u = ed.conversionUnit()
  return u === null ? null : ed.text().slice(u.from, u.to)
}
test('bug_v0191_fr_cnv_01_below_a_line_with_only_a_no_break_space', async () => {
  for (const line of ['&nbsp;', ' ']) {
    const ed: any = await open(FM + `a\n\n${line}\n\n- b\n- c\n`)
    assert.equal(await unitAt(ed, find(ed, 'c')), '- c')
  }
})
test('bug_v0191_fr_cnv_01_among_nested_empty_items', async () => {
  // The file can't show the empty first sub-item, so `c` takes its place there: one sub-item in both, not the same one.
  const text = '- a\n  - b\n    - c\n  - d\n'
  const ed: any = await open(FM + text)
  replace(ed, 'b', '')
  assert.equal(ed.text().slice(FM.length), '- a\n  - c\n  - d\n', 'what the save writes')
  assert.equal(await unitAt(ed, find(ed, 'c')), '  - c')
  assert.equal(await unitAt(ed, find(ed, 'd')), '  - d')
  let empty = -1
  ed.view.state.doc.descendants((n: any, p: number) => { if (n.type.name === 'paragraph' && !n.content.size) empty = p + 1 })
  assert.equal(await unitAt(ed, empty), null, 'the empty item is not in the file: nothing to convert')
})
test('bug_v0191_fr_cnv_01_an_item_cleared_over_a_quote', async () => {
  const ed: any = await open(FM + '- A\n- B\n  > q\n- C\n')
  const at = replace(ed, 'B', '')
  assert.equal(await unitAt(ed, at), '-\n  > q')
  assert.equal(await unitAt(ed, find(ed, 'C')), '- C')
})
test('bug_v0191_fr_cnv_01_in_a_list_in_a_quote_in_an_item', async () => {
  const ed: any = await open(FM + '- a\n  > - x\n- y\n')
  assert.equal(await unitAt(ed, find(ed, 'x')), '- a\n  > - x')
})
test('bug_v0191_fr_cnv_01_items_on_one_line', async () => {
  const ed: any = await open(FM + '- - C\n  - D\n- y\n')
  assert.equal(await unitAt(ed, 3), '- - C\n  - D')
  assert.equal(await unitAt(ed, find(ed, 'C')), '- C')
  assert.equal(await unitAt(ed, find(ed, 'D')), '  - D')
})

// ------------------------------------------------------------------------------------------------ QA review

test('bug_v0191_fr_fmt_07_a_callout_in_an_item_stays_one_for_obsidian', async () => {
  for (const [text, written] of [
    ['- > [!note] T\n  > b\n- y\n', /^-\n  > \[!note\] T\n(  >\n)?  > bb\n- y\n$/],
    ['- a\n  > [!warning]- T\n  > b\n', /^- a\n  > \[!warning\]- T\n(  >\n)?  > bb\n$/],
    ['> q\n>\n> > [!note] T\n> > b\n', /^> q\n>\n> > \[!note\] T\n(> >\n)?> > bb\n$/],
  ] as const) {
    const ed = await open(FM + text)
    replace(ed, 'b', 'bb')
    assert.match(await saved(ed, text), written)
  }
})

test('bug_v0191_fr_edt_01_tight_text_after_a_finished_block_stays_editable', async () => {
  for (const text of [
    '- a\n  <!-- c -->\n  b\n- y\n',
    '- a\n  - b\n    ```\n    x\n    ```\n  c\n- y\n',
    '- a\n  > # h\n  c\n- y\n',
    '- a\n  >\n  x\n- y\n',
    '- a\n  - b\n  -\n  x\n- y\n',
  ]) {
    const ed = await open(FM + text)
    assert.deepEqual(ed.readonlyBlocks(), [], JSON.stringify(text))
    replace(ed, 'a', 'aa')
    assert.equal(await saved(ed, text), text.replace('- a', '- aa'))
  }
})

for (const [name, text, word, written] of [
  ['an_open_box', '- [ ] a\n- y\n', 'a', '- [ ]\n- y\n'],
  ['a_checked_box', '- [x] a\n- y\n', 'a', '- [x]\n- y\n'],
  ['a_nested_item', '- a\n  - b\n', 'b', '- a\n'],
  ['an_item', '- a\n- b\n', 'b', '- a\n-\n'],
  ['an_item_over_a_quote', '- b\n  > q\n', 'b', '-\n  > q\n'],
] as const) {
  test(`bug_v0191_fr_edt_08_only_a_space_left_in_${name}_saves`, async () => {
    const ed = await open(FM + text)
    replace(ed, word, ' ')
    assert.equal(await saved(ed, text), written)
  })
}

test('bug_v0191_fr_edt_08_a_box_toggles_next_to_code_that_shows_one', async () => {
  const text = '- - [ ] a\n- ```\n  - [ ] z\n  ```\n'
  const ed = await open(FM + text)
  let at = -1
  ed.view.state.doc.descendants((n: any, p: number) => { if (n.attrs.checked === false) at = p })
  ed.view.dispatch(ed.view.state.tr.setNodeAttribute(at, 'checked', true))
  const out = await saved(ed, text)
  assert.match(out, /\[x\] a/)
  assert.match(out, /- \[ \] z/)
})

test('bug_v0191_fr_fmt_07_crlf_items_without_text', async () => {
  const text = '* a\r\n* B\r\n  > q\r\n* c\r\n'
  const ed = await open(FM.replace(/\n/g, '\r\n') + text)
  replace(ed, 'B', '')
  assert.equal(await saved(ed, text), '* a\r\n*\r\n  > q\r\n* c\r\n')
})

for (const [name, text, nth, written] of [
  ['an_indented_list', '  - [ ] _a_\n  - [ ] b\n', 1, '  - [ ] _a_\n  - [x] b\n'],
  ['an_unevenly_indented_list', '  - [ ] _a_\n - [ ] b\n\nx\n', 1, '  - [ ] _a_\n - [x] b\n\nx\n'],
  ['a_list_with_a_box_in_code', '- [ ] _a_\n- ```\n  - [ ] z\n  ```\n', 0, '- [x] _a_\n- ```\n  - [ ] z\n  ```\n'],
  ['items_on_one_line', '- - [ ] _a_\n*\n', 0, '- - [x] _a_\n*\n'],
  ['a_list_with_a_link_named_x', '- [x](u) _b_\n- [ ] a\n', 0, '- [x](u) _b_\n- [x] a\n'],
] as const) {
  test(`bug_v0191_fr_syn_06_a_toggled_box_changes_one_character_in_${name}`, async () => {
    const ed = await open(FM + text)
    const at: number[] = []
    ed.view.state.doc.descendants((n: any, p: number) => { if (n.attrs.checked === false) at.push(p) })
    ed.view.dispatch(ed.view.state.tr.setNodeAttribute(at[nth], 'checked', true))
    assert.equal(await saved(ed, text), written)
  })
}

test('bug_v0191_fr_edt_08_a_mindmap_in_an_item_follows_its_title_line', async () => {
  for (const [text, written] of [
    ['- a\n  > [!mindmap]\n  > - x\n', '- a\n  > [!mindmap]\n  > - xx\n'],
    ['> [!mindmap] M\n> - x\n', '> [!mindmap] M\n> - xx\n'],
    ['> [!mindmap]\n>\n> 3. x\n', '> [!mindmap]\n>\n> 3. xx\n'],
    ['> [!mindmap]\n> - a\n>\n>   3. x\n', '> [!mindmap]\n> - a\n>\n>   3. xx\n'],
  ] as const) {
    const ed = await open(FM + text)
    replace(ed, 'x', 'xx')
    assert.equal(await saved(ed, text), written)
  }
})

test('bug_v0191_fr_cnv_03_a_nested_item_without_text_converts_in_the_editor', async () => {
  const text = '- a\n  - b\n  -\n    > q\n'
  const ed: any = await open(FM + text)
  ed.editor.commands.setTextSelection(find(ed, 'q'))
  const unit = ed.conversionUnit()
  assert.ok(unit)
  assert.notEqual(ed.commands.convertUnit(unit, 'T', { path: 'Pages/T.md', created: '', type: 'page', title: 'T' }), false)
  assert.equal(await saved(ed, text), '- a\n  - b\n  - ![[T]]\n')
})

test('bug_v0191_fr_edt_08_a_block_with_an_indent_keeps_it', async () => {
  for (const [head, text, typed, written] of [
    [FM, '  - a\n  - b\n\nx\n', false, '  - a\n  - bb\n\nx\n'],
    ['', '  - a\n  - b\n\nx\n', false, '  - a\n  - bb\n\nx\n'],
    [FM, ' b\n\nx\n', false, ' bb\n\nx\n'],
    [FM, '  - a\n  - c\n\nb\n', true, 'y\n\n  - a\n  - c\n\nb\n'],
  ] as const) {
    const ed = await open(head + text)
    if (typed) ed.view.dispatch(ed.view.state.tr.insert(0, ed.view.state.schema.nodes.paragraph.create(null, ed.view.state.schema.text('y'))))
    else replace(ed, 'b', 'bb')
    assert.equal(await saved(ed, text), written)
  }
})

// A block's indent: every line keeps it once, whatever is edited, and it goes along when the block moves.
for (const [name, text, word, by, written] of [
  ['table', '  | a |\n  | - |\n  | b |\n', 'b', 'c', '  | a |\n  | - |\n  | c |\n'],
  ['table_further_down', 'x\n\n  | a |\n  | - |\n  | b |\n', 'b', 'c', 'x\n\n  | a |\n  | - |\n  | c |\n'],
  ['labelled_callout', '  > **Note**\n  >\n  > a\n  >\n  > b\n', 'a', 'aa', '  > **Note**\n  >\n  > aa\n  >\n  > b\n'],
  ['list_with_one_space', ' - a\n - b\n', 'a', 'aa', ' - aa\n - b\n'],
  ['list_with_a_loose_gap', ' - a\n - b\n\n - _c_\n', 'a', 'aa', ' - aa\n - b\n\n - _c_\n'],
] as const) {
  test(`bug_v0191_fr_fmt_07_an_indented_${name}_keeps_its_other_lines`, async () => {
    const ed = await open(FM + text)
    replace(ed, word, by)
    assert.equal(await saved(ed, text), written)
  })
}
const above = (ed: any, k: number) => {
  let at = 0
  for (let i = 0; i < k; i++) at += ed.view.state.doc.child(i).nodeSize
  ed.view.dispatch(ed.view.state.tr.insert(at, ed.view.state.schema.nodes.paragraph.create(null, ed.view.state.schema.text('y'))))
}
test('bug_v0191_fr_fmt_07_indented_code_keeps_its_content_when_text_is_added_above', async () => {
  const code = '  ```js\n  x\n  ```\n'
  let ed = await open(FM + 'a\n\n' + code)
  above(ed, 1)
  assert.equal(await saved(ed, 'a\n\n' + code), 'a\n\ny\n\n' + code)
  ed = await open(FM + code)
  above(ed, 0)
  assert.equal(await saved(ed, code), 'y\n\n' + code)
  ed = await open(FM + '- a\n\nb\n\n' + code) // right under a list its indent would put it in the last item
  const p = find(ed, 'b')
  ed.view.dispatch(ed.view.state.tr.delete(p - 1, p + 2))
  assert.equal(await saved(ed, code), '- a\n\n```js\nx\n```\n')
})
test('bug_v0191_fr_fmt_07_a_byte_order_mark_is_no_line_of_its_own', async () => {
  for (const [text, written] of [['  - a\n  - b\n\nx\n', '  - a\n  - b\n\nxx\n'], ['# a\n\nx\n', '# a\n\nxx\n']] as const) {
    const ed = await open('\ufeff' + text)
    replace(ed, 'x', 'xx')
    const out = (await ed.save())!
    assert.ok(out.startsWith('\ufeff'))
    assert.ok(out.endsWith(written) && !/\n[ \t]+\n/.test(out) && (await body(out)) === written, JSON.stringify(out))
  }
})
test('bug_v0191_fr_edt_08_a_toggled_indented_list_that_gets_another_marker_saves', async () => {
  const ed = await open(FM + '- x\n\np\n\n  - [ ] a\n    - [ ] n\n')
  let at = -1
  ed.view.state.doc.descendants((n: any, q: number) => { if (n.attrs.checked === false && at < 0) at = q })
  ed.view.dispatch(ed.view.state.tr.setNodeAttribute(at, 'checked', true))
  const p = find(ed, 'p')
  ed.view.dispatch(ed.view.state.tr.delete(p - 1, p + 2))
  assert.equal(await saved(ed, ''), '- x\n\n* [x] a\n  * [ ] n\n')
})
test('bug_v0191_fr_edt_08_an_indented_list_that_comes_under_a_list_gets_no_comment', async () => {
  const ed = await open(FM + '- a\n\nx\n\n  - b\n')
  const p = find(ed, 'x')
  ed.view.dispatch(ed.view.state.tr.delete(p - 1, p + 2))
  assert.ok(!(await saved(ed, '')).includes('<!--'))
})

// The same, under anything that ends in a list, and in lists with uneven or blank lines.
const gone = (ed: any, word: string) => { const p = find(ed, word); ed.view.dispatch(ed.view.state.tr.delete(p - 1, p + word.length + 1)) }
for (const [name, text, edit, written] of [
  ['under_a_mindmap_with_a_label', '**Mindmap**\n\n- a\n\nx\n\n  b\n', (ed: any) => gone(ed, 'x'), '**Mindmap**\n\n- a\n\nb\n'],
  ['under_a_text_made_a_list', 'x\n\n  b\n', (ed: any) => { ed.editor.commands.setTextSelection(find(ed, 'x')); ed.editor.commands.toggleBulletList() }, '- x\n\nb\n'],
  ['with_sub_items_and_uneven_lines', '  - a\n    - n\n - b\n', (ed: any) => replace(ed, 'a', 'aa'), '  - aa\n    - n\n  - b\n'],
] as const) {
  test(`bug_v0191_fr_edt_08_an_indented_block_${name}_saves`, async () => {
    const ed = await open(FM + text)
    edit(ed)
    assert.equal(await saved(ed, text), written)
  })
}
test('bug_v0191_fr_syn_06_blank_lines_of_an_indented_list_stay', async () => {
  for (const [nl, text, written] of [
    ['\r\n', '  - [ ] a\r\n\r\n  - [ ] b\r\n', '  - [x] a\r\n\r\n  - [ ] b\r\n'],
    ['\n', '  - [ ] a\n  \n  - [ ] b\n', '  - [x] a\n  \n  - [ ] b\n'],
    ['\n', '  - [ ] a\n \n  - [ ] b\n', '  - [x] a\n \n  - [ ] b\n'],
  ] as const) {
    const ed = await open(FM.replace(/\n/g, nl) + text)
    let at = -1
    ed.view.state.doc.descendants((n: any, q: number) => { if (n.attrs.checked === false && at < 0) at = q })
    ed.view.dispatch(ed.view.state.tr.setNodeAttribute(at, 'checked', true))
    assert.equal(await saved(ed, text), written)
  }
  const crlf = ' - a\r\n\r\n - b\r\n'
  const ed = await open(FM.replace(/\n/g, '\r\n') + crlf)
  replace(ed, 'a', 'aa')
  assert.equal(await saved(ed, crlf), ' - aa\r\n\r\n - b\r\n')
})

test('bug_v0191_fr_edt_08_an_unevenly_indented_block_under_a_map_or_a_read_only_list_saves', async () => {
  for (const [list, block, flat] of [
    ['**Mindmap**\n\n- a\n', '  b\nc\n', 'b\nc\n'],
    ['**Mindmap**\n\n- a\n', '  ```js\n  y\n  \n  z\n  ```\n', '```js\ny\n\nz\n```\n'],
    ['1) [ ] a\n', '   b\nc\n', 'b\nc\n'],
    ['- a\n\n  <div>\n  z\n  </div>\n', '   b\nc\n', 'b\nc\n'], // read-only (`1) [ ]` can be edited since bug_d67)
    ['- a\n', '  b\nc\n', 'b\nc\n'],
  ]) {
    const ed = await open(FM + list + '\nx\n\n' + block)
    gone(ed, 'x')
    assert.equal(await saved(ed, ''), list + '\n' + flat)
  }
})
