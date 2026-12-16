// Found in the QA review of PR #232 (2026-12-16): a list item with a blank line between its two paragraphs is "spread".
// ⏎ at its end gives the new item the same flag, and deleting or joining the second paragraph leaves it behind; an item
// with one block never reads back as spread, so the save was refused (VerifyError, "Tegg couldn't save this change
// safely"). FR-EDT-08 (autosave), FR-FMT-07.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { body, open, press, type, type TeggEditor } from './helpers'
import { comparable } from '../src/sourceDoc'

const FM = '---\nid: 01JB0Z00000000000000000098\ntype: page\ntitle: Seznam\ncreated: 2026-10-01T09:00:00+02:00\nmodified: 2026-10-01T09:00:00+02:00\n---\n'

async function saved(ed: TeggEditor): Promise<string> {
  let out: string | null = null
  let err: unknown = null
  try { out = await ed.save() } catch (e) { err = e }
  assert.equal(err, null, `the save is verified, not refused: ${String(err)}`)
  assert.ok(out !== null, 'saved')
  return body(out!)
}
async function atEnd(text: string): Promise<TeggEditor> {
  const ed = await open(FM + text)
  ;(ed as any).editor.commands.focus('end')
  return ed
}

for (const [name, text, added] of [
  ['bulleted', '- Úkol\n\n  popis\n', '- Další\n'],
  ['checklist', '- [ ] Úkol\n\n  popis\n', '- [ ] Další\n'],
  ['numbered', '1. Úkol\n\n   popis\n', '2. Další\n'],
] as const) {
  test(`bug_v0190_fr_edt_08_enter_after_a_two_paragraph_${name}_item_saves`, async () => {
    const ed = await atEnd(text)
    press(ed, 'Enter')
    type(ed, 'Další')
    assert.equal(await saved(ed), text + added)
  })
}

test('bug_v0190_fr_edt_08_the_second_paragraph_of_an_item_deleted_saves', async () => {
  const ed = await atEnd('- První\n- Úkol\n\n  b\n')
  const { from } = ed.view.state.selection
  ed.view.dispatch(ed.view.state.tr.delete(from - 1, from))
  ed.view.dispatch(ed.view.state.tr.join(ed.view.state.selection.$from.before()))
  assert.equal(await saved(ed), '- První\n- Úkol\n')
})

test('bug_v0190_fr_fmt_07_only_the_spacing_flag_is_ignored_by_the_verification', () => {
  const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
  const item = (checked: boolean | null, spread: boolean, ...texts: string[]) => ({ type: 'listItem', attrs: { checked, spread }, content: texts.map(p) })
  const list = (spread: boolean, ...items: any[]) => ({ type: 'bulletList', attrs: { spread }, content: items })
  const base = comparable(list(false, item(false, false, 'a', 'b'), item(null, false, 'c')))
  assert.deepEqual(comparable(list(true, item(false, true, 'a', 'b'), item(null, true, 'c'))), base, 'blank lines only')
  for (const [why, other] of [
    ['a box', list(false, item(true, false, 'a', 'b'), item(null, false, 'c'))],
    ['a missing block', list(false, item(false, false, 'a'), item(null, false, 'c'))],
    ['a missing item', list(false, item(false, false, 'a', 'b'))],
    ['text', list(false, item(false, false, 'a', 'b'), item(null, false, 'd'))],
    ['the kind of list', { ...list(false, item(false, false, 'a', 'b'), item(null, false, 'c')), type: 'orderedList' }],
  ] as const) assert.notDeepEqual(comparable(other as any), base, `${why} is still compared`)
})

test('bug_v0190_fr_edt_08_an_empty_last_item_after_a_nested_list_in_a_quote_saves', async () => {
  const ed = await atEnd('> - a\n>\n> - b\n')
  ;(ed as any).commands.indent()
  press(ed, 'Enter')
  press(ed, 'Enter')
  assert.equal(await saved(ed), '> - a\n>   - b\n>\n> -\n')
})
