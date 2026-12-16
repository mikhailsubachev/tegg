// QA review of the blank-line save fixes (2026-12-16): the rules for empty lines must never reach what the user didn't
// touch. An edit in one item or line leaves its neighbours' bytes alone, however unusual they are.
// FR-FMT-07, FR-SYN-06, FR-EDT-08, FR-CNV-01.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { body, corpus, open, type TeggEditor } from './helpers'
import { writable } from '../src/sourceDoc'

const FM = '---\nid: 01JB0Z00000000000000000098\ntype: page\ntitle: Seznam\ncreated: 2026-10-01T09:00:00+02:00\nmodified: 2026-10-01T09:00:00+02:00\n---\n'

function replace(ed: TeggEditor, word: string, by: string) {
  let at = -1
  ed.view.state.doc.descendants((n: any, p: number) => { if (n.isText && n.text === word) at = p })
  assert.ok(at >= 0, `"${word}" is editable text`)
  ed.view.dispatch(ed.view.state.tr.insertText(by, at, at + word.length))
}
async function edited(text: string, word: string, by: string): Promise<string> {
  const ed = await open(FM + text)
  replace(ed, word, by)
  let out: string | null = null
  let err: unknown = null
  try { out = await ed.save() } catch (e) { err = e }
  assert.equal(err, null, `the save is verified, not refused: ${String(err)}`)
  return body(out!)
}

for (const [name, text] of [
  ['a_no_break_space_line_in_an_item', '- a\n\n  &nbsp;\n\n  b\n- y\n'],
  ['an_empty_box_over_a_list_starting_at_2', '- [ ]\n\n  2. x\n- y\n'],
  ['an_empty_box_over_a_numbered_list', '- [ ]\n\n  1. x\n- y\n'],
  ['an_empty_box_over_an_empty_item', '- [ ]\n\n  -\n    - c\n- y\n'],
  ['an_empty_box_over_a_paragraph', '- [ ]\n\n  b\n- y\n'],
  ['items_that_hold_only_a_list', '- - - c\n- y\n'],
  ['an_item_that_holds_only_an_empty_item', '- -\n- y\n'],
] as const) {
  test(`bug_v0190_fr_fmt_07_editing_next_to_${name}_keeps_it`, async () => {
    assert.equal(await edited(text, 'y', 'yy'), text.replace(/y\n$/, 'yy\n'))
  })
}

test('bug_v0190_fr_fmt_07_a_no_break_space_line_in_a_quote_is_kept', async () => {
  const out = await edited('> a\n>\n> &nbsp;\n>\n> b\n', 'b', 'bb')
  assert.match(out, /^> a\n>\n> (&nbsp;|\u00a0)\n>\n> bb\n$/)
})

for (const typed of ['[ ]', '[x]']) {
  test(`bug_v0190_fr_edt_08_the_text_${typed === '[ ]' ? 'open' : 'checked'}_box_typed_in_a_parent_item_saves_as_text`, async () => {
    const out = await edited('- B\n  - C\n', 'B', typed)
    assert.equal(out, `- \\${typed}\n  - C\n`)
    const again = await open(FM + out)
    const item = again.view.state.doc.child(0).child(0)
    assert.deepEqual([item.attrs.checked, item.child(0).textContent], [null, typed], 'it stays text')
  })
}

test('bug_v0190_fr_fmt_07_nothing_a_file_holds_is_left_out_of_a_save', async () => {
  let blocks = 0
  for (const [file, text] of corpus()) {
    let ed: TeggEditor
    try { ed = await open(text) } catch { continue }
    ed.view.state.doc.forEach((n: any) => {
      if (n.type.name === 'rawBlock') return
      blocks++
      assert.ok(writable(n).eq(n), `${file}: ${JSON.stringify(n.toJSON()).slice(0, 300)}`)
    })
    ed.destroy()
  }
  assert.ok(blocks > 100, `blocks checked: ${blocks}`)
})

// The item "convert to object" takes is the one holding the caret, though the editor shows lines the file doesn't have.
async function unitAt(ed: any, word: string): Promise<string | null> {
  let at = -1
  ed.view.state.doc.descendants((n: any, p: number) => { if (n.isText && n.text === word) at = p + 1 })
  ed.editor.commands.setTextSelection(at)
  const u = ed.conversionUnit()
  return u === null ? null : ed.text().slice(u.from, u.to)
}
test('bug_v0190_fr_cnv_01_the_item_under_an_empty_parent_is_converted', async () => {
  const ed: any = await open(FM + '-\n  - C\n')
  assert.equal(await unitAt(ed, 'C'), '  - C')
})
test('bug_v0190_fr_cnv_01_the_item_after_an_empty_line_is_converted', async () => {
  const ed: any = await open(FM + '- a\n\n  e\n\n  - c\n\n  1. d\n')
  replace(ed, 'e', '')
  assert.equal(await unitAt(ed, 'c'), '  - c')
})

// Other editors (Obsidian) leave a space after the box of an item without text: it is still an empty checklist item.
for (const [name, text, checked] of [
  ['open', '- [ ] \n- y\n', false],
  ['checked', '- [x] \n- y\n', true],
  ['with_items_under_it', '- [ ] \n  - [ ] C\n- y\n', false],
  ['crlf', '- [ ] \r\n- y\r\n', false],
] as const) {
  test(`bug_v0190_fr_edt_02_an_empty_box_with_a_trailing_space_is_a_checklist_item_${name}`, async () => {
    const fm = text.includes('\r') ? FM.replace(/\n/g, '\r\n') : FM
    const ed = await open(fm + text)
    const item = ed.view.state.doc.child(0).child(0)
    assert.deepEqual([item.attrs.checked, item.child(0).content.size], [checked, 0], 'an empty checklist item')
    assert.equal(await ed.save(), null, 'opening it writes nothing')
    replace(ed, 'y', 'yy')
    assert.equal(await body((await ed.save())!), text.replace(/y(\r?\n)$/, 'yy$1'), 'an edit next to it keeps its space')
  })
}
