// Slice SM-1, L1: standard links, images and PDFs in `@tegg/doc` (docs/acceptance/standard-markdown.md FR-FMT-14 AC-1,
// AC-2, AC-4, AC-5, AC-6; contract docs/contracts/standard-markdown.md §3, §4). The expectations are the shared corpus
// tests/fixtures/format/standard/expected.json, also read by crates/tegg-format/tests/ac_standard_markdown.rs. Written
// from the ACs and the contract only (D-61). Links that start with `./` or `../` are read since D-3168, so each test
// also holds a part that SM-1 adds (image and PDF records, the one decoder, the lookup by name).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { cardBlocks, embedsIn, parse, resolveFrom } from '../src/index.js'
import { EXPECTED, isRelative, links, readable, readFormat } from './standard-corpus.js'

const kinds = (text: string) => parse(text).blocks.map((b) => b.kind)

// ------------------------------------------------------------------------------------------------ AC-1

test('fr_fmt_14_ac1_relative_links_are_note_links', () => {
  for (const [rel, want] of Object.entries(EXPECTED.relative)) {
    // `link-forms.docs.md` has no header, so it has no Docs mark and is read as it is.
    assert.deepEqual(links(readFormat(rel)).filter(isRelative), want, `${rel}: B, C, D, G, I, J (and the image L) with target, heading and text`)
  }
})

test('fr_fmt_14_ac1_a_path_without_md_is_no_note_link', () => {
  // Form F, `[no ext](../Tasks/my%20task)` (contract §10), next to the image of the same note, which is a record.
  const got = links(readFormat('google-docs/link-forms.before.md'))
  assert.deepEqual([got.some((l) => l.alias === 'no ext'), got.some((l) => l.embed)], [false, true], 'F is no record, the image is one')
})

// ------------------------------------------------------------------------------------------------ AC-2

test('fr_fmt_14_ac2_encoded_paths_resolve', () => {
  // `%20`, `%C4%8C`, `%282%29`, `\(2\)`, raw and NFD diacritics, `<…>`, `%25`, an encoded heading and block id; and a path
  // with an invalid `%zz`, whose valid parts are decoded (RT-2: contract §10 asks for one decoder; the Rust one is kept).
  assert.deepEqual(links(readFormat('standard/links.md')), EXPECTED.files['standard/links.md'].links, 'links.md')
  const images = links(readFormat('standard/images.md'))
  assert.deepEqual([...new Set(images.filter(isRelative).map((l) => l.target))], ['../_attachments/záhon.png'], 'images.md: `z%C3%A1hon.png` and `<…/záhon.png>` are one file')
})

// ------------------------------------------------------------------------------------------------ AC-4

const PATHS = [
  'Pages/Zdroj.md', 'Pages/Řeka.md', 'Tasks/Řeka.md', 'Projekty/Brno/Plán.md', 'Archiv/Plán.md', 'Quick Notes/Nápad.md',
  '_templates/Page/Šablona.md', '.trash/Pages/Smazaná.md',
]
const at = (target: string, source = 'Pages/Zdroj.md') => resolveFrom(source, target, true, PATHS)

test('fr_fmt_14_ac4_moved_note_is_found_by_name', () => {
  assert.equal(at('../Tasks/Nápad.md'), 'Quick Notes/Nápad.md', 'no file at the path: the note with that file name')
  assert.equal(at('./Archiv/2025/NÁPAD.md'), 'Quick Notes/Nápad.md', 'case-insensitive, whatever the folders were')
  assert.equal(at('../Tasks/Řeka.md'), 'Tasks/Řeka.md', 'a file at the path wins over the same-named note of the own folder')
  for (const name of ['Řeka', 'Plán', 'Nápad', 'Nikde', 'Šablona', 'Smazaná']) {
    for (const source of ['Pages/Zdroj.md', 'Tasks/Řeka.md', 'Kořen.md']) {
      assert.equal(at(`../Nikam/${name}.md`, source), source === 'Kořen.md' ? null : resolveFrom(source, name, false, PATHS), `${name} from ${source}: chosen as for [[${name}]]; a path that leaves the vault is unresolved`)
    }
  }
})

test('fr_fmt_14_ac4_only_relative_paths_are_looked_up_by_name', () => {
  assert.equal(at('../Tasks/Nápad.md'), 'Quick Notes/Nápad.md', 'a `../` path')
  assert.equal(at('Tasks/Nápad.md'), null, 'a path without `./` or `../` stays unresolved (D-3163)')
})

// ------------------------------------------------------------------------------------------------ AC-5

test('fr_fmt_14_ac5_standard_images_are_shown', () => {
  const text = readFormat('standard/images.md')
  const want = EXPECTED.files['standard/images.md']
  assert.deepEqual(links(text), want.links, 'every image is an embed record with its width; a web address, code and a comment give none')
  assert.deepEqual(kinds(text), want.kinds, 'an image alone in its paragraph is an embed block; inside a line and with a web address it is a paragraph')
})

test('fr_fmt_14_ac5_an_image_is_no_note_embed_and_looks_the_same_on_a_card', () => {
  const old = 'Úvod.\n\n![[záhon.png|400]]\n\nVlevo ![[záhon.png]] je.\n\n![[Čajovna]]\n'
  const std = 'Úvod.\n\n![záhon|400](../_attachments/z%C3%A1hon.png)\n\nVlevo ![záhon](../_attachments/z%C3%A1hon.png) je.\n\n![[Čajovna]]\n'
  assert.deepEqual(kinds(std), kinds(old), 'the same blocks')
  const values = (t: string) => { const e = embedsIn(t); return [...e.block, ...e.inline].map((x) => x.value) }
  assert.ok(!values(std).some((v) => v.includes('_attachments')), '`embedsIn` skips standard images')
  assert.ok(values(std).includes('Čajovna'), 'and still gives the note embed')
  assert.deepEqual(cardBlocks(std), cardBlocks(old), 'an object card shows both forms alike (§5)')
})

// ------------------------------------------------------------------------------------------------ AC-6

test('fr_fmt_14_ac6_standard_pdf_links', () => {
  const text = readFormat('standard/pdfs.md')
  const want = EXPECTED.files['standard/pdfs.md']
  assert.deepEqual(links(text), want.links, 'alone in a top-level paragraph: an embed without text; in a sentence or a list item (RT-3): a link with its text')
  assert.deepEqual(kinds(text), want.kinds, 'alone: an embed block')
  assert.deepEqual(cardBlocks('[smlouva.pdf](../_attachments/smlouva.pdf)\n'), cardBlocks('![[smlouva.pdf]]\n'), 'an object card shows both forms alike')
})

test('fr_fmt_14_ac6_the_captured_notes_give_every_link_of_the_corpus', () => {
  // The `before` files hold an image and a PDF in standard form next to every other link (AC-10 reads the `docs` files).
  for (const name of ['standard-forms', 'standard-forms-2']) {
    const rel = `google-docs/${name}.before.md`
    assert.deepEqual(links(readable(rel)), EXPECTED.files[rel].links, rel)
  }
})
