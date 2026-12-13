// Slices SM-2 and SM-3, L1: writing the standard forms in `@tegg/doc` (docs/acceptance/standard-markdown-writing.md SM3,
// SM5, FR-FMT-14 AC-17…AC-21; contract docs/contracts/standard-markdown-writing.md §1, §4; D-3205). Exact bytes come from
// the shared corpus tests/fixtures/format/standard-write/; random notes are in standard_write_props.ac.test.ts, the editor
// in packages/editor/test/standard_write.ac.test.ts. Written from the ACs and the contract only (D-61). `standardize`
// returns its input and `standardLink` an empty text until the build, so every test fails on an assertion.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { applyInboxChange, parse, resolveFrom, setMindmapLayout, standardize, standardLink, transform, wrapMindmap, type StandardTarget } from '../src/index.js'
import { CORPUS, lookup, lookupIn, meaning, pathOf } from './standard-write-corpus.js'

const NOW = '2026-12-13T10:00:00+01:00'
const S = 'Pages/Zdroj.md'
const write = (text: string, source = S) => standardize(source, text, lookup)
/** Rows whose result isn't the expected one. */
const wrong = (rules: RegExp) => {
  const rows = CORPUS.body.filter((c) => rules.test(c.rule))
  assert.ok(rows.length > 0, `setup: the corpus has rows for ${rules}`)
  return rows.map((c) => ({ name: c.name, want: c.new, got: standardize(c.source, c.old, lookup) })).filter((r) => r.got !== r.want)
}

// ------------------------------------------------------------------------------------------------ AC-17

test('fr_fmt_14_ac17_new_text_uses_standard_forms', () => {
  assert.deepEqual(wrong(/^SM3|^escaping|^path|^encoding|^same note|^callout alias|^place|^line endings/), [], 'every row of SM3')
})

test('fr_fmt_14_ac17_one_link', () => {
  const bad = CORPUS.links.map((c) => ({ name: c.name, want: c.out, got: standardLink(c.source, c.target, c.opts) })).filter((r) => r.got !== r.want)
  assert.deepEqual(bad, [], '`standardLink`, the only place that builds one')
})

test('fr_fmt_14_ac17_link_text_never_becomes_markdown', () => {
  // Titles whose exact escaping the contract leaves open: read back, each is one link that shows just its text.
  for (const title of ['~~škrt~~', '==zvýraznění==', '$x$ a $y$', 'Plán #štítek', '#štítek', 'C:\\*složka', 'a ![b](c) d', '**tučně**', '[[Čajovna]]', 'konec \\', '](x) <b>', 'a_b_c', '%%skryté%%']) {
    const t: StandardTarget = { path: 'Pages/Cíl.md', title, kind: 'note' }
    const text = `Před ${standardLink(S, t)} za.\n`
    const m = meaning(S, text, {})
    assert.deepEqual([m.links, m.tags], [[['Pages/Cíl.md', null, false, null]], []], `${title}: one link, no tag: ${text}`)
    assert.equal(m.words, `Před ⟦Pages/Cíl.md#|${title}⟧ za.\n`, `${title}: the text: ${text}`)
  }
})

test('fr_fmt_14_ac17_new_mindmaps', () => {
  assert.equal(wrapMindmap(['- Brno\n  - Hrad'], []), '**Mindmap**\n\n- Brno\n  - Hrad', 'wrapped in a mindmap')
  assert.equal(wrapMindmap(['1) První\n2) Druhý'], []), '**Mindmap**\n\n1) První\n2) Druhý', 'a numbered list keeps its markers')
  // D-3205 over §4: the layout of an old map changes inside its old form.
  assert.equal(setMindmapLayout('> [!mindmap]\n> - a', 'spider'), '> [!mindmap|spider]\n> - a', 'an old mindmap keeps its form')
})

test('fr_fmt_14_ac17_link_to_writes_a_standard_link', () => {
  const note = '---\ntitle: Nápad\nmodified: 2026-12-01T09:00:00+01:00\n---\nText.\n'
  const want = `---\ntitle: Nápad\nmodified: ${NOW}\n---\nText.\n\n[Koupit lístky](../Tasks/Koupit%20lístky.md)\n`
  const one = applyInboxChange(note, { op: 'append-link', target: 'Koupit lístky', now: NOW, source: 'Quick Notes/Nápad.md', toPath: 'Tasks/Koupit lístky.md', toTitle: 'Koupit lístky' })
  assert.equal(one.kind === 'bytes' ? one.text : null, want, 'one note: `append-link`')
  const many = transform('Quick Notes/Nápad.md', note, [{ op: 'append-link-to', toPath: 'Tasks/Koupit lístky.md', toTitle: 'Koupit lístky', paths: ['Quick Notes/Nápad.md', 'Tasks/Koupit lístky.md'], now: NOW }])
  assert.equal(many.kind === 'bytes' ? many.text : null, want, 'several notes: `append-link-to`')
})

// ------------------------------------------------------------------------------------------------ AC-19

test('fr_fmt_14_ac19_unresolved_links_keep_their_form', () => {
  const old = CORPUS.body.filter((c) => c.rule === 'kept (D-3193)')
  assert.equal(old.length, 3, 'setup: no such note, not known yet, a missing image')
  assert.deepEqual(wrong(/^kept \(D-3193\)$/), [], 'a link without a target stays, the one beside it is converted')
  // Once the note exists the conversion writes its path.
  const text = 'Viz [[Ještě nenapsaná|plán]].\n'
  const made = lookupIn({ 'Ještě nenapsaná': { path: 'Pages/Ještě nenapsaná.md', title: 'Ještě nenapsaná', kind: 'note' } })
  assert.equal(standardize(S, text, () => null), text)
  assert.equal(standardize(S, text, () => undefined), text)
  assert.equal(standardize(S, text, made), 'Viz [plán](./Ještě%20nenapsaná.md).\n')
})

// ------------------------------------------------------------------------------------------------ AC-20

test('fr_fmt_14_ac20_converted_links_keep_their_target', () => {
  // `[[Plán]]` leads to another note from each folder; the lookup answers as it resolves from the source.
  const paths = ['Pages/Plán.md', 'Projekty/Plán.md', 'Pages/Zdroj.md', 'Projekty/Zdroj.md']
  for (const source of ['Pages/Zdroj.md', 'Projekty/Zdroj.md']) {
    const path = resolveFrom(source, 'Plán', false, paths)!
    const out = standardize(source, '[[Plán]]\n', () => ({ path, title: 'Plán', kind: 'note' }))
    assert.equal(out, '[Plán](./Plán.md)\n', source)
    assert.equal(resolveFrom(source, './Plán.md', true, paths), path, 'and it reads back to that note')
  }
  // Names an old vault may hold (docs/acceptance: `#`, `%`, `(2)`, `[x]`, `?`, NFD, an emoji).
  for (const name of ['C# tipy', 'Sleva 20%', 'Kniha (2)', 'Seznam [x]', 'Co dál?', 'Řeka'.normalize('NFD'), '🎉 Oslava', '100%41', 'a & b', "Evin 'plán'"]) {
    const path = `Projekty/Léto 2026/${name}.md`
    const out = standardLink(S, { path, title: name, kind: 'note' })
    const url = /\]\(([^)]*)\)$/.exec(out)?.[1] ?? ''
    assert.ok(url.startsWith('../Projekty/Léto%202026/'), `${name}: letters stay readable: ${out}`)
    assert.equal(url, url.normalize('NFC'), `${name}: NFC`)
    assert.equal(pathOf(S, decodeURIComponent(url)), path.normalize('NFC'), `${name}: the path`)
    assert.deepEqual(meaning(S, `${out}\n`, {}).links, [[path.normalize('NFC'), null, false, null]], `${name}: and Tegg reads that link: ${out}`)
  }
})

test('fr_fmt_14_ac20_a_table_stays_whole', () => {
  assert.deepEqual(wrong(/^table$/), [], 'links and an image with a width in cells')
  const text = '| a | b |\n| --- | --- |\n| [[Čajovna\\|x]] | [[Svislítko]] |\n'
  const out = standardize(S, text, lookupIn({ ...CORPUS.targets, Svislítko: { path: 'Pages/Svislítko.md', title: 'A | B', kind: 'note' } }))
  assert.equal(out, '| a | b |\n| --- | --- |\n| [x](./Čajovna.md) | [A \\| B](./Svislítko.md) |\n', 'a title with a pipe')
  assert.deepEqual(parse(out).blocks.map((b) => b.kind), ['table'])
})

// ------------------------------------------------------------------------------------------------ AC-21

test('fr_fmt_14_ac21_forms_that_do_not_read_back_are_kept', () => {
  assert.equal(CORPUS.body.filter((c) => c.rule === 'read-back').length, 6, 'setup: AC-21\'s four cases, and a mindmap without a single list')
  assert.deepEqual(wrong(/^read-back$/), [], 'the block keeps its form, its links are converted')
})

test('fr_fmt_14_ac21_kept_forms', () => {
  assert.deepEqual(wrong(/^kept/), [], 'embedded notes, highlights, code, query blocks, foldable callouts (SM3)')
})

test('fr_fmt_14_ac21_only_the_links_change_in_a_line', () => {
  assert.deepEqual(wrong(/^patch$/), [], 'odd spacing, markers and emphasis keep their bytes (FR-FMT-07)')
  assert.equal(write('[[Čajovna]]'), '[Čajovna](./Čajovna.md)', 'no line break is added')
})

test('fr_fmt_14_ac21_the_corpus_is_written_once', () => {
  for (const c of CORPUS.body) {
    const out = write(c.old, c.source)
    assert.equal(out, c.new, c.name)
    assert.equal(write(out, c.source), out, `${c.name}: a second time changes nothing`)
    assert.deepEqual(meaning(c.source, out, CORPUS.targets), meaning(c.source, c.old, CORPUS.targets), `${c.name}: the same meaning`)
  }
})
