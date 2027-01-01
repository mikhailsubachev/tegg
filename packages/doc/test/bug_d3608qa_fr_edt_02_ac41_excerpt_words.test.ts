// D-3608's QA review: the excerpt of a row whose cells hold lists has one space between words, the same as the core's
// (crates/tegg-format/tests/bug_d3608qa_excerpt_words.rs, the same cases).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { extract } from '../src/index.js'

test('bug_d3608qa_fr_edt_02_ac41_one_space_between_words', () => {
  for (const [row, want] of [
    ['| [[Cíl]] | <ul> <li>Hala</li> </ul> | ž |', '<0> · Hala · ž'],
    ['| <ul><li>Hala</li> <li> #projekt</li></ul> | [[Cíl]] | ž |', 'Hala #projekt · <0> · ž'],
    ['| Hala<br>![x](../_attachments/a.png) | á | ž |', 'Hala <0> · á · ž'],
  ]) {
    const got = extract(`| Č | D | E |\n|---|---|---|\n${row}\n`, 'Malá').blocks as { segments: { text?: string; link?: number }[] }[]
    assert.deepEqual(got.map((b) => b.segments.map((s) => s.text ?? `<${s.link}>`).join('')), [want], row)
  }
})
