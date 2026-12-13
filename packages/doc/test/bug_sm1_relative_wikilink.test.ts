// Regression (D-3168, docs/contracts/standard-markdown.md §3): `resolveFrom` and the Rust resolvers agree on targets that
// start with `./` or `../`, also inside `[[…]]`, so a note the index lists as linking is rewritten by a rename.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { resolveFrom } from '../src/transform.js'

const PATHS = ['Kořen.md', 'Pages/Blízko.md', 'Tasks/Úkol.md']

test('bug_sm1_fr_lnk_03_relative_targets_resolve_in_both_link_forms', () => {
  for (const markdown of [true, false]) {
    assert.equal(resolveFrom('Pages/Zdroj.md', '../Tasks/Úkol.md', markdown, PATHS), 'Tasks/Úkol.md')
    assert.equal(resolveFrom('Pages/Zdroj.md', './Blízko', markdown, PATHS), 'Pages/Blízko.md')
    assert.equal(resolveFrom('Kořen.md', './Pages/Blízko.md', markdown, PATHS), 'Pages/Blízko.md')
    assert.equal(resolveFrom('Pages/Zdroj.md', '../../Kořen.md', markdown, PATHS), null)
    assert.equal(resolveFrom('Pages/Zdroj.md', './Pages/Blízko.md', markdown, PATHS), null)
  }
})
