// The review state follows the type, L1: the bytes of the `@tegg/doc` op `put-review` and of `remove-key review`
// (docs/contracts/ms4-jobs.md §15.2; D-3338, D-3339). docs/acceptance/types.md FR-TYP-12 AC-5 (one line
// `review: reviewed` appended as the last frontmatter entry; an existing line gets its value replaced in place; every
// other byte stays, `modified` included; no or invalid frontmatter is not written), AC-6 (the whole `review` entry goes,
// whatever its value), and type-moves.md FR-STO-04 AC-15…AC-17 for the same ops next to `change-type`. Input is the
// synthetic fixture tests/fixtures/vaults/types/ read byte-exact, plus small Czech texts built here (D-50). Written from
// the ACs and the contract only (D-61). The op is the real engine (never mocked); until it is built `transform` leaves
// the text unchanged, so the tests fail on their assertions (TS-I1). `remove-key` exists since 4E-2 (D-814): its cases
// pin its bytes for this key. `unchanged` cases carry a control with a text the op does change.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { transform, type TextOp, type Transformed } from '../src/index.js'

const FX = resolve(import.meta.dirname, '../../../tests/fixtures/vaults/types')
const read = (rel: string) => readFileSync(resolve(FX, rel), 'utf8')
const PORADA = 'Schůzky/2026-10-07 Porada.md'
const NAPAD = 'Nápady/Nápad k ověření.md'
const put = (value: 'reviewed' | 'unreviewed'): TextOp => ({ op: 'put-review', value })
const REMOVE: TextOp = { op: 'remove-key', key: 'review' }
/** The text after `op`, or the kind when nothing changes. */
const after = (text: string, op: TextOp, path = 'Schůzky/Zkušební.md'): string => {
  const t: Transformed = transform(path, text, [op])
  return t.kind === 'bytes' ? t.text : `<${t.kind}>`
}
const bytes = (s: string) => Buffer.byteLength(s, 'utf8')
/** `text` with `from` (which must be in it once) replaced by `to`. */
function swap(text: string, from: string, to: string): string {
  if (text.split(from).length !== 2) throw new Error(`setup: ${JSON.stringify(from)} must occur once`)
  return text.replace(from, () => to)
}
const note = (fm: string, body = 'Zápis z porady.\n') =>
  `---\nid: 01JB0T0000000000000000R001\ntype: schůzka\ntitle: Zkušební schůzka\n${fm}created: 2026-10-01T08:00:00+02:00\nmodified: 2026-10-02T08:00:00+02:00\n---\n${body}`
const MODIFIED = 'modified: 2026-10-02T08:00:00+02:00\n---\n'

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-5

test('fr_typ_12_ac5_put_review_appends_one_last_line', () => {
  const porada = read(PORADA)
  assert.ok(!/^review:/m.test(porada), 'setup: Porada has no review')
  const close = porada.indexOf('\n---\n', 4) + 1
  const want = porada.slice(0, close) + 'review: reviewed\n' + porada.slice(close)
  assert.equal(after(porada, put('reviewed'), PORADA), want, 'the last frontmatter entry; comments, lists, the empty `místo:` and `modified` as they were')
  const n = note('')
  assert.equal(after(n, put('unreviewed')), swap(n, MODIFIED, MODIFIED.replace('---', 'review: unreviewed\n---')), 'the same for `unreviewed`')
})

test('fr_typ_12_ac5_put_review_reports_the_inserted_range_as_its_edit', () => {
  const n = note('')
  const r = transform('Schůzky/Zkušební.md', n, [put('reviewed')])
  assert.equal(r.kind, 'bytes', 'the text changes')
  const at = bytes(n.slice(0, n.indexOf('\n---\n', 4) + 1))
  assert.deepEqual(r.kind === 'bytes' ? r.edits : null, [{ start: at, end: at }], 'one edit: an insertion right before the closing ---')
})

test('fr_typ_12_ac5_put_review_replaces_the_value_in_place', () => {
  for (const [line, want] of [
    ['review: unreviewed\n', 'review: reviewed\n'],
    ['review: možná později\n', 'review: reviewed\n'],
    ['review:\n', 'review: reviewed\n'],
    ['review: "unreviewed"\n', 'review: "reviewed"\n'], // the quote style is kept (D-230)
    ["review: 'unreviewed'\n", "review: 'reviewed'\n"],
  ] as const) {
    const n = note(`${line}místo: Žižkov\n`)
    assert.equal(after(n, put('reviewed')), swap(n, line, want), `${JSON.stringify(line)}: only its value; its place and modified stay`)
  }
  const back = note('review: reviewed\n')
  assert.equal(after(back, put('unreviewed')), swap(back, 'review: reviewed\n', 'review: unreviewed\n'), 'and to `unreviewed`')
})

test('fr_typ_12_ac5_put_review_keeps_crlf_bom_and_the_missing_final_newline', () => {
  const crlf = note('', 'Bez konce řádku').replace(/\n/g, '\r\n')
  assert.equal(after(crlf, put('reviewed')), swap(crlf, 'modified: 2026-10-02T08:00:00+02:00\r\n', 'modified: 2026-10-02T08:00:00+02:00\r\nreview: reviewed\r\n'), 'the appended line has CRLF')
  const inPlace = note('review: unreviewed\n', 'Bez konce řádku').replace(/\n/g, '\r\n')
  assert.equal(after(inPlace, put('reviewed')), swap(inPlace, 'review: unreviewed\r\n', 'review: reviewed\r\n'), 'the replaced line too')
  const bom = '﻿' + note('review: unreviewed\n')
  assert.equal(after(bom, put('reviewed')), swap(bom, 'review: unreviewed\n', 'review: reviewed\n'), 'a byte order mark stays')
})

test('fr_typ_12_ac5_put_review_keeps_comments', () => {
  const n = note('# stav kontroly\nreview: unreviewed\n# místo konání\nmísto: Řež\n')
  assert.equal(after(n, put('reviewed')), swap(n, 'review: unreviewed\n', 'review: reviewed\n'), 'the comments above and below stay')
})

test('fr_typ_12_ac5_put_review_follows_the_standard_layout', () => {
  // FR-FMT-14: a header written with two spaces after each value and an empty line before the closing ---.
  const n = '---\ntype: schůzka  \ntitle: Nová porada  \nmodified: 2026-10-02T08:00:00+02:00  \n\n---\nText.\n'
  assert.equal(after(n, put('reviewed')), swap(n, '+02:00  \n\n---', '+02:00  \nreview: reviewed  \n\n---'), 'appended in the same layout')
  const has = swap(n, 'title: Nová porada  \n', 'title: Nová porada  \nreview: unreviewed  \n')
  assert.equal(after(has, put('reviewed')), swap(has, 'review: unreviewed  \n', 'review: reviewed  \n'), 'replaced with its two spaces kept')
})

test('fr_typ_12_ac5_put_review_is_unchanged_when_the_value_is_already_that', () => {
  for (const line of ['review: reviewed\n', 'review: "reviewed"\n', "review: 'reviewed'\n", 'review: reviewed  \n']) {
    assert.deepEqual(transform('Schůzky/Zkušební.md', note(line), [put('reviewed')]), { kind: 'unchanged' }, `${JSON.stringify(line)}: no write`)
  }
  const n = note('review: reviewed\n')
  assert.equal(after(n, put('unreviewed')), swap(n, 'review: reviewed\n', 'review: unreviewed\n'), 'control: the other value is written')
})

test('fr_typ_12_ac5_put_review_never_touches_a_text_without_valid_frontmatter', () => {
  for (const t of [read('Pages/Bez hlavičky.md'), read('Pages/Neplatná hlavička.md'), '---\ntype: schůzka\nreview: unreviewed\ntitle: "Neuzavřená\n---\nTělo.\n', '']) {
    assert.deepEqual(transform('Pages/Hlavička.md', t, [put('reviewed')]), { kind: 'unchanged' }, `unchanged: ${JSON.stringify(t.slice(0, 40))}`)
  }
  const n = note('review: unreviewed\n', 'review: unreviewed\n\nreview: text v těle\n')
  assert.equal(after(n, put('reviewed')), n.replace('review: unreviewed\n', 'review: reviewed\n'), 'control: a valid one changes, and only in the frontmatter')
})

test('fr_sto_04_ac16_change_type_and_put_review_make_one_text', () => {
  const clanek = read('Pages/Obyčejná stránka.md')
  const now = '2026-12-17T10:00:00+01:00'
  const t = transform('Pages/Obyčejná stránka.md', clanek, [{ op: 'change-type', type: 'nápad', now }, put('unreviewed')])
  const want = clanek.replace('type: page\n', 'type: nápad\n').replace(/^modified: .*$/m, `modified: ${now}\nreview: unreviewed`)
  assert.equal(t.kind === 'bytes' ? t.text : t.kind, want, 'type, modified and the appended review; nothing else')
})

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-6 (remove-key review)

test('fr_typ_12_ac6_remove_key_review_removes_the_whole_entry', () => {
  const napad = read(NAPAD)
  assert.equal(after(napad, REMOVE, NAPAD), swap(napad, 'review: unreviewed\n', ''), 'Nápad k ověření: only its review line; modified stays')
  for (const entry of ['review: reviewed\n', 'review: možná\n', 'review:\n', 'review: "unreviewed"\n', 'review:\n  - a\n  - b\n']) {
    const n = note(`# nad ním\n${entry}# pod ním\nmísto: Řež\n`)
    assert.equal(after(n, REMOVE), swap(n, entry, ''), `${JSON.stringify(entry)}: whatever its value; the comments stay`)
  }
  const crlf = note('review: unreviewed\n', 'Bez konce řádku').replace(/\n/g, '\r\n')
  assert.equal(after(crlf, REMOVE), swap(crlf, 'review: unreviewed\r\n', ''), 'CRLF kept')
})

test('fr_typ_12_ac6_remove_key_review_is_unchanged_without_an_entry', () => {
  assert.deepEqual(transform(PORADA, read(PORADA), [REMOVE]), { kind: 'unchanged' }, 'Porada has no review')
  assert.deepEqual(transform('Pages/Bez hlavičky.md', read('Pages/Bez hlavičky.md'), [REMOVE]), { kind: 'unchanged' }, 'no frontmatter')
})
