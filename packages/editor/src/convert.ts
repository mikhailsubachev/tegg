// mdast block ⇄ TipTap/ProseMirror JSON, one top-level block at a time (ported from spike S2, D-83).
// Anything without a lossless editor representation becomes rawInline / rawBlock holding the exact source text, so
// it is shown and moved but never re-rendered. Callouts (`> [!type]± Title`) are their own node (FR-EDT-02 AC-19).

import type { JSONContent } from '@tiptap/core'
import type {
  BlockContent, Blockquote, Code, Heading, Link, List, ListItem, Nodes, Paragraph, PhrasingContent,
  RootContent, Table, TableCell, TableRow,
} from 'mdast'
import { calloutBody, calloutHead, calloutLabel, cellBlocks, isMindmapBlock, LABEL_WORDS, markdownTree, type CellBlock } from '@tegg/doc'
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
      return { type: 'paragraph', children: trimEdges(phrasing(content)) }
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
            children: trimEdges(phrasing(cellInline(cell.content ?? []))),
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

/** Emphasis can't start or end with whitespace in Markdown (it would need `&#x20;`): edge spaces of a bold, italic,
 *  strike or highlight run are written outside it. */
export function edgeSpacesOutside(nodes: JSONContent[]): JSONContent[] {
  const ATTN = new Set(['bold', 'italic', 'strike', 'highlight'])
  const out: JSONContent[] = []
  for (const n of nodes) {
    const marks = n.marks ?? []
    if (n.type !== 'text' || !marks.some((m) => ATTN.has(m.type)) || marks.some((m) => m.type === 'code')) { out.push(n); continue }
    const t = n.text ?? ''
    const lead = /^[ \t]+/.exec(t)?.[0] ?? ''
    const trail = t.length > lead.length ? (/[ \t]+$/.exec(t)?.[0] ?? '') : ''
    const mid = t.slice(lead.length, t.length - trail.length)
    const plain = marks.filter((m) => !ATTN.has(m.type))
    const piece = (text: string, ms: typeof marks): JSONContent => ({ type: 'text', text, ...(ms.length ? { marks: ms } : {}) })
    if (lead) out.push(piece(lead, plain))
    if (mid) out.push(piece(mid, marks))
    if (trail) out.push(piece(trail, plain))
  }
  return out
}

function phrasing(input: JSONContent[]): PhrasingContent[] {
  const nodes = edgeSpacesOutside(input)
  const root: PhrasingContent[] = []
  const stack: { mark: Mark; children: PhrasingContent[] }[] = []
  const top = () => (stack.length ? stack[stack.length - 1].children : root)
  const same = (a: Mark, b: Mark) => a.type === b.type && JSON.stringify(a.attrs ?? {}) === JSON.stringify(b.attrs ?? {})

  for (let idx = 0; idx < nodes.length; idx++) {
    const raw = nodes[idx]
    // A link whose text is its URL is written bare, as a GFM autolink literal (FR-EDT-14 AC-4).
    const link = raw.type === 'text' && raw.marks?.find((m) => m.type === 'link')
    // A `mailto:` link whose text is its URL (`<mailto:…>` in the source) has no bare form (GFM reads `mailto:a@b`
    // as text and an address link), so it is written as the autolink it was (D-2558, FR-FMT-07).
    const angled = !!link && raw.text === link.attrs?.href && /^mailto:[^\s<>]+$/i.test(raw.text ?? '')
    const bare = !!link && !angled && ((raw.text === link.attrs?.href && /^https?:\/\//i.test(raw.text ?? '')) || link.attrs?.href === `mailto:${raw.text}`)
    const n: JSONContent = bare || angled ? { type: 'rawInline', attrs: { source: angled ? `<${raw.text}>` : raw.text }, marks: raw.marks!.filter((m) => m.type !== 'link') } : raw
    // Text that would read back as a tag (`#word` after a space) is literal text here: write `\#` (FR-EDT-14 AC-2).
    // A `#` at the start of this text counts only where the text before it allows a tag (block start, space, `(`).
    const prev = idx > 0 ? nodes[idx - 1] : null
    const lead = prev === null ? '' : prev.type === 'text' ? (prev.text ?? '').slice(-1) : 'x'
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
    while (keep < stack.length && marks.some((m) => same(m, stack[keep].mark))) keep++
    stack.length = keep
    for (const m of marks) {
      if (stack.some((s) => same(s.mark, m))) continue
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
    case 'rawInline': return { type: 'html', value: String(n.attrs?.source) } // written verbatim
    default: throw new Error(`No Markdown mapping for inline node ${n.type}`)
  }
}
