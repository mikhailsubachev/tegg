// Slice SM-1, L1: the paths Tegg rewrites (docs/acceptance/standard-markdown.md FR-FMT-14 AC-12, AC-13; contract
// docs/contracts/standard-markdown.md §7; D-383, D-825). The same on a real vault through the jobs:
// crates/tegg-jobs/tests/ac_standard_moves.rs. Written from the ACs and the contract only (D-61). Paths to another folder
// already start with `../`; each test also holds a link inside one folder, which is written without `./` today.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { transform, type TextOp } from '../src/index.js'

const PATHS = ['Kořen.md', 'Pages/Alfa.md', 'Pages/Beta.md', 'Pages/Zdroj.md', 'Tasks/Úkol.md', 'Books/Kniha.md']
const FILES = ['Pages/foto.png', '_attachments/plán.png', '_attachments/smlouva.pdf']
const run = (path: string, text: string, op: TextOp): string => {
  const r = transform(path, text, [op])
  return r.kind === 'bytes' ? r.text : text
}
const rename = (toStem: string): TextOp => ({ op: 'retarget-links', fromPath: 'Pages/Alfa.md', fromStem: 'Alfa', fromTitle: 'Alfa', toPath: `Pages/${toStem}.md`, toStem, toTitle: toStem, paths: PATHS })
const move = (from: string, to: string): TextOp => ({ op: 'relink', moves: [{ from, to }], paths: PATHS, files: FILES })

test('fr_fmt_14_ac12_rewritten_paths_start_with_a_dot', () => {
  const rows: [string, string, string][] = [
    ['Pages/Zdroj.md', '[a](Alfa.md)', '[a](./Nový%20text.md)'],
    ['Pages/Zdroj.md', '[a](./Alfa.md#Úvod)', '[a](./Nový%20text.md#Úvod)'],
    ['Pages/Zdroj.md', '[a](<Alfa.md> "Titulek")', '[a](<./Nový text.md> "Titulek")'],
    ['Pages/Zdroj.md', '[a](../Pages/Alfa.md)', '[a](../Pages/Nový%20text.md)'], // D-383: the form stays
    ['Tasks/Úkol.md', '[a](../Pages/Alfa.md)', '[a](../Pages/Nový%20text.md)'],
    ['Kořen.md', '[a](Pages/Alfa.md)', '[a](./Pages/Nový%20text.md)'],
  ]
  const bad = rows.map(([from, was, want]) => [from, was, want, run(from, `${was}\n`, rename('Nový text'))]).filter(([, , want, got]) => got !== `${want}\n`)
  assert.deepEqual(bad, [], 'a renamed note ([from, link, want, got])')
})

test('fr_fmt_14_ac12_moved_notes_and_images_get_dotted_paths', () => {
  assert.equal(run('Books/Kniha.md', '[a](../Pages/Alfa.md)\n', move('Pages/Alfa.md', 'Books/Alfa.md')), '[a](./Alfa.md)\n', 'the target moved next to the note')
  assert.equal(run('Pages/Zdroj.md', '[a](./Beta.md) ![f|80](./foto.png) ![p](../_attachments/pl%C3%A1n.png)\n', move('Pages/Zdroj.md', 'Zdroj.md')), '[a](./Pages/Beta.md) ![f|80](./Pages/foto.png) ![p](./_attachments/pl%C3%A1n.png)\n', 'the note moved to the root')
  assert.equal(run('Kořen.md', '![p](./_attachments/pl%C3%A1n.png) [s](./_attachments/smlouva.pdf#page=2)\n', move('Kořen.md', 'Pages/Kořen.md')), '![p](../_attachments/pl%C3%A1n.png) [s](../_attachments/smlouva.pdf#page=2)\n', 'and out of it')
})

test('fr_fmt_14_ac12_links_without_a_reason_keep_their_bytes', () => {
  const rest = '[b](Beta.md) [b](./Beta.md) [w](https://example.com/Alfa.md) `[a](Alfa.md)` [[Beta]] ![f](foto.png)\n'
  assert.equal(run('Pages/Zdroj.md', `[a](Alfa.md) ${rest}`, rename('Gama')), `[a](./Gama.md) ${rest}`, 'only the link to the renamed note changes')
})

test('fr_fmt_14_ac13_moves_keep_relative_links', () => {
  // Out of the folder and back: every link is on its target again, in its dotted form.
  const was = '[a](Alfa.md#Úvod) [u](../Tasks/%C3%9Akol.md) ![f](./foto.png)\n\n[s](../_attachments/smlouva.pdf)\n'
  const there = run('Pages/Zdroj.md', was, move('Pages/Zdroj.md', 'Books/Zdroj.md'))
  assert.equal(there, '[a](../Pages/Alfa.md#Úvod) [u](../Tasks/%C3%9Akol.md) ![f](../Pages/foto.png)\n\n[s](../_attachments/smlouva.pdf)\n')
  const back = transform('Books/Zdroj.md', there, [{ op: 'relink', moves: [{ from: 'Books/Zdroj.md', to: 'Pages/Zdroj.md' }], paths: PATHS.map((p) => (p === 'Pages/Zdroj.md' ? 'Books/Zdroj.md' : p)), files: FILES }])
  assert.equal(back.kind === 'bytes' ? back.text : there, was.replace('(Alfa.md', '(./Alfa.md'))
})
