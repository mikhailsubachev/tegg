// Slice EX-1 (docs/contracts/v1-export.md §1…§3): one note as Markdown and as plain text. Both writers are pure and total: they
// read an `ExportDoc`, which the app builds, and answer with the text, the files it needs and the files that weren't found.
import type { Nodes, Paragraph, Parents } from 'mdast'
import { embedParts, isAttachmentTarget } from './embed.js'
import { calloutBody, calloutHead, isMindmapBlock } from './mindmap.js'
import { markdownTree } from './parse.js'
import { CALLOUT_WORDS, calloutLabel, decodePath, imageText, isImage, isPdf, localPath, soleFile } from './standard.js'
import { encodePath, linkText } from './standardize.js'
import type { PhrasingContent } from 'mdast'
import { cellLines, displayTable, needsDisplayTable } from './table.js'

export type ExportTarget =
  | { kind: 'note' } // a note, day or tag: only the link's text stays (D-3511)
  | { kind: 'file'; path: string } // an image, PDF or other file in the vault (NFC, from the vault root)
  | { kind: 'missing' }
export type ExportProperty = { name: string; value: string }
export type ExportBody = {
  path: string
  title: string
  text: string
  /** The part to export (UTF-16): the body, or an embed's section. */
  from: number
  to: number
  /** The header can't be read (NFR-REL-03). */
  broken: boolean
  /** Key: the target as written, before `#` and `|`, decoded, NFC. */
  links: Record<string, ExportTarget>
  linkTitles: Record<string, string>
  embeds: ExportEmbed[]
  /** One per `query` block outside comments, in file order. */
  queries: ExportQuery[]
}
export type ExportEmbed = { value: string; line: number; show: 'full' | 'part' | 'card' | 'title'; title: string; properties: ExportProperty[]; body: ExportBody | null }
export type ExportRow = { path: string; cells: string[] }
export type ExportQuery = {
  title: string
  display: 'table' | 'list'
  columns: string[]
  groups: { name: string | null; rows: ExportRow[] }[]
  more: string | null
  message: string | null
}
export type ExportDoc = ExportBody & { properties: ExportProperty[]; file: { name: string; target: ExportTarget } | null }
export type ExportStrings = { image: string; pdf: string; callout: Record<string, string> }
export type ExportOut = { text: string; files: { path: string; name: string }[]; missing: string[] }

export type Any = Nodes & { value?: string; children?: Any[]; url?: string; alt?: string | null; lang?: string | null; embed?: boolean; label?: string | null; identifier?: string }

export const nfc = (s: string) => s.normalize('NFC')
export const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1)
const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, ' ').trim()
export const own = <T>(o: Record<string, T>, k: string): T | undefined => (Object.hasOwn(o, k) ? o[k] : undefined)
export const at = (n: Nodes): [number, number] => [n.position!.start.offset!, n.position!.end.offset!]
const eolOf = (text: string) => ((text.match(/\r\n/g) ?? []).length > (text.match(/(?<!\r)\n/g) ?? []).length ? '\r\n' : '\n')
const LEADING_BLANKS = /^(?:[ \t]*(?:\r\n|\r|\n))+/
const TRAILING_BLANKS = /(?:[ \t]*(?:\r\n|\r|\n))+[ \t]*$/

// ---------------------------------------------------------------- what both writers share

/** A comment paragraph (dialect §4), hidden as the read view hides it. */
export const hidden = (src: string, n: Nodes): boolean => n.type === 'paragraph' && /^%%[\s\S]*%%$/.test(src.slice(...at(n)).trim())

export type Collected = { files: { path: string; name: string }[]; missing: string[]; taken: Set<string>; named: Map<string, string> }
export const collected = (): Collected => ({ files: [], missing: [], taken: new Set(), named: new Map() })

export function reportMissing(c: Collected, name: string): string {
  if (!c.missing.includes(name)) c.missing.push(name)
  return name
}

/** The file's name in `attachments/`: its own, else the first free number (§2 rule 5). */
function attach(c: Collected, path: string): string {
  const key = nfc(path)
  const known = c.named.get(key)
  if (known !== undefined) return known
  const name = nfc(baseName(path))
  const dot = name.lastIndexOf('.')
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  let free = name
  for (let i = 2; c.taken.has(free.toLowerCase()); i++) free = `${stem} (${i})${ext}`
  c.taken.add(free.toLowerCase())
  c.named.set(key, free)
  c.files.push({ path, name: free })
  return free
}

/** What a link, image or embed is in the export. `raw`: Markdown as written; `text`: characters. */
export type Ref =
  | { is: 'asWritten' }
  | { is: 'raw'; raw: string }
  | { is: 'text'; text: string }
  | { is: 'embed'; title: string }
  | { is: 'missingFile'; name: string }
  | { is: 'file'; path: string; shown: boolean; raw: string | null; width: string | null }

const targetOf = (b: ExportBody, key: string): ExportTarget | undefined => own(b.links, key) ?? own(b.links, nfc(decodePath(key)))
export const titleOf = (b: ExportBody, key: string): string => own(b.linkTitles, key) || own(b.linkTitles, nfc(decodePath(key))) || key
/** The title, with the section a link leads to (D-156); a block ID isn't shown. */
const withSection = (title: string, sub: string | null) => (sub && !sub.startsWith('^') ? `${title} › ${sub}` : title)

export function wikiRef(b: ExportBody, value: string, embed: boolean): Ref {
  const { target, subpath, mode, rest } = embedParts(value)
  const key = nfc(target)
  if (key === '' && !embed) return rest !== null ? { is: 'raw', raw: rest } : { is: 'text', text: subpath && !subpath.startsWith('^') ? subpath : b.title }
  const t = targetOf(b, key)
  if (t?.kind === 'file') {
    if (!embed) return { is: 'file', path: t.path, shown: false, raw: rest || null, width: null }
    const size = /^(?:([\s\S]*)\\?\|)?(\d+(?:x\d+)?)$/.exec(rest ?? '')
    return { is: 'file', path: t.path, shown: true, raw: mode ? null : size ? size[1] || null : rest || null, width: size ? size[2] : null }
  }
  if (t?.kind !== 'note' && isAttachmentTarget(key)) return { is: 'missingFile', name: baseName(key) }
  if (embed) return { is: 'embed', title: titleOf(b, key) }
  return rest ? { is: 'raw', raw: rest } : { is: 'text', text: withSection(titleOf(b, key), subpath) }
}

/** A standard link or image. `raw`: its text as written, without an image's width. */
export function urlRef(b: ExportBody, url: string, image: boolean, raw: string, width: string | null): Ref {
  const l = localPath(url)
  if (!l) return { is: 'asWritten' }
  const t = targetOf(b, l.path)
  if (t?.kind === 'file') return { is: 'file', path: t.path, shown: image, raw: raw || null, width }
  if (t?.kind !== 'note' && isAttachmentTarget(l.path) && (t || image)) return { is: 'missingFile', name: baseName(l.path) }
  if (!t) return { is: 'asWritten' } // not a link Tegg follows
  return raw ? { is: 'raw', raw } : { is: 'text', text: withSection(titleOf(b, l.path), l.subpath) }
}

/** The tree of `src` with a bare `|` in `[[note|text]]` kept in its table cell, as the note shows it (D-606). GFM ends the cell
 *  there: a comment around the link is cut in two, and a header with such a link makes no table. Positions are `src`'s. */
export function tableTree(src: string): Any {
  const tree = markdownTree(src) as Any
  let code = 0xe000
  while (src.includes(String.fromCharCode(code))) code++
  const bar = String.fromCharCode(code)
  let out = src
  const cells = (n: Any): void => {
    const [a, z] = at(n)
    const raw = src.slice(a, z)
    if (n.type === 'paragraph' && !/^[ \t>|:-]*-[ \t|:-]*\r?$/m.test(raw)) return
    for (const m of raw.matchAll(/\[\[[^[\]\r\n]*[^\\[\]\r\n]\|[^[\]\r\n]*\]\]/g)) {
      const i = a + m.index
      const row = src.slice(src.lastIndexOf('\n', i - 1) + 1, i)
      if ((row.match(/`/g) ?? []).length % 2 === 1) continue // in code
      out = out.slice(0, i) + m[0].replace(/(?<!\\)\|/g, bar) + out.slice(i + m[0].length)
    }
  }
  const find = (n: Any): void => { if (n.type === 'table' || n.type === 'paragraph') cells(n); else for (const k of n.children ?? []) find(k) }
  find(tree)
  if (out === src) return tree
  const back = (n: Any): void => {
    for (const k of ['value', 'url', 'alt'] as const) if (typeof n[k] === 'string') n[k] = n[k].replaceAll(bar, '|')
    n.children?.forEach(back)
  }
  const again = markdownTree(out) as Any
  back(again)
  return again
}

/** The definitions of a body (`[a]: ./b.png`) by their label; the first of a label counts. */
export type Definitions = Map<string, Any>
export function definitionsOf(tree: Any): Definitions {
  const out: Definitions = new Map()
  const walk = (n: Any): void => {
    if (n.type === 'definition' && n.identifier && !out.has(n.identifier)) out.set(n.identifier, n)
    for (const k of n.children ?? []) walk(k)
  }
  walk(tree)
  return out
}
/** `![text][label]` and `[text][label]` as the image or link they stand for. */
export function direct(defs: Definitions, n: Any): Any {
  if (n.type !== 'imageReference' && n.type !== 'linkReference') return n
  const d = defs.get(n.identifier ?? '')
  return d ? ({ ...n, type: n.type === 'imageReference' ? 'image' : 'link', url: d.url ?? '' } as unknown as Any) : n
}
/** `text`, a part of a body made anew, with the definitions its references need after it. */
export const withDefinitions = (text: string, src: string, defs: Definitions) => (defs.size ? `${text}\n\n${[...defs.values()].map((d) => src.slice(...at(d))).join('\n')}` : text)
/** A definition of a vault file or note: what refers to it is written out in its place, so it goes. */
export const isLocalDefinition = (b: ExportBody, n: Any) => n.type === 'definition' && urlRef(b, n.url ?? '', true, 'x', null).is !== 'asWritten'

/** The embeds and queries of one body, taken in file order. */
export function takers(b: ExportBody) {
  const left = [...b.embeds]
  let q = 0
  return {
    embed(value: string, line: number): ExportEmbed | null {
      const same = left.filter((e) => e.value === value)
      const e = same.find((x) => x.line === line) ?? same[0]
      if (!e) return null
      left.splice(left.indexOf(e), 1)
      return e
    },
    query: (): ExportQuery | null => b.queries[q++] ?? null,
  }
}

/** The body's own range, without a BOM. */
export function rangeOf(b: ExportBody): [number, number] {
  return [b.from === 0 && b.text.startsWith('\uFEFF') ? 1 : b.from, Math.max(b.from, b.to)]
}
export const lineAt = (text: string, i: number) => text.slice(0, i).split('\n').length

export const isQuery = (n: Any) => n.type === 'code' && n.lang === 'query'

/** The bodies of the `query` blocks both writers meet in `[from, to)`, in the same order: at the top, in quotes, callouts,
 *  lists and footnotes, none of a comment. `ExportBody.queries` holds one result for each. */
export function exportQueries(text: string, from: number, to: number): string[] {
  const [a, z] = rangeOf({ text, from, to } as ExportBody)
  const src = text.slice(a, z)
  const out: string[] = []
  const walk = (kids: Any[]): void => {
    for (const n of kids) {
      if (hidden(src, n)) continue
      if (isQuery(n)) out.push(n.value ?? '')
      else if (['blockquote', 'list', 'listItem', 'footnoteDefinition'].includes(n.type)) walk(n.children ?? [])
    }
  }
  walk(markdownTree(src).children as Any[])
  return out
}
/** The inside of a block embed `![[…]]`, alone at the top level (D-419). */
export function blockEmbed(src: string, n: Nodes): string | null {
  if (n.type !== 'paragraph' || (n as Paragraph).children.length !== 1) return null
  const m = /^!\[\[([^\]\n]+)\]\]$/.exec(src.slice(...at(n)).trim())
  return m ? m[1] : null
}
export const isTitle = (n: Nodes | undefined, title: string) => n?.type === 'heading' && n.depth === 1 && nfc(oneLine(chars(n as Any))) === nfc(oneLine(title))
function chars(n: Any): string {
  if (n.type === ('comment' as string)) return ''
  if (n.type === ('wikiLink' as string)) return embedParts(n.value ?? '').rest ?? embedParts(n.value ?? '').target
  if (n.type === ('tag' as string)) return `#${n.value}`
  return n.children ? n.children.map(chars).join('') : n.value ?? ''
}

// ---------------------------------------------------------------- Markdown

type Edit = { from: number; to: number; text: string }
type Next = { start: number; prefix: string } | null

/** What stands at the start of a line and would be read as a list, quote or heading there. */
const lineStart = (s: string) => s.replace(/^(?:([-+*])(?=\s|$)|(#{1,6})(?=\s|$)|(>)|([-=]{3,}\s*$))/, '\\$&').replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2')
const plainLine = (s: string) => lineStart(linkText(s.trim()))
const bold = (s: string) => (s.trim() === '' ? [] : [`**${linkText(s.trim())}**`])
/** Everything before `at` on its line is a quote's or list's mark. */
const startsLine = (src: string, i: number) => /^(?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t]|\[[ xX]\][ \t])*$/.test(src.slice(src.lastIndexOf('\n', i - 1) + 1, i))

/** An address in `attachments/`. */
function fileMarkdown(c: Collected, path: string, shown: boolean, raw: string | null, width: string | null, inTable: boolean, name = baseName(nfc(path))): string {
  const image = shown && isImage(path)
  const text = raw ?? linkText(name, inTable)
  return `${image ? '!' : ''}[${text}${image && width ? `${inTable ? '\\|' : '|'}${width}` : ''}](attachments/${encodePath(attach(c, path))})`
}

function queryMarkdown(q: ExportQuery): string[] {
  const row = (cells: string[]) => `| ${cells.map((x) => linkText(x, true)).join(' | ')} |`
  const rows = (r: ExportRow[]) =>
    r.length === 0 ? [] : [q.display === 'table' ? [row(q.columns), `| ${q.columns.map(() => '---').join(' | ')} |`, ...r.map((x) => row(x.cells))].join('\n') : r.map((x) => `- ${plainLine(x.cells[0] ?? '')}`).join('\n')]
  return [...bold(q.title), ...(q.message ? [plainLine(q.message)] : []), ...q.groups.flatMap((g) => [...(g.name === null ? [] : bold(g.name)), ...rows(g.rows)]), ...(q.more ? [plainLine(q.more)] : [])]
}

function embedMarkdown(e: ExportEmbed, c: Collected): string {
  if (e.show === 'title' || (e.show !== 'card' && !e.body)) return plainLine(e.title)
  if (e.show === 'card') return [...bold(e.title), ...(e.properties.length ? [e.properties.map((p) => `- ${lineStart(linkText(p.name))}: ${linkText(p.value)}`).join('\n')] : [])].join('\n\n')
  const body = bodyMarkdown(e.body!, c).text.replace(LEADING_BLANKS, '').replace(TRAILING_BLANKS, '')
  return [...(e.show === 'full' ? bold(e.title) : []), ...(body.trim() ? [body] : [])].join('\n\n')
}

/** The body converted by §2, by edits of its source. `lead`: a block written after a first heading that is the title. */
function bodyMarkdown(b: ExportBody, c: Collected, root?: { title: string; lead: () => string | null }): { text: string; titled: boolean } {
  const [from, to] = rangeOf(b)
  const src = b.text.slice(from, to)
  if (b.broken) return { text: src, titled: false }
  const eol = eolOf(b.text)
  const take = takers(b)
  const edits: Edit[] = []
  const line = (i: number) => lineAt(b.text, from + i)
  const put = (a: number, z: number, text: string) => edits.push({ from: a, to: z, text: startsLine(src, a) ? lineStart(text) : text })

  /** Replaces a whole block by text of its own lines, with exactly one empty line after it (§2 rules 9, 10). */
  const putBlock = (n: Nodes, text: string, prefix: string, next: Next, before: Nodes | undefined) => {
    let [a, z] = at(n)
    const bol = src.lastIndexOf('\n', a - 1) + 1
    let out = text.split(/\r\n|\r|\n/).map((l, i) => (i === 0 ? l : l === '' ? prefix.trimEnd() : prefix + l)).join(eol)
    // A paragraph right above would take in the first line; a callout's title line doesn't.
    const head = before && prefix.endsWith('> ') && calloutHead(`> ${src.slice(...at(before))}`) !== null && !src.slice(...at(before)).includes('\n')
    if (before?.type === 'paragraph' && !head && (src.slice(at(before)[1], a).match(/\n/g) ?? []).length === 1) {
      out = prefix.trimEnd() + eol + src.slice(bol, a) + out
      a = bol
    }
    if (next) {
      out += eol + next.prefix.trimEnd() + eol + src.slice(src.lastIndexOf('\n', next.start - 1) + 1, next.start)
      z = next.start
    }
    edits.push({ from: a, to: z, text: out })
  }

  const tree = tableTree(src)
  const defs = definitionsOf(tree)

  const ref = (n: Any, r: Ref, inTable: boolean): boolean => {
    const [a, z] = at(n)
    const inT = (s: string) => (inTable ? s.replace(/(?<!\\)\|/g, '\\|') : s)
    switch (r.is) {
      case 'asWritten': return false
      case 'raw': put(a, z, inT(r.raw)); return true
      case 'text': put(a, z, linkText(r.text, inTable)); return true
      case 'embed': { const e = take.embed(n.value ?? '', line(a)); put(a, z, linkText(e?.title || r.title, inTable)); return true }
      case 'missingFile': put(a, z, linkText(reportMissing(c, r.name), inTable)); return true
      case 'file': put(a, z, fileMarkdown(c, r.path, r.shown, r.raw === null ? null : inT(r.raw), r.width, inTable)); return true
    }
  }

  const inline = (node: Any, inTable: boolean): void => {
    if (!node.position) return
    const n = direct(defs, node)
    const [a, z] = at(n)
    switch (n.type as string) {
      case 'comment': edits.push({ from: a, to: z, text: '' }); return
      case 'wikiLink': ref(n, wikiRef(b, n.value ?? '', !!n.embed), inTable); return
      case 'image': {
        const alt = rawAlt(src.slice(a, z), node !== n) ?? linkText(n.alt ?? '', inTable)
        const { text, width } = imageText(alt.replace(/\\\|(?=\d+(?:x\d+)?$)/, '|'))
        ref(n, urlRef(b, n.url ?? '', true, text, width), inTable)
        return
      }
      case 'link': {
        const kids = n.children ?? []
        const last = kids[kids.length - 1]
        const r = urlRef(b, n.url ?? '', false, kids.length ? ' ' : '', null)
        if (r.is === 'asWritten' || !kids.length || r.is === 'missingFile' || !last.position || src[a] !== '[') {
          if (!ref(n, r, inTable)) for (const k of kids) inline(k, inTable)
          return
        }
        // Its text stays as written, comments and all else in it converted.
        edits.push({ from: a, to: a + 1, text: r.is === 'file' ? '[' : '' })
        for (const k of kids) inline(k, inTable)
        edits.push({ from: at(last)[1], to: z, text: r.is === 'file' ? `](attachments/${encodePath(attach(c, r.path))})` : '' })
        return
      }
      default: for (const k of n.children ?? []) inline(k, inTable)
    }
  }

  const paragraph = (n: Any) => {
    for (const e of commentLines(src, n)) edits.push(e)
    for (const k of n.children ?? []) inline(k, false)
  }

  const table = (n: Any) => {
    for (const row of n.children ?? []) for (const cell of row.children ?? []) for (const k of cell.children ?? []) inline(k, true)
  }

  const blocks = (kids: Any[], prefix: string, outer: Next, top: boolean): void => {
    const lineOf = (n: Any) => { const s = at(n)[0]; const bol = src.lastIndexOf('\n', s - 1) + 1; return top && src.slice(bol, s).trim() === '' ? bol : s }
    const gone = (k: Any) => hidden(src, k) || isLocalDefinition(b, k)
    const shown = kids.filter((k) => !gone(k))
    for (let i = 0; i < kids.length; i++) {
      if (!gone(kids[i])) continue
      const first = i
      while (i + 1 < kids.length && gone(kids[i + 1])) i++
      const [before, after] = [kids[first - 1], kids[i + 1]]
      edits.push(after ? { from: lineOf(kids[first]), to: lineOf(after), text: '' } : { from: before ? at(before)[1] : lineOf(kids[first]), to: at(kids[i])[1], text: '' })
    }
    shown.forEach((n, i) => {
      const next: Next = shown[i + 1] ? { start: at(shown[i + 1])[0], prefix } : outer
      const before = shown[i - 1]
      if (isQuery(n)) {
        const q = take.query()
        if (q) putBlock(n, queryMarkdown(q).join('\n\n'), prefix, next, before)
        return
      }
      const value = top ? blockEmbed(src, n) : null
      if (value !== null && wikiRef(b, value, true).is === 'embed') {
        const e = take.embed(value, line(at(n)[0]))
        const text = e ? embedMarkdown(e, c) : plainLine(titleOf(b, nfc(embedParts(value).target)))
        putBlock(n, text, prefix, next, before)
        return
      }
      switch (n.type) {
        case 'paragraph': paragraph(n); return
        case 'heading': for (const k of n.children ?? []) inline(k as Any, false); return
        case 'table': table(n); return
        case 'blockquote': blocks(n.children as Any[], src[at(n)[0]] === '>' ? `${prefix}> ` : prefix, next, false); return
        case 'list':
          n.children.forEach((item, j) => {
            const m = /^(?:[-*+]|\d{1,9}[.)])([ \t]*)/.exec(src.slice(...at(item)))
            const pad = !m ? 2 : m[1] === '' || m[1].length > 4 ? m[0].length - m[1].length + 1 : m[0].length
            const sibling = n.children[j + 1]
            blocks(item.children as Any[], prefix + ' '.repeat(pad), sibling ? { start: at(sibling)[0], prefix } : next, false)
          })
          return
        case 'footnoteDefinition': blocks(n.children as Any[], `${prefix}    `, next, false); return
        default:
      }
    })
  }

  const kids = tree.children as Any[]
  const first = kids.find((k) => !hidden(src, k))
  const titled = !!root && isTitle(first, root.title)
  const lead = root?.lead() ?? null
  if (titled && lead !== null) {
    const end = at(first!)[1]
    const after = src.slice(end).replace(/^[ \t]*/, '').replace(LEADING_BLANKS, '')
    const rest = src.length - after.length
    edits.push({ from: end, to: after ? rest : src.length, text: `${eol}${eol}${lead}${eol}${after ? eol : ''}` })
  }
  blocks(kids, '', null, true)
  // Outer ranges come first: what starts inside a replaced range is gone with it.
  edits.sort((x, y) => x.from - y.from || y.to - x.to)
  let out = ''
  let pos = 0
  for (const e of edits) {
    if (e.from < pos) continue
    out += src.slice(pos, e.from) + e.text
    pos = e.to
  }
  return { text: out + src.slice(pos), titled }
}

/** The text of `![text](…)`, or of `![text][…]` and `![text]` for a `reference`, as written; null when it can't be told. */
function rawAlt(raw: string, reference = false): string | null {
  if (!raw.startsWith('![')) return null
  let depth = 0
  for (let i = 2; i < raw.length; i++) {
    if (raw[i] === '\\') i++
    else if (raw[i] === '[') depth++
    else if (raw[i] === ']' && depth-- === 0) return reference || raw[i + 1] === '(' ? raw.slice(2, i) : null
  }
  return null
}

/** The lines of a paragraph that hold only comments go whole, so that no empty line splits it. */
function commentLines(src: string, n: Any): Edit[] {
  const comments = (n.children ?? []).filter((k) => k.type === ('comment' as string) && k.position).map(at)
  if (!comments.length) return []
  const [a, z] = at(n)
  const lines: { from: number; to: number; gone: boolean }[] = []
  for (let i = a; i <= z; ) {
    const nl = src.indexOf('\n', i)
    const end = nl < 0 || nl >= z ? z : nl
    let rest = src.slice(i, end)
    for (const [x, y] of comments) if (x >= i && y <= end) rest = rest.slice(0, x - i) + ' '.repeat(y - x) + rest.slice(y - i)
    lines.push({ from: i, to: end, gone: rest.replace(/[ \t\r>]/g, '') === '' })
    if (end === z) break
    i = end + 1
  }
  if (lines.every((l) => l.gone)) return []
  const out: Edit[] = []
  let last = lines.length
  while (lines[last - 1].gone) last--
  if (last < lines.length) out.push({ from: lines[last - 1].to - (src[lines[last - 1].to - 1] === '\r' ? 1 : 0), to: z, text: '' })
  const content = (l: { from: number }) => l.from + (l.from === a ? 0 : /^[ \t>]*/.exec(src.slice(l.from))![0].length)
  for (let i = 0; i < last; i++) if (lines[i].gone) out.push({ from: content(lines[i]), to: content(lines[i + 1]), text: '' })
  return out
}

export function exportMarkdown(doc: ExportDoc, opts: { properties: boolean }): ExportOut {
  const c = collected()
  const eol = eolOf(doc.text)
  const bom = doc.text.startsWith('\uFEFF') ? 1 : 0
  const title = `# ${linkText(oneLine(doc.title))}${eol}${eol}`
  if (doc.broken) return { text: (opts.properties ? '' : title) + doc.text.slice(bom), files: [], missing: [] }
  const lead = (): string | null => {
    const f = doc.file
    if (!f) return null
    if (f.target.kind === 'file') return fileMarkdown(c, f.target.path, true, null, null, false, nfc(f.name))
    return plainLine(reportMissing(c, nfc(baseName(f.name))))
  }
  let written: string | null = null
  const body = bodyMarkdown(doc, c, { title: doc.title, lead: () => (written = lead()) })
  let text = body.text
  if (written !== null && !body.titled) {
    text = text.replace(LEADING_BLANKS, '')
    text = `${written}${eol}${text ? `${eol}${text}` : ''}`
  }
  let head = opts.properties ? doc.text.slice(Math.min(bom, doc.from), doc.from) : body.titled ? '' : title
  if (opts.properties && written !== null && head && !head.endsWith('\n')) head += eol
  return { text: head + text, files: c.files, missing: c.missing }
}

// ---------------------------------------------------------------- plain text

/** Stands for a comment until its line is known; the parser never leaves this character in a text. */
const GONE = '\u0000'
const indent = (s: string) => s.split('\n').map((l) => (l === '' ? '' : `  ${l}`)).join('\n')
const RULE = '----------'

function bodyText(b: ExportBody, c: Collected, s: ExportStrings, skipTitle: string | null): string[] {
  const [from, to] = rangeOf(b)
  const src = b.text.slice(from, to)
  if (b.broken) return [src]
  const take = takers(b)
  const tree = tableTree(src)
  const defs = definitionsOf(tree)
  const named = (form: string, name: string) => form.replace('{name}', () => name)

  /** `src`: the text the nodes' positions are in. `line`: the file's line of an offset, null when it isn't known. */
  type Ctx = { src: string; line: (i: number) => number }

  const fileText = (path: string, shown: boolean, text: string | null) => {
    const name = baseName(nfc(path))
    if (shown && isPdf(path)) return named(s.pdf, name)
    if (shown && isImage(path)) return named(s.image, oneLine(text ?? '') || name)
    return text || name
  }
  const refText = (x: Ctx, n: Any, r: Ref): string => {
    switch (r.is) {
      case 'asWritten': return ''
      case 'raw': return r.raw.replace(/\\\|/g, '|')
      case 'text': return r.text
      case 'embed': return take.embed(n.value ?? '', n.position ? x.line(at(n)[0]) : 0)?.title || r.title
      case 'missingFile': return reportMissing(c, r.name)
      case 'file': return fileText(r.path, r.shown, r.raw?.replace(/\\\|/g, '|') ?? null)
    }
  }
  const inline = (x: Ctx, node: Any): string => {
    const n = direct(defs, node)
    switch (n.type as string) {
      case 'comment': return GONE
      case 'break': return '\n'
      case 'footnoteReference': return `[${n.label ?? n.identifier}]`
      case 'tag': return `#${n.value}`
      case 'wikiLink': return refText(x, n, wikiRef(b, n.value ?? '', !!n.embed))
      case 'image': {
        const { text, width } = imageText(n.alt ?? '')
        const r = urlRef(b, n.url ?? '', true, text, width)
        return r.is === 'asWritten' ? named(s.image, oneLine(text) || (n.url ?? '')) : refText(x, n, r)
      }
      case 'imageReference': return named(s.image, oneLine(n.alt ?? '') || (n.label ?? ''))
      case 'link': {
        const text = inlines(x, n.children)
        const r = urlRef(b, n.url ?? '', false, text, null)
        return r.is === 'asWritten' ? text || (n.url ?? '') : r.is === 'missingFile' ? refText(x, n, r) : text || refText(x, n, r)
      }
      default: return n.children ? inlines(x, n.children) : n.value ?? ''
    }
  }
  const inlines = (x: Ctx, kids: Any[] | undefined): string => (kids ?? []).map((k) => inline(x, k)).join('')
  /** Lines that held only a comment go; a block ID at the end goes (dialect §5). */
  const settle = (t: string) =>
    t.replace(/\r\n?/g, '\n').split('\n').filter((l) => !l.includes(GONE) || l.replaceAll(GONE, '').trim() !== '').join('\n').replaceAll(GONE, '')
  const text = (x: Ctx, kids: Any[] | undefined) => settle(inlines(x, kids)).replace(/[ \t]\^[A-Za-z0-9-]+[ \t]*$/, '')

  const callout = (x: Ctx, n: Any): string | null => {
    const raw = x.src.slice(...at(n))
    const head = calloutHead(raw)
    const first = n.children?.[0]
    if (!head || first?.type !== 'paragraph') return null
    const label = calloutLabel(raw.split(/\r?\n/, 1)[0])
    const whole = inlines(x, first.children).replace(/\r\n?/g, '\n')
    const nl = whole.indexOf('\n')
    const line = settle(nl < 0 ? whole : whole.slice(0, nl))
    const title = (label ? line.slice(label.word.length).replace(/^: /, '') : line.replace(/^\s*\[![^\]]*\][+-]?/, '')).trim()
    const word = CALLOUT_WORDS[head.type.toLowerCase()]?.toLowerCase()
    const name = (word && own(s.callout, word)) || nfc(head.type)
    const rest = nl < 0 ? '' : settle(whole.slice(nl + 1)).replace(/[ \t]\^[A-Za-z0-9-]+[ \t]*$/, '')
    const body = [rest, ...blocks(x, (n.children ?? []).slice(1), false)].filter((t) => t.trim() !== '')
    return `${name}:${title ? ` ${title}` : ''}${body.length ? `\n${indent(body.join('\n\n'))}` : ''}`
  }

  /** A mindmap as a list with every node (§3), from the callout's body read on its own (D-765). */
  const mindmap = (raw: string): string[] => {
    const body = calloutBody(raw)
    const x: Ctx = { src: body, line: () => 0 }
    const title = calloutHead(raw)?.title ?? ''
    const t = title ? settle(inlines({ src: title, line: () => 0 }, (markdownTree(title).children[0] as Any | undefined)?.children)) : ''
    return [t, ...(markdownTree(body).children as Any[]).map((l) => (l.type === 'list' ? list(x, l, true) : ''))]
  }

  const list = (x: Ctx, n: Any, map = false): string => {
    const l = n as Extract<Nodes, { type: 'list' }>
    return l.children.map((item, i) => {
      const box = typeof item.checked === 'boolean' ? (item.checked ? '[x]' : '[ ]') : null
      const mark = map ? (box ? `- ${box}` : '-') : box ?? (l.ordered ? `${(l.start ?? 1) + i}.` : '-')
      let out = ''
      for (const k of (item.children as Any[]).filter((y) => !hidden(x.src, y))) {
        const t = k.type === 'list' ? list(x, k, map) : blocks(x, [k], false).join('\n\n')
        if (t.trim() === '') continue
        if (out === '' && k.type !== 'list') out = ` ${indent(t).slice(2)}`
        else out += `${k.type === 'list' ? '\n' : '\n\n'}${indent(t)}`
      }
      return mark + out
    }).join('\n')
  }

  const table = (x: Ctx, n: Any): string => {
    const raw = x.src.slice(...at(n)).split(/\r\n|\r|\n/).map((l, i) => (i ? l.replace(/^[ \t>]+/, '') : l)).join('\n')
    let [rows, y] = [n.children ?? [], x]
    if (needsDisplayTable(raw)) {
      const shown = displayTable(raw)!
      const again = markdownTree(withDefinitions(shown, src, defs)).children[0] as Any | undefined
      if (again?.type === 'table') [rows, y] = [again.children as Any[], { src: shown, line: () => 0 }]
    }
    return rows.map((r) => (r.children ?? []).map((cell) => settle(inlines(y, cellLines((cell.children ?? []) as PhrasingContent[]) as Any[])).replace(/\n/g, ' ').trim()).join(' | ')).join('\n')
  }

  const query = (q: ExportQuery): string[] => {
    const rows = (r: ExportRow[]) =>
      r.length === 0 ? '' : q.display === 'table' ? [q.columns, ...r.map((y) => y.cells)].map((y) => y.map(oneLine).join(' | ')).join('\n') : r.map((y) => `- ${oneLine(y.cells[0] ?? '')}`).join('\n')
    return [oneLine(q.title), q.message ?? '', ...q.groups.flatMap((g) => [oneLine(g.name ?? ''), rows(g.rows)]), q.more ?? '']
  }

  const embed = (e: ExportEmbed): string[] => {
    if (e.show === 'title' || (e.show !== 'card' && !e.body)) return [oneLine(e.title)]
    if (e.show === 'card') return [oneLine(e.title), propertyLines(e.properties)]
    return [...(e.show === 'full' ? [oneLine(e.title)] : []), ...bodyText(e.body!, c, s, null)]
  }

  const blocks = (x: Ctx, kids: Any[], top: boolean): string[] =>
    kids.filter((k) => !hidden(x.src, k)).flatMap((n): string[] => {
      if (isQuery(n)) {
        const q = take.query()
        return q ? query(q) : [n.value ?? '']
      }
      switch (n.type as string) {
        case 'paragraph': {
          const value = top ? blockEmbed(x.src, n) : null
          if (value !== null && wikiRef(b, value, true).is === 'embed') {
            const e = take.embed(value, x.line(at(n)[0]))
            return e ? embed(e) : [titleOf(b, nfc(embedParts(value).target))]
          }
          // A link to a PDF alone in its block shows it, as `![[…]]` does (standard-markdown §4).
          const sole = top ? (soleFile(n) as Any | null) : null
          if (sole?.type === 'link') {
            const r = urlRef(b, sole.url ?? '', false, '', null)
            if (r.is === 'file') return [fileText(r.path, true, null)]
          }
          return [text(x, n.children)]
        }
        case 'heading': return [text(x, n.children)]
        case 'thematicBreak': return [RULE]
        case 'list': return [list(x, n)]
        case 'blockquote': {
          const raw = x.src.slice(...at(n))
          if (top && isMindmapBlock(raw)) return mindmap(raw)
          return [callout(x, n) ?? indent(blocks(x, n.children ?? [], false).join('\n\n'))]
        }
        case 'table': return [table(x, n)]
        case 'definition': return isLocalDefinition(b, n) ? [] : [x.src.slice(...at(n))]
        case 'footnoteDefinition': return [`[${n.label ?? n.identifier}] ${indent(blocks(x, n.children ?? [], false).join('\n\n')).slice(2)}`]
        default: return [n.value ?? ('children' in n ? inlines(x, (n as Parents).children as Any[]) : '')]
      }
    }).filter((t) => t.trim() !== '')

  let kids = tree.children as Any[]
  if (skipTitle !== null) {
    const first = kids.find((k) => !hidden(src, k))
    if (first && isTitle(first, skipTitle)) kids = kids.filter((k) => k !== first)
  }
  return blocks({ src, line: (i) => lineAt(b.text, from + i) }, kids, true)
}

const propertyLines = (p: ExportProperty[]) => p.map((x) => `${oneLine(x.name)}: ${oneLine(x.value)}`).join('\n')

export function exportText(doc: ExportDoc, opts: { properties: boolean; strings: ExportStrings }): ExportOut {
  const c = collected()
  const f = doc.broken ? null : doc.file
  const file = !f ? ''
    : f.target.kind !== 'file' ? reportMissing(c, nfc(baseName(f.name)))
    : (isPdf(f.target.path) ? opts.strings.pdf : isImage(f.target.path) ? opts.strings.image : '{name}').replace('{name}', () => nfc(f.name))
  const parts = [...(opts.properties ? [propertyLines(doc.properties)] : []), file, ...bodyText(doc, c, opts.strings, doc.title)].filter((t) => t.trim() !== '')
  const text = [oneLine(doc.title), ...parts].join('\n\n').replace(/\r\n?/g, '\n').replaceAll(GONE, '').replace(/\s+$/, '')
  return { text: `${text}\n`, files: [], missing: c.missing }
}
