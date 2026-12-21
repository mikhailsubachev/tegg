// The one-off review backfill's text change, L2 property (docs/acceptance/inbox.md FR-INB-01 AC-20: "for random notes
// of the round-trip corpus, no byte outside the `review` line changes"; docs/contracts/ms4-jobs.md §16.3, §15.2;
// D-3464, AR-06). The backfill writes each planned note with the `@tegg/doc` op `put-review { value: "unreviewed" }`:
// on notes of tests/fixtures/format/roundtrip (those whose frontmatter parses) and generated notes with every kind of
// `review` value the planner meets (missing, `maybe`, `Unreviewed`, `""`, empty, `true`, `[reviewed]`, a block list,
// a trailing comment), with comments, lists, quoted scalars, CRLF, NFD, a BOM and no final newline:
//  - no byte outside the `review` entry changes (a missing entry is appended), `modified` included;
//  - BOM, line endings and final-newline state are kept;
//  - afterwards `review` is the string `unreviewed`.
// Seeds (TS-L2): a fixed seed plus `QA_SEED` (else the clock); `QA_PROPERTY_SCALE` ≥ 100 runs 10 seeds × 500 notes.
// Every seed is printed. Written after the build from the AC and the contract to close a QA gap (Red-First-Exempt,
// owner-approved 2026-12-21).
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parse, transform, type TextOp } from '../src/index.js'

const REPO = resolve(import.meta.dirname, '../../..')
const FIXED_SEED = 20261221
const scale = Number(process.env.QA_PROPERTY_SCALE ?? '1') || 1
const randomSeed = Number(process.env.QA_SEED ?? '') || Date.now() % 2 ** 31
const seeds = scale >= 100 ? Array.from({ length: 10 }, (_, i) => (i === 0 ? FIXED_SEED : randomSeed + i)) : [FIXED_SEED, randomSeed]
const runs = scale >= 100 ? 500 : 80
const timeout = scale >= 100 ? 600_000 : 10_000
const BACKFILL: TextOp = { op: 'put-review', value: 'unreviewed' }

function rng(seed: number) {
  let x = (seed >>> 0) || 1
  const next = () => {
    x ^= x << 13; x >>>= 0
    x ^= x >>> 17
    x ^= x << 5; x >>>= 0
    return x
  }
  return {
    below: (n: number) => next() % n,
    pick<T>(a: readonly T[]): T { return a[next() % a.length] },
    chance: (pct: number) => next() % 100 < pct,
  }
}
type R = ReturnType<typeof rng>

const validFm = (t: string) => {
  const fm = parse(t).frontmatter as { error?: unknown } | null | undefined
  return !!fm && !fm.error
}
function corpus(): string[] {
  const out: string[] = []
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n)
      if (statSync(p).isDirectory()) walk(p)
      else if (n.endsWith('.md') && n !== 'README.md') {
        const t = readFileSync(p, 'utf8')
        if (validFm(t)) out.push(t)
      }
    }
  }
  walk(resolve(REPO, 'tests/fixtures/format/roundtrip'))
  return out
}

const WORDS = ['Čaj', 'ěščřžýáíé', 'odstavec', 'Žluťoučký kůň', 'konec', 'viz']
/** The `review` entries the backfill plans for (no valid state), plus none at all. */
const REVIEWS = [null, 'review: maybe', 'review: Unreviewed', 'review: REVIEWED', 'review: ""', 'review:', 'review: true', 'review: [reviewed]', 'review: maybe # ručně', 'review:\n  - reviewed', "review: 'možná'"]
function gen(r: R): string {
  const lines: string[] = ['---', 'id: 01JB5B0000000000000000F' + String(r.below(1000)).padStart(3, '0'), `type: ${r.pick(['quick-note', 'daily-note'])}`]
  const title = r.pick(WORDS)
  lines.push(r.chance(30) ? `title: "${title}"` : `title: ${r.chance(20) ? title.normalize('NFD') : title}`)
  if (r.chance(40)) lines.push('# komentář: ručně')
  if (r.chance(40)) lines.push(r.chance(50) ? 'aliases: [Jiný, "S: dvojtečkou"]' : 'aliases:\n  - Jiný\n  - Druhý')
  if (r.chance(50)) lines.push(r.chance(50) ? `tags: [${r.pick(['nákup', 'práce'])}]` : 'tags:\n  - nákup\n  - práce')
  const review = r.pick(REVIEWS)
  if (review !== null) lines.splice(1 + r.below(lines.length), 0, review)
  if (r.chance(30)) lines.push('místnost: A2')
  if (r.chance(70)) lines.push('created: 2026-10-01T09:00:00+02:00')
  if (r.chance(70)) lines.push('modified: 2026-10-01T09:00:00+02:00')
  lines.push('---')
  const body: string[] = []
  for (let i = 0, n = r.below(4); i < n; i++) {
    const k = r.below(4)
    if (k === 0) body.push(`## ${r.pick(WORDS)}`)
    else if (k === 1) body.push(`- ${r.pick(WORDS)} [[Plán webu]]\n- review: v textu`)
    else if (k === 2) body.push('```\nreview: v kódu\n```')
    else body.push(`${r.pick(WORDS)} [[${r.pick(['Plán webu', 'Nápad na článek'])}]] #${r.pick(['nákup', 'doma'])}`)
  }
  return lines.join('\n') + '\n' + body.join('\n\n') + (body.length ? '\n' : '')
}
/** CRLF, BOM, no final newline. */
function envelope(r: R, t: string): string {
  let out = t
  if (r.chance(30)) out = out.replace(/\r?\n/g, '\r\n')
  if (r.chance(20) && !out.startsWith('\uFEFF')) out = '\uFEFF' + out
  if (r.chance(25)) out = out.replace(/(\r?\n)+$/, '')
  return out
}

const linesOf = (t: string) => t.match(/[^\r\n]*(\r\n|\n|$)/g)!.filter((l) => l !== '')
function fmRange(lines: string[]): [number, number] | null {
  if (lines[0]?.replace(/^\uFEFF/, '').replace(/\r?\n$/, '') !== '---') return null
  for (let i = 1; i < lines.length; i++) if (lines[i].replace(/\r?\n$/, '') === '---') return [0, i]
  return null
}
/** The text without the frontmatter's `review` entry (its block-list continuation lines included). */
function withoutReview(t: string): string {
  const lines = linesOf(t)
  const fm = fmRange(lines)
  const keep: string[] = []
  let drop = false
  for (let i = 0; i < lines.length; i++) {
    if (fm && i > fm[0] && i < fm[1]) {
      const l = lines[i]
      const key = /^([^\s:#][^:]*):/.exec(l)?.[1]
      if (key !== undefined) drop = key.trim() === 'review'
      else if (!/^\s+-\s/.test(l)) drop = false
      if (drop) continue
    }
    keep.push(lines[i])
  }
  return keep.join('')
}
const envelopeOf = (t: string) => ({ bom: t.startsWith('\uFEFF'), crlf: /\r\n/.test(t), lf: /(^|[^\r])\n/.test(t), finalNewline: /\n$/.test(t) })
const reviewOf = (t: string) => (parse(t).frontmatter as { data?: Record<string, unknown> } | null | undefined)?.data?.review

test('fr_inb_01_ac20_backfill_put_review_changes_no_byte_outside_the_review_line', { timeout }, () => {
  const notes = corpus()
  assert.ok(notes.length >= 5, `corpus notes with valid frontmatter: ${notes.length}`)
  let changed = 0
  for (const seed of seeds) {
    console.log(`fr_inb_01_ac20 backfill seed = ${seed}`)
    const r = rng(seed)
    for (let i = 0; i < runs; i++) {
      const original = envelope(r, r.chance(40) ? r.pick(notes) : gen(r))
      const where = `seed ${seed} note ${i}`
      const res = transform('Quick Notes/Vzorek.md', original, [BACKFILL])
      assert.ok(res.kind === 'bytes' || res.kind === 'unchanged', `${where}: a note with valid frontmatter is never refused (${res.kind})`)
      const after = res.kind === 'bytes' ? res.text : original
      if (res.kind === 'bytes') changed++
      assert.equal(reviewOf(after), 'unreviewed', `${where}: review is the string unreviewed afterwards`)
      assert.equal(withoutReview(after), withoutReview(original), `${where}: no byte outside the review entry (AR-06)`)
      assert.deepEqual(envelopeOf(after), envelopeOf(original), `${where}: BOM, line endings and final newline kept`)
      assert.equal(linesOf(after).length - linesOf(original).length <= 1, true, `${where}: at most one line added`)
    }
  }
  assert.ok(changed > 0, 'setup: some notes are written')
})
