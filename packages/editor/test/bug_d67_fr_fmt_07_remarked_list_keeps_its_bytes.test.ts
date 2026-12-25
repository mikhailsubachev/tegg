// Found by the push gate's property run (seed 520959329, FR-FMT-07 AC-15): when two same-marker lists meet, D-67 lets the
// save change one list's marker and nothing else, but the re-marked list was rendered anew, so its nesting went from
// four spaces to two and its other source forms were normalized too. Only the marker characters change now.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { body, open } from './helpers'

const FRONT = '---\nid: 01JB5A0000000000000000D067\ntype: page\ntitle: Seznamy\nmodified: 2026-10-01T09:00:00+02:00\n---\n'

/** Deletes the top-level block `index` as the block menu does and returns the saved body. */
async function without(text: string, index: number): Promise<string> {
  const ed = await open(FRONT + text)
  assert.equal((ed as any).commands.deleteBlocksAt?.(index) ?? removeBlock(ed, index), true, 'the block is deleted')
  const out = await ed.save()
  assert.ok(out !== null, 'saved')
  // What the editor shows is what the file means.
  const kinds = (e: any) => { const k: string[] = []; e.editor.state.doc.forEach((n: any) => k.push(`${n.type.name}:${n.textContent}`)); return k }
  assert.deepEqual(kinds(await open(out!)), kinds(ed), 'the lists read back as they are shown')
  return await body(out!)
}
function removeBlock(ed: any, index: number): boolean {
  const { state, view } = ed.editor
  let from = 0
  for (let i = 0; i < index; i++) from += state.doc.child(i).nodeSize
  view.dispatch(state.tr.delete(from, from + state.doc.child(index).nodeSize))
  return true
}

const CASES: [name: string, list: string, remarked: string][] = [
  ['nesting of four spaces', '* star\n    * nested\n        * deeper\n* second', '- star\n    - nested\n        - deeper\n- second'],
  ['spaces after the marker', '-   wide\n\n    second paragraph\n-   next', '*   wide\n\n    second paragraph\n*   next'],
  ['other source forms', '- __bold__ a _kurzíva_\n- line  \n  break\n- lazy\nline', '* __bold__ a _kurzíva_\n* line  \n  break\n* lazy\nline'],
  ['an NFD word', '- c\u030cas\n- dva', '* c\u030cas\n* dva'],
  ['marker-like text in code', '- a\n  ```\n  - code\n  ```\n- b', '* a\n  ```\n  - code\n  ```\n* b'],
  ['a checklist', '- [ ] jedna\n    - pod\n- [x] dva', '* [ ] jedna\n    * pod\n* [x] dva'],
  ['neighbours one level down', '- a\n    - x\n    * y\n- b', '* a\n    - x\n    * y\n* b'],
  ['an ordered list', '1. jedna\n    1. pod\n1. dva', '1) jedna\n    1) pod\n1) dva'],
]

for (const [name, list, remarked] of CASES) {
  test(`bug_d67_fr_fmt_07_only_the_marker_changes_${name.replace(/ /g, '_')}`, async () => {
    const saved = await without(`${list}\n\nOddělovač.\n\n${list}\n`, 1)
    const ok = [`${remarked}\n\n${list}\n`, `${list}\n\n${remarked}\n`]
    assert.ok(ok.includes(saved.replace(/^\n+/, '')), `one list has another marker, every other byte stays: ${JSON.stringify(saved)}`)
  })
}

test('bug_d67_fr_fmt_07_a_heading_right_above_the_list_stays_there', async () => {
  const saved = await without('# Nadpis\n- jedna\n- dva\n\nOddělovač.\n\n- tři\n', 2)
  assert.ok(saved.includes('# Nadpis\n- jedna\n- dva\n\n* tři\n') || saved.includes('# Nadpis\n* jedna\n* dva\n\n- tři\n'), `no blank line is added: ${JSON.stringify(saved)}`)
})

test('bug_d67_fr_fmt_07_windows_line_ends_stay', async () => {
  const saved = await without('- a\r\n    - b\r\n\r\nX.\r\n\r\n- a\r\n    - b\r\n', 1)
  assert.ok(saved.includes('* a\r\n    * b\r\n\r\n- a\r\n    - b\r\n') || saved.includes('- a\r\n    - b\r\n\r\n* a\r\n    * b\r\n'), JSON.stringify(saved))
})
