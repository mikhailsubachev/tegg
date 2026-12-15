// Slices SM-2 and SM-3, L1 and L2: headers in the standard layout in `@tegg/doc` (docs/acceptance/
// standard-markdown-writing.md SM4, FR-FMT-14 AC-22, AC-23; contract docs/contracts/standard-markdown-writing.md §2;
// D-3195, D-3206). Exact bytes: the `headers` of tests/fixtures/format/standard-write/cases.json and the tables below. What
// Google Docs does to a header is modelled by `asDocs`, which is first held to the captured files of
// tests/fixtures/format/google-docs/. Rust's `media_object` and the writes of the core are L4. Written from the ACs and
// the contract only (D-61). Seeds of the random tests: standard-write-corpus.ts.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  applyInboxChange, importNew, importNote, isStandardHeader, mediaObject, newDailyNote, newNote, newObject, parse, removeAttribute, setAttribute, setFlowList, setRange, setTagColor, setValue,
  standardHeader, tagFile, touchModified, transform, undocs, type Value,
} from '../src/index.js'
import { stringify } from 'yaml'
import { readFormat } from './standard-corpus.js'
import { CORPUS, rng, RUNS, SEEDS, TIMEOUT, type Rng } from './standard-write-corpus.js'

const NOW = '2026-12-13T10:00:00+01:00'
const ID = '01JBSW0000000000000000N001'
const newId = () => ID
const data = (t: string) => { const f = parse(t).frontmatter; assert.equal(f?.error ?? null, null, `the header is valid: ${t}`); return f?.data ?? null }
const STAMPS = `created: ${NOW}  \nmodified: ${NOW}  \n`

// ------------------------------------------------------------------------------------------------ AC-22: the layout

test('fr_fmt_14_ac22_headers_use_the_standard_layout', () => {
  const bad = CORPUS.headers.map((c) => ({ name: c.name, want: c.new, got: standardHeader(c.old) })).filter((r) => r.got !== r.want)
  assert.deepEqual(bad, [], 'every row of SM4; an invalid, missing or joined header comes back unchanged (NFR-REL-03)')
  for (const c of CORPUS.headers) {
    assert.equal(isStandardHeader(c.new), true, `${c.name}: is in the layout`)
    assert.equal(isStandardHeader(c.old), c.old === c.new, `${c.name}: the old one is not`)
  }
})

test('fr_fmt_14_ac22_headers_google_docs_joined_stay', () => {
  for (const name of ['whole-note', 'inline-no-tags']) {
    const text = readFormat(`google-docs/${name}.docs.md`)
    assert.equal(standardHeader(text), text, `${name}.docs.md`)
    assert.equal(standardHeader(readFormat(`google-docs/${name}.before.md`)) === readFormat(`google-docs/${name}.before.md`), false, `${name}.before.md, before Docs joined it, is rewritten`)
  }
})

// ------------------------------------------------------------------------------------------------ AC-22: new files

test('fr_fmt_14_ac22_a_new_note', () => {
  const got = newNote({ type: 'Page', title: 'Kniha "Duna": díl 1', attributes: [['tags', ['cestování', 'výlet']], ['popis', 'První\nDruhý'], ['stav', 'Nový'], ['vztah', { link: 'Čajovna' }]], body: 'Text.', now: NOW, newId })
  assert.equal(got, `---\nid: ${ID}  \ntype: page  \ntitle: 'Kniha "Duna": díl 1'  \ntags:\n- cestování\n- výlet\n\npopis: "První\\nDruhý"  \nstav: Nový  \nvztah: "[[Čajovna]]"  \n${STAMPS}\n---\nText.\n`)
})

test('fr_fmt_14_ac22_a_new_object', () => {
  const type = { key: 'projekt', review: 'on' as const, attributes: [{ key: 'stav', type: 'select', default: 'Nový' }, { key: 'oblasti', type: 'multi-select' }] }
  // The template's header has the old layout; the new file has the standard one.
  const template = '---\noblasti:\n  - Práce\n  - Doma\npopis: |-\n  a\n  b\nzdroj: kniha\n---\n## Cíl\n'
  const got = newObject({ type, title: 'Zahrada', template, now: NOW, newId, values: [['tags', ['plán', 'jaro']]] })
  assert.equal(got, `---\nid: ${ID}  \ntype: projekt  \ntitle: Zahrada  \nstav: Nový  \noblasti:\n- Práce\n- Doma\n\npopis: "a\\nb"  \nzdroj: kniha  \ntags: [plán, jaro]  \nreview: unreviewed  \n${STAMPS}\n---\n## Cíl\n`)
  const captured = newObject({ type: { key: 'quick-note', review: 'locked', attributes: [] }, title: 'Nápad', template: null, now: NOW, newId, capture: true, body: 'Text' })
  assert.equal(captured, `---\nid: ${ID}  \ntype: quick-note  \ntitle: Nápad  \nreview: unreviewed  \n${STAMPS}\n---\nText\n`, 'a capture')
})

test('fr_fmt_14_ac22_daily_notes_tags_and_media', () => {
  assert.equal(
    newDailyNote({ date: '2026-12-13', keys: [['tags', 'tags:\n  - deník\n']], body: 'Dnes\n', id: ID, now: NOW }),
    `---\nid: ${ID}  \ntype: daily-note  \ntitle: "2026-12-13"  \ndate: 2026-12-13  \ntags:\n- deník\n\nreview: unreviewed  \n${STAMPS}\n---\nDnes\n`, 'a Daily Note with a key of an old template')
  assert.equal(tagFile({ id: ID, title: 'účty', color: 'orange', now: NOW }), `---\nid: ${ID}  \ntype: tag  \ntitle: účty  \ncolor: orange  \n${STAMPS}\n---\n`, 'a tag')
  assert.equal(
    mediaObject({ id: ID, title: 'Záhon', now: NOW, embed: 'záhon.png', info: { mediaType: 'image/png', ext: 'png', width: 64, height: 48, pages: null }, size: 1234, source: 'Plán zahrady' }),
    `---\nid: ${ID}  \ntype: image  \ntitle: Záhon  \n${STAMPS}file: "[[záhon.png]]"  \nmedia-type: image/png  \nsize: 1234  \nwidth: 64  \nheight: 48  \nsource: "[[Plán zahrady]]"  \n\n---\n`, 'an image object')
})

test('fr_fmt_14_ac22_imported_notes', () => {
  const frontmatter: Parameters<typeof importNote>[2]['frontmatter'] = [['id', ID], ['type', 'page'], ['title', 'Zdroj: "A"'], ['tags', ['a', 'b']], ['created', { datetime: NOW }], ['modified', { datetime: NOW }]]
  const note = importNote('Pages/Zdroj.md', "---\ntype: 'Page'\ntitle: 'Zdroj'\n---\n\nText.\n", { frontmatter, links: [], paths: ['Pages/Zdroj.md'] })
  const made = importNew('Images/Obrázek.md', { kind: 'media', frontmatter, file: 'Obrázek.png' })
  for (const [what, text] of [['importNote', note], ['importNew', made]]) {
    assert.ok(text.startsWith(`---\nid: ${ID}  \ntype: page  \ntitle: 'Zdroj: "A"'  \n`), `${what}: ${text}`)
    assert.equal(isStandardHeader(text), true, `${what}: the whole header`)
    assert.deepEqual(data(text), { id: ID, type: 'page', title: 'Zdroj: "A"', tags: ['a', 'b'], created: NOW, modified: NOW }, `${what}: the same values`)
  }
})

// ------------------------------------------------------------------------------------------------ AC-22: a changed property

const STD = '---\nid: X  \ntitle: Výlet  \ntags:\n- a\n- b\n\nštítky: [x, y]  \nobdobí-start: 2026-01-01  \nobdobí-end: 2026-01-02  \nstav: Nový  \nmodified: 2026-01-01T00:00:00+01:00  \n\n---\nText.\n'
const OLD = '---\nid: X\ntitle: Výlet\ntags:\n  - a\n  - b\nštítky: [x, y]\nobdobí-start: 2026-01-01\nobdobí-end: 2026-01-02\nstav: Nový\nmodified: 2026-01-01T00:00:00+01:00\n---\nText.\n'
const bytes = (r: ReturnType<typeof transform> | ReturnType<typeof applyInboxChange>) => (r.kind === 'bytes' ? r.text : null)
/** [what, the writer, the text it finds, what it writes in the standard layout, what it writes in the old one]. */
const WRITERS: [string, (t: string) => string | null, [string, string], [string, string]][] = [
  ['a text', (t) => setAttribute(parse(t), 'stav', 'Hotovo'), ['stav: Nový  \n', 'stav: Hotovo  \n'], ['stav: Nový\n', 'stav: Hotovo\n']],
  ['a text through setValue', (t) => setValue(parse(t), 'stav', 'Hotovo'), ['stav: Nový  \n', 'stav: Hotovo  \n'], ['stav: Nový\n', 'stav: Hotovo\n']],
  ['several lines', (t) => setAttribute(parse(t), 'stav', 'a\nb "c"'), ['stav: Nový  \n', 'stav: "a\\nb \\x22c\\x22"  \n'], ['stav: Nový\n', 'stav: |-\n  a\n  b "c"\n']],
  ['a list', (t) => setAttribute(parse(t), 'tags', ['a', 'c']), ['- a\n- b\n\n', '- a\n- c\n\n'], ['  - a\n  - b\n', '  - a\n  - c\n']],
  ['a removed key', (t) => removeAttribute(parse(t), 'stav'), ['stav: Nový  \n', ''], ['stav: Nový\n', '']],
  ['a removed list', (t) => removeAttribute(parse(t), 'tags'), ['tags:\n- a\n- b\n\n', ''], ['tags:\n  - a\n  - b\n', '']],
  ['a list in brackets', (t) => setFlowList(parse(t), 'štítky', ['x', 'z']), ['[x, y]  \n', '[x, z]  \n'], ['[x, y]\n', '[x, z]\n']],
  ['a date range', (t) => setRange(parse(t), 'období', '2026-01-01', '2026-03-04'), ['-end: 2026-01-02  \n', '-end: 2026-03-04  \n'], ['-end: 2026-01-02\n', '-end: 2026-03-04\n']],
  ['a new key', (t) => setAttribute(parse(t), 'priorita', 'Vysoká'), ['\n---\nText', 'priorita: Vysoká  \n\n---\nText'], ['---\nText', 'priorita: Vysoká\n---\nText']],
  ['modified', (t) => touchModified(t, `${t}Další.\n`, NOW), ['modified: 2026-01-01T00:00:00+01:00  \n\n---\nText.\n', `modified: ${NOW}  \n\n---\nText.\nDalší.\n`], ['modified: 2026-01-01T00:00:00+01:00\n---\nText.\n', `modified: ${NOW}\n---\nText.\nDalší.\n`]],
  ['the tag colour', (t) => setTagColor(t, 'red', '2026-01-01T00:00:00+01:00'), ['title: Výlet  \n', 'title: Výlet  \ncolor: red  \n'], ['title: Výlet\n', 'title: Výlet\ncolor: red\n']],
  ['a job', (t) => bytes(transform('Pages/Výlet.md', t, [{ op: 'set-title', title: 'Cesta', now: '2026-01-01T00:00:00+01:00' }])), ['title: Výlet  \n', 'title: Cesta  \n'], ['title: Výlet\n', 'title: Cesta\n']],
  ['the Inbox', (t) => bytes(applyInboxChange(t, { op: 'set-review', value: 'reviewed', now: '2026-01-01T00:00:00+01:00' })), ['\n---\nText', 'review: reviewed  \n\n---\nText'], ['---\nText', 'review: reviewed\n---\nText']],
]

test('fr_fmt_14_ac22_a_changed_property_keeps_the_layout', () => {
  const bad: unknown[] = []
  for (const [what, write, std, old] of WRITERS) {
    for (const [layout, text, [from, to]] of [['standard', STD, std], ['old', OLD, old]] as const) {
      assert.equal(text.split(from).length, 2, `setup: ${what}: ${layout} holds ${JSON.stringify(from)} once`)
      const got = write(text)
      const want = text.replace(from, () => to)
      if (got !== want) bad.push({ what, layout, want, got })
    }
  }
  assert.deepEqual(bad, [], 'only the lines of that property change, in the layout the header has (D-3206)')
})

test('fr_fmt_14_ac22_a_new_key_after_a_list', () => {
  // The list keeps its empty line, so the header stays in the layout (§2's table over "before the last empty line").
  const text = '---\ntitle: A  \ntags:\n- a\n\n---\nText.\n'
  assert.equal(setAttribute(parse(text), 'stav', 'Nový'), '---\ntitle: A  \ntags:\n- a\n\nstav: Nový  \n\n---\nText.\n')
  assert.equal(setAttribute(parse('---\ntitle: A  \n\n---\nText.\n'), 'tags', ['a', 'b']), '---\ntitle: A  \ntags:\n- a\n- b\n\n---\nText.\n', 'a new list at the end')
})

// ------------------------------------------------------------------------------------------------ AC-23

const PUNCT = /[!-/:-@[-`{-~]/
/** Text as Docs writes it back: its own reading of Markdown, escaped again; a web or e-mail address becomes a link. */
function docsInline(s: string): string {
  const esc = (x: string) => {
    let out = ''
    for (let i = 0; i < x.length; i++) {
      const literal = x[i] === '\\' && PUNCT.test(x[i + 1] ?? '')
      const c = literal ? x[++i] : x[i]
      out += c === '\\' || '[]_~<#|'.includes(c) || (literal && c === '*') ? `\\${c}` : c
    }
    return out
  }
  return s.split(/(https?:\/\/[^\s"'\]]+|[\w.]+@[\w.]+\.\w+)/).map((p, i) => (i % 2 === 0 ? esc(p) : p.includes('@') && !p.includes('/') ? `[${p}](mailto:${p})` : `[${esc(p).replace('://', '\\://').replace(/&/g, '\\&')}](${p})`)).join('')
}
/** A header in the standard layout after one edit in Docs. */
function asDocs(text: string): string {
  const end = text.indexOf('\n---\n', 3)
  const lines = text.slice(4, end).split('\n')
  const out: string[] = []
  lines.forEach((l, i) => {
    if (l.startsWith('- ')) {
      if (!lines[i - 1].startsWith('- ')) out.push('')
      out.push(`- ${docsInline(l.slice(2))}${lines[i + 1]?.startsWith('- ') ? '  ' : ''}`)
    } else if (l === '' || l.endsWith(':')) out.push(docsInline(l))
    else {
      assert.ok(l.endsWith('  '), `Docs would join the line ${JSON.stringify(l)} with the next one`)
      out.push(`${docsInline(l.slice(0, -2)).replace(/: -(?=\d)/, ': \\-')}  `)
    }
  })
  return `---\n\n${out.join('\n')}\n---\n${text.slice(end + 5).trimEnd()} EDITED`
}

test('fr_fmt_14_ac23_values_survive_google_docs', () => {
  // The model against the captured files: every line but the comment and what stands next to it.
  for (const [name, skip] of [['header-values', /^(rating|\\?# a)/], ['standard-forms', /^$/], ['standard-forms-2', /^$/]] as const) {
    const head = (t: string) => t.slice(0, t.indexOf('\n---\n', 3)).split('\n').filter((l) => l !== '' && !skip.test(l))
    assert.deepEqual(head(asDocs(readFormat(`google-docs/${name}.before.md`))), head(readFormat(`google-docs/${name}.docs.md`)), `setup: ${name}`)
  }
  assert.ok(readFormat('google-docs/multi-line.docs.md').includes(`\n${docsInline('escaped: "First line\\nSecond line"')}  \n`), 'setup: the one form of several lines Docs kept')

  const values: Record<string, Value> = {
    řádky: 'První řádek\nDruhý řádek', prázdný: 'a\n\nb\n', uvozovky: 'Kniha "Duna": díl 1', obojí: 'Řekl "ano"\nC:\\nové', cesta: 'C:\\temp\\nové', tab: 'a\tb',
    mřížka: '#1 nebo ne', dvojtečka: 'a: b', odkaz: '[[Můj nápad]]', vztah: { link: 'Kniha (2)|Kniha' }, web: 'https://example.com/a_b?x=1&y=2', den: '2026-10-16', číslo: '123',
    ano: 'true', apostrof: "It's #1", seznam: ['"a": b', '[[A_b]]', 'x_y', 'https://example.com/a_b'],
  }
  const text = newNote({ type: 'Page', title: 'Hodnoty', attributes: Object.entries(values), body: 'Konec.', now: NOW, newId })
  const want = { ...values, vztah: '[[Kniha (2)|Kniha]]' }
  const pick = (t: string) => Object.fromEntries(Object.entries(data(t) ?? {}).filter(([k]) => k in values))
  assert.equal(isStandardHeader(text), true, text)
  assert.deepEqual(pick(text), want, 'read back directly')
  assert.deepEqual(pick(undocs(asDocs(text))), want, 'and after Docs')
})

test('fr_fmt_14_ac23_a_backslash_before_punctuation', () => {
  // Markdown reads `\\` and `\_` as an escaped character, so Docs drops a backslash that stands there in the open.
  for (const v of ['\\\\server\\sdílené', 'C:\\_data', 'a\\[b\\]', 'konec "\\#1"']) {
    const text = newNote({ type: 'Page', title: 'Hodnoty', attributes: [['cesta', v]], now: NOW, newId })
    assert.equal(isStandardHeader(text), true, text)
    assert.equal(data(text)?.cesta, v, `${v}: directly`)
    assert.equal(data(undocs(asDocs(text)))?.cesta, v, `${v}: after Docs: ${text}`)
  }
})

test('fr_fmt_14_ac23_line_breaks_are_read_after_docs', () => {
  // D-3195 changes H4: in double quotes `\\n`, `\\t`, `\\x22`, `\\x5C` and control characters lose one backslash, other `\\` stay.
  const rows: [string, string][] = [
    ['"First line\\\\nSecond line"', '"First line\\nSecond line"'], ['"a\\\\tb"', '"a\\tb"'], ['"Řekl \\\\x22ano\\\\x22"', '"Řekl \\x22ano\\x22"'], ['"C:\\\\x5Cdata\\\\nx"', '"C:\\x5Cdata\\nx"'],
    ['"a\\\\x07b"', '"a\\x07b"'], ['"C:\\\\data"', '"C:\\\\data"'], ['"a\\\\x41"', '"a\\\\x41"'], ['C:\\\\nové', 'C:\\nové'], ["'C:\\\\nové: x'", "'C:\\nové: x'"],
  ]
  const bad = rows.map(([docs, want]) => ({ docs, want: `---\na: ${want}  \n\n---\n\nText.\n`, got: undocs(`---\n\na: ${docs}  \n\n---\n\nText.\n`) })).filter((r) => r.got !== r.want)
  assert.deepEqual(bad, [])
})

const PARTS = ['slovo', 'Žluťoučký kůň', '"', '"ano"', "'", '\n', '\n\n', ': ', ' #', '#1', '[[A]]', '[x]', '{', 'a_b', '\\n', '\\dir', 'C:\\temp', 'https://example.com/a_b?x=1', '2026-10-16', '10:30', '12', 'true', '~', ' - ', '|', 'eva@example.com', '%', ',', '\t', '!', '🎉', '>']
const value = (r: Rng): string => {
  const s = Array.from({ length: 1 + r.below(5) }, () => r.pick(PARTS)).join(r.chance(50) ? ' ' : '').replace(/ {2,}/g, ' ').replace(/^ +|[ \n]+$/g, '')
  // A backslash before punctuation has its own test above; an address ends at a space.
  return s.replace(/\\(?=[!-/:-@[-`{-~])/g, '\\a').replace(/(https:\S*|eva@\S*)/g, (m) => (m.startsWith('eva') ? 'eva@example.com' : 'https://example.com/a_b')) || 'x'
}

test('fr_fmt_14_ac23_random_values_survive_google_docs', { timeout: TIMEOUT }, () => {
  for (const seed of SEEDS) {
    for (let i = 0; i < RUNS * 5; i++) {
      const r = rng(seed * 31 + i * 7919 + 1)
      const props: Record<string, string | string[]> = { a: value(r), seznam: Array.from({ length: 1 + r.below(3) }, () => value(r).replace(/\n/g, ' ').trim() || 'x'), b: value(r), klíč_2: value(r) }
      const where = `seed = ${seed}, case ${i}: ${JSON.stringify(props)}`
      const made = newNote({ type: 'Page', title: value(r).replace(/\s+/g, ' '), attributes: Object.entries(props), body: 'Konec.', now: NOW, newId })
      // A header of another program: the YAML library's own layout, made standard by the conversion.
      const converted = standardHeader(`---\n${stringify(props, { lineWidth: 0 })}---\nKonec.\n`)
      for (const [what, text] of [['written by Tegg', made], ['converted', converted]] as const) {
        const read = (t: string) => Object.fromEntries(Object.entries(data(t) ?? {}).filter(([k]) => k in props))
        assert.equal(isStandardHeader(text), true, `${what}: ${where}\n${text}`)
        assert.deepEqual(read(text), props, `${what}, read directly: ${where}\n${text}`)
        assert.deepEqual(read(undocs(asDocs(text))), props, `${what}, read after Docs: ${where}\n${text}`)
      }
    }
  }
})
