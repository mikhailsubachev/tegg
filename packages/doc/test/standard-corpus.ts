// Slice SM-1, L1: the shared corpus tests/fixtures/format/standard/ (its README.md), read by packages/doc/test/standard_*
// and crates/tegg-format/tests/ac_standard_markdown.rs. No AC assertions here.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { extract, undocs } from '../src/index.js'

export const REPO = resolve(import.meta.dirname, '../../..')
export const FORMAT = resolve(REPO, 'tests/fixtures/format')
export const readFormat = (rel: string): string => readFileSync(resolve(FORMAT, rel), 'utf8')

export type Link = { target: string; subpath: string | null; alias: string | null; embed: boolean; markdown: boolean; attribute: string | null }
export type Expected = {
  files: Record<string, { links: Link[]; tags: string[]; kinds: string[] }>
  relative: Record<string, Link[]>
  pairs: { name: string; label: string; old: string }[]
}
export const EXPECTED = JSON.parse(readFormat('standard/expected.json')) as Expected
export const CASES = (JSON.parse(readFormat('standard/undocs-cases.json')) as { cases: { name: string; rule: string; input: string; output: string }[] }).cases

/** The captured files `undocs` changes; every other file of the corpora doesn't carry the Docs mark, or stays as it is (§8). */
export const MARKED = ['standard-forms', 'standard-forms-2', 'header-hard-breaks', 'header-blank-lines', 'header-values', 'written-note']

/** A file as Tegg reads it: a note Google Docs saved without Docs' additions. `extract` itself knows nothing about Docs
 *  in TypeScript (RT-1: §1 "Where it is called" names the UI and the jobs, not `@tegg/doc`'s `extract`). */
export const readable = (rel: string): string => (rel.endsWith('.docs.md') ? undocs(readFormat(rel)) : readFormat(rel))

/** The records of a text without their positions. */
export function links(text: string): Link[] {
  return extract(text, 'Poznámka').links.map((l) => ({ target: l.target, subpath: l.subpath, alias: l.alias, embed: l.embed, markdown: l.markdown, attribute: l.attribute }))
}
export const isRelative = (l: Link): boolean => /^\.\.?\//.test(l.target)
