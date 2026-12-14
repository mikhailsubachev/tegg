// Slice SM-1, L1: notes saved by Google Docs in `@tegg/doc` (docs/acceptance/standard-markdown.md SM2, FR-FMT-14 AC-10,
// AC-11; contract docs/contracts/standard-markdown.md §1, §8). `undocs` against the golden files
// tests/fixtures/format/standard/undocs/ and the shared cases standard/undocs-cases.json, which
// crates/tegg-format/tests/ac_standard_markdown.rs reads too; the twins on random texts are compared in
// crates/tegg-jobs/tests/ac_standard_moves.rs. Written from the ACs and the contract only (D-61); the stub returns a
// constant, so every test fails on an assertion.
//
// Seeds of the random test (TS-L2): a fixed seed plus one per run (`QA_SEED`, else the clock), 10 seeds nightly.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { decode, encode, extract, parse, serialize, setAttribute, transform, undocs, type TextOp } from '../src/index.js'
import { CASES, EXPECTED, FORMAT, links, MARKED, readFormat } from './standard-corpus.js'

const NOW = '2026-12-13T10:00:00+01:00'
const golden = (name: string) => readFormat(`standard/undocs/${name}.md`)
const docsOf = (name: string) => readFormat(`google-docs/${name}.docs.md`)
const marked = (t: string) => /^\uFEFF?---\n\n/.test(t)

// ------------------------------------------------------------------------------------------------ AC-10: reading

test('fr_fmt_14_ac10_undocs_gives_the_golden_files', () => {
  for (const name of MARKED) assert.equal(undocs(docsOf(name)), golden(name), `${name}.docs.md`)
})

test('fr_fmt_14_ac10_undocs_rule_by_rule', () => {
  const bad = CASES.filter((c) => c.rule !== 'mark' && undocs(c.input) !== c.output).map((c) => `${c.rule} ${c.name}: ${JSON.stringify(undocs(c.input))}, want ${JSON.stringify(c.output)}`)
  assert.deepEqual(bad, [], 'the shared cases')
})

test('fr_fmt_14_ac10_docs_saved_note_reads_whole', () => {
  for (const name of MARKED) {
    const [was, now] = [extract(readFormat(`google-docs/${name}.before.md`), 'Poznámka'), extract(undocs(docsOf(name)), 'Poznámka')]
    assert.equal(now.frontmatterError, false, `${name}: the header is valid`)
    // D-3195: `\\n` in double quotes is always a line break after Docs, so this one path, quoted before SM-2, is misread (AP-2562).
    if (name === 'header-values') assert.equal(was.attributes?.['path-q'], 'C:\\dir\\new', 'setup: path-q')
    const attributes = name === 'header-values' ? { ...was.attributes, 'path-q': 'C:\\dir\new' } : was.attributes
    assert.deepEqual([now.id, now.type, now.title, now.attributes], [was.id, was.type, was.title, attributes], `${name}: the same properties`)
  }
  for (const name of ['standard-forms', 'standard-forms-2', 'header-values']) {
    const rel = `google-docs/${name}.docs.md`
    const text = undocs(docsOf(name))
    const want = EXPECTED.files[rel]
    assert.deepEqual(links(text), want.links, `${name}: links and embeds (header-values: and the one escaped by hand, D-3161)`)
    assert.deepEqual(extract(text, 'x').tags, want.tags, `${name}: tags`)
    assert.deepEqual(parse(text).blocks.map((b) => b.kind), want.kinds, `${name}: callouts, maps and the other blocks (D-3115, D-3164)`)
  }
})

test('fr_fmt_14_ac10_no_typed_text_is_lost', () => {
  // Every letter and digit of the file is still there, in order; only the address Docs doubled may go.
  const letters = (t: string) => t.replace(/\[([^\]]*)\]\((?:mailto:)?([^)\s]*)\)/g, (m, a: string, b: string) => (a.replace(/\\/g, '') === b ? b : m)).replace(/[^\p{L}\p{M}\p{N}]/gu, '')
  for (const name of MARKED) {
    const out = undocs(docsOf(name))
    assert.equal(letters(out), letters(docsOf(name)), `${name}`)
    assert.ok(/ EDITED$/.test(out), `${name}: the text typed in Docs, and no line break added after it`)
  }
})

// ------------------------------------------------------------------------------------------------ AC-10: the first edit (jobs, §1)

test('fr_fmt_14_ac10_the_first_edit_writes_the_cleaned_note_in_one_edit', () => {
  const ops: [string, TextOp][] = [
    ['a new title', { op: 'set-title', title: 'Výlet do Brna', now: NOW }],
    ['a renamed note', { op: 'retarget-links', fromPath: 'Tasks/my task.md', fromStem: 'my task', fromTitle: 'my task', toPath: 'Tasks/můj úkol.md', toStem: 'můj úkol', toTitle: 'můj úkol', paths: ['Pages/Brno.md', 'Pages/My page.md', 'Tasks/my task.md'] }],
  ]
  for (const name of ['standard-forms', 'standard-forms-2']) {
    for (const [what, op] of ops) {
      const r = transform('Pages/Brno.md', docsOf(name), [op])
      const clean = transform('Pages/Brno.md', golden(name), [op])
      assert.equal(clean.kind, 'bytes', `setup: ${what} changes ${name}`)
      assert.ok(r.kind === 'bytes' && clean.kind === 'bytes')
      assert.equal(r.text, clean.text, `${name}, ${what}: the cleaned note with the change in it`)
      assert.equal(marked(r.text), false, `${name}, ${what}: the mark is gone`)
      assert.equal(undocs(r.text), r.text, `${name}, ${what}: and nothing is undone again`)
      assert.equal(r.edits.length, 1, `${name}, ${what}: one edit over the changed span`)
      // The edit's range is in the input as it is on disk: what lies outside it is in the result unchanged.
      const [a, b] = [Buffer.from(docsOf(name), 'utf8'), Buffer.from(r.text, 'utf8')]
      const { start, end } = r.edits[0]
      assert.ok(b.subarray(0, start).equals(a.subarray(0, start)), `${name}, ${what}: the bytes before the edit`)
      assert.ok(b.subarray(b.length - (a.length - end)).equals(a.subarray(end)), `${name}, ${what}: the bytes after it`)
    }
  }
})

test('fr_fmt_14_ac10_a_job_that_changes_nothing_writes_nothing', () => {
  const op: TextOp = { op: 'retarget-links', fromPath: 'Pages/Jiná.md', fromStem: 'Jiná', fromTitle: 'Jiná', toPath: 'Pages/Další.md', toStem: 'Další', toTitle: 'Další', paths: ['Pages/Jiná.md', 'Pages/Brno.md'] }
  assert.equal(transform('Pages/Brno.md', docsOf('standard-forms'), [op]).kind, 'unchanged', 'no link to change: the note stays as Docs wrote it')
  assert.equal(undocs(docsOf('standard-forms')), golden('standard-forms'), 'although undocs would change it')
})

// ------------------------------------------------------------------------------------------------ AC-11

function files(dir: string): string[] {
  return readdirSync(dir).sort().flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? files(p) : n.endsWith('.md') && n !== 'README.md' ? [p] : []
  })
}

test('fr_fmt_14_ac11_escapes_mean_text_without_the_mark', () => {
  for (const c of CASES.filter((x) => x.rule === 'mark')) assert.equal(undocs(c.input), c.input, c.name)
  const text = readFormat('standard/escapes.md')
  assert.equal(undocs(text), text, 'escapes.md')
  assert.deepEqual([links(text), extract(text, 'x').tags], [[], []], '`\\#x`, `\\==x\\==`, `\\[\\[x\\]\\]` and `\\!\\[\\[x\\]\\]` are text')
  assert.deepEqual(parse(text).blocks.map((b) => b.kind), EXPECTED.files['standard/escapes.md'].kinds, 'and a quote after a callout is its own block')
})

test('fr_fmt_14_ac11_every_fixture_keeps_its_bytes', () => {
  const all = [...files(join(FORMAT, 'roundtrip')), ...files(join(FORMAT, 'google-docs'))]
  assert.ok(all.length >= 60, `setup: ${all.length} files`)
  const changed: string[] = []
  for (const p of all) {
    const bytes = readFileSync(p)
    const text = decode(new Uint8Array(bytes))
    assert.ok(Buffer.from(encode(serialize(parse(text)))).equals(bytes), `${relative(FORMAT, p)}: read and written back without an edit`)
    if (undocs(text) !== text) changed.push(relative(FORMAT, p))
  }
  assert.deepEqual(changed.sort(), MARKED.map((n) => `google-docs/${n}.docs.md`).sort(), 'only the six notes Docs saved with a readable header are cleaned')
})

// ------------------------------------------------------------------------------------------------ properties (§8)

const scale = Number(process.env.QA_PROPERTY_SCALE ?? '1') || 1
const randomSeed = Number(process.env.QA_SEED ?? '') || Date.now() % 2 ** 31
const seeds = scale >= 100 ? Array.from({ length: 10 }, (_, i) => (i === 0 ? 20261213 : randomSeed + i)) : [20261213, randomSeed]
const runs = scale >= 100 ? 1000 : 150
const PIECES = [
  '\\#výlet', '\\#a\\_b', '\\[\\[Řeka\\]\\]', '\\!\\[\\[Řeka\\|card\\]\\]', '\\==x\\==', '[https\\://example.com](https://example.com)', 'slovo', '\\*', '\\\\', '`\\#kód`', '$\\#m$', '%%\\#c%%',
  '\n\n> **Note: A**\n\n> b\n\n', '\n\n> c\n\n', '\n\n- x  \n- y\n\n', '\n\n```\n\\#x\n```\n\n', '\n', ' ', '"', '|', '**', '(', ')',
]
const HEADS = ['---\n\ntitle: T\\_a  \n---\n\n', '---\n\ntags:\n\n- a\\_b  \n- č\n\n---\n\n', '---\n\nq: "a "b" c"  \nx: \\[a, b\\]  \n---\n', '---\ntitle: T\n---\n', '', '---\n\n', '\uFEFF---\n\nid: X\n---\n']

test('fr_fmt_14_ac10_undocs_twice_is_once_and_an_unmarked_text_is_itself', { timeout: 600_000 }, () => {
  for (const seed of seeds) {
    let x = seed >>> 0 || 1
    const below = (n: number) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n }
    for (let i = 0; i < runs; i++) {
      const text = HEADS[below(HEADS.length)] + Array.from({ length: below(12) }, () => PIECES[below(PIECES.length)]).join('')
      const once = undocs(text)
      const where = `seed = ${seed}, case ${i}: ${JSON.stringify(text)}`
      assert.equal(undocs(once), once, `idempotent: ${where}`)
      if (!marked(text)) assert.equal(once, text, `no mark: ${where}`)
      else if (once !== text) assert.equal(parse(once).frontmatter?.error ?? null, null, `a cleaned note has a valid header: ${where}`)
      if (once !== text) assert.ok(setAttribute(parse(once), 'stav', 'nový').includes('stav: nový'), `and takes an edit: ${where}`)
    }
  }
})
