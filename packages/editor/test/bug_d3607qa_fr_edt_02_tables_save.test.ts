// QA review of the table editing slice (D-3607): what a save must keep, or must not refuse.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { CellSelection } from '@tiptap/pm/tables'
import { body, open } from './helpers'

const cells = (ed: any): number[] => { const at: number[] = []; ed.view.state.doc.descendants((n: any, p: number) => { if (/^table(Cell|Header)$/.test(n.type.name)) at.push(p) }); return at }
const select = (ed: any, a: number, b: number) => { const at = cells(ed); ed.view.dispatch(ed.view.state.tr.setSelection(CellSelection.create(ed.view.state.doc, at[a], at[b]))) }

test('bug_d3607qa_fr_edt_02_ac29_a_row_in_nfd_keeps_its_bytes', async () => {
  const nfd = 'Čáslav'.normalize('NFD')
  const lines = ['| Místo | Počet |', '| --- | --- |', `| ${nfd}  | 1 |`, '| Hala | 2 |']
  for (const [action, want] of [
    ['alignRight', ['| Místo | Počet |', '| --- | ---: |', lines[2], lines[3]]],
    ['sortDescending', [lines[0], lines[1], lines[3], lines[2]]],
  ] as const) {
    const ed: any = await open(`${lines.join('\n')}\n`)
    select(ed, 5, 5)
    assert.equal(ed.commands.tableAction(action), true, action)
    assert.equal(await body((await ed.save())!), `${want.join('\n')}\n`, `${action}: the row in NFD is byte-identical`)
  }
})

for (const [what, cell, want] of [['a line break', 'Hala<br>patro', '`Hala`<br>`patro`'], ['a link chip', '[[Žába]] x', '[[Žába]]` x`'], ['a tag', '#offsite x', '#offsite` x`']] as const) {
  test(`bug_d3607qa_fr_edt_08_code_on_cells_with_${what.replaceAll(' ', '_')}_saves`, async () => {
    const ed: any = await open(`| A | B |\n| --- | --- |\n| ${cell} | 30 |\n`)
    select(ed, 2, 3)
    assert.equal(ed.commands.toggleMark('code'), true)
    let out: string | null = null
    try { out = await ed.save() } catch (e) { assert.fail(`the save is refused: ${e}`) }
    const row = (await body(out!)).split('\n')[2]
    assert.match(row, /`30`/)
    assert.equal(row.replace(/\\/g, ''), `| ${want} | \`30\` |`)
  })
}

test('bug_d3607qa_fr_edt_02_ac32_a_table_in_a_quote_shows_its_alignment', async () => {
  const ed: any = await open('> | A | B |\n> | --- | ---: |\n> | x | 30 |\n')
  assert.deepEqual([...ed.view.dom.querySelectorAll('tr')].map((r: any) => [...r.children].map((c: any) => c.style.textAlign)), [['', 'right'], ['', 'right']])
})

// Second QA pass, guards: a tag after code text becomes code text itself, so the note saves (dialect §5).
for (const [what, text, want] of [
  ['a tag after text', 'see #offsite x', '`see #offsite x`'], ['a tag in brackets', 'x (#offsite)', '`x (#offsite)`'],
  ['a url', 'see https://example.com/a x', null], ['an address', 'see jan@example.com x', null],
] as const) {
  test(`bug_d3607qa_fr_edt_08_code_on_${what.replaceAll(' ', '_')}_saves`, async () => {
    for (const where of ['cell', 'paragraph']) {
      const ed: any = await open(where === 'cell' ? `| A | B |\n| --- | --- |\n| ${text} | 30 |\n` : `${text}\n`)
      if (where === 'cell') select(ed, 2, 3); else ed.editor.commands.selectAll()
      assert.equal(ed.commands.toggleMark('code'), true)
      let out: string | null = null
      try { out = await ed.save() } catch (e) { assert.fail(`${where}: the save is refused: ${e}`) }
      const line = (await body(out!)).split('\n')[where === 'cell' ? 2 : 0]
      if (want) assert.equal(line, where === 'cell' ? `| ${want} | \`30\` |` : want, where)
      else assert.match(line, /`see/, where)
    }
  })
}
