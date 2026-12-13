// Slice SM-1, L1: callout and mindmap labels in `@tegg/doc` (docs/acceptance/standard-markdown.md SM1, FR-FMT-14 AC-7,
// AC-8, AC-9; contract docs/contracts/standard-markdown.md §2, §7). Shared expectations:
// tests/fixtures/format/standard/expected.json, also read by crates/tegg-format/tests/ac_standard_markdown.rs. Editing
// through the editor is in packages/editor/test/standard_labels.ac.test.ts. Written from the ACs and the contract only
// (D-61); `mindmapLabel` is a stub that returns null and `form` is always `obsidian`.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { calloutBody, calloutHead, cardBlocks, extract, isMindmapBlock, markdownTree, mindmapLabel, mindmapTree, parse, serialize, setMindmapLayout, unwrapMindmap } from '../src/index.js'
import { EXPECTED, links, readFormat } from './standard-corpus.js'

const WORDS = ['Note', 'Abstract', 'Info', 'Todo', 'Tip', 'Success', 'Question', 'Warning', 'Failure', 'Danger', 'Bug', 'Example', 'Quote']
const kinds = (text: string) => parse(text).blocks.map((b) => b.kind)
const raws = (text: string) => parse(text).blocks.map((b) => b.raw)

// ------------------------------------------------------------------------------------------------ AC-7

test('fr_fmt_14_ac7_callout_labels', () => {
  for (const word of WORDS) {
    const type = word.toLowerCase()
    assert.deepEqual(calloutHead(`> **${word}: Žluťoučký kůň**\n> Tělo.`), { form: 'label', type, fold: '', title: 'Žluťoučký kůň', meta: null }, `${word} with a title`)
    assert.deepEqual(calloutHead(`> **${word}**  \n> Tělo.`), { form: 'label', type, fold: '', title: '', meta: null }, `${word} without a title`)
    assert.deepEqual(kinds(`> **${word}: A**\n> Tělo.\n\n> **${word}**\n`), ['callout', 'callout'], `${word}: two callout blocks`)
  }
})

test('fr_fmt_14_ac7_the_label_line', () => {
  const title = (raw: string) => calloutHead(raw)?.title ?? null
  assert.equal(title('> **Note: S *důrazem* a [odkazem](./A.md)**  \n> b'), 'S *důrazem* a [odkazem](./A.md)', 'the title as written; two spaces after the label')
  assert.equal(title('> **Note: A**\\\n> b'), 'A', 'a backslash line break')
  assert.equal(title('   >**Note: A**'), 'A', 'up to three spaces before `>`, none after it')
  assert.equal(title('> **Note: A: b**'), 'A: b', 'only the first colon belongs to the label')
  assert.equal(calloutBody('> **Note: A**  \n> První.\n>\n> - bod'), 'První.\n\n- bod', 'the body without its `>`')
})

test('fr_fmt_14_ac7_not_labels', () => {
  const not = [
    '> **Important** this is…', '> **Important: x**', '> **Note: a** and more', '> **note: x**', '> **NOTE**', '> **Poznámka: x**',
    '> **Note:x**', '> **Note: **', '> **Note: a ** b**', '> __Note: x__', '> Text\n> **Note: x**', '> **Note: x', '**Note: x**', '>     **Note: x**',
  ]
  for (const raw of not) assert.equal(calloutHead(raw), null, `${JSON.stringify(raw)} is no callout`)
  const text = readFormat('standard/callouts.md')
  assert.deepEqual(kinds(text), EXPECTED.files['standard/callouts.md'].kinds, 'callouts.md: four callouts, two quotes, a paragraph')
  assert.deepEqual([links(text), extract(text, 'x').tags], [EXPECTED.files['standard/callouts.md'].links, EXPECTED.files['standard/callouts.md'].tags], 'links and tags in a callout count')
})

const pair = (name: string) => EXPECTED.pairs.filter((p) => p.name.includes(name))
const bare = (t: string) => { const x = extract(t, 'x'); return { links: links(t), tags: x.tags, blocks: x.blocks } }

test('fr_fmt_14_ac7_a_labelled_callout_reads_as_its_old_form', () => {
  const ps = [...pair('a callout'), ...pair('a title')]
  assert.equal(ps.length, 4, 'setup: four callout pairs')
  for (const p of ps) {
    assert.deepEqual(kinds(p.label), ['callout'], p.name)
    // RT-5: the title's text in an excerpt has no `strong` mark: the `**` belongs to the label, as `[!type]` did.
    assert.deepEqual(bare(p.label), bare(p.old), `${p.name}: links, tags and excerpt blocks (the label's word is not in them)`)
    assert.deepEqual(cardBlocks(p.label), cardBlocks(p.old), `${p.name}: on an object card`)
  }
})

// ------------------------------------------------------------------------------------------------ AC-8

test('fr_fmt_14_ac8_mindmap_labels', () => {
  assert.deepEqual(mindmapLabel('**Mindmap**'), { layout: 'right' })
  assert.deepEqual(mindmapLabel('**Mindmap: spider**'), { layout: 'spider' })
  assert.deepEqual(mindmapLabel('**Mindmap: right**  '), { layout: 'right' })
  assert.deepEqual(mindmapLabel('**Mindmap: spider**\\'), { layout: 'spider' })
  for (const raw of ['**Mindmap** text', 'Text **Mindmap**', '**mindmap**', '**Mindmap: foo**', '**Mindmap:spider**', '**Mindmap: Spider**', 'Mindmap', '> **Mindmap**', '- **Mindmap**', '**Mindmap**\ntext']) {
    assert.equal(mindmapLabel(raw), null, `${JSON.stringify(raw)} is no label`)
  }
})

test('fr_fmt_14_ac8_label_and_list_are_one_block', () => {
  const text = readFormat('standard/mindmaps.md')
  const want = EXPECTED.files['standard/mindmaps.md']
  assert.deepEqual(kinds(text), want.kinds, 'mindmaps.md')
  assert.deepEqual([links(text), extract(text, 'x').tags], [want.links, want.tags], 'links and tags of the nodes count')
  const doc = parse(text)
  const first = doc.blocks[0]
  assert.equal(first.raw, '**Mindmap: spider**\n\n- Brno\n  - [úkol](../Tasks/Koupit%20l%C3%ADstky.md)\n  - dítě #bod_b', 'from the label to the end of the list')
  assert.equal(text.slice(first.range[0], first.range[1]), first.raw, 'the range covers it')
  assert.equal(isMindmapBlock(first.raw), true)
  const body = text.slice(doc.bodyStart)
  const tops = markdownTree(body).children.map((n) => [n.position?.start.offset, n.position?.end.offset])
  assert.deepEqual(tops, doc.blocks.map((b) => [b.range[0] - doc.bodyStart, b.range[1] - doc.bodyStart]), '`markdownTree` joins the same blocks')
})

test('fr_fmt_14_ac8_where_a_label_joins_a_list', () => {
  assert.deepEqual(raws('**Mindmap**\n- a\n- b\n'), ['**Mindmap**\n- a\n- b'], 'no empty line between')
  assert.deepEqual(raws('**Mindmap**\n\n\n\n1. a\n'), ['**Mindmap**\n\n\n\n1. a'], 'several empty lines, a numbered list')
  assert.deepEqual(kinds('**Mindmap**\n\n- a\n\n* b\n'), ['mindmap', 'list'], 'one list only')
  assert.deepEqual(kinds('**Mindmap**\n\n-\n'), ['mindmap'], 'one empty item: an empty map (D-3166)')
  assert.deepEqual(kinds('**Mindmap**\n'), ['paragraph'], 'a label alone')
  assert.deepEqual(kinds('**Mindmap**\n\n<!-- x -->\n\n- a\n'), ['paragraph', 'raw', 'list'], 'something else between')
  assert.deepEqual(kinds('- **Mindmap**\n\n  - a\n'), ['list'], 'only top-level blocks are joined: in a list item')
  assert.deepEqual(kinds('> **Mindmap**\n>\n> - a\n'), ['quote'], 'in a quote')
  const crlf = '**Mindmap: spider**\r\n\r\n- a\r\n  - b\r\n'
  assert.deepEqual([kinds(crlf), serialize(parse(crlf))], [['mindmap'], crlf], 'CRLF')
})

test('fr_fmt_14_ac8_the_map_is_that_of_the_old_form', () => {
  const ps = EXPECTED.pairs.filter((p) => p.label.startsWith('**Mindmap'))
  assert.equal(ps.length, 2, 'setup: two map pairs')
  for (const p of ps) {
    const [a, b] = [mindmapTree(raws(p.label)[0], 'Název poznámky'), mindmapTree(raws(p.old)[0], 'Název poznámky')]
    assert.ok(a && b, `${p.name}: both are maps`)
    assert.deepEqual([a!.form, a!.title, b!.form], ['label', null, 'obsidian'], `${p.name}: the form`)
    assert.deepEqual([a!.root, a!.items, a!.ordered, a!.layout], [b!.root, b!.items, b!.ordered, b!.layout], `${p.name}: the same nodes, root and layout`)
    assert.deepEqual(bare(p.label), bare(p.old), `${p.name}: links, tags and excerpt blocks`)
    assert.deepEqual(cardBlocks(p.label), cardBlocks(p.old), `${p.name}: on an object card`)
  }
})

// ------------------------------------------------------------------------------------------------ AC-9 (the byte transforms)

const MAP = '**Mindmap: spider**\n\n- Brno\n    * Hrad\n    * Trh'

test('fr_fmt_14_ac9_edited_labels_keep_their_form', () => {
  assert.equal(setMindmapLayout(MAP, 'right'), MAP.replace('**Mindmap: spider**', '**Mindmap**'), 'only the layout name goes')
  assert.equal(setMindmapLayout(setMindmapLayout(MAP, 'right'), 'spider'), MAP, 'and comes back')
  assert.equal(setMindmapLayout(MAP, 'spider'), MAP, 'nothing to change: the same bytes')
  assert.equal(setMindmapLayout('**Mindmap**  \n\n- a\n\n  odstavec', 'spider'), '**Mindmap: spider**  \n\n- a\n\n  odstavec', 'the spaces after the label stay')
  assert.equal(setMindmapLayout('**Mindmap**\r\n\r\n- a', 'spider'), '**Mindmap: spider**\r\n\r\n- a', 'CRLF stays')
  assert.equal(setMindmapLayout('**Mindmap** text', 'spider'), '**Mindmap** text', 'a paragraph that is no label')
})

test('fr_fmt_14_ac9_unwrapping_gives_the_list_without_its_label', () => {
  assert.equal(unwrapMindmap(MAP, 'keep'), '- Brno\n    * Hrad\n    * Trh', 'the list, byte for byte')
})
