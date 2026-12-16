// Owner report on 0.19.0 (2026-12-16, phone): two checklist items, an empty line, then one more item being typed: the
// note showed "Tegg couldn't save this change safely" (VerifyError). The list had a blank line between items in the
// file, so it reads as loose; split in two, each half keeps that flag, but a one-item list is never loose when read
// back, and the verification refused the save.
// FR-EDT-08 (autosave), FR-FMT-07.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { body, caret, open, press, type, type TeggEditor } from './helpers'

const FM = '---\nid: 01JB0Z00000000000000000098\ntype: quick-note\ntitle: Seznam\ncreated: 2026-10-01T09:00:00+02:00\nmodified: 2026-10-01T09:00:00+02:00\n---\n'

async function saved(ed: TeggEditor): Promise<string> {
  let out: string | null = null
  let err: unknown = null
  try { out = await ed.save() } catch (e) { err = e }
  assert.equal(err, null, `the save is verified, not refused: ${String(err)}`)
  assert.ok(out !== null, 'saved')
  return body(out!)
}

for (const [name, text, marker] of [
  ['checklist', '- [ ] Úkol\n- [ ] Druhý\n\n- [ ] Třetí\n', '* [ ] '],
  ['bulleted', '- Úkol\n- Druhý\n\n- Třetí\n', '* '],
  ['numbered', '1. Úkol\n2. Druhý\n\n3. Třetí\n', null],
] as const) {
  test(`bug_v0190_fr_edt_08_the_last_item_of_a_split_spaced_${name}_list_is_edited_and_saves`, async () => {
    const ed = await open(FM + text)
    // The caret at the end of the second item: ⏎ ⏎ splits the list with an empty line.
    let end = 0
    ed.view.state.doc.descendants((n: any, p: number) => { if (n.isTextblock && n.textContent === 'Druhý') end = p + 1 + n.content.size })
    ;(ed as any).editor.commands.setTextSelection(end)
    press(ed, 'Enter')
    press(ed, 'Enter')
    assert.equal(ed.view.state.doc.childCount, 3, 'a list, an empty line, a list')
    caret(ed, 2)
    type(ed, ' x')
    const out = await saved(ed)
    const untouched = text.slice(0, text.indexOf('\n\n'))
    assert.ok(out.startsWith(untouched + '\n\n'), `the untouched items keep their bytes: ${JSON.stringify(out)}`)
    if (marker !== null) assert.equal(out, `${untouched}\n\n${marker}Třetí x\n`)
    const again = await open(FM + out)
    assert.deepEqual(again.view.state.doc.content.content.map((n: any) => n.textContent), ['ÚkolDruhý', 'Třetí x'], 'reads back as two lists')
  })
}

test('bug_v0190_fr_edt_08_a_spaced_list_cut_down_to_one_edited_item_saves', async () => {
  const ed = await open(FM + '- [ ] Úkol\n\n- [ ] B\n')
  ;(ed as any).editor.commands.focus('end')
  const { from } = ed.view.state.selection
  ed.view.dispatch(ed.view.state.tr.delete(from - 1, from)) // "B" deleted
  press(ed, 'Backspace') // the empty item leaves the list
  press(ed, 'Backspace') // the empty line goes
  type(ed, 'x')
  assert.equal(await saved(ed), '- [ ] Úkolx\n')
})
