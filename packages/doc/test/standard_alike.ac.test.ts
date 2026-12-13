// Slice SM-1, L1: the notes of tests/fixtures/vaults/standard-old/ and standard-new/ (its README.md) read alike in
// `@tegg/doc` (docs/acceptance/standard-markdown.md FR-FMT-14 AC-14, the card previews; contract
// docs/contracts/standard-markdown.md §4, §5). The index side is crates/tegg-core/tests/ac_standard_markdown.rs.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cardBlocks, extract, parse } from '../src/index.js'
import { REPO } from './standard-corpus.js'

const NOTES = ['Pages/Výlet do Brna.md', 'Pages/Zahrada.md', 'Quick Notes/Nápad.md', 'Tasks/Koupit lístky.md', 'Tasks/Zalít záhon.md']
const read = (form: 'old' | 'new', rel: string) => readFileSync(resolve(REPO, `tests/fixtures/vaults/standard-${form}`, rel), 'utf8')

test('fr_fmt_14_ac14_old_and_new_forms_index_alike', () => {
  const bad: unknown[] = []
  for (const rel of NOTES) {
    const of = (form: 'old' | 'new') => {
      const text = read(form, rel)
      const x = extract(text, 'Poznámka')
      return { cards: cardBlocks(text), kinds: parse(text).blocks.map((b) => b.kind), tags: x.tags, embeds: x.links.map((l) => l.embed), blockKinds: x.blocks.map((b) => b.kind), attributes: x.attributes }
    }
    const [a, b] = [of('old'), of('new')]
    for (const k of Object.keys(a) as (keyof typeof a)[]) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) bad.push([rel, k, 'old', a[k], 'new', b[k]])
  }
  assert.deepEqual(bad, [], 'cards, blocks, tags and embeds of each note')
})
