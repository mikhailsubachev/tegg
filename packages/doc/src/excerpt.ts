// Link positions, block texts and the excerpt window (docs/contracts/ms4-links.md §2, D-277, D-302, D-303;
// FR-LNK-01 AC-4). The Rust twin is `tegg_format::excerpt` and `Extracted::blocks`; both follow the shared corpus
// tests/fixtures/format/excerpt/cases.json.

import type { Nodes, Parents } from 'mdast'
import type { Doc, Range } from './parse.js'
import { calloutLabel, fileLink, imageText, isPdf, localPath, soleFile } from './standard.js'
import { isCellBreak } from './table.js'

export type Mark = 'strong' | 'em' | 'code' | 'strike' | 'highlight'
export type BlockTextKind = 'paragraph' | 'heading' | 'listItem' | 'tableRow' | 'quote' | 'callout'
export type Segment = { text: string; marks: Mark[] } | { link: number; marks: Mark[] }
export interface BlockText { kind: BlockTextKind; segments: Segment[] }
export interface At { line: number; byte: number }

export interface LinkTarget { target: string; kind: 'note' | 'daily' | 'date-missing' | 'unresolved'; path: string | null; title: string | null; type: string | null }
export type ExcerptSeg = { kind: 'text'; text: string; marks: Mark[] } | { kind: 'link'; text: string; target: LinkTarget; here: boolean; marks: Mark[] }
export interface Excerpt { segments: ExcerptSeg[]; cutStart: boolean; cutEnd: boolean }

const utf8 = new TextEncoder()

/** 1-based line and 0-based UTF-8 byte offset in that line of string offset `pos`. */
export function atOf(text: string, pos: number): At {
  const before = text.slice(0, pos)
  const lineStart = before.lastIndexOf('\n') + 1
  return { line: (before.match(/\n/g) ?? []).length + 1, byte: utf8.encode(before.slice(lineStart)).length }
}

/** A link record's source range and its index in `extract().links`. */
export interface LinkSpan { range: Range; index: number; markdown: boolean }

const BLOCK_ID_END = /\s+\^[A-Za-z0-9-]+\s*$/
const CALLOUT_MARK = /^\[![^\]\n]*\][+-]?\s*/

/** §2.1: one entry per body block with at least one link; returns the blocks and each link index's block. */
export function blockTexts(doc: Doc, spans: LinkSpan[]): { blocks: BlockText[]; blockOf: Map<number, number> } {
  const blocks: BlockText[] = []
  const blockOf = new Map<number, number>()
  const wiki = spans.filter((s) => !s.markdown)
  const mdAt = new Map(spans.filter((s) => s.markdown).map((s) => [s.range[0], s.index]))

  // `label`: the nodes start with a callout label's `**Word: title**` (D-3175); its word and bold mark aren't text.
  const leaf = (kind: BlockTextKind, nodes: Nodes[], label: string | null = null): void => {
    const segs: Segment[] = []
    const used: number[] = []
    // A tag of a table cell that starts a line, an item or a heading separates words: one space, none at a cell's edges
    // or next to another (D-3607, D-3608).
    let [apart, filled] = [false, false]
    const space = (t: string) => {
      const last = segs[segs.length - 1]
      if (apart && filled && !/^\s/.test(t) && !(last && 'text' in last && /\s$/.test(last.text))) segs.push({ text: ' ', marks: [] })
      apart = false
      filled = true
    }
    const text = (t: string, marks: Mark[]) => { if (t) { if (apart && !t.trim()) return; space(t); segs.push({ text: t, marks }) } }
    const link = (i: number, marks: Mark[]) => { if (!used.includes(i)) { space(''); used.push(i); segs.push({ link: i, marks }) } }
    const inline = (n: Nodes, marks: Mark[]): void => {
      const p = n.position
      switch (n.type as string) {
        case 'text': text((n as any).value, marks); return
        case 'inlineCode': text((n as any).value, [...marks, 'code']); return
        case 'strong': (n as Parents).children.forEach((c) => inline(c as Nodes, [...marks, 'strong'])); return
        case 'emphasis': (n as Parents).children.forEach((c) => inline(c as Nodes, [...marks, 'em'])); return
        case 'delete': (n as Parents).children.forEach((c) => inline(c as Nodes, [...marks, 'strike'])); return
        case 'highlight': (n as Parents).children.forEach((c) => inline(c as Nodes, [...marks, 'highlight'])); return
        case 'break': text(' ', marks); return
        case 'image': {
          const i = p ? mdAt.get(p.start.offset!) : undefined
          if (i !== undefined) link(i, marks)
          return
        }
        case 'html': if (kind === 'tableRow' && isCellBreak((n as any).value)) apart = true; return
        case 'comment': case 'imageReference': case 'footnoteReference': return
        case 'tag': case 'inlineMath': if (p) text(doc.text.slice(p.start.offset!, p.end.offset!), marks); return
        case 'wikiLink': {
          const s = p && wiki.find((w) => w.range[0] < p.end.offset! && w.range[1] > p.start.offset!)
          if (s) link(s.index, marks)
          return
        }
        case 'link': {
          const i = p ? mdAt.get(p.start.offset!) : undefined
          if (i !== undefined) link(i, marks)
          else (n as Parents).children.forEach((c) => inline(c as Nodes, marks))
          return
        }
        default:
          if ('children' in n) (n as Parents).children.forEach((c) => inline(c as Nodes, marks))
      }
    }
    nodes.forEach((n, i) => {
      if (kind === 'tableRow' && i > 0) { apart = false; text(' · ', []) }
      filled = false
      if (label !== null && i === 0 && n.type === 'strong') {
        n.children.forEach((c, k) => (k === 0 && c.type === 'text' ? text(c.value.slice(label.length).replace(/^: /, ''), []) : inline(c as Nodes, [])))
      } else if (label !== null && i === 1 && n.type === 'break') text('\n', [])
      else inline(n, [])
    })
    if (used.length === 0) return
    // Merge neighbours with equal marks.
    const merged: Segment[] = []
    for (const s of segs) {
      const last = merged[merged.length - 1]
      if (last && 'text' in last && 'text' in s && last.marks.join() === s.marks.join()) last.text += s.text
      else merged.push('text' in s ? { ...s, marks: [...s.marks] } : s)
    }
    const first = merged[0]
    if (kind === 'callout' && first && 'text' in first) first.text = first.text.replace(CALLOUT_MARK, '')
    const lastSeg = merged[merged.length - 1]
    if (lastSeg && 'text' in lastSeg) lastSeg.text = lastSeg.text.replace(BLOCK_ID_END, '').trimEnd()
    if (first && 'text' in first) first.text = first.text.trimStart()
    const out = merged.filter((s) => !('text' in s) || s.text !== '')
    for (const i of used) blockOf.set(i, blocks.length)
    blocks.push({ kind, segments: out })
  }

  const walk = (n: Nodes, container: 'item' | 'quote' | 'callout' | null, label: string | null = null): void => {
    switch (n.type as string) {
      case 'paragraph':
        leaf(container === 'item' ? 'listItem' : container ?? 'paragraph', (n as Parents).children as Nodes[], label)
        return
      case 'heading': leaf('heading', (n as Parents).children as Nodes[]); return
      case 'table':
        for (const row of (n as Parents).children as Parents[]) leaf('tableRow', row.children as Nodes[])
        return
      case 'listItem': (n as Parents).children.forEach((c) => walk(c as Nodes, 'item')); return
      case 'blockquote': {
        const p = n.position
        const raw = p ? doc.text.slice(p.start.offset!, p.end.offset!) : ''
        const word = calloutLabel(raw.split(/\r?\n/, 1)[0])?.word ?? null
        const kind = word !== null || /^>\s*\[!/.test(raw) ? 'callout' : 'quote'
        ;(n as Parents).children.forEach((c, i) => walk(c as Nodes, kind, i === 0 ? word : null))
        return
      }
      case 'code': case 'html': case 'math': return
      default:
        if ('children' in n) (n as Parents).children.forEach((c) => walk(c as Nodes, container))
    }
  }
  walk(doc.mdast, null)
  return { blocks, blockOf }
}

/** D-155, D-298, standard-markdown §4: the Markdown links, images and PDFs of the body that are link records: a link to a
 *  `.md` path, an image with a local path, a link to a local file. Alone in its top-level paragraph a PDF is an embed. */
export function markdownLinks(doc: Doc): { range: Range; target: string; subpath: string | null; alias: string | null; embed: boolean }[] {
  const out: ReturnType<typeof markdownLinks> = []
  const plain = (n: Nodes): string => (n.type === 'text' || n.type === 'inlineCode' ? n.value : 'children' in n ? n.children.map((c) => plain(c as Nodes)).join('') : '')
  const walk = (n: Nodes, sole: Nodes | null): void => {
    if (n.type === 'code' || n.type === 'html') return
    const range = (): Range => [n.position!.start.offset!, n.position!.end.offset!]
    if (n.type === 'image' && n.position) {
      const l = localPath(n.url)
      if (l) out.push({ range: range(), target: l.path, subpath: l.subpath, alias: imageText(n.alt ?? '').width, embed: true })
    } else if (n.type === 'link' && n.position) {
      const l = localPath(n.url)
      if (l && (/\.md$/i.test(l.path) || fileLink(n.url))) {
        const embed = n === sole && isPdf(l.path)
        out.push({ range: range(), target: l.path, subpath: l.subpath, alias: embed ? null : plain(n), embed })
      }
    }
    if ('children' in n) for (const c of n.children) walk(c as Nodes, sole)
  }
  for (const n of doc.mdast.children) walk(n, soleFile(n))
  return out
}

/** §2.2 (D-303): a block of at most `max` characters is shown whole. A longer one is cut: the window starts at most
 *  `before` characters before the first `here` chip, just after whitespace, and holds at most `max` characters,
 *  ending before whitespace; chips are never cut and whitespace at a cut is dropped. Characters are code points. */
export function excerptWindow(rendered: ExcerptSeg[], here: number[], max: number, before: number): Excerpt {
  const chars: { c: string; seg: number; chip: boolean }[] = []
  const segStart: number[] = []
  rendered.forEach((s, i) => {
    segStart.push(chars.length)
    for (const c of Array.from(s.text)) chars.push({ c, seg: i, chip: s.kind === 'link' })
  })
  const len = chars.length
  if (len <= max) return { segments: rendered, cutStart: false, cutEnd: false }
  const ws = (i: number) => /\s/u.test(chars[i].c) && !chars[i].chip
  const valid = here.filter((h) => h < rendered.length)
  const firstHere = valid.length ? segStart[Math.min(...valid)] : 0
  const lo = Math.max(0, firstHere - before)
  let start = firstHere
  for (let i = lo; i <= firstHere; i++) if (i === 0 || ws(i - 1)) { start = i; break }
  let end = len
  if (len - start > max) {
    const limit = start + max
    let cut: number | null = null
    for (let j = Math.min(limit, len - 1); j >= start + 1; j--) if (ws(j)) { cut = j; break }
    end = cut ?? Math.min(limit, len)
  }
  let s = start
  while (s < end && start > 0 && ws(s)) s++
  let e = end
  while (e > s && end < len && ws(e - 1)) e--
  const segments: ExcerptSeg[] = []
  rendered.forEach((seg, i) => {
    const a = segStart[i]
    const b = i + 1 < segStart.length ? segStart[i + 1] : len
    const from = Math.max(a, s)
    const to = Math.min(b, e)
    if (from >= to) return
    if (seg.kind === 'text') segments.push({ kind: 'text', text: chars.slice(from, to).map((x) => x.c).join(''), marks: [...seg.marks] })
    else segments.push(seg)
  })
  return { segments, cutStart: s > 0, cutEnd: e < len }
}
