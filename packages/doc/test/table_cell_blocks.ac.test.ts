// Lists and headings in a table cell (D-3608), L1 in @tegg/doc: docs/acceptance/editor.md FR-EDT-02 AC-41 (what the tags
// mean, the exports, the card, the excerpt); docs/contracts/tables.md §4 (`cellBlocks`, `cellLines`). The editor's side is
// packages/editor/test/table_cells_lists.ac.test.ts, the core's crates/tegg-format/tests/ac_table_cell_blocks.rs.
// Red-test readings (reported): a heading in an item is a tag "where it doesn't belong" (§4: an item holds paragraphs and
// lists); the TypeScript excerpt has the one space §4 gives the core, since both engines share their expectations.
// Written from the ACs and the contract only (D-61). The module loads inside each test (TS-I1).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { docOf, STRINGS, writers } from './export-data.js'

type Node = { type: string; value?: string; url?: string; depth?: number; ordered?: boolean | null; start?: number | null; children?: Node[] }
async function doc(): Promise<Record<string, any>> {
  return (await import('../src/index.js')) as unknown as Record<string, any>
}
async function fn(name: 'cellBlocks' | 'cellLines'): Promise<(c: Node[]) => Node[]> {
  const f = (await doc())[name]
  assert.equal(typeof f, 'function', `@tegg/doc exports ${name} (tables.md §4)`)
  return f
}
/** The mdast children of a body cell with the source `src`. */
async function kids(src: string): Promise<Node[]> {
  const tree = (await doc()).markdownTree(`| Č |\n|---|\n| ${src} |\n`) as Node
  const cell = tree.children?.[0]?.children?.[1]?.children?.[0]
  assert.equal(cell?.type, 'tableCell', `setup: ${src} is in a cell`)
  return cell!.children!
}

const inline = (nodes: Node[] = []): string => nodes.map((n) => {
  if (n.type === 'text') return n.value
  if (n.type === 'break') return '/'
  if (n.type === 'html') return `{${n.value}}`
  if (n.type === 'strong') return `*${inline(n.children)}*`
  if (n.type === 'tag') return `#${n.value}`
  if (n.type === 'link') return `[${inline(n.children)}](${n.url})`
  return `?${n.type}`
}).join('')
/** `h3[…]`, `p[…]`, `ul[li[…] li[…]]`, `ol3[…]`; `/` is a line break, `{<b>}` an HTML node, `*…*` bold. */
const blocks = (nodes: Node[] = []): string => nodes.map((n) => {
  if (n.type === 'paragraph') return `p[${inline(n.children)}]`
  if (n.type === 'heading') return `h${n.depth}[${inline(n.children)}]`
  if (n.type === 'list') return `${n.ordered ? `ol${n.start ?? 1}` : 'ul'}[${blocks(n.children)}]`
  if (n.type === 'listItem') return `li[${blocks(n.children)}]`
  return `?${n.type}`
}).join(' ')

const EXAMPLE = '<h3>Plán</h3><ul><li>**Hala** [Cíl](./Cíl.md)</li><li>Sál #projekt</li></ul>pak'

test('fr_edt_02_ac41_cell_blocks_reads_headings_lists_and_text', async () => {
  const cellBlocks = await fn('cellBlocks')
  for (const [src, want] of [
    [EXAMPLE, 'h3[Plán] ul[li[p[*Hala* [Cíl](./Cíl.md)]] li[p[Sál #projekt]]] p[pak]'],
    ...[1, 2, 3, 4, 5, 6].map((n) => [`<h${n}>Plán</h${n}>`, `h${n}[Plán]`]),
    ['<H2>Plán</h2><UL><Li>Hala</LI></ul>', 'h2[Plán] ul[li[p[Hala]]]'],
    ['<ol><li>Hala</li><li>Sál</li></ol>', 'ol1[li[p[Hala]] li[p[Sál]]]'],
    ['<ol start="3"><li>Hala</li></ol>', 'ol3[li[p[Hala]]]'],
    ['<ul><li>Hala<ol><li>Sál<ul><li>Dvůr</li></ul></li></ol></li><li>Žižkov</li></ul>', 'ul[li[p[Hala] ol1[li[p[Sál] ul[li[p[Dvůr]]]]]] li[p[Žižkov]]]'],
    ['Úvod<h2>Plán</h2>střed<ul><li>Hala</li></ul>pak', 'p[Úvod] h2[Plán] p[střed] ul[li[p[Hala]]] p[pak]'],
    ['<h2>Plán</h2> <ul> <li>Hala</li> <li>Sál</li> </ul>', 'h2[Plán] ul[li[p[Hala]] li[p[Sál]]]'],
    ['Úvod<br><h2>Plán</h2><br/><ul><li>Hala</li></ul><BR />pak', 'p[Úvod] h2[Plán] ul[li[p[Hala]]] p[pak]'],
    ['Úvod<br>dál<ul><li>Hala<br/>patro</li></ul>', 'p[Úvod/dál] ul[li[p[Hala/patro]]]'],
    ['jen **text**', 'p[jen *text*]'],
    ['', ''],
  ] as [string, string][]) assert.equal(blocks(cellBlocks(await kids(src))), want, src)
})

test('fr_edt_02_ac41_cell_blocks_leaves_tags_that_do_not_match', async () => {
  const cellBlocks = await fn('cellBlocks')
  for (const [src, want] of [
    ['<ul class="x"><li>Hala</li></ul>', '{<ul class="x">}{<li>}Hala{</li>}{</ul>}'],
    ['<h2 id="p">Plán</h2>', '{<h2 id="p">}Plán{</h2>}'],
    ['<ul start="3"><li>Hala</li></ul>', '{<ul start="3">}{<li>}Hala{</li>}{</ul>}'],
    ['<ul><li>Hala<br>patro', '{<ul>}{<li>}Hala/patro'],
    ['<h2>Plán</h3>', '{<h2>}Plán{</h3>}'],
    ['<ul>Hala<li>Sál</li></ul>', '{<ul>}Hala{<li>}Sál{</li>}{</ul>}'],
    ['<li>Hala</li>', '{<li>}Hala{</li>}'],
    ['<h2><ul><li>Hala</li></ul></h2>', '{<h2>}{<ul>}{<li>}Hala{</li>}{</ul>}{</h2>}'],
    ['<ul><li><h2>Plán</h2></li></ul>', '{<ul>}{<li>}{<h2>}Plán{</h2>}{</li>}{</ul>}'],
    ['<h2>Plán</h2><ul><li>Hala</ul>', '{<h2>}Plán{</h2>}{<ul>}{<li>}Hala{</ul>}'],
  ]) assert.equal(blocks(cellBlocks(await kids(src))), `p[${want}]`, src)
})

test('fr_edt_02_ac41_cell_lines_draws_a_cell_as_text', async () => {
  const cellLines = await fn('cellLines')
  for (const [src, want] of [
    [EXAMPLE, '*Plán*/• *Hala* [Cíl](./Cíl.md)/• Sál #projekt/pak'],
    ['<ol start="9"><li>Hala</li><li>Sál</li></ol>', '9. Hala/10. Sál'],
    ['<ul><li>Hala<ol><li>Sál<ul><li>Dvůr</li></ul></li></ol></li><li>Žižkov</li></ul>', '• Hala/\u00a0\u00a01. Sál/\u00a0\u00a0\u00a0\u00a0• Dvůr/• Žižkov'],
    ['Úvod<br/>dál', 'Úvod/dál'],
    ['<ul><li>Hala', '{<ul>}{<li>}Hala'],
    ['', ''],
  ]) assert.equal(inline(cellLines(await kids(src))), want, src)
})

const CELL = '<h3>Plán</h3><ul><li>**Hala** Čáslav</li><li>Sál</li></ul><ol start="3"><li>Dvůr</li></ol>pak'

test('fr_edt_02_ac41_print_model_has_a_bold_line_and_item_lines', async () => {
  const m = await doc()
  const [t] = m.exportBlocks(docOf('Pages/Malá.md', 'Malá', `| ${CELL} |\n|---|\n| ${CELL} |\n`)).blocks as { k: string; head: any[][]; rows: any[][][] }[]
  assert.equal(t.k, 'table')
  const lines = (spans: any[]): string => spans.map((s) => (s.k === 'break' ? '\n' : s.k === 'strong' ? `**${lines(s.kids)}**` : s.k === 'text' ? s.text : `{${s.k} ${s.text ?? ''}}`)).join('')
  const want = '**Plán**\n• **Hala** Čáslav\n• Sál\n3. Dvůr\npak'
  assert.equal(lines(t.rows[0][0]), want, 'in a row')
  assert.equal(lines(t.head[0]), want, 'in the header')
})

test('fr_edt_02_ac41_plain_text_export_has_the_same_on_one_line', async () => {
  const { exportText } = await writers()
  const out = exportText(docOf('Pages/Malá.md', 'Malá', `| Č | D |\n|---|---|\n| ${CELL} | ž |\n`), { properties: false, strings: STRINGS }).text
  assert.equal(out, 'Malá\n\nČ | D\nPlán • Hala Čáslav • Sál 3. Dvůr pak | ž\n')
})

test('fr_edt_02_ac41_a_card_keeps_the_words_apart', async () => {
  const cards = (await doc()).cardBlocks('| <h3>Plán</h3><ul><li>Hala</li><li>Sál</li></ul>pak | ž |\n|---|---|\n| a | b |\n') as { spans: { kind: string; text?: string }[] }[]
  assert.equal(cards.length, 1, 'one line for the table')
  const text = cards[0].spans.map((s) => (s.kind === 'break' ? ' ' : s.text ?? '')).join('')
  assert.deepEqual(text.split(/[\s•·]+/).filter(Boolean), ['Plán', 'Hala', 'Sál', 'pak', 'ž'], text)
})

test('fr_edt_02_ac41_an_excerpt_keeps_the_words_apart', async () => {
  const m = await doc()
  for (const [src, want] of [
    [EXAMPLE, 'Plán Hala <0> Sál #projekt pak · ž'],
    ['<ol><li>[Cíl](./Cíl.md)</li><li>Hala<br>patro</li></ol>', '<0> Hala patro · ž'],
  ]) {
    const got = m.extract(`| Č | D |\n|---|---|\n| ${src} | ž |\n`, 'Malá').blocks as { kind: string; segments: { text?: string; link?: number }[] }[]
    assert.deepEqual(got.map((b) => [b.kind, b.segments.map((s) => s.text ?? `<${s.link}>`).join('')]), [['tableRow', want]], src)
  }
})
