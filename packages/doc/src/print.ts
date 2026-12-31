// Slice EX-1 (docs/contracts/v1-export.md §1, §6.3, EX1's PDF column): one note as blocks for the PDF's page. The rules of what
// a link, file, comment, embed or query becomes are export.ts's own; this only keeps the formatting that plain text drops.
import type { Nodes } from 'mdast'
import {
  at, baseName, blockEmbed, collected, definitionsOf, direct, hidden, isLocalDefinition, isQuery, isTitle, lineAt, nfc, rangeOf, reportMissing, tableTree, takers, titleOf, urlRef, wikiRef, withDefinitions,
  type Any, type Collected, type ExportBody, type ExportDoc, type ExportEmbed, type ExportProperty, type ExportQuery, type Ref,
} from './export.js'
import { embedParts } from './embed.js'
import { calloutBody, calloutHead, isMindmapBlock, mindmapTree, type MindInline, type MindItem, type MindmapTree } from './mindmap.js'
import { markdownTree } from './parse.js'
import { CALLOUT_WORDS, calloutLabel, imageText, isImage, isPdf, soleFile } from './standard.js'
import type { PhrasingContent } from 'mdast'
import { cellLines, displayTable, needsDisplayTable } from './table.js'

export type PrintMark = 'strong' | 'em' | 'del' | 'mark'
export type PrintInline =
  | { k: 'text'; text: string }
  | { k: 'break' }
  | { k: PrintMark; kids: PrintInline[] }
  | { k: 'code'; text: string }
  /** A link to the web, which can be clicked in the PDF. */
  | { k: 'link'; url: string; kids: PrintInline[] }
  /** An image in the vault. `name`: its file name, shown when it can't be read. `width`: `300` or `300x200`. */
  | { k: 'image'; path: string; name: string; text: string; width: string | null }
export type PrintAlign = 'left' | 'center' | 'right' | null
export type PrintBlock =
  | { k: 'heading'; depth: number; kids: PrintInline[] }
  | { k: 'paragraph'; kids: PrintInline[] }
  | { k: 'code'; text: string }
  | { k: 'rule' }
  | { k: 'list'; ordered: boolean; start: number; items: { checked: boolean | null; blocks: PrintBlock[] }[] }
  | { k: 'quote'; blocks: PrintBlock[] }
  /** `type`: one of Tegg's callout types, else null with the `name` as written. */
  | { k: 'callout'; type: string | null; name: string; title: PrintInline[]; blocks: PrintBlock[] }
  | { k: 'table'; align: PrintAlign[]; head: PrintInline[][]; rows: PrintInline[][][] }
  /** `tree` has only text in its nodes, for the layout; `content` is what each node shows, by its path (`root`: the title). */
  | { k: 'map'; title: PrintInline[]; tree: MindmapTree; content: Record<string, PrintInline[]> }
  | { k: 'embed'; title: string | null; properties: ExportProperty[]; blocks: PrintBlock[] }
  | { k: 'query'; query: ExportQuery }
export type PrintDoc = {
  title: string
  /** An Image or PDF object's own file (D-3522): the image, or the file's name. */
  file: PrintInline | null
  blocks: PrintBlock[]
  missing: string[]
}

/** Stands for a comment until its line is known. */
const GONE: PrintInline = { k: 'text', text: '\u0000' }
const text = (s: string): PrintInline[] => s.split(/\r\n|\r|\n/).flatMap((l, i): PrintInline[] => [...(i ? [{ k: 'break' } as const] : []), ...(l ? [{ k: 'text' as const, text: l }] : [])])
const plain = (kids: PrintInline[]): string => kids.map((n) => ('kids' in n ? plain(n.kids) : 'text' in n ? n.text : '')).join('')
const dropGone = (kids: PrintInline[]): PrintInline[] => kids.filter((n) => n !== GONE).map((n) => ('kids' in n ? { ...n, kids: dropGone(n.kids) } : n))

function lines(kids: PrintInline[]): PrintInline[][] {
  const out: PrintInline[][] = [[]]
  for (const n of kids) {
    if (n.k === 'break') out.push([])
    else out[out.length - 1].push(n)
  }
  return out
}
/** Lines that held only a comment go. */
function settle(kids: PrintInline[]): PrintInline[] {
  const kept = lines(kids).filter((l) => !(plain(l).includes('\u0000') && plain(l).replaceAll('\u0000', '').trim() === '' && !l.some((n) => n.k === 'image')))
  return dropGone(kept.flatMap((l, i): PrintInline[] => (i ? [{ k: 'break' }, ...l] : l)))
}
/** A block ID at the end goes (dialect §5). */
function withoutId(kids: PrintInline[]): PrintInline[] {
  const last = kids[kids.length - 1]
  return last?.k === 'text' ? [...kids.slice(0, -1), { ...last, text: last.text.replace(/[ \t]\^[A-Za-z0-9-]+[ \t]*$/, '') }] : kids
}
/** Takes `n` characters from the start. */
function dropStart(kids: PrintInline[], n: number): PrintInline[] {
  const out: PrintInline[] = []
  for (const k of kids) {
    if (n <= 0) { out.push(k); continue }
    const size = plain([k]).length
    if (size > n) out.push('kids' in k ? { ...k, kids: dropStart(k.kids, n) } : 'text' in k ? { ...k, text: k.text.slice(n) } : k)
    n -= size
  }
  return out
}
const shows = (kids: PrintInline[]): boolean => kids.some((n) => n.k === 'image') || plain(kids).trim() !== '' || kids.some((n) => 'kids' in n && shows(n.kids))

function bodyBlocks(b: ExportBody, c: Collected, skipTitle: string | null): PrintBlock[] {
  const [from, to] = rangeOf(b)
  const src = b.text.slice(from, to)
  if (b.broken) return [{ k: 'code', text: src }]
  const take = takers(b)
  const body = tableTree(src)
  const defs = definitionsOf(body)

  /** `src`: the text the nodes' positions are in. `line`: the file's line of an offset, 0 when it isn't known. */
  type Ctx = { src: string; line: (i: number) => number }

  const refOf = (x: Ctx, n: Any, r: Ref, shown: PrintInline[] | null): PrintInline[] => {
    switch (r.is) {
      case 'asWritten': return []
      case 'raw': return shown ?? text(r.raw.replace(/\\\|/g, '|'))
      case 'text': return text(r.text)
      case 'embed': return text(take.embed(n.value ?? '', n.position ? x.line(at(n)[0]) : 0)?.title || r.title)
      case 'missingFile': return text(reportMissing(c, r.name))
      case 'file': {
        const name = baseName(nfc(r.path))
        if (r.shown && isImage(r.path)) return [{ k: 'image', path: r.path, name, text: r.raw ?? '', width: r.width }]
        return r.shown && isPdf(r.path) ? text(name) : shown?.length ? shown : text(r.raw?.replace(/\\\|/g, '|') || name)
      }
    }
  }
  const inline = (x: Ctx, node: Any): PrintInline[] => {
    const n = direct(defs, node)
    const mark = (k: PrintMark): PrintInline[] => [{ k, kids: inlines(x, n.children) }]
    switch (n.type as string) {
      case 'comment': return [GONE]
      case 'break': return [{ k: 'break' }]
      case 'strong': return mark('strong')
      case 'emphasis': return mark('em')
      case 'delete': return mark('del')
      case 'highlight': return mark('mark')
      case 'inlineCode': case 'inlineMath': case 'html': return [{ k: 'code', text: n.value ?? '' }]
      case 'footnoteReference': return text(`[${n.label ?? n.identifier}]`)
      case 'tag': return text(`#${n.value}`)
      case 'wikiLink': return refOf(x, n, wikiRef(b, n.value ?? '', !!n.embed), null)
      case 'image': {
        const { text: alt, width } = imageText(n.alt ?? '')
        const r = urlRef(b, n.url ?? '', true, alt, width)
        return r.is === 'asWritten' ? text(n.url ?? '') : refOf(x, n, r, null)
      }
      case 'imageReference': return text(n.alt || n.label || '')
      case 'link': {
        const kids = inlines(x, n.children)
        const url = n.url ?? ''
        const r = urlRef(b, url, false, plain(kids), null)
        if (r.is !== 'asWritten') return refOf(x, n, r, kids)
        const shown = shows(kids) ? kids : text(url)
        return /^(?:https?|mailto):/i.test(url) ? [{ k: 'link', url, kids: shown }] : shown
      }
      default: return n.children ? inlines(x, n.children) : text(n.value ?? '')
    }
  }
  const inlines = (x: Ctx, kids: Any[] | undefined): PrintInline[] => (kids ?? []).flatMap((k) => inline(x, k))
  const words = (x: Ctx, kids: Any[] | undefined) => withoutId(settle(inlines(x, kids)))
  const paragraph = (kids: PrintInline[]): PrintBlock[] => (shows(kids) ? [{ k: 'paragraph', kids }] : [])

  const callout = (x: Ctx, n: Any): PrintBlock | null => {
    const raw = x.src.slice(...at(n))
    const head = calloutHead(raw)
    const first = n.children?.[0]
    if (!head || first?.type !== 'paragraph') return null
    const label = calloutLabel(raw.split(/\r?\n/, 1)[0])
    const [top, ...rest] = lines(inlines(x, first.children))
    const line = settle(top)
    const start = plain(line)
    const cut = label ? start.length - start.slice(label.word.length).replace(/^: /, '').length : (/^\s*\[![^\]]*\][+-]?\s*/.exec(start)?.[0].length ?? 0)
    // A label is bold as written; the title is anyway.
    const title = dropStart(label && line[0]?.k === 'strong' ? [...line[0].kids, ...line.slice(1)] : line, cut)
    const type = CALLOUT_WORDS[head.type.toLowerCase()]?.toLowerCase() ?? null
    const after = withoutId(settle(rest.flatMap((l, i): PrintInline[] => (i ? [{ k: 'break' }, ...l] : l))))
    return { k: 'callout', type, name: nfc(head.type), title: shows(title) ? title : [], blocks: [...paragraph(after), ...blocks(x, (n.children ?? []).slice(1), false)] }
  }

  const mindmap = (raw: string): PrintBlock[] => {
    const tree = mindmapTree(raw, b.title)
    if (!tree) return []
    const x: Ctx = { src: calloutBody(raw), line: () => 0 }
    const shown: Record<string, PrintInline[]> = {}
    const walk = (li: Any, path: number[]) => {
      const kids = li.children ?? []
      const box = typeof (li as { checked?: boolean | null }).checked === 'boolean' ? text((li as { checked?: boolean }).checked ? '☑ ' : '☐ ') : []
      shown[path.join('.')] = [...box, ...(kids[0]?.type === 'paragraph' ? noImages(settle(inlines(x, kids[0].children))) : [])]
      let i = 0
      for (const l of kids) if (l.type === 'list') for (const k of l.children ?? []) walk(k, [...path, i++])
    }
    const list = (markdownTree(x.src).children as Any[]).find((n) => n.type === 'list')
    list?.children?.forEach((li, i) => walk(li, [i]))
    const head = calloutHead(raw)?.title ?? ''
    const title = head ? settle(inlines({ src: head, line: () => 0 }, (markdownTree(head).children[0] as Any | undefined)?.children)) : []
    shown.root = tree.root.kind === 'synthesized' ? (shows(title) ? title : text(tree.root.text)) : []
    const item = (it: MindItem): MindItem => ({ ...it, inline: mindText(shown[it.path.join('.')] ?? []), children: it.children.map(item) })
    const items = tree.items.map(item)
    const root = tree.root.kind === 'item' ? { kind: 'item' as const, item: items[0] } : tree.root.kind === 'synthesized' ? { kind: 'synthesized' as const, text: plain(shown.root) } : tree.root
    return items.length === 0 ? paragraph(title) : [{ k: 'map', title: tree.root.kind === 'synthesized' ? [] : title, tree: { ...tree, items, root }, content: shown }]
  }

  const table = (x: Ctx, n: Any): PrintBlock => {
    const raw = x.src.slice(...at(n)).split(/\r\n|\r|\n/).map((l, i) => (i ? l.replace(/^[ \t>]+/, '') : l)).join('\n')
    let [t, y] = [n, x]
    if (needsDisplayTable(raw)) {
      const shown = displayTable(raw)!
      const again = markdownTree(withDefinitions(shown, src, defs)).children[0] as Any | undefined
      if (again?.type === 'table') [t, y] = [again, { src: shown, line: () => 0 }]
    }
    const [head, ...rows] = (t.children ?? []).map((r) => (r.children ?? []).map((cell) => settle(inlines(y, cellLines((cell.children ?? []) as PhrasingContent[]) as Any[]))))
    return { k: 'table', align: ((t as { align?: PrintAlign[] }).align ?? []).map((a) => a ?? null), head: head ?? [], rows }
  }

  const embed = (e: ExportEmbed): PrintBlock[] => {
    if (e.show === 'card') return [{ k: 'embed', title: e.title, properties: e.properties, blocks: [] }]
    if (e.show === 'title' || !e.body) return paragraph(text(e.title))
    return [{ k: 'embed', title: e.show === 'full' ? e.title : null, properties: [], blocks: bodyBlocks(e.body, c, null) }]
  }

  const blocks = (x: Ctx, kids: Any[], top: boolean): PrintBlock[] =>
    kids.filter((k) => !hidden(x.src, k)).flatMap((n): PrintBlock[] => {
      if (isQuery(n)) {
        const query = take.query()
        return [query ? { k: 'query', query } : { k: 'code', text: n.value ?? '' }]
      }
      switch (n.type as string) {
        case 'paragraph': {
          const value = top ? blockEmbed(x.src, n) : null
          if (value !== null && wikiRef(b, value, true).is === 'embed') {
            const e = take.embed(value, x.line(at(n)[0]))
            return e ? embed(e) : paragraph(text(titleOf(b, nfc(embedParts(value).target))))
          }
          // A link to a PDF alone in its block shows it, as `![[…]]` does (standard-markdown §4).
          const sole = top ? (soleFile(n) as Any | null) : null
          if (sole?.type === 'link') {
            const r = urlRef(b, sole.url ?? '', false, '', null)
            if (r.is === 'file') return paragraph(text(baseName(nfc(r.path))))
          }
          return paragraph(words(x, n.children))
        }
        case 'heading': return [{ k: 'heading', depth: (n as { depth?: number }).depth ?? 1, kids: words(x, n.children) }]
        case 'thematicBreak': return [{ k: 'rule' }]
        case 'list': {
          const l = n as unknown as Extract<Nodes, { type: 'list' }>
          return [{ k: 'list', ordered: !!l.ordered, start: l.start ?? 1, items: l.children.map((li) => ({ checked: li.checked ?? null, blocks: blocks(x, li.children as Any[], false) })) }]
        }
        case 'blockquote': {
          const raw = x.src.slice(...at(n))
          if (top && isMindmapBlock(raw)) return mindmap(raw)
          return [callout(x, n) ?? { k: 'quote', blocks: blocks(x, n.children ?? [], false) }]
        }
        case 'table': return [table(x, n)]
        case 'definition': return isLocalDefinition(b, n) ? [] : paragraph(text(x.src.slice(...at(n))))
        case 'footnoteDefinition': {
          const [first, ...rest] = blocks(x, n.children ?? [], false)
          const mark = text(`[${n.label ?? n.identifier}] `)
          return first?.k === 'paragraph' ? [{ ...first, kids: [...mark, ...first.kids] }, ...rest] : [...paragraph(mark), ...(first ? [first] : []), ...rest]
        }
        case 'code': case 'math': case 'html': return [{ k: 'code', text: n.value ?? '' }]
        default: return paragraph(n.children ? settle(inlines(x, n.children)) : text(n.value ?? ''))
      }
    })

  let kids = body.children as Any[]
  if (skipTitle !== null) {
    const first = kids.find((k) => !hidden(src, k))
    if (first && isTitle(first, skipTitle)) kids = kids.filter((k) => k !== first)
  }
  return blocks({ src, line: (i) => lineAt(b.text, from + i) }, kids, true)
}

/** A node of a map shows an image's text or name. */
const noImages = (kids: PrintInline[]): PrintInline[] =>
  kids.map((n) => (n.k === 'image' ? { k: 'text', text: n.text || n.name } : 'kids' in n ? { ...n, kids: noImages(n.kids) } : n))
const mindText = (kids: PrintInline[]): MindInline[] =>
  kids.flatMap((n): MindInline[] => (n.k === 'break' ? [{ k: 'break' }] : 'kids' in n ? mindText(n.kids) : [{ k: 'text', text: n.text, marks: [] }]))

/** The note as the PDF's page draws it. */
export function exportBlocks(doc: ExportDoc): PrintDoc {
  const c = collected()
  const f = doc.broken ? null : doc.file
  const name = f ? nfc(baseName(f.name)) : ''
  const file: PrintInline | null = !f ? null
    : f.target.kind !== 'file' ? { k: 'text', text: reportMissing(c, name) }
    : isImage(f.target.path) ? { k: 'image', path: f.target.path, name, text: '', width: null }
    : { k: 'text', text: name }
  const blocks = bodyBlocks(doc, c, doc.title)
  return { title: doc.title, file, blocks, missing: c.missing }
}
