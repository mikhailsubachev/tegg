// Slice EX-1, L2 property tests of the export writers (docs/acceptance/export.md FR-EXP-02 AC-2; docs/contracts/
// v1-export.md §1, §2 rule 1). (1) A random note without files, links to notes, comments, embeds and queries exports as
// Markdown byte for byte as its file. (2) Both writers are total: whatever the text, the range and the model, they answer
// and don't throw, and plain text keeps its frame (§3). (3) A comment
// anywhere leaves both outputs as if it had never been written (rule 7, T2). Seeds and runs are standard-write-corpus.ts's (TS-L2): a fixed
// seed and a new one per run (`QA_SEED`), printed. Written from the ACs and the contract only (D-61).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { RUNS, rng, SEEDS, TIMEOUT, type Rng } from './standard-write-corpus.js'
import { docOf, QUERIES, STRINGS, writers, type ExportBody, type ExportDoc, type ExportEmbed, type ExportOut, type ExportTarget } from './export-data.js'

const WORDS = ['záhon', 'Řeka', 'příliš', 'žluťoučký', 'kůň', '5 * 3', 'snake_case', '\\#', '\\*', '**tučně**', '__silně__', '*šikmo*', '_také_', '~~pryč~~', '==světlo==',
  '`kód [[Cíl]] %%ne%%`', '$a_1$', '#štítek', '[web](https://example.com/a_b?c=1)', 'https://example.com/x', '![mapa](https://example.com/m.png)', '&amp;', '<b>html</b>', '🌱', 'e\u0301']
const line = (r: Rng) => Array.from({ length: 1 + r.below(7) }, () => r.pick(WORDS)).join(r.chance(10) ? '  ' : ' ')
const BLOCKS: ((r: Rng) => string)[] = [
  line,
  (r) => `${line(r)}${r.pick(['  ', '\\', ''])}\n${line(r)}`,
  (r) => `${'#'.repeat(1 + r.below(6))} ${line(r)}`,
  (r) => `Nadpis\n${r.pick(['===', '---'])}`,
  (r) => { const m = r.pick(['-', '*', '+']); return `${m} ${line(r)}\n${m} ${line(r)}\n  ${m} ${line(r)}` },
  (r) => { const m = r.pick(['.', ')']); return `${1 + r.below(9)}${m} ${line(r)}\n${2 + r.below(9)}${m} ${line(r)}` },
  (r) => `- [ ] ${line(r)}\n- [${r.pick(['x', 'X'])}] ${line(r)}`,
  (r) => `> ${line(r)}\n>\n> ${line(r)}`,
  (r) => `> [!${r.pick(['note', 'tip', 'neznámý'])}]${r.pick(['', '-', '+'])} ${line(r)}\n> ${line(r)}`,
  (r) => `> [!mindmap]\n> - ${line(r)}\n>   - ${line(r)}`,
  () => '| A | B |\n| :-- | --: |\n| č | \\| |',
  () => '```js\nconst a = "![[x.png]]" // %%ne%% [[Cíl]]  \n\n```',
  () => '~~~\n```query\nsaved: x\n```\n~~~',
  () => '$$\nx^2 % 3\n$$',
  () => '---',
  () => '<div class="a">\n  <p>text</p>\n</div>',
  (r) => `${line(r)} ^blok-${r.below(99)}`,
]
const HEADS = ['', '---\nid: 01JBEX10000000000000000001\ntype: page\ntitle: Náhodná # ne\n---\n', '---\n# komentář\ntitle:   "Náhodná"\nneznámý: [a,  b]\nvztah: "[[Cíl]]"\n---\n\n']

function randomNote(r: Rng): string {
  let body = ''
  for (let i = 0, n = r.below(9); i < n; i++) body += (i ? '\n'.repeat(2 + (r.chance(20) ? r.below(3) : 0)) : '') + r.pick(BLOCKS)(r)
  const text = r.pick(HEADS) + body + '\n'.repeat(r.below(3))
  return r.chance(30) ? text.replaceAll('\n', '\r\n') : text
}

test('fr_exp_02_ac2_property_a_note_with_nothing_to_change_is_its_file', async () => {
  const { exportMarkdown } = await writers()
  for (const seed of SEEDS) {
    const r = rng(seed)
    for (let i = 0; i < RUNS; i++) {
      const text = randomNote(r)
      assert.deepEqual(exportMarkdown(docOf('Pages/Náhodná.md', 'Náhodná', text), { properties: true }), { text, files: [], missing: [] }, `seed = ${seed}, run ${i}`)
    }
  }
}, TIMEOUT)

// ------------------------------------------------------------------------------------------------ comments

const PLAIN = ['záhon', 'Řeka', '5 * 3', 'snake_case', '**tučně**', '*šikmo*', '~~pryč~~', '==světlo==', '`kód`', '#štítek', '🌱', '[web](https://example.com/a)']
const HIDDEN = ['TAJNÉ', '[[TAJNÉ]]', '![[TAJNÉ.png]]', '**TAJNÉ**', '# TAJNÉ', '`TAJNÉ`', '[[TAJNÉ|TAJNÉ x]]', '![[TAJNÉ.png|300]]']
const HIDDEN_BLOCKS = ['TAJNÉ', '# TAJNÉ', '- TAJNÉ\n- TAJNÉ', '![[TAJNÉ.png]]', '![[TAJNÉ]]', '> [!note] TAJNÉ\n> TAJNÉ', '```query\nsaved: TAJNÉ\n```', '| TAJNÉ |\n| --- |\n| TAJNÉ |']
/** A random note as [with comments, the same without them]. The last block is never a comment. */
function commented(r: Rng): [string, string] {
  // `\u0001` stands for a place where a comment may be.
  const words = () => Array.from({ length: 1 + r.below(4) }, () => r.pick(PLAIN)).join(' ') + '\u0001'
  const make = [
    words, () => `## ${words()}`, () => `- ${words()}\n- ${words()}\n  - ${words()}`, () => `1. ${words()}\n2. ${words()}`, () => `- [x] ${words()}`, () => `> ${words()}\n>\n> ${words()}`,
    () => `> [!tip] ${words()}\n> ${words()}`, () => `> [!mindmap]\n> - ${words()}\n>   - ${words()}`, () => `| ${words()} | B |\n| --- | --- |\n| ${words()} | d |`, () => `${words()}\n${words()}`,
  ]
  let [full, bare, last] = ['', '', '']
  const list = (b: string) => /^(?:-|\d+\.) /.test(b)
  for (let i = 0, n = 1 + r.below(6); i < n; i++) {
    const block = r.pick(make)() + (i < n - 1 ? '\n\n' : '\n')
    // Not between two lists: without the comment they are one.
    if (r.chance(30) && !(list(last) && list(block))) full += `%%\n${Array.from({ length: 1 + r.below(3) }, () => r.pick(HIDDEN_BLOCKS)).join('\n\n')}\n\n%%\n\n`
    last = block
    full += block.replace(/\u0001/g, () => (r.chance(50) ? `%%${r.pick(HIDDEN)}%%` : ''))
    bare += block.replaceAll('\u0001', '')
  }
  return r.chance(30) ? [full.replaceAll('\n', '\r\n'), bare.replaceAll('\n', '\r\n')] : [full, bare]
}

test('fr_exp_02_ac2_property_comments_never_get_out', async () => {
  const { exportMarkdown, exportText } = await writers()
  const links: Record<string, ExportTarget> = { TAJNÉ: { kind: 'note' }, 'TAJNÉ.png': { kind: 'file', path: '_attachments/TAJNÉ.png' } }
  for (const seed of SEEDS) {
    const r = rng(seed)
    for (let i = 0; i < RUNS; i++) {
      const [full, bare] = commented(r)
      const at = `seed = ${seed}, run ${i}: ${JSON.stringify(full)}`
      const [a, b] = [full, bare].map((t) => docOf('Pages/Náhodná.md', 'Náhodná', t, { links, linkTitles: { TAJNÉ: 'TAJNÉ' } }))
      const md = exportMarkdown(a, { properties: true })
      const tx = exportText(a, { properties: false, strings: STRINGS })
      assert.ok(!JSON.stringify([md, tx]).includes('TAJNÉ'), at)
      assert.deepEqual(md, { text: bare, files: [], missing: [] }, at)
      assert.deepEqual(tx, exportText(b, { properties: false, strings: STRINGS }), at)
    }
  }
}, TIMEOUT)

// ------------------------------------------------------------------------------------------------ totality

// `$$` right after another character isn't in the list: the development build of micromark-extension-math, which Vitest
// loads, asserts on it in `parse` itself (`^$$`), before any export code; the app's build has no such assertion.
const BITS = ['![[', '[[', ']]', '|', '#', '^', '%%', '%', '==', '\n$$\n', ' $x$ ', '`', '```', '```query\n', 'saved: x', '\n', '\n\n', '\r\n', '\r', '> ', '> [!note] ', '> [!mindmap]\n> - ', '- ', '- [ ] ', '1. ',
  '  ', '\t', '---\n', '| a | b |\n| - | - |\n', '<', '<!--', '-->', '\\', '[^1]', '[^1]: ', '](', ')', '![', 'Záhon.png', 'Cíl', 'Rozpočet.pdf', '%E0%A4%A', 'e\u0301', '\ud83c', '\u0000', '\uFEFF', 'text', '*', '_', '~~', '&amp;', '&#0;']
const TARGETS: ExportTarget[] = [{ kind: 'note' }, { kind: 'missing' }, { kind: 'file', path: '_attachments/Záhon.png' }, { kind: 'file', path: 'bez přípony' }]
const garbage = (r: Rng, n: number) => Array.from({ length: r.below(n) }, () => r.pick(BITS)).join('')
function randomBody(r: Rng, depth: number): ExportBody {
  const text = garbage(r, 40)
  const [a, b] = [r.below(text.length + 1), r.below(text.length + 1)].sort((x, y) => x - y)
  const whole = r.chance(60)
  const links = Object.fromEntries(['Záhon.png', 'Cíl', 'Rozpočet.pdf', ''].filter(() => r.chance(70)).map((k) => [k, r.pick(TARGETS)]))
  const embeds: ExportEmbed[] = Array.from({ length: r.below(4) }, () => {
    const show = r.pick(['full', 'part', 'card', 'title'] as const)
    return { value: r.pick(['Cíl', 'Záhon.png', 'Cíl#x', '']), line: 1 + r.below(9), show, title: r.pick(['Cíl', '*', '']), properties: show === 'card' ? [{ name: 'Název | *', value: r.pick(['', '[x] | *y*', 'Říčany']) }] : [],
      body: (show === 'full' || show === 'part') && depth < 3 ? randomBody(r, depth + 1) : null }
  })
  return { path: 'Pages/Náhodná.md', title: 'Náhodná', text, from: whole ? 0 : a, to: whole ? text.length : b, broken: r.chance(10), links,
    linkTitles: r.chance(50) ? { Cíl: r.pick(['', 'Cíl [1] | *x*', '%%']) } : {}, embeds, queries: QUERIES().filter(() => r.chance(15)) }
}

test('fr_exp_02_ac2_property_the_writers_never_throw', async () => {
  const { exportMarkdown, exportText } = await writers()
  for (const seed of SEEDS) {
    const r = rng(seed)
    for (let i = 0; i < RUNS * 3; i++) {
      const doc: ExportDoc = { ...randomBody(r, 0), properties: r.chance(50) ? [{ name: 'Stav', value: 'Aktivní' }] : [],
        file: r.chance(20) ? { name: r.pick(['Záhon.png', 'Rozpočet.pdf', '']), target: r.pick(TARGETS) } : null }
      const properties = r.chance(50)
      const at = `seed = ${seed}, run ${i}: ${JSON.stringify(doc.text)}`
      let md: ExportOut | null = null
      let tx: ExportOut | null = null
      try { md = exportMarkdown(doc, { properties }); tx = exportText(doc, { properties, strings: STRINGS }) } catch (e) { assert.fail(`${at} threw ${String(e)}`) }
      assert.equal(typeof md.text, 'string', at)
      assert.equal(new Set(md.files.map((f) => f.path)).size, md.files.length, `each file once, ${at}`)
      assert.equal(new Set(md.files.map((f) => f.name.toLowerCase())).size, md.files.length, `each name once, ${at}`)
      assert.deepEqual(tx.files, [], at)
      assert.equal(tx.text.split('\n')[0], 'Náhodná', `the title first, ${at}`)
      assert.ok(tx.text.endsWith('\n') && !tx.text.endsWith('\n\n'), `one line break at the end, ${at}`)
      assert.ok(!tx.text.includes('\r'), `LF only, ${at}`)
    }
  }
}, TIMEOUT)
