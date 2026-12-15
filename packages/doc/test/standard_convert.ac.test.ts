// Slices SM-2 and SM-3, L1: whole notes in the standard forms in `@tegg/doc` (docs/acceptance/
// standard-markdown-writing.md FR-FMT-14 AC-26, AC-31, AC-32; contract docs/contracts/standard-markdown-writing.md §1, §5,
// §8). Whole files: tests/fixtures/format/standard-write/notes/. The job over a vault is L4
// (crates/tegg-jobs/tests/ac_standard_convert.rs); random notes are in standard_write_props.ac.test.ts. AC-26 reads a note
// that was edited once by hand in Google Docs. Written from the ACs and the contract only (D-61).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { cardBlocks, extract, isStandardHeader, parse, standardize, transform, undocs, type TextOp } from '../src/index.js'
import { FORMAT, readFormat } from './standard-corpus.js'
import { CORPUS, lookup, meaning, NOTES } from './standard-write-corpus.js'

const convert: TextOp = { op: 'standardize', targets: CORPUS.targets }
const run = (source: string, text: string) => { const r = transform(source, text, [convert]); return r.kind === 'bytes' ? r.text : null }

// ------------------------------------------------------------------------------------------------ AC-31

test('fr_fmt_14_ac31_conversion_scope', () => {
  for (const n of NOTES) {
    assert.equal(standardize(n.source, n.old, lookup), n.new, `${n.name}: header and body`)
    assert.equal(run(n.source, n.old), n.new, `${n.name}: the job's \`standardize\``)
  }
})

test('fr_fmt_14_ac31_only_the_body_without_header', () => {
  const n = NOTES.find((x) => x.name === 'Zachované formy')!
  const [old, made] = [parse(n.old).bodyStart, parse(n.new).bodyStart]
  assert.equal(standardize(n.source, n.old, lookup, { header: false }), n.old.slice(0, old) + n.new.slice(made), '`header: false` leaves the header')
})

test('fr_fmt_14_ac31_a_docs_saved_note_is_cleaned_and_converted_in_one_write', () => {
  // D-3162: the job's answer is the cleaned note with its old links converted; the links in the header stay.
  const docs = readFormat('google-docs/header-values.docs.md')
  const targets = { 'My idea': { path: 'Quick Notes/My idea.md', title: 'My idea', kind: 'note' as const }, 'my page (2)': { path: 'Pages/my page (2).md', title: 'my page', kind: 'note' as const } }
  const r = transform('Pages/Docs.md', docs, [{ op: 'standardize', targets }])
  assert.equal(r.kind, 'bytes', 'it holds old links')
  const got = r.kind === 'bytes' ? r.text : ''
  const clean = undocs(docs)
  const body = (t: string) => t.slice(parse(t).bodyStart)
  assert.equal(body(got), body(clean).replace('[[my page (2)\\|x]]', '[x](./my%20page%20%282%29.md)').replaceAll('- item [[My idea]]', '- item [My idea](../Quick%20Notes/My%20idea.md)'))
  assert.deepEqual(parse(got).frontmatter?.data, parse(clean).frontmatter?.data, 'the same properties')
  assert.equal(isStandardHeader(got), true)
})

// ------------------------------------------------------------------------------------------------ AC-32

test('fr_fmt_14_ac32_conversion_keeps_every_meaning', () => {
  for (const n of NOTES) {
    const got = run(n.source, n.old)
    assert.notEqual(got, null, `${n.name}: is converted`)
    assert.deepEqual(meaning(n.source, got!, CORPUS.targets), meaning(n.source, n.old, CORPUS.targets), `${n.name}: properties (\`modified\` too, D-3197), links, tags, tasks, callouts, maps and words`)
    assert.equal(run(n.source, got!), null, `${n.name}: a second run finds nothing`)
  }
})

// ------------------------------------------------------------------------------------------------ AC-26

test('fr_fmt_14_ac26_the_note_is_what_tegg_writes', () => {
  const n = NOTES.find((x) => x.name === 'Všechny formy')!
  const before = readFormat('google-docs/written-note.before.md')
  assert.equal(standardize(n.source, n.old, lookup), before, 'the note that went to Google Docs is written by Tegg from its old form')
  assert.ok(before.endsWith('\n\nLast.\n'), 'setup: the last line')
})

test('fr_fmt_14_ac26_written_notes_survive_google_docs', () => {
  const at = resolve(FORMAT, 'google-docs/written-note.docs.md')
  assert.equal(existsSync(at), true, 'google-docs/written-note.docs.md: written-note.before.md opened in Google Docs, ` EDITED` typed at its end')
  const before = readFormat('google-docs/written-note.before.md')
  const raw = readFormat('google-docs/written-note.docs.md')
  assert.ok(/^---\n\n/.test(raw) && / EDITED\n?$/.test(raw), 'setup: saved by Docs, with the typed word')
  const after = undocs(raw)
  assert.ok(/Last\. EDITED\n?$/.test(after), 'the typed word')
  const same = after.replace(/ EDITED(\n?)$/, '$1')
  const read = (t: string) => {
    const x = extract(t, 'Poznámka')
    const { words: _words, ...m } = meaning('Projekty/Kniha Duna díl 1.md', t, CORPUS.targets)
    return { ...m, title: x.title, id: x.id, type: x.type, records: x.links.map(({ at: _at, ...l }) => l), blocks: x.blocks, cards: cardBlocks(t, 1000, 100_000) }
  }
  assert.deepEqual(read(same), read(before), 'properties, links, tags, tasks, callouts, maps and text, as before')
  assert.deepEqual(parse(same).frontmatter?.data, parse(before).frontmatter?.data)
})
