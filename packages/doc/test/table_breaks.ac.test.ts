// Table editing (D-3607), L1: `<br>` in a table cell (docs/acceptance/editor.md FR-EDT-02 AC-36; docs/contracts/
// tables.md §1: `@tegg/doc` exports `cellBreaks(children)`). The print model (`exportBlocks`) breaks the line, the
// plain-text export (`exportText`) has a space. The editor's side is packages/editor/test/tables.ac.test.ts.
// Written from the AC and the contract only (D-61). The module loads inside each test (TS-I1).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { docOf, STRINGS, writers } from './export-data.js'

type Node = { type: string; value?: string; children?: Node[] }
type Table = { k: string; head: unknown[][]; rows: unknown[][][] }
async function doc(): Promise<Record<string, any>> {
  return (await import('../src/index.js')) as unknown as Record<string, any>
}
async function cellBreaks(children: Node[]): Promise<Node[]> {
  const m = await doc()
  assert.equal(typeof m.cellBreaks, 'function', '@tegg/doc exports cellBreaks (tables.md §1)')
  return m.cellBreaks(children) as Node[]
}
/** Types and values only: positions and a kept written form are the writer's matter. */
const shape = (nodes: Node[]): unknown[] =>
  nodes.map((n) => (n.type === 'break' ? 'break' : n.children ? [n.type, ...shape(n.children)] : [n.type, n.value]))
const T = (value: string): Node => ({ type: 'text', value })
const html = (value: string): Node => ({ type: 'html', value })
const small = (body: string) => docOf('Pages/Malá.md', 'Malá', body)
async function printed(body: string): Promise<any[]> {
  const m = await doc()
  assert.equal(typeof m.exportBlocks, 'function', '@tegg/doc exports exportBlocks')
  return m.exportBlocks(small(body)).blocks
}
const plain = async (body: string) => (await writers()).exportText(small(body), { properties: false, strings: STRINGS }).text

const TAGS = ['<br>', '<br/>', '<br />', '<BR />', '<Br>', '<br   />', '<br >']

test('fr_edt_02_ac36_cell_breaks_turns_each_br_tag_into_a_break', async () => {
  for (const br of TAGS) {
    assert.deepEqual(shape(await cellBreaks([T('á'), html(br), T('b')])), [['text', 'á'], 'break', ['text', 'b']], br)
  }
  assert.deepEqual(shape(await cellBreaks([html('<br>'), T('á'), html('<br/>'), html('<BR>')])), ['break', ['text', 'á'], 'break', 'break'], 'at the edges and in a row')
})

test('fr_edt_02_ac36_cell_breaks_works_inside_marks', async () => {
  const strong: Node = { type: 'strong', children: [T('á'), html('<br>'), { type: 'emphasis', children: [T('b'), html('<br/>'), T('c')] }] }
  assert.deepEqual(shape(await cellBreaks([strong])), [['strong', ['text', 'á'], 'break', ['emphasis', ['text', 'b'], 'break', ['text', 'c']]]])
})

test('fr_edt_02_ac36_cell_breaks_leaves_everything_else', async () => {
  const kids = [html('<b>'), T('á'), html('</b>'), { type: 'inlineCode', value: '<br>' }, html('<hr>'), T('<br>'), html('<!-- <br> -->')]
  assert.deepEqual(shape(await cellBreaks(kids)), shape(kids), 'other HTML, code and text')
  assert.deepEqual(await cellBreaks([]), [], 'an empty cell')
})

test('fr_edt_02_ac36_print_model_breaks_the_line_in_a_cell', async () => {
  for (const br of ['<br>', '<br/>', '<BR />']) {
    const [t] = (await printed(`| Č${br}h | D |\n|---|---|\n| á${br}b | ž |\n`)) as Table[]
    assert.equal(t.k, 'table')
    const two = (a: string, b: string) => [{ k: 'text', text: a }, { k: 'break' }, { k: 'text', text: b }]
    assert.deepEqual(t.head[0], two('Č', 'h'), `${br} in the header`)
    assert.deepEqual(t.rows, [[two('á', 'b'), [{ k: 'text', text: 'ž' }]]], `${br} in a row`)
  }
})

test('fr_edt_02_ac36_print_model_breaks_the_line_inside_bold', async () => {
  const json = JSON.stringify(await printed('| Č |\n|---|\n| **á<br>b** |\n'))
  assert.equal(json.split('{"k":"break"}').length - 1, 1, `one line break: ${json}`)
  assert.equal(json.includes('<br'), false, `no tag in the text: ${json}`)
})

test('fr_edt_02_ac36_plain_text_has_a_space', async () => {
  for (const br of ['<br>', '<br/>', '<BR />']) {
    assert.equal(await plain(`| Č${br}h | D |\n|---|---|\n| á${br}b | **ž${br}š** |\n`), 'Malá\n\nČ h | D\ná b | ž š\n', br)
  }
})

test('fr_edt_02_ac36_br_outside_a_table_and_in_code_stays', async () => {
  const breaks = JSON.stringify(await printed('á<br>b\n\n| Č |\n|---|\n| `<br>` |\n'))
  assert.equal(breaks.includes('"break"'), false, `no line break: ${breaks}`)
  assert.equal(breaks.split('<br>').length - 1, 2, `both shown as source: ${breaks}`)
})
