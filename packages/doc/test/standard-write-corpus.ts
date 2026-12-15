// Slices SM-2 and SM-3, L1: the shared corpus tests/fixtures/format/standard-write/ (its README.md) and an independent
// reader of both forms, used by standard_write*.ac.test.ts, standard_header.ac.test.ts and standard_convert.ac.test.ts.
// No AC assertions here.
import { posix } from 'node:path'
import { calloutHead, extract, mindmapTree, parse, type StandardTarget, type TargetLookup } from '../src/index.js'
import { readFormat } from './standard-corpus.js'

export type Case = { name: string; rule: string; source: string; old: string; new: string }
export type LinkCase = { name: string; source: string; target: StandardTarget; opts: { text?: string; subpath?: string; embed?: boolean; width?: string; inTable?: boolean }; out: string }
export type Targets = Record<string, StandardTarget | null>
export const CORPUS = JSON.parse(readFormat('standard-write/cases.json')) as {
  targets: Targets; links: LinkCase[]; body: Case[]; headers: { name: string; rule: string; old: string; new: string }[]
  notes: { name: string; source: string; old: string; new: string }[]
}
export const NOTES = CORPUS.notes.map((n) => ({ name: n.name, source: n.source, old: readFormat(`standard-write/${n.old}`), new: readFormat(`standard-write/${n.new}`) }))

/** A lookup over a map; a name that isn't in it is not known yet. */
export const lookupIn = (targets: Targets): TargetLookup => (written) => (Object.hasOwn(targets, written) ? targets[written] : undefined)
export const lookup = lookupIn(CORPUS.targets)

export function rng(seed: number) {
  let x = seed >>> 0 || 1
  const next = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x }
  return { below: (n: number) => next() % n, pick<T>(a: readonly T[]): T { return a[next() % a.length] }, chance: (pct: number) => next() % 100 < pct }
}
export type Rng = ReturnType<typeof rng>

// Seeds (TS-L2): a fixed seed plus one per run (`QA_SEED`, else the clock); `QA_PROPERTY_SCALE` >= 100 runs 10 seeds x 1,000.
const scale = Number(process.env.QA_PROPERTY_SCALE ?? '1') || 1
const randomSeed = Number(process.env.QA_SEED ?? '') || Date.now() % 2 ** 31
export const SEEDS = scale >= 100 ? Array.from({ length: 10 }, (_, i) => (i === 0 ? 20261213 : randomSeed + i)) : [20261213, randomSeed]
export const RUNS = scale >= 100 ? 1000 : 60
export const TIMEOUT = 600_000

const nfc = (s: string) => s.normalize('NFC')
/** The vault path a written `./` or `../` address leads to, worked out here and not by the code under test. */
export const pathOf = (source: string, address: string): string => nfc(posix.normalize(posix.join(posix.dirname(source), address)))

/** Every link of a text as [vault path or the name that has no target, heading or block, shown], in file order. */
export function leads(source: string, text: string, targets: Targets): unknown[] {
  return extract(text, 'Poznámka').links.map((l) => {
    const t = l.markdown ? null : targets[nfc(l.target)]
    const path = l.markdown ? (/^\.\.?\//.test(l.target) ? pathOf(source, l.target) : l.target) : t ? nfc(t.path) : l.target === '' ? nfc(source) : `?${l.target}`
    const note = l.embed && !/\.(png|pdf)$/i.test(path)
    return [path, l.subpath === null ? null : nfc(l.subpath), l.embed, note || /^\d+(x\d+)?$/.test(l.alias ?? '') ? l.alias : null]
  })
}

const ALIASES: Record<string, string> = { summary: 'abstract', tldr: 'abstract', hint: 'tip', important: 'tip', check: 'success', done: 'success', help: 'question', faq: 'question', caution: 'warning', attention: 'warning', fail: 'failure', missing: 'failure', error: 'danger', cite: 'quote' }
/** Link text as plain text: Markdown's escapes undone. */
const unescaped = (s: string) => s.replace(/\\([!-/:-@[-`{-~])/g, '$1')
/** A text with each link, in either form, written as `⟦path#sub|shown⟧`. */
export function plainLinks(source: string, text: string, targets: Targets): string {
  const old = text.replace(/(!?)\[\[([^\]|#\n\\]*)(?:#([^\]|\n\\]*))?(?:\\?\|([^\]\n]*))?\]\]/g, (m, bang: string, name: string, sub: string | undefined, alias: string | undefined) => {
    const t: StandardTarget | null | undefined = name === '' ? { path: source, title: sub ?? '', kind: 'note' } : targets[nfc(name)]
    if (!t || (bang && t.kind !== 'file')) return m
    const stem = t.path.slice(t.path.lastIndexOf('/') + 1)
    const shown = t.kind === 'file' ? (/\.pdf$/i.test(stem) ? (alias ?? stem) : `${t.title || stem.replace(/\.[^.]*$/, '')}${alias === undefined ? '' : `|${alias}`}`) : (alias ?? t.title)
    return `⟦${nfc(t.path)}#${nfc(sub ?? '')}|${nfc(shown)}⟧`
  })
  return old.replace(/!?\[((?:\\.|[^\]\\\n])*)\]\((\.\.?\/[^)\s]*)\)/g, (_m, shown: string, url: string) => {
    const at = url.indexOf('#')
    const [p, sub] = at < 0 ? [url, ''] : [url.slice(0, at), url.slice(at + 1)]
    return `⟦${pathOf(source, decodeURIComponent(p))}#${nfc(decodeURIComponent(sub))}|${nfc(unescaped(shown))}⟧`
  })
}

/** What a note means to its reader, the same for both forms: links, tags, tasks, callouts, maps, blocks, properties. */
export function meaning(source: string, text: string, targets: Targets) {
  const x = extract(text, 'Poznámka')
  const blocks = parse(text).blocks
  const said = (s: string) => plainLinks(source, s, targets)
  return {
    attributes: x.attributes, tags: x.tags, links: leads(source, text, targets), kinds: blocks.map((b) => b.kind),
    tasks: (text.match(/^[> \t]*(?:[-*+]|\d+[.)]) \[[ xX]\] .*$/gm) ?? []).map((l) => said(l.trim().replace(/^[> \t]*/, ''))),
    callouts: blocks.filter((b) => b.kind === 'callout').map((b) => { const h = calloutHead(b.raw); return h && [ALIASES[h.type.toLowerCase()] ?? h.type.toLowerCase(), h.fold, said(h.title.trim())] }),
    maps: blocks.filter((b) => b.kind === 'mindmap').map((b) => {
      const t = mindmapTree(b.raw, 'Poznámka')
      type Item = NonNullable<typeof t>['items'][number]
      // A standard link in a node is a `url` with a relative address (SM-1); the old form is a `link`.
      const isLink = (s: Item['inline'][number]) => s.k === 'link' || (s.k === 'url' && /^\.\.?\//.test(s.href))
      const item = (i: Item): unknown => [i.checked, i.inline.filter((s) => !isLink(s)).map((s) => JSON.stringify(s)), i.inline.filter(isLink).length, i.children.map(item)]
      return t && [t.layout, t.title, t.ordered, t.items.map(item)]
    }),
    words: said(text.slice(parse(text).bodyStart))
      .replace(/^> \*\*(Note|Abstract|Info|Todo|Tip|Success|Question|Warning|Failure|Danger|Bug|Example|Quote)(: .*)?\*\* *(\r?)$/gm, (_m, w: string, t: string | undefined, cr: string) => `> «${w.toLowerCase()}${t ?? ''}»${cr}`)
      .replace(/^> \[!([a-z]+)\][ \t]*(.*?) *(\r?)$/gim, (m, w: string, t: string, cr: string) => { const k = ALIASES[w.toLowerCase()] ?? w.toLowerCase(); return k === 'mindmap' || t.includes('**') || w === 'recept' ? m : `> «${k}${t ? `: ${t}` : ''}»${cr}` })
      .replace(/^\*\*Mindmap(: spider)?\*\*\r?\n\r?\n/gm, (_m, l: string | undefined) => `«map${l ?? ''}»\n`)
      .replace(/^> \[!mindmap(?:\|(spider))?\] *\r?\n((?:>.*(?:\r?\n|$))+)/gm, (_m, l: string | undefined, body: string) => `«map${l ? `: ${l}` : ''}»\n${body.replace(/^>\r?\n/, '').replace(/^> ?/gm, '')}`),
  }
}
