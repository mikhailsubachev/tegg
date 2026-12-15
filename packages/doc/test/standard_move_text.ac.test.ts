// Slices SM-2 and SM-3, L1 and L2: paths that follow their text in `@tegg/doc` (docs/acceptance/
// standard-markdown-writing.md FR-FMT-14 AC-24, AC-25; contract docs/contracts/standard-markdown-writing.md §3; D-3205,
// AP-288). Renames and moves on a real vault are L4, the clipboard is in packages/editor/test/standard_write.ac.test.ts.
// Written from the ACs and the contract only (D-61). `moveText` returns its input until the build. Seeds of the random
// test: standard-write-corpus.ts.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { conversionUnit, expandDailyTemplate, moveText, newObject, objectFromUnit, parse, transform, type TextOp } from '../src/index.js'
import { leads, pathOf, rng, RUNS, SEEDS, TIMEOUT } from './standard-write-corpus.js'

const NOW = '2026-12-13T10:00:00+01:00'
const ID = '01JBSW0000000000000000N001'
const out = (path: string, text: string, ops: TextOp[]) => { const r = transform(path, text, ops); return r.kind === 'bytes' ? r.text : text }

// ------------------------------------------------------------------------------------------------ AC-24

test('fr_fmt_14_ac24_moved_text_keeps_its_targets', () => {
  const rows: [string, string, string, string][] = [
    ['Pages/A.md', 'Tasks/B.md', '[č](./Čajovna.md) a [s](./A.md#Plán%20cesty)', '[č](../Pages/Čajovna.md) a [s](../Pages/A.md#Plán%20cesty)'],
    ['Pages/A.md', 'Tasks/B.md', '[ú](../Tasks/Koupit%20lístky.md#^b1)', '[ú](./Koupit%20lístky.md#^b1)'],
    ['Pages/A.md', 'Tasks/B.md', '![Záhon|400](../_attachments/záhon.png)', '![Záhon|400](../_attachments/záhon.png)'],
    ['Projekty/Brno/A.md', 'Pages/B.md', '![Z](../../_attachments/záhon.png) [p](./Plán%20%282%29.md)', '![Z](../_attachments/záhon.png) [p](../Projekty/Brno/Plán%20%282%29.md)'],
    ['Pages/A.md', 'Kořen.md', '[f.pdf](../_attachments/f.pdf#page=3) [č](./Čajovna.md)', '[f.pdf](./_attachments/f.pdf#page=3) [č](./Pages/Čajovna.md)'],
    ['Pages/A.md', 'Tasks/B.md', '> **Note: Viz [č](./Č.md)**  \n> - [č](./Č.md)\n\n| a |\n| --- |\n| ![Z\\|20](./z.png) |', '> **Note: Viz [č](../Pages/Č.md)**  \n> - [č](../Pages/Č.md)\n\n| a |\n| --- |\n| ![Z\\|20](../Pages/z.png) |'],
    // Nothing else is touched, and nothing at all inside one folder.
    ['Pages/A.md', 'Tasks/B.md', '[[Čajovna]] ![[Čajovna]] `[a](./A.md)` <https://example.com/a> [w](https://example.com/b.md) [č](./Č.md)\n\n```\n[a](./A.md)\n```', '[[Čajovna]] ![[Čajovna]] `[a](./A.md)` <https://example.com/a> [w](https://example.com/b.md) [č](../Pages/Č.md)\n\n```\n[a](./A.md)\n```'],
    ['Pages/A.md', 'Pages/B.md', '*  [č](./Č.md)   [a](../Pages/A.md)', '*  [č](./Č.md)   [a](../Pages/A.md)'],
  ]
  const bad = rows.map(([from, to, was, want]) => ({ from, to, want, got: moveText(was, from, to) })).filter((r) => r.got !== r.want)
  assert.deepEqual(bad, [])
})

test('fr_fmt_14_ac24_random_moves_keep_every_target', { timeout: TIMEOUT }, () => {
  const folders = ['', 'Pages/', 'Tasks/', 'Projekty/Brno/', 'Projekty/Léto 2026/', 'Projekty/']
  for (const seed of SEEDS) {
    for (let i = 0; i < RUNS * 3; i++) {
      const r = rng(seed * 31 + i * 7919 + 1)
      const [from, to] = [`${r.pick(folders)}Od.md`, `${r.pick(folders)}Do.md`]
      const enc = (s: string) => s.replace(/ /g, '%20')
      const up = '../'.repeat(from.split('/').length - 1) || './'
      const one = () => `${r.pick(['', '!'])}[text ${r.below(9)}](${up}${enc(`${r.pick(folders)}${r.pick(['Řeka', 'Žluťoučký kůň', 'Plán 2'])}`)}.${r.pick(['md', 'png'])}${r.chance(30) ? '#Část' : ''})`
      const text = `${one()} a ${one()}\n\n- ${one()}\n`
      const moved = moveText(text, from, to)
      const where = `seed = ${seed}, case ${i}, ${from} → ${to}:\n${text}→ ${moved}`
      assert.deepEqual(leads(to, moved, {}), leads(from, text, {}), `the same targets. ${where}`)
      assert.deepEqual(leads(from, moveText(moved, to, from), {}), leads(from, text, {}), `and back. ${where}`)
      assert.ok([...moved.matchAll(/\]\(([^)]*)\)/g)].every((m) => /^\.\.?\//.test(m[1])), `every path starts with a dot. ${where}`)
    }
  }
})

test('fr_fmt_14_ac24_text_turned_into_an_object', () => {
  const text = '---\ntitle: A\n---\nÚvod.\n\n## Koupit\n\nViz [č](./Čajovna.md) a ![Z](../_attachments/záhon.png).\n'
  const unit = conversionUnit(text, text.indexOf('Koupit'), text.indexOf('Viz') + 1)
  assert.ok(unit, 'setup: the heading and its paragraph')
  const got = objectFromUnit(text, unit, () => null, { source: 'Pages/A.md', note: 'Tasks/Koupit.md' })
  assert.deepEqual([got.title, got.body.trim()], ['Koupit', 'Viz [č](../Pages/Čajovna.md) a ![Z](../_attachments/záhon.png).'])
})

test('fr_fmt_14_ac24_notes_made_from_a_template', () => {
  const body = '# {{title}}\n\n[č](../../Pages/Čajovna.md) ![Z](../../_attachments/záhon.png)\n'
  const want = '[č](../Pages/Čajovna.md) ![Z](../_attachments/záhon.png)\n'
  const made = newObject({ type: { key: 'projekt', attributes: [], review: 'off' }, title: 'Zahrada', template: `---\nstav: Nový\n---\n${body}`, paths: { template: '_templates/Projekt/Projekt.md', note: 'Projekty/Zahrada.md' }, now: NOW, newId: () => ID })
  assert.equal(made.slice(parse(made).bodyStart).split('\n').slice(2).join('\n'), want, 'a new object')
  const daily = expandDailyTemplate(`Dnes {{date}}\n\n${body.slice(body.indexOf('['))}`, '2026-12-13', { template: '_templates/Daily Note/Daily Note.md', note: 'Daily/2026-12-13.md' })
  assert.equal(daily.body, `Dnes 2026-12-13\n\n${want}`, 'a Daily Note')
})

test('fr_fmt_14_ac24_merged_notes', () => {
  const kept = `---\nid: A\ntitle: Schůzka\nmodified: ${NOW}\n---\nText.\n`
  const other = `---\nid: B\ntitle: Schůzka\nmodified: ${NOW}\n---\nViz [p](./Plán.md) a [[Čajovna]].\n`
  const got = out('Pages/Schůzka.md', kept, [{ op: 'merge-into', others: [{ path: 'Projekty/Brno/Schůzka (2).md', title: 'Schůzka', text: other }], now: NOW }])
  assert.ok(got.startsWith(kept), 'the kept note stays')
  assert.deepEqual(got.split('\n').filter((l) => l.startsWith('Viz')), ['Viz [p](../Projekty/Brno/Plán.md) a [[Čajovna]].'], 'the merged text leads where it did')
})

// ------------------------------------------------------------------------------------------------ AC-25

const PATHS = ['Pages/Čajovna.md', 'Pages/Zdroj.md', 'Tasks/Úkol.md', 'Projekty/Plán.md']
const rename = (stem: string, title = stem, from = { path: 'Pages/Čajovna.md', stem: 'Čajovna', title: 'Čajovna' }): TextOp =>
  ({ op: 'retarget-links', fromPath: from.path, fromStem: from.stem, fromTitle: from.title, toPath: `Pages/${stem}.md`, toStem: stem, toTitle: title, paths: PATHS })

test('fr_fmt_14_ac25_renames_and_moves_update_standard_links', () => {
  // Moves already write dotted, encoded paths since SM-1: a guard, in this test because every new test starts red.
  const moved = (path: string, text: string, from: string, to: string) => out(path, text, [{ op: 'relink', moves: [{ from, to }], paths: PATHS, files: ['_attachments/záhon.png'] }])
  const text = '[Plán](./Zdroj.md#Plán) [Čajovna](./Čajovna.md) ![Z](../_attachments/záhon.png) [[Čajovna]]\n'
  assert.equal(moved('Pages/Zdroj.md', text, 'Pages/Zdroj.md', 'Zdroj.md'), '[Plán](./Zdroj.md#Plán) [Čajovna](./Pages/Čajovna.md) ![Z](./_attachments/záhon.png) [[Čajovna]]\n', 'the note\'s own paths; its old link keeps its form')
  const there = moved('Tasks/Úkol.md', '[Čajovna](../Pages/Čajovna.md)\n', 'Pages/Čajovna.md', 'Projekty/Léto (2026)/Čajovna.md')
  assert.equal(there, '[Čajovna](../Projekty/Léto%20%282026%29/Čajovna.md)\n', 'the paths that lead to it, written as every new path (D-3196)')
  assert.equal(pathOf('Tasks/Úkol.md', decodeURIComponent(/\(([^)]*)\)/.exec(there)![1])), 'Projekty/Léto (2026)/Čajovna.md')

  const rows: [string, string, TextOp, string][] = [
    ['Pages/Zdroj.md', '[Čajovna](./Čajovna.md)', rename('Nová čajovna'), '[Nová čajovna](./Nová%20čajovna.md)'],
    ['Tasks/Úkol.md', '[Čajovna](../Pages/Čajovna.md#Menu)', rename('Nová čajovna'), '[Nová čajovna](../Pages/Nová%20čajovna.md#Menu)'],
    ['Pages/Zdroj.md', '[u řeky](./Čajovna.md#^b1) [čajovna](./Čajovna.md)', rename('Nová čajovna'), '[u řeky](./Nová%20čajovna.md#^b1) [čajovna](./Nová%20čajovna.md)'],
    ['Pages/Zdroj.md', '[Čajovna](./Čajovna.md)', rename('Kniha (2)', 'Kniha'), '[Kniha](./Kniha%20%282%29.md)'],
    ['Pages/Zdroj.md', '[Čajovna](./Čajovna.md)', rename('Plán x', 'Plán [x]'), '[Plán \\[x\\]](./Plán%20x.md)'],
    ['Pages/Zdroj.md', '| a |\n| --- |\n| [Čajovna](./Čajovna.md) |', rename('A B', 'A | B'), '| a |\n| --- |\n| [A \\| B](./A%20B.md) |'],
    ['Pages/Zdroj.md', '[Plán \\[x\\]](./Plán%20x.md)', rename('Nový', 'Nový', { path: 'Pages/Plán x.md', stem: 'Plán x', title: 'Plán [x]' }), '[Nový](./Nový.md)'],
    // The note's own heading link (D-3201), and a job over both forms: each keeps its own (D-3205).
    ['Pages/Čajovna.md', '[Menu](./Čajovna.md#Menu)', rename('Nová čajovna'), '[Menu](./Nová%20čajovna.md#Menu)'],
    ['Pages/Zdroj.md', '[[Čajovna]] [[Čajovna|u řeky]] [Čajovna](./Čajovna.md) > [!note] A', rename('Bistro'), '[[Bistro]] [[Bistro|u řeky]] [Bistro](./Bistro.md) > [!note] A'],
  ]
  const bad = rows.map(([path, was, op, want]) => ({ path, want: `${want}\n`, got: out(path, `${was}\n`, [op]) })).filter((r) => r.got !== r.want)
  assert.deepEqual(bad, [], 'the path in every link; its text where it was the old title (AP-288)')
})

test('fr_fmt_14_ac25_a_job_keeps_the_layout_of_a_header', () => {
  const body = '\n[Čajovna](./Čajovna.md)\n\n> [!note] Viz\n> [[Čajovna]]\n'
  const want = '\n[Bistro](./Bistro.md)\n\n> [!note] Viz\n> [[Bistro]]\n'
  for (const [layout, head] of [['standard', '---\ntitle: Zdroj  \nvztah: "[[Čajovna]]"  \ntags:\n- a\n\n---\n'], ['old', '---\ntitle: Zdroj\nvztah: "[[Čajovna]]"\ntags:\n  - a\n---\n']]) {
    assert.equal(out('Pages/Zdroj.md', head + body, [rename('Bistro')]), head.replace('Čajovna', 'Bistro') + want, `the ${layout} layout (D-3206)`)
  }
})
