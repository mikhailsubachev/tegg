// Slices SM-2 and SM-3, L2: random notes through `standardize` (docs/acceptance/standard-markdown-writing.md FR-FMT-14
// AC-20, AC-21, AC-32; contract docs/contracts/standard-markdown-writing.md §1, §8). The oracle is `meaning` of
// standard-write-corpus.ts, which reads both forms by itself. Names hold Czech letters in NFC and NFD, duplicates, `#`,
// `%`, brackets and an emoji. The package has no fast-check; its property tests use an xorshift generator. Seeds: TS-L2,
// see standard-write-corpus.ts. Written from the ACs and the contract only (D-61).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { resolveFrom, standardize, transform, type StandardTarget } from '../src/index.js'
import { leads, lookupIn, meaning, rng, RUNS, SEEDS, TIMEOUT, type Rng, type Targets } from './standard-write-corpus.js'

const FOLDERS = ['', 'Pages/', 'Tasks/', 'Quick Notes/', 'Projekty/Léto 2026/', 'Archiv #1/']
const PARTS = ['Plán', 'Řeka', 'Žluťoučký kůň', 'Sleva 20%', 'C# tipy', 'Kniha (2)', 'Seznam [x]', 'Co dál?', '🎉', 'a_b_c', 'verze 1.2', '%41', 'x & y']
const SOURCES = ['Pages/Zdroj.md', 'Zdroj.md', 'Projekty/Léto 2026/Zdroj.md', 'Daily/2026-12-13.md']
const TITLES = ['', '*důležité*', 'Plán #štítek', '[x]', '`kód`', 'a_b', '~~ne~~', 'C:\\dir', '<b>', '$5']

/** Notes and images under the names `cíl 0`, `cíl 1`, …: an old link names a file, its path and title can be anything. */
function vault(r: Rng): Targets {
  const t: Targets = { 'Nikde': null, '2026-10-16': { path: 'Daily/2026-10-16.md', title: '2026-10-16', kind: 'day' } }
  for (let i = 0; i < 6; i++) {
    const stem = `${r.pick(PARTS)}${r.chance(40) ? ` ${r.pick(PARTS)}` : ''}`
    const form = r.chance(30) ? 'NFD' : 'NFC'
    t[`cíl ${i}`] = { path: `${r.pick(FOLDERS)}${stem}.md`.normalize(form), title: (r.pick(TITLES) || stem).normalize('NFC'), kind: 'note' }
  }
  t['foto.png'] = { path: `_attachments/${r.pick(PARTS)}.png`, title: r.pick(TITLES), kind: 'file' }
  t['smlouva.pdf'] = { path: `_attachments/${r.pick(PARTS)}.pdf`, title: 'Smlouva', kind: 'file' }
  return t
}
const noteLink = (r: Rng, cell = false) => {
  const pipe = cell ? '\\|' : '|'
  const name = r.pick(['cíl 0', 'cíl 1', 'cíl 2', 'cíl 3', 'cíl 4', 'cíl 5', '2026-10-16', 'Nikde', 'Neznámá'])
  return `[[${r.chance(20) ? name.normalize('NFD') : name}${r.chance(25) ? r.pick(['#Úvod', '#Cena (1)', '#^b1']) : ''}${r.chance(30) ? `${pipe}${r.pick(['text', '*a*', 'dvě slova'])}` : ''}]]`
}
// No images in map nodes: the map reader shows `![[a.png]]` and not `![a](…)` (SM-1), so what SM5 asks there is open.
const line = (r: Rng, images = true) => Array.from({ length: 1 + r.below(5) }, () => r.pick([(x: Rng) => noteLink(x), () => 'slovo', () => '#štítek', () => '**tučně**', () => '`[[cíl 0]]`', () => '==zvýraznění==', () => (images ? '![[foto.png|80]]' : 'věta'), () => '%%[[cíl 1]]%%'])(r)).join(' ')
const list = (r: Rng, images = true) => `- ${line(r, images)}\n  - ${line(r, images)}\n- ${r.chance(30) ? '[ ] ' : ''}${line(r, images)}`
const quoted = (s: string) => s.split('\n').map((l) => (l === '' ? '>' : `> ${l}`)).join('\n')
const BLOCKS: ((r: Rng) => string)[] = [
  (r) => line(r), (r) => line(r), (r) => list(r), (r) => `1. ${line(r)}\n2. ${line(r)}`, (r) => `## ${line(r)}`, (r) => quoted(line(r)),
  () => '![[foto.png]]', () => '![[foto.png|400]]', () => '![[smlouva.pdf]]', () => '![[smlouva.pdf#page=2]]', () => '![[cíl 1]]', () => '![[cíl 2|card]]',
  (r) => quoted(`[!${r.pick(['note', 'TIP', 'important', 'error', 'recept', 'quote'])}]${r.chance(20) ? r.pick(['-', '+']) : ''}${r.chance(60) ? ` ${line(r)}` : ''}\n${line(r)}${r.chance(50) ? `\n\n${list(r)}` : ''}`),
  (r) => quoted(`[!note] ${line(r)}`),
  (r) => quoted(`[!mindmap${r.chance(50) ? '|spider' : ''}]${r.chance(20) ? ' Titulek' : ''}\n${list(r, false)}`),
  (r) => `- bod\n\n${quoted(`[!note] ${line(r)}\n${line(r)}`).replace(/^/gm, '  ')}`,
  (r) => `| a | b |\n| --- | --- |\n| ${noteLink(r, true)} | ![[foto.png\\|80]] |`,
  () => '```\n[[cíl 0]]\n> [!note] A\n```', () => '---', () => '```query\ntype: task\n```', () => '    > [!tip] kód', () => '**Note: ne**',
]
const HEADS = ['', '---\ntitle: Zdroj\nvztah: "[[cíl 0]]"\ntags:\n  - a\n  - b\n---\n', '---\npopis: |-\n  a "b"\n  c\nmodified: 2026-12-01T09:00:00+01:00\n---\n', '---\na: 1  \ntags:\n- x\n\n---\n']
function random(r: Rng): { source: string; text: string; targets: Targets } {
  const blocks = Array.from({ length: 1 + r.below(6) }, () => r.pick(BLOCKS)(r))
  const text = `${r.pick(HEADS)}Jistý [[cíl 0]].\n\n${blocks.join('\n\n')}\n`
  return { source: r.pick(SOURCES), text: r.chance(15) ? text.replace(/\n/g, '\r\n') : text, targets: vault(r) }
}
function each(f: (r: Rng, where: string) => void) {
  for (const seed of SEEDS) for (let i = 0; i < RUNS; i++) f(rng(seed * 31 + i * 7919 + 1), `seed = ${seed}, case ${i}`)
}

test('fr_fmt_14_ac20_converted_links_keep_their_target_in_random_notes', { timeout: TIMEOUT }, () => {
  each((r, where) => {
    const targets = vault(r)
    const source = r.pick(SOURCES)
    const paths = Object.values(targets).filter((t): t is StandardTarget => t !== null).map((t) => t.path)
    for (const [name, t] of Object.entries(targets)) {
      if (!t) continue
      const embed = t.kind === 'file'
      const out = standardize(source, `${embed ? '!' : ''}[[${name}${embed ? '' : '#Část 1'}]]\n`, lookupIn(targets))
      assert.ok(!out.includes('[['), `${name} → ${t.path} is converted. ${where}: ${out}`)
      const link = leads(source, out, targets)[0] as [string, string | null]
      assert.deepEqual([link?.[0], link?.[1]], [t.path.normalize('NFC'), embed ? null : 'Část 1'], `${name} leads where it did. ${where}: ${out}`)
      const url = /\]\((\.\.?\/[^)#]*)/.exec(out)?.[1] ?? ''
      // Two names that differ only in their normal form are one file to the reader (FR-FMT-12).
      if (!embed) assert.equal(resolveFrom(source, decodeURIComponent(url), true, paths)?.normalize('NFC'), t.path.normalize('NFC'), `and the resolver finds it. ${where}: ${out}`)
    }
  })
})

test('fr_fmt_14_ac21_random_notes_keep_their_meaning', { timeout: TIMEOUT }, () => {
  each((r, where) => {
    const { source, text, targets } = random(r)
    const out = standardize(source, text, lookupIn(targets), { header: false })
    const at = `${where}:\n${JSON.stringify(text)}\n→ ${JSON.stringify(out)}`
    assert.ok(/Jistý \[(?:\\.|[^\]])*\]\(\.\.?\//.test(out), `the first link is converted. ${at}`)
    assert.deepEqual(meaning(source, out, targets), meaning(source, text, targets), at)
  })
})

test('fr_fmt_14_ac32_random_notes_convert_once_and_keep_every_meaning', { timeout: TIMEOUT }, () => {
  each((r, where) => {
    const { source, text, targets } = random(r)
    const known = Object.fromEntries(Object.entries(targets))
    const done = transform(source, text, [{ op: 'standardize', targets: known }])
    assert.equal(done.kind, 'bytes', `the note is converted. ${where}`)
    const out = done.kind === 'bytes' ? done.text : text
    const at = `${where}:\n${JSON.stringify(text)}\n→ ${JSON.stringify(out)}`
    assert.deepEqual(meaning(source, out, targets), meaning(source, text, targets), at)
    assert.equal(transform(source, out, [{ op: 'standardize', targets: known }]).kind, 'unchanged', `a second run finds nothing. ${at}`)
  })
})
