// Slice SM-1: label edits beyond the acceptance tests, each saved and read back (FR-FMT-14 AC-9, contract §6, §7).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { TextSelection } from '@tiptap/pm/state'
import { editorModule, NOW, newId } from './helpers'

const HEAD = '---\nid: 01JBSM00000000000000000E09\ntype: page\ntitle: V\nmodified: 2026-12-01T09:00:00+01:00\n---\n'
async function edited(body: string, act: (ed: any) => unknown): Promise<string | null> {
  const ui = { resolve: () => ({ kind: 'unresolved' }), unresolved: (x: string) => x, sourceBlock: 's', hint: 'h', placeholder: (k: string, v: string) => ({ name: k, text: v }), onLink() {}, onTag() {}, onExternal() {} }
  const ed = ((await editorModule()).createEditor as any)({ text: HEAD + body, now: () => NOW, newId, ui })
  assert.notEqual(act(ed), false, 'the action runs')
  const out = (await ed.save()) as string | null
  return out === null ? null : out.slice(HEAD.length)
}
const find = (ed: any, needle: string): number => {
  let at = -1
  ed.view.state.doc.descendants((n: any, p: number) => { const i = at < 0 && n.isText ? n.text.indexOf(needle) : -1; if (i >= 0) at = p + i; return at < 0 })
  assert.ok(at >= 0, needle)
  return at
}
const select = (ed: any, from: number, to = from) => ed.view.dispatch(ed.view.state.tr.setSelection(TextSelection.create(ed.view.state.doc, from, to)))

test('bug_sm1_fr_fmt_14_labels_keep_what_they_cannot_hold_in_the_old_form', async () => {
  const bold = await edited('> **Note: A b c**\n> text\n', (ed) => { const p = find(ed, 'b c'); select(ed, p, p + 1); return ed.commands.toggleMark('bold') })
  assert.equal(bold, '> [!note] A **b** c\n> text\n', 'a bold word in the title')
  const map = await edited('> **Note: A**\n>\n> - x\n>   - y\n', (ed) => { select(ed, find(ed, 'A')); return ed.commands.setCalloutType('mindmap') })
  assert.equal(map, '> [!mindmap] A\n>\n> - x\n>   - y\n', 'a callout turned into a map')
  const back = await edited('**Mindmap: spider**\n\n- x\n  - y\n\nKonec\n', (ed) => { select(ed, find(ed, 'x')); return ed.commands.setCalloutType('tip') })
  assert.equal(back, '> [!tip|spider]\n> - x\n>   - y\n\nKonec\n', 'a map turned into a callout')
  const titled = await edited('**Mindmap**\n\n- x\n', (ed) => ed.view.dispatch(ed.view.state.tr.insertText('Plán', 2)))
  assert.equal(titled, '> [!mindmap] Plán\n> - x\n', 'a titled map')
})

test('bug_sm1_fr_fmt_14_body_blocks_added_and_removed', async () => {
  const body = '> **Note: A**\\\n> *první*  \n>\n>  -  a\n>  -  b\n>\n> poslední\n'
  const del = await edited(body, (ed) => { const p = ed.view.state.doc.child(0); let at = 1; for (let i = 0; i < 2; i++) at += p.child(i).nodeSize; ed.view.dispatch(ed.view.state.tr.delete(at, at + p.child(2).nodeSize)) })
  assert.equal(del, '> **Note: A**\\\n> *první*  \n>\n> poslední\n', 'a removed list')
  const add = await edited(body, (ed) => { select(ed, find(ed, 'poslední') + 8); ed.view.dispatch(ed.view.state.tr.split(ed.view.state.selection.from).insertText('nový', ed.view.state.selection.from + 2)) })
  assert.equal(add, body.replace('poslední\n', 'poslední\n>\n> nový\n'), 'an added paragraph')
})

test('bug_sm1_fr_fmt_14_crlf_labels', async () => {
  const out = await edited('> **Tip: A**\r\n> text\r\n', (ed) => { select(ed, find(ed, 'text')); ed.view.dispatch(ed.view.state.tr.insertText('x ')) })
  assert.ok(out === null || /^> \*\*Tip: A\*\*\r?\n> x text\r?\n$/.test(out), JSON.stringify(out))
})

// QA review, finding 1: bold text that looks like a label is written with `__`, so it stays the quote or paragraph the
// editor shows, and the note can be saved.
test('bug_sm1_fr_edt_08_text_that_looks_like_a_label_saves', async () => {
  const bold = (needle: string) => (ed: any) => { const p = find(ed, needle); select(ed, p, p + needle.length); return ed.commands.toggleMark('bold') }
  for (const t of ['Note', 'Todo', 'Warning: pozor']) assert.equal(await edited(`> ${t}\n`, bold(t)), `> __${t}__\n`, t)
  assert.equal(await edited('> Note\n> dál\n', bold('Note')), '> __Note__\n> dál\n', 'with more text in the quote')
  assert.equal(await edited('- a\n\n  > Note\n', bold('Note')), '- a\n\n  > __Note__\n', 'in a list')
  const cut = await edited('> **Note: a** a dál\n', (ed) => { const p = find(ed, ' a dál'); ed.view.dispatch(ed.view.state.tr.delete(p, p + 6)) })
  assert.equal(cut, '> __Note: a__\n', 'what stood after it deleted')
  assert.equal(await edited('> Pozn.\n', bold('Pozn.')), '> **Pozn.**\n', 'other words are bold as always')
  assert.equal(await edited('Mindmap\n\n- x\n', bold('Mindmap')), '__Mindmap__\n\n- x\n', 'above a list')
  assert.equal(await edited('Mindmap\n', bold('Mindmap')), '**Mindmap**\n', 'without a list it is no label')
  const joined = await edited('**Mindmap**\n\nmezi\n\n- x\n', (ed) => { const d = ed.view.state.doc; const at = d.child(0).nodeSize; ed.view.dispatch(ed.view.state.tr.delete(at, at + d.child(1).nodeSize)) })
  assert.equal(joined, '__Mindmap__\n\n- x\n', 'the paragraph between them deleted')
})
