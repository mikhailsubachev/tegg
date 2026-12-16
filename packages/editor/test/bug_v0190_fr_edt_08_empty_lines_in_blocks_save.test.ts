// Found by a search over editing steps (2026-12-16) after the owner's report on 0.19.0: an empty line inside a quote, a
// callout or a list item (⏎ ⏎ at the end of a quoted list, a second paragraph emptied) and an empty checklist item with
// items under it made the save fail (VerifyError, "Tegg couldn't save this change safely"). An empty line lives only in
// the editor, inside a block as between blocks; the empty checklist item is written as `- [ ]`.
// FR-EDT-08 (autosave), FR-FMT-07.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { body, open, press, type, type TeggEditor } from './helpers'

const FM = '---\nid: 01JB0Z00000000000000000098\ntype: page\ntitle: Seznam\ncreated: 2026-10-01T09:00:00+02:00\nmodified: 2026-10-01T09:00:00+02:00\n---\n'

async function saved(ed: TeggEditor, text: string): Promise<string> {
  let out: string | null = null
  let err: unknown = null
  try { out = await ed.save() } catch (e) { err = e }
  assert.equal(err, null, `the save is verified, not refused: ${String(err)}`)
  return body(out ?? FM + text)
}
async function atEnd(text: string): Promise<TeggEditor> {
  const ed = await open(FM + text)
  ;(ed as any).editor.commands.focus('end')
  return ed
}

for (const [name, text] of [
  ['quoted_list', '> - Úkol\n> - Druhý\n'],
  ['spaced_quoted_list', '> - Úkol\n>\n> - Druhý\n'],
  ['callout_list', '> [!note] Titulek\n> - Úkol\n'],
] as const) {
  test(`bug_v0190_fr_edt_08_an_empty_line_after_a_${name}_saves`, async () => {
    const ed = await atEnd(text)
    press(ed, 'Enter')
    press(ed, 'Enter')
    assert.equal(await saved(ed, text), text, 'nothing to write for the empty line')
    type(ed, 'Dál')
    // (A changed callout is written with an empty line after its title, as after any edit.)
    assert.equal(await saved(ed, text), `${text.replace('Titulek\n', 'Titulek\n>\n')}>\n> Dál\n`, 'written once it has text')
  })
}

test('bug_v0190_fr_edt_08_an_emptied_second_paragraph_of_an_item_saves', async () => {
  const text = '- [ ] Úkol\n\n  b\n- [ ] Další\n'
  const ed = await open(FM + text)
  let at = -1
  ed.view.state.doc.descendants((n: any, p: number) => { if (n.isText && n.text === 'b') at = p })
  ed.view.dispatch(ed.view.state.tr.delete(at, at + 1))
  assert.equal(await saved(ed, text), '- [ ] Úkol\n- [ ] Další\n')
  ed.view.dispatch(ed.view.state.tr.insertText('c', at))
  assert.equal(await saved(ed, text), '- [ ] Úkol\n\n  c\n- [ ] Další\n')
})

test('bug_v0190_fr_edt_08_the_first_line_of_a_callout_cleared_saves', async () => {
  const text = '> [!note] Titulek\n> a\n>\n> - b\n'
  const ed = await open(FM + text)
  let at = -1
  ed.view.state.doc.descendants((n: any, p: number) => { if (n.isText && n.text === 'a') at = p })
  ed.view.dispatch(ed.view.state.tr.delete(at, at + 1))
  assert.equal(await saved(ed, text), '> [!note] Titulek\n>\n> - b\n')
  const line = ed.view.state.doc.resolve(at)
  const removed = await open(FM + text)
  removed.view.dispatch(removed.view.state.tr.delete(line.before(), line.after() + 1))
  assert.equal(await saved(removed, text), '> [!note] Titulek\n>\n> - b\n', 'the line removed altogether')
  ed.view.dispatch(ed.view.state.tr.insertText('c', at))
  assert.equal(await saved(ed, text), '> [!note] Titulek\n> c\n>\n> - b\n')
})

for (const box of [' ', 'x']) {
  test(`bug_v0190_fr_edt_08_an_empty_checklist_item_with_items_under_it_saves_${box === 'x' ? 'checked' : 'open'}`, async () => {
    const text = `- [ ] A\n- [${box}] B\n  - [ ] C\n`
    const ed = await open(FM + text)
    let at = -1
    ed.view.state.doc.descendants((n: any, p: number) => { if (n.isText && n.text === 'B') at = p })
    ed.view.dispatch(ed.view.state.tr.delete(at, at + 1))
    const out = await saved(ed, text)
    assert.equal(out, `- [ ] A\n- [${box}]\n  - [ ] C\n`)
    const again = await open(FM + out)
    const item = again.view.state.doc.child(0).child(1)
    assert.deepEqual([item.attrs.checked, item.child(0).content.size, item.child(1).textContent], [box === 'x', 0, 'C'], 'reads back as the empty checklist item')
  })
}

// Text cleared to be typed again: the item keeps the items under it, the quote stays a quote.
for (const [name, text, word, written] of [
  ['a_parent_item', '- A\n- B\n  - C\n', 'B', '- A\n-\n  - C\n'],
  ['the_only_parent_item', '- B\n  - C\n', 'B', '-\n  - C\n'],
  ['a_spaced_parent_item', '- A\n- B\n\n  - C\n', 'B', '- A\n-\n  - C\n'],
  ['a_parent_item_of_two_lists', '- B\n\n  - C\n\n  1. D\n', 'B', '-\n  - C\n  1. D\n'],
  ['a_numbered_parent_item', '1. A\n2. B\n   1. C\n', 'B', '1. A\n2.\n   1. C\n'],
  ['a_quote', 'A\n\n> B\n', 'B', 'A\n\n>\n'],
] as const) {
  test(`bug_v0190_fr_edt_08_${name}_cleared_saves_and_reopens_editable`, async () => {
    const ed = await open(FM + text)
    let at = -1
    ed.view.state.doc.descendants((n: any, p: number) => { if (n.isText && n.text === word) at = p })
    ed.view.dispatch(ed.view.state.tr.delete(at, at + 1))
    // The blank line under the item isn't written (it would end the item), so its hidden flag isn't compared.
    const shown = (e: TeggEditor) => JSON.stringify(e.view.state.doc.toJSON().content).replace(/"spread":(true|false)/g, '')
    const shape = shown(ed)
    const out = await saved(ed, text)
    assert.equal(out, written)
    const again = await open(FM + out)
    assert.equal(shown(again), shape, 'reads back as what was shown')
    assert.deepEqual(again.readonlyBlocks(), [], 'and can be edited')
    assert.equal(await again.save(), null, 'opening it writes nothing')
  })
}

test('bug_v0190_fr_fmt_07_files_with_empty_items_and_quotes_open_unchanged', async () => {
  for (const text of ['>\n', '> a\n>\n>\n> b\n', '-\n- a\n', '- [ ]\n  - [ ] C\n', '- [ ]\n\n  b\n', '> [!note]\n>\n']) {
    const ed = await open(FM + text)
    assert.equal(await ed.save(), null, `opening and saving writes nothing: ${JSON.stringify(text)}`)
  }
})
