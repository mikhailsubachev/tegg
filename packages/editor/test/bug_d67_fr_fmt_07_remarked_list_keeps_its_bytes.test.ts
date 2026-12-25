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
  const saved = await without('# Nadpis\n- jedna\n- dva\n\nOddělovač.\n\n- tři\n\nKonec.\n', 2)
  assert.ok(saved.includes('# Nadpis\n* jedna\n* dva\n\n- tři\n\nKonec.\n'), `no blank line is added: ${JSON.stringify(saved)}`)
})

test('bug_d67_fr_fmt_07_windows_line_ends_stay', async () => {
  const saved = await without('- a\r\n    - b\r\n\r\nX.\r\n\r\n- a\r\n    - b\r\n', 1)
  assert.ok(saved.includes('* a\r\n    * b\r\n\r\n- a\r\n    - b\r\n') || saved.includes('- a\r\n    - b\r\n\r\n* a\r\n    * b\r\n'), JSON.stringify(saved))
})

// An indented list that comes under another list loses its indent (it would read as part of the last item). Lines with
// less indent than the first can't lose as much, so the list must still read as it is shown (QA review, 2026-12-25).
const UNEVEN: [name: string, list: string][] = [
  ['a_deeper_item', '  - a\n- b\n  - c'],
  ['a_second_paragraph', '  - a\n- b\n\n  text'],
  ['code_after_tabs', '  - a\n\n\t\tfoo'],
  ['an_even_list', '  - a\n    - n\n  - b'],
]
/** The top-level lists with their nesting: [depth, text] of every text block. */
const nesting = (ed: any) => { const out: unknown[] = []; ed.editor.state.doc.descendants((n: any, _p: number, _q: any) => { if (n.isTextblock) { let d = 0; ed.editor.state.doc.nodesBetween(_p, _p + 1, (m: any) => { if (m.type.name === 'listItem') d++ }); out.push([n.type.name, d, n.textContent]) } }); return out }
for (const [name, list] of UNEVEN) for (const above of ['', '# H\n\n']) {
  test(`bug_d67_fr_fmt_07_an_indented_list_keeps_its_levels_${name}${above ? '_under_a_heading' : ''}`, async () => {
    const ed = await open(`${FRONT}${above}- x\n\nSep.\n\n${list}\n`)
    removeBlock(ed, above ? 2 : 1)
    const shown = nesting(ed)
    const out = await ed.save()
    assert.deepEqual(nesting(await open(out!)), shown, JSON.stringify(await body(out!)))
    if (name === 'an_even_list') assert.match(await body(out!), /[-*] a\n {2}[-*] n\n[-*] b\n/)
  })
}
test('bug_d67_fr_fmt_07_an_indented_list_with_a_toggled_box_saves', async () => {
  const ed = await open(`${FRONT}# H\n\n- x\n\nSep.\n\n  - [ ] a\n- [ ] b\n  - [ ] c\n`)
  let at = -1
  ed.view.state.doc.descendants((n: any, q: number) => { if (n.attrs.checked === false && at < 0) at = q })
  ed.view.dispatch(ed.view.state.tr.setNodeAttribute(at, 'checked', true))
  removeBlock(ed, 2)
  const shown = nesting(ed)
  const out = await ed.save()
  assert.deepEqual(nesting(await open(out!)), shown, JSON.stringify(await body(out!)))
  assert.match(out!, /\[x\] a/)
})
test('bug_d67_fr_fmt_07_three_lists_change_one_marker', async () => {
  const saved = await without('- a\n\n* b\n    * c\n\nX.\n\n* d\n', 2)
  assert.ok(['- a\n\n* b\n    * c\n\n- d\n', '- a\n\n+ b\n    + c\n\n* d\n'].includes(saved), JSON.stringify(saved))
})
test('bug_d67_fr_fmt_07_an_edited_list_keeps_its_other_items', async () => {
  const ed = await open(`${FRONT}- a\n    - __b__\n- c\n\nX.\n\n- d\n`)
  let end = -1
  ed.view.state.doc.descendants((n: any, q: number) => { if (n.isText && n.text === 'c') end = q + 1 })
  ed.view.dispatch(ed.view.state.tr.insertText('!', end))
  removeBlock(ed, 1)
  const saved = await body((await ed.save())!)
  assert.equal(saved, '* a\n    * __b__\n* c!\n\n- d\n')
})
test('bug_d67_fr_fmt_07_an_item_that_would_become_a_divider_saves', async () => {
  const ed = await open(`${FRONT}- * *\n\nX.\n\n- a\n`)
  removeBlock(ed, 1)
  const shown = nesting(ed)
  const out = await ed.save()
  assert.deepEqual(nesting(await open(out!)), shown, JSON.stringify(await body(out!)))
})
test('bug_d67_fr_fmt_07_lists_kept_apart_by_a_hidden_comment_stay', async () => {
  const saved = await without('- a\n\n<!-- -->\n\n- b\n\nX.\n\n- c\n', 2)
  assert.equal(saved, '- a\n\n<!-- -->\n\n- b\n\n* c\n')
})

// The other blocks that come under a list without their indent (second QA review, 2026-12-25).
for (const [name, block] of [
  ['code_that_starts_with_a_tab', '  ```\n\tx\n  ```'],
  ['decomposed_letters', '  - c\u030ca\n- b\n  - c'],
  ['a_mindmap_with_a_label', '  **Mindmap**\n\n  - a\n- b\n  - c'],
  ['a_numbered_checklist', '  1. [ ] a\n2. b\n   1. c'],
  ['a_numbered_checklist_with_brackets', '  1) [ ] a\n2) b\n   1) c'],
]) {
  test(`bug_d67_fr_fmt_07_an_indented_block_reads_the_same_${name}`, async () => {
    const ed = await open(`${FRONT}# H\n\n- x\n\nSep.\n\n${block}\n`)
    removeBlock(ed, 2)
    const read = (e: any) => { const j = e.editor.state.doc.toJSON(); return JSON.stringify(j.content, (k, v) => (k === 'srcIndex' || k === 'spread' || k === 'source' ? undefined : v)) }
    const shown = read(ed)
    const out = await ed.save()
    assert.equal(read(await open(out!)).normalize('NFC'), shown.normalize('NFC'), JSON.stringify(await body(out!)))
  })
}
test('bug_d67_fr_fmt_07_a_list_whose_link_definition_goes_keeps_its_bytes', async () => {
  const ed = await open(`${FRONT}- x\n\nSep.\n\n  - [*a*][r]\n  - b\n\n[r]: http://e\n`)
  removeBlock(ed, 3)
  removeBlock(ed, 1)
  assert.match(await body((await ed.save())!), /[-*] \[\*a\*\]\[r\]\n[-*] b\n/)
})
test('bug_d67_fr_fmt_07_a_list_behind_a_hidden_comment_is_not_the_one_re_marked', async () => {
  const saved = await without('- a\n\n<!-- -->\n\n- b\n\nX.\n\n- c\n\nKonec.\n', 2)
  assert.equal(saved, '- a\n\n<!-- -->\n\n- b\n\n* c\n\nKonec.\n')
})
test('bug_d67_fr_fmt_07_a_numbered_checklist_with_brackets_can_be_edited', async () => {
  const ed = await open(`${FRONT}1) [ ] a\n2) [x] b\n`)
  let end = -1
  ed.view.state.doc.descendants((n: any, q: number) => { if (n.type.name === 'rawBlock') assert.fail('read-only'); if (n.isText && n.text === 'b') end = q + 1 })
  ed.view.dispatch(ed.view.state.tr.insertText('!', end))
  assert.equal(await body((await ed.save())!), '1) [ ] a\n2) [x] b!\n')
})

// Read-only lists (HTML or a formula in an item): third QA review, 2026-12-25.
const MATH = (m: string, i: string) => `${i}${m} a\n\n${i}  $$\n${i}  z\n${i}  $$`
for (const [name, above, list, saved] of [
  ['a_formula_under_a_formula', MATH('*', ''), MATH('-', '  '), `${MATH('*', '')}\n\n${MATH('-', '')}\n`],
  ['html', '* x', '  - a\n\n    <div>\n    z\n    </div>', '* x\n\n- a\n\n  <div>\n  z\n  </div>\n'],
] as const) {
  test(`bug_d67_fr_fmt_07_an_indented_read_only_list_saves_${name}`, async () => {
    const ed = await open(`${FRONT}${above}\n\nSep.\n\n${list}\n`)
    removeBlock(ed, 1)
    assert.equal(await body((await ed.save())!), saved)
  })
}
test('bug_d67_fr_fmt_07_an_uneven_read_only_map_never_moves_an_item', async () => {
  const ed = await open(`${FRONT}- x\n\nSep.\n\n  **Mindmap**\n\n  - a\n- b\n  - c\n\n    <div>\n    x\n    </div>\n`)
  removeBlock(ed, 1)
  const { parse } = await import('@tegg/doc')
  const saved = await ed.save()
  const depth = (n: any, d = 0): number => (n.type === 'html' ? d : Math.max(0, ...(n.children ?? []).map((c: any) => depth(c, d + (c.type === 'listItem' ? 1 : 0)))))
  assert.equal(Math.max(...parse(saved!).blocks.map((b) => depth(b.node))), 2, JSON.stringify(await body(saved!)))
})
test('bug_d67_fr_fmt_07_an_edited_list_behind_a_hidden_comment_keeps_its_marker', async () => {
  const ed = await open(`${FRONT}- a\n\n<!-- -->\n\n- b\n\nX.\n\n- c\n`)
  let end = -1
  ed.view.state.doc.descendants((n: any, q: number) => { if (n.isText && n.text === 'b') end = q + 1 })
  ed.view.dispatch(ed.view.state.tr.insertText('!', end))
  removeBlock(ed, 2)
  assert.equal(await body((await ed.save())!), '- a\n\n<!-- -->\n\n- b!\n\n* c\n')
})
