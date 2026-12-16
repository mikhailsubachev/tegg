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

test('bug_v0190_fr_fmt_07_the_spacing_flag_is_still_compared_where_it_is_written', () => {
  const p = { type: 'paragraph', content: [{ type: 'text', text: 'a' }] }
  const item = (spread: boolean, n: number) => ({ type: 'listItem', attrs: { checked: null, spread }, content: Array.from({ length: n }, () => p) })
  const list = (spread: boolean, n: number) => ({ type: 'bulletList', attrs: { spread }, content: Array.from({ length: n }, () => item(false, 1)) })
  assert.deepEqual(comparable(item(true, 1)), comparable(item(false, 1)))
  assert.notDeepEqual(comparable(item(true, 2)), comparable(item(false, 2)))
  assert.deepEqual(comparable(list(true, 1)), comparable(list(false, 1)))
  assert.notDeepEqual(comparable(list(true, 2)), comparable(list(false, 2)))
})
