// mdast block ⇄ TipTap/ProseMirror JSON, one top-level block at a time (ported from spike S2, D-83).
// Anything without a lossless editor representation becomes rawInline / rawBlock holding the exact source text, so
// it is shown and moved but never re-rendered. Callouts (`> [!type]± Title`) are their own node (FR-EDT-02 AC-19).

import type { JSONContent } from '@tiptap/core'
import type {
  BlockContent, Blockquote, Code, Heading, Link, List, ListItem, Nodes, Paragraph, PhrasingContent,
  RootContent, Table, TableCell, TableRow,
} from 'mdast'
import { calloutBody, calloutHead, calloutLabel, cellBlocks, isMindmapBlock, LABEL_WORDS, markdownTree, renderBlock, type CellBlock } from '@tegg/doc'
import { noteHref } from './links'

type Mark = { type: string; attrs?: Record<string, unknown> }

// ---------------------------------------------------------------- mdast → PM

// D-791: `[!type|metadata]`; the metadata is kept as the `calloutMeta` attribute and written back as it was.
const CALLOUT_HEAD = /^\[!([^\]|\s]+)(?:\|([^\]]*))?\]([+-]?)[ \t]*/

export function blockToPM(node: RootContent, source: string): JSONContent {
  const raw = (n: Nodes): JSONContent => ({ type: 'rawBlock', attrs: { source: slice(n, source) } })
  switch (node.type) {
    case 'paragraph':
      return { type: 'paragraph', content: inlines((node as Paragraph).children, [], source) }
    case 'heading':
      return { type: 'heading', attrs: { level: (node as Heading).depth }, content: inlines((node as Heading).children, [], source) }
    case 'blockquote': {
      const callout = calloutToPM(node as Blockquote, source)
      if (callout) return callout
      // An empty quote (`>`) holds one empty line to type in.
      const inside = (node as Blockquote).children
      return { type: 'blockquote', content: inside.length ? blocks(inside, source) : [{ type: 'paragraph' }] }
    }
    case 'list': {
      const list = node as List
      return {
        type: list.ordered ? 'orderedList' : 'bulletList',
        attrs: { spread: !!list.spread, ...(list.ordered ? { start: list.start ?? 1 } : {}) },
        content: list.children.map((item: ListItem) => {
          // GFM needs text after `[ ]`, so an empty checklist item (`- [ ]`) parses as a bullet with the text `[ ]`.
          // It is shown, and read back after a save, as the empty checklist item it is, with what is under it (bug_3c,
          // FR-EDT-08, FR-EDT-02 AC-17).
          const only = item.checked == null && item.children[0]?.type === 'paragraph' ? item.children[0].children : null
          // The source decides: `\[ ]` is text. Other editors leave a space after an empty box.
          const box = only && only.length === 1 && only[0].type === 'text' ? /^\[( |x|X)\][ \t]*$/.exec(slice(item.children[0], source)) : null
          if (box) return { type: 'listItem', attrs: { checked: box[1] !== ' ', spread: !!item.spread }, content: [{ type: 'paragraph' }, ...blocks(item.children.slice(1), source)] }
          return {
            type: 'listItem',
            attrs: { checked: item.checked ?? null, spread: !!item.spread },
            // An item without text of its own (`- - a`, `- > a`) starts with an empty paragraph, as the editor shows one whose text
            // was cleared (bug_v0190).
            content: [...(item.children[0]?.type !== 'paragraph' ? [{ type: 'paragraph' }] : []), ...blocks(item.children, source)],
          }
        }),
      }
    }
    case 'code': {
      const code = node as Code
      return {
        type: 'codeBlock',
        attrs: { language: code.lang ?? null, meta: code.meta ?? null },
        content: code.value ? [{ type: 'text', text: code.value.replace(/\r\n?/g, '\n') }] : undefined,
      }
    }
    case 'thematicBreak':
      return { type: 'horizontalRule' }
    case 'table': {
      const table = node as Table
      return {
        type: 'table',
        attrs: { align: table.align ?? null },
        content: table.children.map((row: TableRow, r) => ({
          type: 'tableRow',
          content: row.children.map((cell: TableCell) => ({
            type: r === 0 ? 'tableHeader' : 'tableCell',
            content: cellToPM(cell.children, source),
          })),
        })),
      }
    }
    default:
      return raw(node)
  }
}

/** A cell's blocks: text, headings and lists from its tags (D-3608); an empty cell is one empty paragraph. */
function cellToPM(children: PhrasingContent[], source: string): JSONContent[] {
  const block = (b: CellBlock): JSONContent => {
    if (b.type !== 'list') return { type: b.type, ...(b.type === 'heading' ? { attrs: { level: b.depth } } : {}), content: inlines(b.children, [], source) }
    return {
      type: b.ordered ? 'orderedList' : 'bulletList',
      attrs: { spread: false, ...(b.ordered ? { start: b.start ?? 1 } : {}) },
      content: b.children.map((item) => {
        const kids = (item.children as CellBlock[]).map(block)
        return { type: 'listItem', attrs: { checked: null, spread: false }, content: kids[0]?.type === 'paragraph' ? kids : [{ type: 'paragraph' }, ...kids] }
      }),
    }
  }
  const out = cellBlocks(children).map(block)
  return out.length ? out : [{ type: 'paragraph', content: [] }]
}

const cellTag = (source: string): JSONContent => ({ type: 'rawInline', attrs: { source } })
/** A cell's blocks as the inline content that is written, on one line: headings and lists as bare tags, a line break as
 *  `<br>` (D-3607, D-3608, FR-EDT-02 AC-42). */
export function cellInline(content: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = []
  const line = (kids: JSONContent[]) => {
    for (const n of kids) {
      const prev = out[out.length - 1]
      // A tag starts only after a space.
      if (n.type === 'tag' && prev?.type === 'rawInline' && /^<.*>$/.test(String(prev.attrs?.source))) out.push({ type: 'text', text: ' ' })
      out.push(n.type === 'hardBreak' ? { ...cellTag(String(n.attrs?.html ?? '<br>')), ...(n.marks ? { marks: n.marks } : {}) } : n)
    }
  }
  const walk = (blocks: JSONContent[], inside: boolean) => {
    let text = false // the block before was text
    blocks.forEach((b, i) => {
      if (b.type === 'paragraph') {
        const kids = cellEdges(b.content ?? [], inside || i > 0, inside || i < blocks.length - 1)
        if (!kids.length) return
        if (text) out.push(cellTag('<br>'))
        line(kids)
        text = true
        return
      }
      text = false
      const name = b.type === 'heading' ? `h${b.attrs?.level ?? 1}` : b.type === 'orderedList' ? 'ol' : 'ul'
      const start = Number(b.attrs?.start ?? 1)
      out.push(cellTag(name === 'ol' && start !== 1 ? `<ol start="${start}">` : `<${name}>`))
      if (b.type === 'heading') line(cellEdges(b.content ?? [], true, true))
      else for (const item of b.content ?? []) {
        out.push(cellTag('<li>'))
        walk(item.content ?? [], true)
        out.push(cellTag('</li>'))
      }
      out.push(cellTag(`</${name}>`))
    })
  }
  walk(content, false)
  return out
}

/** Inline content without the spaces at its edges and, on a side that meets a tag, without line breaks there.
 *  Spaces of inline code are content: they stay. */
function cellEdges(content: JSONContent[], left: boolean, right: boolean): JSONContent[] {
  const kids = [...content]
  const plain = (n: JSONContent | undefined) => n?.type === 'text' && !n.marks?.some((m) => m.type === 'code')
  const goes = (n: JSONContent | undefined, side: boolean) => !!n && ((plain(n) && /^[ \t\r\n]*$/.test(n.text!)) || (side && n.type === 'hardBreak'))
  while (goes(kids[0], left)) kids.shift()
  while (goes(kids[kids.length - 1], right)) kids.pop()
  const z = kids.length - 1
  if (plain(kids[0])) kids[0] = { ...kids[0], text: kids[0].text!.replace(/^[ \t\n]+/, '') }
  if (plain(kids[z])) kids[z] = { ...kids[z], text: kids[z].text!.replace(/[ \t\n]+$/, '') }
  return kids
}

/** D-765 (mm-mindmap §3.1): a mindmap's body is read on its own, so an empty first item or a list starting at 2
 *  right after the title is still its list; an empty mindmap gets one empty item to hold the caret. */
function mindmapToPM(raw: string): JSONContent | null {
  if (!isMindmapBlock(raw)) return null
  const label = raw.split(/\r?\n/, 1)[0]
  const h = calloutHead(raw) ?? { form: 'label', type: 'mindmap', fold: '', title: '', meta: /: (right|spider)\*\*/.exec(label)?.[1] ?? null }
  const titleTree = markdownTree(h.title)
  const first = titleTree.children[0]
  const title = first && first.type === 'paragraph' ? inlines(first.children, [], h.title) : []
  const body = calloutBody(raw)
  const kids = markdownTree(body).children
  const list: JSONContent[] = kids.length ? blocks(kids, body) : [{ type: 'bulletList', attrs: { spread: false }, content: [{ type: 'listItem', attrs: { checked: null, spread: false }, content: [{ type: 'paragraph' }] }] }]
  // An item without text (`> -` with children) holds an empty paragraph, so it stays an item when written back.
  const fill = (j: JSONContent) => {
    if (j.type === 'listItem' && j.content?.[0]?.type !== 'paragraph') j.content = [{ type: 'paragraph' }, ...(j.content ?? [])]
    j.content?.forEach(fill)
  }
  list.forEach(fill)
  return { type: 'callout', attrs: { calloutType: h.type, form: h.form, calloutMeta: h.meta, fold: h.fold, joined: false }, content: [{ type: 'calloutTitle', content: title }, ...list] }
}

/** A blockquote whose first paragraph starts with `[!type]`: title = the rest of its first line. */
function calloutToPM(q: Blockquote, source: string): JSONContent | null {
  const mm = mindmapToPM(slice(q, source))
  if (mm) return mm
  const first = q.children[0]
  if (!first || first.type !== 'paragraph') return null
  const label = calloutLabel(slice(q, source).split(/\r?\n/, 1)[0])
  if (label) return labelToPM(q, first, label.word, source)
  const lead = first.children[0]
  if (!lead || lead.type !== 'text') return null
  const m = CALLOUT_HEAD.exec(lead.value)
  if (!m) return null
  // Split the first paragraph at its first line break: the title line, then (joined) body text.
  const rest: PhrasingContent[] = [{ ...lead, value: lead.value.slice(m[0].length) } as PhrasingContent, ...first.children.slice(1)]
  const title: PhrasingContent[] = []
  const body: PhrasingContent[] = []
  let inBody = false
  for (const c of rest) {
    if (inBody) { body.push(c); continue }
    if (c.type === 'text' && c.value.includes('\n')) {
      const i = c.value.indexOf('\n')
      if (i > 0) title.push({ ...c, value: c.value.slice(0, i) } as PhrasingContent)
      const after = c.value.slice(i + 1)
      if (after) body.push({ ...c, value: after } as PhrasingContent)
      inBody = true
    } else if (c.type === 'break') {
      return null // a hard break in the title line has no editor form
    } else title.push(c)
  }
  const content: JSONContent[] = [{ type: 'calloutTitle', content: inlines(title, [], source) }]
  if (inBody) content.push({ type: 'paragraph', content: inlines(body, [], source) })
  content.push(...blocks(q.children.slice(1), source))
  return { type: 'callout', attrs: { calloutType: m[1], calloutMeta: m[2] ?? null, fold: m[3], joined: inBody }, content }
}

/** Standard-markdown §6: `> **Note: Title**`. The title is the label's text after the word; text that goes on in the same
 *  paragraph is the body's first (`joined`), as after a `[!type]` line. */
function labelToPM(q: Blockquote, first: Paragraph, word: string, source: string): JSONContent | null {
  const [strong, ...after] = first.children
  if (strong.type !== 'strong') return null
  const lead = strong.children[0]
  if (!lead || lead.type !== 'text') return null
  const title = [{ ...lead, value: lead.value.slice(word.length).replace(/^: /, '') }, ...strong.children.slice(1)] as PhrasingContent[]
  const [brk, ...more] = after
  let body = more
  if (brk?.type === 'text' && /^\r?\n/.test(brk.value)) body = [{ ...brk, value: brk.value.replace(/^\r?\n/, '') }, ...more]
  else if (brk && brk.type !== 'break') return null
  const content: JSONContent[] = [{ type: 'calloutTitle', content: inlines(title, [], source) }]
  if (brk) content.push({ type: 'paragraph', content: inlines(body, [], source) })
  content.push(...blocks(q.children.slice(1), source))
  return { type: 'callout', attrs: { calloutType: word.toLowerCase(), form: 'label', calloutMeta: null, fold: '', joined: !!brk }, content }
}

/** The word of a callout type that has a label; null for `mindmap` and the types that have none. */
export const labelWord = (type: unknown): string | null => LABEL_WORDS.find((w) => w.toLowerCase() === String(type).toLowerCase()) ?? null

/** The label line of a callout node in label form. */
export function labelLine(json: JSONContent): PhrasingContent[] {
  if (String(json.attrs?.calloutType).toLowerCase() === 'mindmap') {
    const meta = json.attrs?.calloutMeta
    return [{ type: 'strong', children: [{ type: 'text', value: `Mindmap${meta ? `: ${String(meta)}` : ''}` }] }]
  }
  const title = trimEdges(phrasing(json.content?.[0]?.content ?? []))
  const word = labelWord(json.attrs?.calloutType) ?? 'Note'
  return [{ type: 'strong', children: [{ type: 'text', value: title.length ? `${word}: ` : word }, ...title] }]
}

function blocks(children: RootContent[], source: string): JSONContent[] {
  return children.map((c) => blockToPM(c, source))
}

function inlines(children: PhrasingContent[], marks: Mark[], source: string): JSONContent[] {
  const out: JSONContent[] = []
  for (const c of children) {
    switch (c.type) {
      case 'text':
        if (c.value) out.push(text(c.value.replace(/\r\n?/g, '\n'), marks))
        break
      case 'emphasis': out.push(...inlines(c.children, [...marks, { type: 'italic' }], source)); break
      case 'strong': out.push(...inlines(c.children, [...marks, { type: 'bold' }], source)); break
      case 'delete': out.push(...inlines(c.children, [...marks, { type: 'strike' }], source)); break
      case 'link': {
        const value = chipValue(c)
        if (value !== null && !marks.some((m) => m.type === 'link')) { out.push({ type: 'wikiLink', attrs: { value, embed: false, href: c.url }, ...(marks.length ? { marks } : {}) }); break }
        out.push(...inlines(c.children, [...marks, { type: 'link', attrs: { href: c.url, title: c.title ?? null } }], source))
        break
      }
      case 'inlineCode': if (c.value) out.push(text(c.value, [...marks, { type: 'code' }])); break
      case 'break': out.push({ type: 'hardBreak', ...(((c as { html?: string }).html ?? '<br>') !== '<br>' ? { attrs: { html: (c as { html?: string }).html } } : {}), ...(marks.length ? { marks } : {}) }); break
      default: {
        const t = (c as { type: string }).type
        const any = c as unknown as { value: string; embed: boolean; children: PhrasingContent[] }
        if (t === 'highlight') out.push(...inlines(any.children, [...marks, { type: 'highlight' }], source))
        else if (t === 'wikiLink') out.push({ type: 'wikiLink', attrs: { value: any.value, embed: any.embed }, ...(marks.length ? { marks } : {}) })
        else if (t === 'tag') out.push({ type: 'tag', attrs: { value: any.value }, ...(marks.length ? { marks } : {}) })
        // inlineMath, comment, html, footnoteReference, image, references, …
        else out.push({ type: 'rawInline', attrs: { source: slice(c, source) }, ...(marks.length ? { marks } : {}) })
      }
    }
  }
  return out
}

/** A standard link to a note, a day or a PDF of the vault with plain text is the same chip as `[[…]]`: its `value`. Null
 *  when the link can't be one: text with formatting, a title, or a `#` or `|` in its path. */
function chipValue(c: Link): string | null {
  const only = c.children.length === 1 && c.children[0].type === 'text' ? c.children[0].value : ''
  if (c.title || !only.trim() || /[\r\n]/.test(only) || !/^\.\.?\//.test(c.url)) return null
  const note = noteHref(c.url)
  if (!note || /[#|]/.test(note.target) || note.fragment?.includes('|')) return null
  return `${note.target}${note.fragment ? `#${note.fragment}` : ''}|${only}`
}

const text = (value: string, marks: Mark[]): JSONContent => ({ type: 'text', text: value, ...(marks.length ? { marks } : {}) })

function slice(n: Nodes, source: string): string {
  return source.slice(n.position!.start.offset!, n.position!.end.offset!)
}

// ---------------------------------------------------------------- PM → mdast

/** A quote that starts with a line in bold like `Note: a` is still a quote: the bold is written `__…__`, as `**…**` would
 *  make it a callout (standard-markdown §2). */
function noLabel(kids: RootContent[]): RootContent[] {
  const [bold, next] = kids[0]?.type === 'paragraph' ? kids[0].children : []
  if (bold?.type !== 'strong' || !(next === undefined || next.type === 'break' || (next.type === 'text' && /^[ \t]*\n/.test(next.value)))) return kids
  const start = bold.children[0]?.type === 'text' ? bold.children[0].value : ''
  if (LABEL_WORDS.some((w) => start === w || start.startsWith(`${w}: `))) (bold as { type: string }).type = 'strongUnderscore'
  return kids
}

export function pmToBlock(json: JSONContent): RootContent {
  const content = json.content ?? []
  const attrs = json.attrs ?? {}
  switch (json.type) {
    case 'paragraph':
      return { type: 'paragraph', children: trimEdges(phrasing(content, !!attrs.cell)) } // `cell`: a table row's cell on its own
    case 'heading':
      return { type: 'heading', depth: attrs.level as Heading['depth'], children: trimEdges(phrasing(content)) }
    case 'blockquote':
      return { type: 'blockquote', children: noLabel(content.map(pmToBlock)) as BlockContent[] }
    case 'callout': {
      const [title, ...body] = content
      if (attrs.form === 'label') {
        const line = labelLine(json)
        if (String(attrs.calloutType).toLowerCase() === 'mindmap') {
          // Not a quote: the label and its list, one block of the file (standard-markdown §2).
          const list = body.length ? body : [{ type: 'bulletList', attrs: { spread: false }, content: [{ type: 'listItem', attrs: { checked: null, spread: false }, content: [{ type: 'paragraph' }] }] }]
          return { type: 'root', children: [{ type: 'paragraph', children: line }, ...list.map(pmToBlock)] } as unknown as RootContent
        }
        const kids = attrs.joined && body[0]?.type === 'paragraph' ? trimEdges(phrasing(body[0].content ?? [])) : []
        const rest = attrs.joined && body[0]?.type === 'paragraph' ? body.slice(1) : body
        return { type: 'blockquote', children: [{ type: 'paragraph', children: kids.length ? [...line, { type: 'break' }, ...kids] : line }, ...(rest.map(pmToBlock) as BlockContent[])] }
      }
      const meta = attrs.calloutMeta === null || attrs.calloutMeta === undefined ? '' : `|${attrs.calloutMeta}`
      // Written as it is at any depth: escaped (`\[!note]`) it is a plain quote in Obsidian.
      const head: PhrasingContent = { type: 'html', value: `[!${attrs.calloutType ?? 'note'}${meta}]${attrs.fold ?? ''}` }
      const titleKids = trimEdges(phrasing(title?.content ?? []))
      const first: PhrasingContent[] = [head]
      if (titleKids.length) first.push({ type: 'text', value: ' ' } as PhrasingContent, ...titleKids)
      let rest = body
      // D-765: a mindmap whose only item is empty is written as its title line alone (W1).
      const isEmptyItem = (l: JSONContent | undefined) => !!l && /List$/.test(l.type ?? '') && l.content?.length === 1
        && l.content[0].content?.length === 1 && l.content[0].content[0].type === 'paragraph' && !l.content[0].content[0].content?.length
      if (String(attrs.calloutType ?? '').toLowerCase() === 'mindmap' && body.length === 1 && isEmptyItem(body[0])) rest = []
      if (attrs.joined && body[0]?.type === 'paragraph') {
        const kids = trimEdges(phrasing(body[0].content ?? []))
        if (kids.length) first.push({ type: 'text', value: '\n' } as PhrasingContent, ...kids)
        rest = body.slice(1)
      }
      return { type: 'blockquote', children: [{ type: 'paragraph', children: first }, ...(rest.map(pmToBlock) as BlockContent[])] }
    }
    case 'bulletList':
    case 'orderedList':
      return {
        type: 'list',
        ordered: json.type === 'orderedList',
        ...(json.type === 'orderedList' ? { start: (attrs.start as number) ?? 1 } : {}),
        spread: !!attrs.spread,
        children: content.map((item) => {
          const checked = (item.attrs?.checked as boolean | null) ?? null
          const kids = item.content ?? []
          // An empty checklist item: GFM writes no box without text, so the box is written verbatim (`- [ ]`); it reads
          // back as the same empty item (blockToPM above; bug_3c, FR-EDT-08).
          if (checked !== null && kids[0]?.type === 'paragraph' && !trimEdges(phrasing(kids[0].content ?? [])).length) {
            return { type: 'listItem', checked: null, spread: !!item.attrs?.spread, children: [{ type: 'paragraph', children: [{ type: 'html', value: checked ? '[x]' : '[ ]' }] }, ...(kids.slice(1).map(pmToBlock) as BlockContent[])] }
          }
          return { type: 'listItem', checked, spread: !!item.attrs?.spread, children: kids.map(pmToBlock) as BlockContent[] }
        }),
      }
    case 'codeBlock':
      return {
        type: 'code',
        lang: (attrs.language as string | null) ?? null,
        meta: (attrs.meta as string | null) ?? null,
        value: content.map((t) => t.text ?? '').join(''),
      }
    case 'horizontalRule':
      return { type: 'thematicBreak' }
    case 'table':
      return {
        type: 'table',
        align: (attrs.align as Table['align']) ?? null,
        children: content.map((row) => ({
          type: 'tableRow',
          children: (row.content ?? []).map((cell) => ({
            type: 'tableCell',
            children: trimEdges(phrasing(cellInline(cell.content ?? []), true)),
          })),
        })),
      }
    case 'rawBlock':
      return { type: 'html', value: String(attrs.source) } // html is written verbatim by to-markdown
    default:
      throw new Error(`No Markdown mapping for node type ${json.type}`)
  }
}

/**
 * Inline content → mdast phrasing, grouping marks into nested nodes. Marks already open are kept
 * outermost, so `*a **b** c*` stays one emphasis with a strong inside (not `*a* ***b*** *c*`).
 */
const TAG_LIKE = /(^|[\s(])#(?=[\p{L}\p{M}\p{N}_\-/]*[\p{L}\p{M}_\-/])/u
/** Splits before each `#` that would start a tag; the `#` itself is dropped and written as `\#`. */
const TAG_SPLIT = /(?<=^|[\s(])#(?=[\p{L}\p{M}\p{N}_\-/]*[\p{L}\p{M}_\-/])/u

const ATTN = new Set(['bold', 'italic', 'strike', 'highlight'])
const sameMark = (a: Mark, b: Mark) => a.type === b.type && JSON.stringify(a.attrs ?? {}) === JSON.stringify(b.attrs ?? {})
/** The first of the open marks that `marks` goes on with: the others are closed, so Markdown opens them anew. */
function goesOn(open: Mark[], marks: Mark[]): Mark[] {
  let k = 0
  while (k < open.length && marks.some((m) => sameMark(m, open[k]))) k++
  return open.slice(0, k)
}

/**
 * Inline content with its marks where Markdown can hold them. A save compares this form, so it never depends on them.
 * - Emphasis can't start or end with whitespace (it would need `&#x20;`): edge spaces of a bold, italic, strike or
 *   highlight run are written outside it. A space between its text and a tag in it is no edge.
 * - A tag can't follow `**`, `*` or `~~` directly (dialect §5: only a line start, whitespace or `(`), so a tag that
 *   would start such a run is written before it, with the signs that touch it (D-3610).
 */
export function writtenMarks(nodes: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = []
  let open: Mark[] = []
  let dropped: Mark[] = [] // what the tag just before was written without
  const put = (n: JSONContent, without: (m: Mark) => boolean) => {
    const { marks: had, ...rest } = n
    const marks = ((had ?? []) as Mark[]).filter((m) => !without(m))
    out.push({ ...rest, ...(marks.length ? { marks } : {}) })
    const wraps = marks.filter((m) => m.type !== 'code')
    open = goesOn(open, wraps)
    open = [...open, ...wraps.filter((m) => !open.some((o) => sameMark(o, m)))]
  }
  const among = (list: Mark[]) => (m: Mark) => list.some((d) => sameMark(d, m))
  nodes.forEach((node, i) => {
    let n = node
    const marks = (n.marks ?? []) as Mark[]
    const has = (type: string) => marks.some((m) => m.type === type)
    if (n.type === 'tag') {
      const on = goesOn(open, marks)
      const fresh = marks.filter((m) => m.type !== 'code' && !among(on)(m))
      // The text of a highlight is read on its own, so a tag can start it.
      dropped = fresh.slice(fresh.map((m) => m.type).lastIndexOf('highlight') + 1).filter((m) => ATTN.has(m.type))
      put(n, among(dropped))
      return
    }
    if (dropped.length && n.type !== 'hardBreak') {
      if (n.type !== 'text' || has('code') || has('link')) { put(n, among(dropped)); return }
      const signs = /^[^\p{L}\p{M}\p{N}\s]+/u.exec(n.text ?? '')?.[0] ?? ''
      if (signs) put({ ...n, text: signs }, among(dropped))
      n = { ...n, text: (n.text ?? '').slice(signs.length) }
      if (!n.text) return
    }
    dropped = []
    if (n.type !== 'text' || !marks.some((m) => ATTN.has(m.type)) || has('code')) { put(n, () => false); return }
    const t = n.text ?? ''
    const lead = /^[ \t]+/.exec(t)?.[0] ?? ''
    const trail = t.length > lead.length ? (/[ \t]+$/.exec(t)?.[0] ?? '') : ''
    const mid = t.slice(lead.length, t.length - trail.length)
    const after = nodes[i + 1]
    // A space alone between a tag and text that goes on with its marks is no edge either.
    const next = after?.type === 'tag' || (!mid && after?.type !== 'hardBreak' && !/^[ \t]/.test(after?.text ?? '')) ? ((after?.marks ?? []) as Mark[]) : []
    const edge = (text: string, keep: Mark[]) => put({ ...n, text }, (m) => ATTN.has(m.type) && !among(keep)(m))
    if (lead) {
      const keep = out[out.length - 1]?.type === 'tag' ? goesOn(open, marks) : []
      edge(lead, mid ? keep : goesOn(keep, next))
    }
    if (mid) put({ ...n, text: mid }, () => false)
    if (trail) edge(trail, goesOn(open, next))
  })
  return out
}

/** A link that is its own text, as the parser reads a bare web address (`www.a.cz` too) or e-mail address. */
function isOwnUrl(text: string | undefined, link: Mark): boolean {
  const href = String(link.attrs?.href ?? '').normalize('NFC')
  const t = (text ?? '').normalize('NFC')
  return !link.attrs?.title && (href === `mailto:${t}` || (/^https?:\/\//i.test(t) && href === t) || (/^www\./i.test(t) && href === `http://${t}`))
}

/**
 * Addresses in text always read back as links, also when they are escaped (`eva\@example.com`), so a link that is its
 * own text and the same text without a link are the same content (bug_3d_fr_edt_08_email_in_body_saves, D-3610): here it
 * is text, in one run with the text around it. `linked` says which links that holds for.
 */
export function plainAddresses(content: JSONContent[], linked: (text: string) => boolean = () => true): JSONContent[] {
  const out: JSONContent[] = []
  for (const n of content) {
    const { marks: had, ...rest } = n
    const marks = n.type === 'text' && !had?.some((m) => m.type === 'code') ? had?.filter((m) => !(m.type === 'link' && isOwnUrl(n.text, m) && linked(n.text!))) : had
    const prev = out[out.length - 1]
    if (n.type === 'text' && prev?.type === 'text' && JSON.stringify(prev.marks ?? []) === JSON.stringify(marks ?? [])) prev.text += n.text!
    else out.push({ ...rest, ...(marks?.length ? { marks } : {}) })
  }
  return out
}

/** The length of the address a text starts with, as the parser reads it after the sign `before` (GFM autolink literal),
 *  0 for none; and whether what follows it reads back as it stands. */
function urlAt(text: string, before = ''): { length: number; asIs: boolean } {
  const lead = before ? `x${before}` : ''
  const para = markdownTree(lead + text).children[0]
  const kids = para?.type === 'paragraph' ? [...para.children] : []
  const head = lead ? kids.shift() : undefined
  const [first, next, ...more] = kids
  const label = first?.type === 'link' && first.children[0]?.type === 'text' ? first.children[0].value : ''
  // By its text, not its position: some links (`https://_a.cz`) have none.
  if (!label || !text.startsWith(label) || (lead && !(head?.type === 'text' && head.value === lead))) return { length: 0, asIs: false }
  return { length: label.length, asIs: label.length === text.length || (next?.type === 'text' && !more.length && next.value === text.slice(label.length)) }
}

/** Whether a node has no marks but these. */
const within = (n: JSONContent, marks: Mark[]) => ((n.marks ?? []) as Mark[]).every((m) => marks.some((x) => sameMark(x, m)))

/** What may stand right after a bare address without being read as part of it. Not a line break: it is written `\\`. */
const endsUrl = (next: JSONContent | undefined, last: boolean, marks: Mark[]): boolean =>
  !next || (next.type === 'rawInline' && /^</.test(String(next.attrs?.source)))
  || (next.type === 'text' && (/^\s/.test(next.text ?? '')
    // Signs in bold of their own (`**.**`) can't touch a letter.
    || (within(next, marks) && (/^[.,;:!?)'"]*\s/.test(next.text ?? '') || (last && /^[.,;:!?)'"]*$/.test(next.text ?? ''))))))

/**
 * Web and e-mail addresses in text are written as they were typed: an escape in one doesn't stop it from being a link, it only
 * changes its address (FR-EDT-08, D-3610). One with text right after it that would be read as part of it is written
 * `<https://…>`. What neither form can hold (`www.…`, a `|` in a table cell) is left to the writer's escapes, which read
 * back as the same link too.
 */
function writtenUrls(nodes: JSONContent[], cell: boolean): JSONContent[] {
  const raw = (source: string, marks: Mark[]): JSONContent => ({ type: 'rawInline', attrs: { source }, ...(marks.length ? { marks } : {}) })
  return nodes.flatMap((n, k) => {
    const marks = (n.marks ?? []) as Mark[]
    const text = n.text ?? ''
    if (n.type !== 'text' || marks.some((m) => m.type === 'code')) return [n]
    const link = marks.find((m) => m.type === 'link')
    if (link) {
      // Its text is its address, but bare it wouldn't be a link (`http://[::1]/`).
      const own = isOwnUrl(text, link) && /^https?:\/\/[^\s<>]+$/i.test(text) && !(cell && text.includes('|'))
      return [own ? raw(`<${text}>`, marks.filter((m) => m !== link)) : n]
    }
    const out: JSONContent[] = []
    let at = 0
    for (const m of text.matchAll(/https?:\/\/|www\.|[\w.+-]+@/gi)) {
      if (m.index < at) continue
      const before = m.index > 0 ? text[m.index - 1] : nodes[k - 1]?.type === 'text' ? nodes[k - 1].text!.slice(-1) : ''
      const http = m[0].endsWith('/')
      if (http ? /[a-z]/i.test(before) : m[0].endsWith('@') ? /[\w.+/-]/.test(before) : /[\p{L}\p{M}\p{N}\\]/u.test(before)) continue
      const run = /^\S+/.exec(text.slice(m.index))![0]
      const { length, asIs } = urlAt(run, !http && !/^[\s(*_~[\]]?$/.test(before) ? before : '')
      const url = run.slice(0, length)
      if (!length || (cell && url.includes('|')) || (url.includes('==') && marks.some((x) => x.type === 'highlight'))) continue
      const rest = run.slice(length)
      const prev = nodes[k - 1]
      const ends = (m.index + run.length < text.length || endsUrl(nodes[k + 1], k + 2 >= nodes.length, marks))
        // `==` right after a `=` would end the highlight early; bold that ends in a sign can't touch a letter.
        && !(url.endsWith('=') && marks.some((x) => x.type === 'highlight'))
        && !(m.index === 0 && prev?.type === 'text' && !within(prev, marks) && /[^\p{L}\p{M}\p{N}\s]$/u.test(prev.text ?? ''))
      // The rest (`.`, `)`, `_`) may get escapes, which could become part of the address: then it is written as it is.
      const bareRest = ends && rest !== '' && asIs && !marks.length
      const apart = ends && (!rest || bareRest
        || urlAt(renderBlock({ type: 'paragraph', children: [{ type: 'verbatim', value: url } as unknown as PhrasingContent, { type: 'text', value: rest }] })).length === length)
      if (!apart && (!http || /[<>]/.test(url))) continue
      if (m.index > at) out.push({ ...n, text: text.slice(at, m.index) })
      out.push(raw(bareRest ? run : apart ? url : `<${url}>`, marks))
      at = m.index + (bareRest ? run.length : length)
    }
    if (at < text.length) out.push({ ...n, text: text.slice(at) })
    return out
  })
}

function phrasing(input: JSONContent[], cell = false): PhrasingContent[] {
  const nodes = writtenUrls(writtenMarks(plainAddresses(input, (t) => urlAt(t).length === t.length)), cell)
  const root: PhrasingContent[] = []
  const stack: { mark: Mark; children: PhrasingContent[] }[] = []
  const top = () => (stack.length ? stack[stack.length - 1].children : root)

  for (let idx = 0; idx < nodes.length; idx++) {
    const raw = nodes[idx]
    const link = raw.type === 'text' && raw.marks?.find((m) => m.type === 'link')
    // A `mailto:` link whose text is its URL (`<mailto:…>` in the source) has no bare form (GFM reads `mailto:a@b`
    // as text and an address link), so it is written as the autolink it was (D-2558, FR-FMT-07).
    const angled = !!link && raw.text === link.attrs?.href && /^mailto:[^\s<>]+$/i.test(raw.text ?? '')
    const bare = !!link && !angled && link.attrs?.href === `mailto:${raw.text}`
    const n: JSONContent = bare || angled ? { type: 'rawInline', attrs: { source: angled ? `<${raw.text}>` : raw.text }, marks: raw.marks!.filter((m) => m.type !== 'link') } : raw
    // Text that would read back as a tag (`#word` after a space) is literal text here: write `\#` (FR-EDT-14 AC-2).
    // A `#` at the start of this text counts only where the text before it allows a tag (block start, space, `(`).
    const prev = idx > 0 ? nodes[idx - 1] : null
    // The text of a highlight is read on its own.
    const marked = (x: JSONContent | null) => !!x?.marks?.some((m) => m.type === 'highlight')
    const lead = prev === null || (marked(n) && !marked(prev)) ? '' : prev.type === 'text' ? (prev.text ?? '').slice(-1) : 'x'
    const probe = lead + (n.text ?? '')
    if (n.type === 'text' && !n.marks?.some((m) => m.type === 'code' || m.type === 'link') && TAG_LIKE.test(probe)) {
      const parts = probe.split(TAG_SPLIT)
      parts[0] = parts[0].slice(lead.length)
      const pieces: JSONContent[] = []
      parts.forEach((p, i) => {
        if (i > 0) pieces.push({ type: 'rawInline', attrs: { source: '\\#' }, ...(n.marks ? { marks: n.marks } : {}) })
        if (p) pieces.push({ ...n, text: p })
      })
      for (const piece of pieces) emit(piece)
      continue
    }
    emit(n)
  }
  return root

  function emit(n: JSONContent) {
    const marks = (n.marks ?? []).filter((m) => m.type !== 'code') as Mark[]
    let keep = 0
    while (keep < stack.length && marks.some((m) => sameMark(m, stack[keep].mark))) keep++
    stack.length = keep
    for (const m of marks) {
      if (stack.some((s) => sameMark(s.mark, m))) continue
      const node = wrap(m)
      top().push(node as PhrasingContent)
      stack.push({ mark: m, children: (node as { children: PhrasingContent[] }).children })
    }
    top().push(leaf(n))
  }
}

/**
 * Markdown drops leading/trailing spaces of a paragraph, so to-markdown would encode them as `&#x20;` to keep them.
 * Users type spaces at the end of a line all the time and autosave runs meanwhile, so trim them instead.
 */
function trimEdges(children: PhrasingContent[]): PhrasingContent[] {
  const edge = (list: PhrasingContent[], end: boolean): void => {
    const i = end ? list.length - 1 : 0
    const n = list[i] as PhrasingContent | undefined
    if (!n) return
    if (n.type === 'break') {
      list.splice(i, 1)
      edge(list, end)
    } else if (n.type === 'text') {
      n.value = end ? n.value.replace(/[ \t\n]+$/, '') : n.value.replace(/^[ \t\n]+/, '')
      if (!n.value) { list.splice(i, 1); edge(list, end) }
    } else if ('children' in n && n.type !== 'link') edge(n.children as PhrasingContent[], end)
  }
  edge(children, true)
  edge(children, false)
  return children
}

function wrap(m: Mark): PhrasingContent {
  switch (m.type) {
    case 'bold': return { type: 'strong', children: [] }
    case 'italic': return { type: 'emphasis', children: [] }
    case 'strike': return { type: 'delete', children: [] }
    case 'highlight': return { type: 'highlight', children: [] } as unknown as PhrasingContent
    case 'link': return { type: 'link', url: String(m.attrs?.href ?? ''), title: (m.attrs?.title as string | null) ?? null, children: [] }
    default: throw new Error(`No Markdown mapping for mark ${m.type}`)
  }
}

function leaf(n: JSONContent): PhrasingContent {
  switch (n.type) {
    case 'text':
      return n.marks?.some((m) => m.type === 'code') ? { type: 'inlineCode', value: n.text ?? '' } : { type: 'text', value: n.text ?? '' }
    case 'hardBreak': return { type: 'break' }
    case 'wikiLink':
      if (n.attrs?.href) return { type: 'link', url: String(n.attrs.href), title: null, children: [{ type: 'text', value: String(n.attrs.value).slice(String(n.attrs.value).indexOf('|') + 1) }] }
      return { type: 'wikiLink', value: String(n.attrs?.value), embed: !!n.attrs?.embed } as unknown as PhrasingContent
    case 'tag': return { type: 'tag', value: String(n.attrs?.value) } as unknown as PhrasingContent
    case 'rawInline': {
      // Written verbatim. Only real HTML is an `html` node: the writer turns a line break before one into a space.
      const value = String(n.attrs?.source)
      return (/^<(?!https?:|mailto:)/i.test(value) ? { type: 'html', value } : { type: 'verbatim', value }) as PhrasingContent
    }
    default: throw new Error(`No Markdown mapping for inline node ${n.type}`)
  }
}
