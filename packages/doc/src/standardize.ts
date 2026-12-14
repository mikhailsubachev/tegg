// Slices SM-2 and SM-3 (docs/contracts/standard-markdown-writing.md §1, §3): the one place that writes the standard forms of
// links, images, callouts and mindmaps. The reader is `standard.ts`; the header's layout is `header.ts`.
import type { Nodes, Parents } from 'mdast'
import { applyPatches, type Patch } from './edit.js'
import { markdownLinks } from './excerpt.js'
import { standardHeader } from './header.js'
import { tags, wikilinks, type WikiLink } from './links.js'
import { calloutBody, calloutHead } from './mindmap.js'
import { parse, type Block, type Doc, type Range } from './parse.js'
import { CALLOUT_WORDS, decodePath, isImage, isPdf, isRelativeTarget, localPath } from './standard.js'
import { definitionUrl, inlineUrl, normalizePath, relPath } from './paths.js'

/** What a written link leads to. `path` is from the vault root. `title`: the note's title; for an image, its object's title. */
export type StandardTarget = { path: string; title: string; kind: 'note' | 'day' | 'file' }

/** null: no such target; undefined: not known yet. In both cases the link keeps its form (D-3193). */
export type TargetLookup = (written: string, embed: boolean) => StandardTarget | null | undefined

/** The target a note at `path` is for a link. */
export const linkTarget = (path: string, title: string): StandardTarget => ({ path, title, kind: /^Daily\/\d{4}-\d{2}-\d{2}\.md$/i.test(path) ? 'day' : 'note' })

const nfc = (s: string) => s.normalize('NFC')
const folder = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')
const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1)

// ---------------------------------------------------------------- one link

/** D-3196: only the characters that would end or change an address, and an `&` that reads as a character reference. */
export function encodePath(path: string): string {
  const hex = (c: string) => [...new TextEncoder().encode(c)].map((b) => `%${b.toString(16).toUpperCase().padStart(2, '0')}`).join('')
  return nfc(path).replace(/[\x00-\x20\x7f-\x9f()[\]<>%#?\\"]|&(?=#?[A-Za-z0-9]+;)/g, hex)
}

/** The address of the vault path `to` in a note in the folder of `source`. */
export function standardPath(source: string, to: string): string {
  const rel = relPath(folder(nfc(source)), nfc(to))
  return encodePath(isRelativeTarget(rel) ? rel : `./${rel}`)
}

/** A link's text, escaped where Markdown or the dialect would read it as something else. */
export function linkText(text: string, inTable = false): string {
  const s = nfc(text).replace(/\s*[\r\n]+\s*/g, ' ')
  const strikes = (s.match(/~/g) ?? []).length > 1
  return s.replace(/[\\[\]*_`<~=$#%&|]/g, (c, at: number) => {
    const before = s[at - 1] ?? ''
    const after = s[at + 1] ?? ''
    const escape =
      c === '_' ? !(/[\p{L}\p{M}\p{N}_]/u.test(before) && /[\p{L}\p{N}_]/u.test(after))
      : c === '*' ? !(before === ' ' && after === ' ')
      : c === '<' ? /[A-Za-z/!?]/.test(after)
      : c === '~' ? strikes
      : c === '=' || c === '%' ? before === c || after === c
      : c === '#' ? before === '' || /[\s(]/.test(before)
      : c === '&' ? /^&#?[A-Za-z0-9]+;/.test(s.slice(at))
      : c === '|' ? inTable
      : true
    return escape ? `\\${c}` : c
  })
}

/** §1: one link or image in SM3's form. */
export function standardLink(source: string, t: StandardTarget, opts: { text?: string; subpath?: string; embed?: boolean; width?: string; inTable?: boolean } = {}): string {
  const name = baseName(nfc(t.path))
  const stem = name.replace(/\.[^.]*$/, '')
  const image = opts.embed === true && t.kind === 'file' && !isPdf(name)
  // A title that ends like a width would be read as one.
  const title = image && /\|\d+(?:x\d+)?\s*$/.test(t.title) ? '' : t.title
  const text = opts.text?.trim() ? opts.text : t.kind === 'file' && !image ? name : t.kind === 'day' ? stem : title.trim() || stem
  const width = opts.width ? `${opts.inTable ? '\\|' : '|'}${opts.width}` : ''
  const url = standardPath(source, t.path) + (opts.subpath === undefined ? '' : `#${encodePath(opts.subpath)}`)
  return `${image ? '!' : ''}[${linkText(text, opts.inTable)}${image ? width : ''}](${url})`
}

// ---------------------------------------------------------------- a text

/** Every old link of the body that has a standard form here: its patch, per top-level block. */
function linkPatches(doc: Doc, links: WikiLink[], source: string, target: TargetLookup, self: boolean): Patch[][] {
  const at = new Map(links.filter((l) => self || l.target !== '').map((l) => [l.range[0], l]))
  return doc.blocks.map((block) => {
    const out: Patch[] = []
    const walk = (n: Nodes, table: boolean, sole: boolean, heading = false): void => {
      const type = n.type as string
      if (type === 'link' || type === 'linkReference' || type === 'highlight') return
      if (type === 'wikiLink') {
        const l = at.get(n.position!.start.offset!)
        const text = l && l.range[1] === n.position!.end.offset! ? converted(l, source, target, table, sole, block.kind === 'mindmap') : null
        // `[[Note#my-task]]` finds a heading by its text: one whose link would show another text keeps it.
        const renames = heading && l && l.alias === null && (l.subpath !== null || nfc(l.target) !== nfc(target(nfc(l.target), l.embed)?.title ?? ''))
        if (l && text !== null && !renames) out.push({ range: l.range, text })
        return
      }
      const only = n === block.node && type === 'paragraph' && (n as Parents).children.length === 1
      if ('children' in n) for (const c of n.children) walk(c as Nodes, table || type === 'table', only, heading || type === 'heading')
    }
    walk(block.node, false, false)
    return out
  })
}

function converted(l: WikiLink, source: string, target: TargetLookup, inTable: boolean, sole: boolean, inMap: boolean): string | null {
  const subpath = l.subpath === null ? undefined : l.subpath
  const alias = l.alias === null ? undefined : shownAlias(l.alias)
  if (l.target === '') return l.embed || !subpath ? null : standardLink(source, { path: source, title: subpath, kind: 'note' }, { text: alias, subpath, inTable }) // D-3201
  const t = target(nfc(l.target), l.embed)
  if (!t) return null
  if (!l.embed) return sole && isPdf(t.path) ? null : standardLink(source, t, { text: alias ?? (t.kind === 'file' ? undefined : t.title), subpath, inTable })
  if (t.kind !== 'file') return null // D-3104
  // D-3212: a PDF inside a sentence and an image in a mindmap have no standard form with the same meaning.
  if (isPdf(t.path)) return sole && !/^\d+(?:x\d+)?$/.test(alias ?? '') ? standardLink(source, t, { text: alias, subpath, embed: true }) : null
  if (!isImage(t.path) || inMap || (alias !== undefined && !/^\d+(?:x\d+)?$/.test(alias))) return null
  return standardLink(source, t, { subpath, embed: true, width: alias, inTable })
}
const shownAlias = (alias: string) => alias.replace(/\\\|/g, '|')

/** One old link or embed `raw` being added to the note `source`: its SM3 form, null when it keeps its own. `sole`: alone in
 *  its paragraph. */
export function standardWikiLink(raw: string, source: string, target: TargetLookup, at: { inTable?: boolean; sole?: boolean; inMap?: boolean } = {}): string | null {
  const l = wikilinks(parse(raw))[0]
  return l && l.range[0] === 0 && l.range[1] === raw.length ? converted(l, source, target, !!at.inTable, !!at.sole, !!at.inMap) : null
}

/** A callout's or mindmap's source with its first line in SM3's form; null when it has none. */
export function labelled(raw: string, kind: Block['kind'], eol: string): string | null {
  const h = calloutHead(raw)
  if (!h || h.form !== 'obsidian' || h.fold !== '') return null
  if (kind === 'mindmap') {
    const layout = (h.meta ?? '').toLowerCase()
    const list = calloutBody(raw).replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '')
    if (h.title !== '' || list === '' || !['', 'right', 'spider'].includes(layout)) return null
    return [`**Mindmap${layout && `: ${layout}`}**`, '', ...list.split('\n')].join(eol)
  }
  const word = h.meta === null ? CALLOUT_WORDS[h.type.toLowerCase()] : undefined
  if (kind !== 'callout' || !word || h.title.includes('**')) return null
  const nl = raw.search(/\r?\n/)
  return `> **${word}${h.title && `: ${h.title.trim()}`}**  ${nl < 0 ? '' : raw.slice(nl)}`
}

/** §1: `text`, written for the note `source`, with its old forms in SM3's forms. A block that wouldn't read back with the
 *  same meaning keeps its form and gets only its links, or nothing (SM5). `self: false`: `[[#Plan]]` stays, for a text whose
 *  note has no name yet. */
export function standardize(source: string, text: string, target: TargetLookup, opts: { header?: boolean; self?: boolean } = {}): string {
  const doc = parse(text)
  const links = wikilinks(doc).filter((l) => !l.inFrontmatter)
  const patches = linkPatches(doc, links, source, target, opts.self !== false)
  // Per block: its source, with the links, with the links and the label.
  const forms = doc.blocks.map((b, i): string[] => {
    const own = patches[i].map((p): Patch => ({ range: [p.range[0] - b.range[0], p.range[1] - b.range[0]], text: p.text }))
    const linked = own.length ? applyPatches(b.raw, own) : b.raw
    const label = labelled(linked, b.kind, doc.eol)
    return [b.raw, ...(own.length ? [linked] : []), ...(label !== null ? [label] : [])]
  })
  const level = forms.map((f) => f.length - 1)
  const build = () => {
    let out = ''
    let pos = doc.bodyStart
    doc.blocks.forEach((b, i) => {
      out += text.slice(pos, b.range[0]) + forms[i][level[i]]
      pos = b.range[1]
    })
    return out + text.slice(pos)
  }
  const head = text.slice(0, doc.bodyStart)
  let body = text.slice(doc.bodyStart)
  if (level.some((n) => n > 0)) {
    const want = meanings(doc, links, source, target)
    for (;;) {
      const made = build()
      const now = parse(head + made)
      const got = meanings(now, wikilinks(now).filter((l) => !l.inFrontmatter), source, target)
      const bad = want.findIndex((w, i) => w !== got[i])
      if (bad < 0 && want.length === got.length) { body = made; break }
      // The block that reads otherwise steps back; else its neighbour, which may have run into it.
      const near = [bad, bad + 1, ...level.keys()].find((i) => i >= 0 && level[i] > 0)
      if (near === undefined) break
      level[near]--
    }
  }
  return (opts.header === false ? head : standardHeader(head)) + body
}

/** What each top-level block means to its reader, the same for both forms (SM5). */
function meanings(doc: Doc, links: WikiLink[], source: string, target: TargetLookup): string[] {
  type Said = { range: Range; said: unknown[] }
  const path = (name: string, embed: boolean) => (name === '' ? nfc(source) : nfc(target(nfc(name), embed)?.path ?? `?${name}`))
  const records: Said[] = [
    ...links.map((l): Said => {
      const to = path(l.target, l.embed)
      const file = l.embed && to[0] !== '?' && (isImage(to) || isPdf(to))
      const alias = l.alias === null ? null : nfc(shownAlias(l.alias))
      const t = l.target === '' ? null : target(nfc(l.target), l.embed)
      const shown = file ? (isPdf(to) ? null : alias) : l.embed || !t ? alias : alias ?? (t.kind === 'note' ? nfc(t.title) : baseName(to).replace(t.kind === 'day' ? /\.md$/i : /$^/, ''))
      return { range: l.range, said: [to, sub(l.subpath), l.embed, l.target === '' ? shown ?? sub(l.subpath) : shown] }
    }),
    ...markdownLinks(doc).map((l): Said => {
      const to = isRelativeTarget(l.target) ? normalizePath(`${folder(source)}/${l.target}`) : null
      return { range: l.range, said: [to === null ? `?${l.target}` : nfc(to), sub(l.subpath), l.embed, l.alias === null ? null : nfc(l.alias)] }
    }),
  ]
  const byStart = new Map(records.map((r) => [r.range[0], r]))
  const marked = tags(doc)
  return doc.blocks.map((b) => {
    const within = (r: Range | null) => !!r && r[0] >= b.range[0] && r[0] < b.range[1]
    const tree = (n: Nodes): unknown => {
      const r = n.position && ['wikiLink', 'link', 'image'].includes(n.type as string) ? byStart.get(n.position.start.offset!) : undefined
      if (r && r.range[1] === n.position!.end.offset!) return r.said
      const x = n as unknown as Record<string, unknown>
      const own = ['value', 'depth', 'ordered', 'start', 'checked', 'url', 'alt', 'title', 'lang', 'meta', 'align', 'embed', 'identifier'].map((k) => x[k] ?? null)
      return [n.type, own, 'children' in n ? n.children.map((c) => tree(c as Nodes)) : null]
    }
    const kids = 'children' in b.node ? (b.node as Parents).children : []
    const h = b.kind === 'callout' || b.kind === 'mindmap' ? calloutHead(b.raw) : null
    let shown: unknown
    if (b.kind === 'mindmap') {
      // The map is read from its body alone (D-765). Its links are those of the records.
      const layout = h ? (h.meta ?? '').toLowerCase() : /^\*\*Mindmap: spider/.test(b.raw) ? 'spider' : ''
      shown = [h?.title ?? '', h?.fold ?? '', layout === 'spider' ? layout : '', mapShape(calloutBody(b.raw))]
    } else if (h) {
      const { head, rest } = cutHead(leaves((kids[0] as Nodes) ?? b.node, [], tree), h.form === 'label')
      shown = [CALLOUT_WORDS[h.type.toLowerCase()] ?? h.type, h.fold, h.meta, head, rest, kids.slice(1).map((c) => tree(c as Nodes))]
    } else shown = tree(b.node)
    return JSON.stringify([b.kind, shown, records.filter((r) => within(r.range)).sort((p, q) => p.range[0] - q.range[0]).map((r) => r.said), marked.filter((t) => within(t.range)).map((t) => t.key)])
  })
}
const sub = (s: string | null) => (s === null ? null : nfc(s))

/** A map's list without its links' text: items, checkboxes, marks and words. */
function mapShape(body: string): unknown {
  const tree = (n: Nodes): unknown => {
    if ((n.type as string) === 'wikiLink' && !(n as unknown as { embed: boolean }).embed) return 'link'
    if (n.type === 'link' && localPath(n.url)) return 'link'
    const x = n as unknown as Record<string, unknown>
    return [n.type, ['value', 'depth', 'ordered', 'start', 'checked', 'url', 'alt', 'lang'].map((k) => x[k] ?? null), 'children' in n ? n.children.map((c) => tree(c as Nodes)) : null]
  }
  return parse(body).mdast.children.map((c) => tree(c as Nodes))
}

/** The inline parts of a callout's first paragraph, each with its marks, split at line breaks. */
type Leaf = { marks: string[]; said: unknown }
function leaves(n: Nodes, marks: string[], tree: (n: Nodes) => unknown): Leaf[] {
  if (n.type === 'text') return n.value.split(/(\r?\n)/).filter((s) => s !== '').map((s) => ({ marks, said: /^\r?\n$/.test(s) ? '\n' : s }))
  if (n.type === 'break') return [{ marks, said: '\n' }]
  if (['paragraph', 'heading'].includes(n.type)) return (n as Parents).children.flatMap((c) => leaves(c as Nodes, marks, tree))
  if (['strong', 'emphasis', 'delete'].includes(n.type)) return (n as Parents).children.flatMap((c) => leaves(c as Nodes, [...marks, n.type], tree))
  return [{ marks, said: tree(n) }]
}

/** The title and the text after the first line; a label's word, and the bold it stands in, are not part of the title. */
function cutHead(all: Leaf[], label: boolean): { head: unknown; rest: unknown } {
  const nl = all.findIndex((l) => l.said === '\n')
  const first = (nl < 0 ? all : all.slice(0, nl)).map((l) => (label ? { ...l, marks: l.marks.slice(1) } : l))
  const join = (ls: Leaf[]) => {
    const out: Leaf[] = []
    for (const l of ls) {
      const last = out[out.length - 1]
      if (last && typeof last.said === 'string' && typeof l.said === 'string' && last.said !== '\n' && l.said !== '\n' && last.marks.join() === l.marks.join()) last.said += l.said
      else out.push({ ...l })
    }
    return out
  }
  const head = join(first)
  if (head[0] && typeof head[0].said === 'string') head[0].said = head[0].said.replace(label ? /^[A-Za-z]+(?:: )?/ : /^\[![^\]]*\][+-]?[ \t]*/, '')
  const last = head[head.length - 1]
  if (last && typeof last.said === 'string') last.said = last.said.trimEnd()
  return { head: head.filter((l) => l.said !== ''), rest: nl < 0 ? [] : join(all.slice(nl + 1)) }
}

// ---------------------------------------------------------------- moving text

/** §3: `text` written in the note `from`, as it must read in the note `to`: each `./` and `../` path leads to the same file. */
export function moveText(text: string, from: string, to: string): string {
  const [was, now] = [folder(nfc(from)), folder(nfc(to))]
  if (was === now) return text
  const doc = parse(text)
  const patches: Patch[] = []
  const walk = (n: Nodes): void => {
    if (n.type === 'link' || n.type === 'image' || n.type === 'definition') {
      const at = n.type === 'definition' ? definitionUrl(text, n) : inlineUrl(text, n)
      if (at) {
        const raw = text.slice(at[0], at[1]).replace(/^<|>$/g, '')
        const url = n.url // without Markdown's escapes and character references
        const hash = url.indexOf('#')
        const path = decodePath(hash < 0 ? url : url.slice(0, hash))
        const abs = isRelativeTarget(path) ? normalizePath(`${was}/${path}`) : null
        if (abs) {
          const sub = hash < 0 ? '' : raw === url ? url.slice(hash).replace(/ /g, '%20') : `#${encodePath(decodePath(url.slice(hash + 1)))}`
          patches.push({ range: at, text: standardPath(to, abs) + (path.endsWith('/') ? '/' : '') + sub })
        }
      }
    }
    if ('children' in n) for (const c of n.children) walk(c as Nodes)
  }
  walk(doc.mdast)
  return patches.length ? applyPatches(text, patches) : text
}
