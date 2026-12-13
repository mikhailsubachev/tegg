// Regression (QA review of PR 219, findings 1 and 4; D-3168, FR-LNK-03, FR-STO-04): the index splits `#…` off a Markdown
// link before it resolves it, the document engine didn't, so a rename or a move left `[a](./Alfa.md#Úvod)` behind.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { transform, type TextOp } from '../src/index.js'

const PATHS = ['Pages/Alfa.md', 'Pages/Zdroj.md', 'Tasks/Úkol.md']
const run = (path: string, text: string, op: TextOp): string => {
  const r = transform(path, text, [op])
  return r.kind === 'bytes' ? r.text : r.kind === 'unchanged' ? text : assert.fail(JSON.stringify(r))
}
const rename = (toStem: string): TextOp => ({ op: 'retarget-links', fromPath: 'Pages/Alfa.md', fromStem: 'Alfa', fromTitle: 'Alfa', toPath: `Pages/${toStem}.md`, toStem, toTitle: toStem, paths: PATHS })
const move = (from: string, to: string, files: string[] = []): TextOp => ({ op: 'relink', moves: [{ from, to }], paths: PATHS, files })
const FRAGMENTS = ['#Úvod', '#^b1', '#%C3%9Avod%20a%2Fb', '#a/b.md']

test('bug_pr219_fr_lnk_03_rename_keeps_the_fragment', () => {
  for (const f of FRAGMENTS) {
    assert.equal(run('Pages/Zdroj.md', `[a](./Alfa.md${f})\n`, rename('Gama')), `[a](./Gama.md${f})\n`)
    assert.equal(run('Pages/Zdroj.md', `[a](Alfa.md${f} "titul")\n`, rename('Nový text')), `[a](./Nový%20text.md${f} "titul")\n`)
    assert.equal(run('Tasks/Úkol.md', `[a](<../Pages/Alfa.md${f}>)\n`, rename('Nový text')), `[a](<../Pages/Nový text.md${f}>)\n`)
    assert.equal(run('Tasks/Úkol.md', `[a](../Pages/%41lfa.md${f})\n`, rename('Nový text')), `[a](../Pages/Nov%C3%BD%20text.md${f})\n`)
  }
})

test('bug_pr219_fr_sto_04_moving_the_target_keeps_the_fragment', () => {
  for (const f of FRAGMENTS) {
    assert.equal(run('Pages/Zdroj.md', `[a](./Alfa.md${f})\n`, move('Pages/Alfa.md', 'Books/Alfa.md')), `[a](../Books/Alfa.md${f})\n`)
  }
})

test('bug_pr219_fr_sto_04_moving_the_linking_note_keeps_the_fragment', () => {
  for (const f of FRAGMENTS) {
    assert.equal(run('Pages/Zdroj.md', `[a](./Alfa.md${f})\n`, move('Pages/Zdroj.md', 'Books/Zdroj.md')), `[a](../Pages/Alfa.md${f})\n`)
  }
  const pdf = ['Pages/plán.pdf']
  assert.equal(run('Pages/Zdroj.md', '[p](./plán.pdf#page=3)\n', move('Pages/Zdroj.md', 'Books/Zdroj.md', pdf)), '[p](../Pages/plán.pdf#page=3)\n')
})

test('bug_pr219_fr_sto_04_a_relative_embed_survives_the_move_of_its_note', () => {
  const op = move('Pages/Zdroj.md', 'Books/Zdroj.md', ['Pages/foto.png'])
  assert.equal(run('Pages/Zdroj.md', '![[./foto.png|200]]\n', op), '![[Pages/foto.png|200]]\n')
  assert.equal(run('Pages/Zdroj.md', '![[foto.png]] ![[./jinde.png]]\n', op), '![[foto.png]] ![[./jinde.png]]\n', 'a name, and a missing file, stay as written')
})

test('bug_pr219_fr_lnk_03_other_links_keep_their_bytes', () => {
  const same = '[a](#Alfa) [b](https://example.com/Alfa.md#x) [c](./Alfabet.md#Alfa) [d](./Alfa%23.md)\n'
  assert.equal(run('Pages/Zdroj.md', same, rename('Gama')), same)
})
