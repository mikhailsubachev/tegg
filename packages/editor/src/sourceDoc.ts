// Editor ⇄ file bridge (ADR 0002; ported from spike S2, D-83). Load: source blocks → PM nodes tagged with srcIndex.
// Save (reconcile): untouched blocks are emitted byte-for-byte; only changed or new blocks are rendered; the result
// is verified by re-parsing. The editor model is never serialized whole.

import type { Editor, JSONContent } from '@tiptap/core'
import type { Node as PMNode, Schema } from '@tiptap/pm/model'
import { splitRow, mapLabel, markdownTree, parse, queryFences, renderBlock, setMindmapLayout, type Doc } from '@tegg/doc'
import type { List, ListItem } from 'mdast'
import { blockToPM, cellInline, edgeSpacesOutside, labelLine, labelWord, pmToBlock } from './convert'

export interface Loaded {
  doc: Doc
  json: JSONContent // editor content
  originals: (PMNode | null)[] // PM node per source block, for "unchanged?" checks
  /** Source-block indices shown read-only: raw kinds, placeholders and blocks the guard kept (FR-EDT-01 AC-2/AC-8). */
  readonly: Set<number>
  /**
   * `<!-- -->` separators between a list and an indented block (D-67) or two same-marker lists (D-1020): not shown,
   * their bytes kept with the gap.
   */
  hidden: Set<number>
}

/** Kinds shown as non-editable blocks: source blocks (`raw`) and placeholders (FR-EDT-01 AC-8, R5). */
const PLACEHOLDER_KINDS = new Set(['raw', 'embed', 'query'])

/** Parse a file and build the editor document. */
export function loadDoc(text: string, schema: Schema): Loaded {
  const doc = parse(text)
  const readonly = new Set<number>()
  const hidden = new Set<number>()
  doc.blocks.forEach((b, i) => {
    const prev = doc.blocks[i - 1]
    const next = doc.blocks[i + 1]
    if (b.raw !== END_LIST || !prev || !next) return
    const prevList = prev.kind === 'list' || prev.kind === 'checklist'
    if ((prevList || /^( {4}|\t)/.test(prev.raw)) && /^[ \t]/.test(next.raw)) hidden.add(i)
    // Two same-marker lists that both hold an embed line are separated this way, not re-marked (D-1020).
    else if (prevList && next.kind === prev.kind && listMarker(prev.raw) !== null && listMarker(prev.raw) === listMarker(next.raw)) hidden.add(i)
  })
  const content = doc.blocks.flatMap((b, i): JSONContent[] => (hidden.has(i) ? [] : [block(b, i)]))
  function block(b: (typeof doc.blocks)[number], i: number): JSONContent {
    let json: JSONContent = { type: 'rawBlock', attrs: { source: b.raw, kind: b.kind } }
    if (!PLACEHOLDER_KINDS.has(b.kind)) {
      const candidate = blockToPM(b.node, doc.text)
      if (isLossless(doc, b.raw, candidate, schema)) json = candidate
      else json = { type: 'rawBlock', attrs: { source: b.raw, kind: 'raw' } }
    }
    if (json.type === 'rawBlock') readonly.add(i)
    return { ...json, attrs: { ...json.attrs, srcIndex: i } }
  }
  const json: JSONContent = { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] }
  const pm = schema.nodeFromJSON(json)
  const originals: (PMNode | null)[] = doc.blocks.map(() => null)
  pm.forEach((n) => {
    const i = n.attrs.srcIndex as number | null
    if (i !== null) originals[i] = n
  })
  return { doc, json, originals, readonly, hidden }
}

/**
 * A block is editable only if editing it can't lose anything: what the editor would write for it, read back, must
 * give exactly the same editor content. Otherwise it is kept as a read-only raw block.
 */
function isLossless(doc: Doc, raw: string, json: JSONContent, schema: Schema): boolean {
  try {
    const pm = schema.nodeFromJSON(json)
    pm.check()
    const written = renderBlock(pmToBlock(json), raw)
    // Read back in context: footnote references and reference links need the note's definitions.
    const defs = doc.blocks.filter((b) => b.node.type === 'footnoteDefinition' || b.node.type === 'definition').map((b) => b.raw)
    const reread = parse([written, ...defs].join('\n\n') + '\n')
    if (reread.blocks.length !== 1 + defs.length || reread.blocks[0].kind === 'raw') return false
    return schema.nodeFromJSON(blockToPM(reread.blocks[0].node, reread.text)).eq(pm)
  } catch {
    return false
  }
}

export interface ReconcileResult {
  text: string
  changed: boolean
  changedBlocks: number
}

export class VerifyError extends Error {
  constructor(message = 'Saving would change the structure of unedited blocks; edit refused') {
    super(message)
    this.name = 'VerifyError'
  }
}

/** Build the file text for the editor document `pmDoc`. Throws VerifyError when every escalation fails. */
export function reconcile(loaded: Loaded, pmDoc: PMNode, opts: { forceVerifyFailure?: boolean } = {}): ReconcileResult {
  const { doc, originals } = loaded
  const eol = doc.eol
  const first = doc.blocks[0]
  const last = doc.blocks[doc.blocks.length - 1]
  const prefix = first ? doc.text.slice(0, first.range[0]) : doc.text
  const suffix = last ? doc.text.slice(last.range[1]) : ''

  const items: Item[] = []
  const used = new Set<number>()
  pmDoc.forEach((shown) => {
    if (shown.type.name === 'rawBlock' && shown.attrs.draft) return // D-1471: a draft query block lives only in the editor
    const src = shown.attrs.srcIndex as number | null
    const original = src !== null && src < originals.length && !used.has(src) ? originals[src] : null
    let node = original && shown.eq(original) ? shown : writable(shown, src !== null ? originals[src] ?? null : null) // an untouched block keeps its bytes
    if (src !== null && original) used.add(src)
    if (original && node.eq(original)) {
      const raw = doc.blocks[src!].raw
      items.push({ base: raw, text: raw, src, unchanged: true, node, srcRaw: raw, hint: raw, asIs: true })
      return
    }
    if (isUnwritten(node)) return // empty line: nothing to write
    // Patches of the source work on it without the block's indent, which every line gets back below; lines with less than
    // that stay as they are (`asIs`).
    const ind = src !== null && src < originals.length ? indentAt(doc.text, doc.blocks[src].range[0]) : ''
    const flat = ind ? dedent(doc.blocks[src!].raw, ind) : null
    const raw = src !== null && src < originals.length ? flat ?? doc.blocks[src].raw : undefined
    const srcRaw = original ? raw : undefined
    const isRaw = node.type.name === 'rawBlock'
    // D-1885 (v1-views §13.3): a container whose only change is the text of nested query fences is written by
    // patching those fences' lines in its source, and never re-rendered: its other bytes (NFD text, prefixes) are kept.
    const bodiesOnly = srcRaw !== undefined && !isRaw && onlyQueryBodiesChanged(original!, node)
    const patched = bodiesOnly ? queryBodyPatch(original!, node, srcRaw!) : null
    if (bodiesOnly && patched === null) throw new VerifyError(QUERY_PATCH_FAILED)
    const boxed = !isRaw && patched === null && srcRaw !== undefined ? checkboxPatch(original!, node, doc.blocks[src!]) : null
    const tabled = boxed === null && !isRaw && patched === null && srcRaw !== undefined ? tablePatch(original!, node, srcRaw) : null
    const sourcePatch = boxed ?? tabled
    // Bug AND-3: a changed list keeps its unchanged items' bytes (and with them its spacing). Issue #173: so does each
    // half of a split list, the second half too, though the first half already took its `srcIndex`.
    const origin = src !== null && src < originals.length ? originals[src] : null
    const listKept = origin && !(ind && flat === null) && !isRaw && patched === null && !sourcePatch ? listItemPatch(origin, node, raw!) : null
    if (listKept) node = listKept.node
    const labelled = !isRaw && patched === null && holdsLabel(node) ? labelPatch(original, node, srcRaw) : null
    if (labelled) node = labelled.node
    const md = isRaw ? String(node.attrs.source) : patched ?? (sourcePatch || renderBlock(pmToBlock(node.toJSON()), srcRaw))
    const kept = listKept?.text ?? labelled?.text ?? (srcRaw !== undefined && !isRaw && patched === null ? paragraphPatch(original!, node, srcRaw, md) : null)
    if (!isRaw && /^[ \t\r\n]*$/.test(md)) return // e.g. a paragraph of spaces: nothing to write
    // A raw block holds bytes the file already had (a copy, a moved or mode-changed embed): never re-normalized, so
    // an NFD embed line stays NFD when duplicated (AP-336, FR-FMT-07 AC-15). A query-fence patch keeps the container's
    // bytes too (its new lines come from `withUsage` in NFC, D-1885). Rendered blocks are written in NFC.
    const written = isRaw || patched !== null || tabled !== null ? fitEol(md, eol) : kept !== null ? fitEol(kept, eol) : fit(md, eol)
    items.push({ base: written, text: written, src: original ? src : null, unchanged: false, node, srcRaw, hint: srcRaw, asIs: isRaw || boxed !== null || (ind !== '' && flat === null && (patched !== null || !!sourcePatch || kept !== null)) })
  })

  const changedBlocks = items.filter((i) => !i.unchanged).length
  const shown = doc.blocks.map((_b, i) => i).filter((i) => !loaded.hidden.has(i))
  const nothingChanged = changedBlocks === 0 && items.length === shown.length && items.every((it, k) => it.src === shown[k])
  if (nothingChanged && !opts.forceVerifyFailure) return { text: doc.text, changed: false, changedBlocks: 0 }

  // Separators: keep the original gap between consecutive original blocks; otherwise a blank line. If verification
  // fails, escalate: 1. blank lines around every changed block, then changed blocks and their neighbours without an indent
  // (under a list it would put them in its last item); 2. give one of two adjacent same-marker lists another
  // marker (D-67); 3. an `<!-- -->` line after a list that is newly followed by an indented block (D-67).
  // A block's indent stands before its range; it goes where the block goes, as its other lines have it too.
  const lead = (it: Item) => (it.src !== null ? indentAt(doc.text, doc.blocks[it.src].range[0]) : '')
  /** Neighbours in the file too, also with a hidden separator between them. */
  const consecutive = (a: Item, b: Item) => a.src !== null && b.src !== null && (b.src === a.src + 1 || (b.src === a.src + 2 && loaded.hidden.has(a.src + 1)))
  for (const attempt of ['gaps', 'map label', 'blank lines', 'no indents', 'list markers', 'end-list comment', 'divider style'] as const) {
    // A bold `Mindmap` that came to stand above a list (typed, or what was between them deleted) would read as a map.
    if (attempt === 'map label') {
      const like = items.filter((it, k) => it.node.type.name === 'paragraph' && mapLabel(it.text) !== null && /List$/.test(items[k + 1]?.node.type.name ?? ''))
      if (!like.length) continue
      for (const it of like) { it.base = it.text = it.text.replace(/\*\*/g, '__'); it.unchanged = false }
    }
    if (attempt === 'list markers' && !separateLists(items, eol, lead, (a, b) => consecutive(a, b) && b.src !== a.src! + 1)) continue
    // A new `---` can pair with an opening `---` the file had into frontmatter; write new dividers as `***`.
    if (attempt === 'divider style') {
      const hrs = items.filter((it) => !it.unchanged && it.node.type.name === 'horizontalRule')
      if (!hrs.length) continue
      for (const it of hrs) it.base = it.text = '***'
    }
    if (attempt === 'no indents' && !items.some((it) => lead(it) !== '')) continue
    const flatten = !['gaps', 'map label', 'blank lines'].includes(attempt)
    const blankAroundChanged = attempt !== 'gaps' && attempt !== 'map label'
    let whole = true
    let out = first && items.length ? prefix.slice(0, prefix.length - indentAt(prefix, prefix.length).length) : prefix
    if (items.length && out && out !== '\ufeff' && !out.endsWith('\n')) out += eol // e.g. frontmatter-only files
    if (items.length) out += lead(items[0])
    items.forEach((it, k) => {
      if (k > 0) {
        const prev = items[k - 1]
        const together = consecutive(prev, it)
        const moves = flatten && lead(it) !== '' && !(together && prev.unchanged && it.unchanged)
        const flat = moves ? (it.asIs ? flattened(it, lead(it), eol) : it.base) : null
        if (moves && flat === null && attempt !== 'end-list comment') whole = false // it keeps its indent: only a comment parts it from a list
        const indent = flat === null ? lead(it) : ''
        if (it.asIs || flat !== null) it.text = flat ?? it.base
        let gap = together && flat === null ? doc.text.slice(doc.blocks[prev.src!].range[1], doc.blocks[it.src!].range[0]) : eol + eol + indent
        if (blankAroundChanged && (!it.unchanged || !prev.unchanged) && !/\n[ \t]*\r?\n/.test(gap)) gap = eol + eol + indent
        const sameLists = prev.node.type.name === it.node.type.name && /List$/.test(it.node.type.name) && listMarker(prev.text) === listMarker(it.text)
        // Two indented code blocks in a row would also merge into one.
        const indentedPair = /^( {4}|\t)/.test(prev.text) && /^[ \t]/.test(it.text)
        if (attempt === 'end-list comment' && !together && ((/List$/.test(prev.node.type.name) && (/^[ \t]/.test(it.text) || sameLists)) || (indent !== '' && (/List$/.test(prev.node.type.name) || listTree(prev.text) !== null)) || indentedPair)) {
          gap = eol + eol + END_LIST + eol + eol + indent
        }
        out += gap
      }
      if (!it.asIs) it.text = indentContinuation(it.base, indentAt(out, out.length))
      out += it.text
    })
    out += items.length ? (suffix || (doc.blocks.length ? '' : eol)) : suffix
    if (whole && !opts.forceVerifyFailure && verify(out, items)) return { text: out, changed: out !== doc.text, changedBlocks }
  }
  throw new VerifyError()
}

/** Containers whose empty lines aren't written: what they hold besides a callout's title. */
const isContainer = (j: JSONContent) => ['blockquote', 'callout', 'listItem'].includes(j.type ?? '')
/** A paragraph with nothing to write: no content, or only spaces and line breaks. A no-break space or a code span is
 *  text in Markdown, so it is written. */
export const isEmptyLine = (j: JSONContent | undefined) => j?.type === 'paragraph' && (j.content ?? []).every((c) => c.type === 'hardBreak' || (c.type === 'text' && /^[ \t\r\n]*$/.test(c.text ?? '') && !c.marks?.some((m) => m.type === 'code')))
/** A top-level line a save leaves out: it lives only in the editor (D-191). A no-break space is text (D-3334). */
export const isUnwritten = (node: PMNode): boolean => node.type.name === 'paragraph' && /^[ \t\r\n]*$/.test(node.textContent) && !hasAtoms(node)

/**
 * An empty line inside a quote, a callout or a list item has no Markdown: like one between blocks, it lives only in the
 * editor until it has text (FR-EDT-08; bug_v0190_fr_edt_08_empty_lines). A container keeps at least one block, and an
 * item its first empty paragraph unless a paragraph follows that can take its place. A checklist item's box is its first
 * line (`- [ ]`), so what follows it stays as it is.
 */
function withoutEmptyLines(j: JSONContent): JSONContent {
  if (!isContainer(j) || !j.content) return j
  let content = j.content
  if (j.type === 'listItem') {
    const [head, ...rest] = content
    const kept = rest.filter((c) => !isEmptyLine(c))
    const boxed = (j.attrs?.checked ?? null) !== null
    content = !boxed && isEmptyLine(head) && kept[0]?.type === 'paragraph' ? kept : [head, ...kept]
    // Only lists under a bare marker: they follow each other at once, as they follow the marker.
    if (!boxed && content.length > 1 && isEmptyLine(content[0]) && content.slice(1).every((c) => /List$/.test(c.type ?? '')) && j.attrs?.spread) return { ...j, attrs: { ...j.attrs, spread: false }, content }
  } else {
    const kept = content.filter((c) => !isEmptyLine(c))
    content = kept.length ? kept : content.slice(0, 1)
    // The line joined to a callout's title went (emptied or removed): nothing is joined any more.
    if (j.attrs?.joined && (j.content[1]?.type !== 'paragraph' || isEmptyLine(j.content[1]))) return { ...j, attrs: { ...j.attrs, joined: false }, content }
  }
  return content.length === j.content.length ? j : { ...j, content }
}

/**
 * An empty item that opens a nested list right under its parent's text can't be written: a bare `-` there reads as a
 * setext heading underline and `1.` as more text. Like an empty paragraph, it lives only in the editor until it has
 * text (D-1428, as D-765 (b) for mindmaps); `node` is returned unchanged when it holds none.
 */
export function writable(node: PMNode, original: PMNode | null = null): PMNode {
  // Lists at any depth: in a quote or a callout too.
  if (node.isTextblock || node.isAtom) return node
  const { json, changed } = writableJSON(node, original)
  return changed ? node.type.schema.nodeFromJSON(json) : node
}

/** The position (relative to the block's start) of the editor node a piece of `writableJSON` comes from. A symbol, so
 *  it is no part of the content (JSON.stringify leaves it out) and copies carry it along. */
const FROM: unique symbol = Symbol('from')
type Placed = JSONContent & { [FROM]?: number }
function placed(node: PMNode, at: number): Placed {
  const json = { ...(node.toJSON() as JSONContent), [FROM]: at } as Placed
  if (node.isTextblock || node.isAtom) return json
  const content: Placed[] = []
  node.forEach((c, off) => content.push(placed(c, at + 1 + off)))
  if (content.length) json.content = content
  return json
}

/**
 * The list item of the file that the editor's list item at `item` (its position relative to `list`'s start) is written
 * as, or null when the file doesn't have it (an empty item that lives only in the editor). `md` is the parsed list.
 */
export function writtenItem(list: PMNode, original: PMNode | null, md: List, item: number): ListItem | null {
  const walk = (j: Placed, m: List | ListItem): ListItem | null => {
    if (j[FROM] === item && m.type === 'listItem') return m
    let kids = (j.content ?? []) as Placed[]
    // An item without text of its own has an empty line in the editor only.
    if (m.type === 'listItem' && m.children[0]?.type !== 'paragraph' && kids[0]?.type === 'paragraph') kids = kids.slice(1)
    if (kids.length !== m.children.length) return null // a shape the file can't show
    for (let i = 0; i < kids.length; i++) {
      const c = m.children[i]
      if (c.type !== 'list' && c.type !== 'listItem') continue
      const hit = walk(kids[i], c)
      if (hit) return hit
    }
    return null
  }
  return walk(writableJSON(list, original).json, md)
}

function writableJSON(node: PMNode, original: PMNode | null): { json: Placed; changed: boolean } {
  // What still is as the file has it (an untouched item or quote) is never changed.
  const untouched = new Set<string>()
  original?.descendants((n) => { if (!n.isTextblock && !n.isAtom) untouched.add(JSON.stringify(n.toJSON())); return !n.isTextblock })
  let found = false
  // An item with no box whose first child is an empty paragraph; what it holds after that paragraph (a deeper list)
  // takes its place in the file, so no text is lost (its children read one level up until the item has text).
  const emptyHead = (j: JSONContent) => j.type === 'listItem' && (j.attrs?.checked ?? null) === null && isEmptyLine(j.content?.[0])
  const strip = (j: JSONContent): JSONContent => {
    if (!j.content || untouched.has(JSON.stringify(j))) return j
    const full = { ...j, content: j.content.map(strip) }
    const lines = withoutEmptyLines(full)
    if (lines !== full) found = true
    let content = lines.content!
    const boxed = (j.attrs?.checked ?? null) !== null
    if (j.type === 'listItem' && !j.attrs?.spread) {
      const out: JSONContent[] = []
      for (const c of content) {
        const prev = out[out.length - 1]
        // Under a parent without text (`- - - c`) a bare marker can be written; under a box (`- [ ]`) it can't.
        const underText = prev?.type === 'paragraph' && (!isEmptyLine(prev) || boxed)
        if (!underText || !/List$/.test(c.type ?? '') || !c.content?.length || !emptyHead(c.content[0])) { out.push(c); continue }
        const kids = [...c.content]
        const lifted: JSONContent[] = []
        while (kids.length && emptyHead(kids[0]) && !lifted.length) { lifted.push(...kids.shift()!.content!.slice(1)); found = true }
        // A lifted list of the same kind as the rest continues it: `c` and `d` stay one list.
        const last = lifted[lifted.length - 1]
        if (kids.length && last?.type === c.type) lifted[lifted.length - 1] = { ...last, content: [...(last.content ?? []), ...kids] }
        else if (kids.length) lifted.push({ ...c, content: kids })
        out.push(...lifted)
      }
      content = out
    }
    return { ...lines, content }
  }
  // A lifted list can open with an empty item too, so repeat until nothing changes.
  let json: Placed = placed(node, 0)
  let changed = false
  do { found = false; json = strip(json); changed ||= found } while (found)
  return { json, changed }
}

function hasAtoms(node: PMNode): boolean {
  let found = false
  node.descendants((n) => { if (!n.isText && n.isInline && n.type.name !== 'hardBreak') found = true; return !found })
  return found
}

interface Item {
  base: string
  text: string
  src: number | null
  unchanged: boolean
  node: PMNode
  srcRaw: string | undefined
  hint: string | undefined
  /** The text's other lines have the block's indent already (source bytes); otherwise it is added to them. */
  asIs: boolean
}

function indentAt(text: string, start: number): string {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const indent = text.slice(lineStart, start).replace(/^\ufeff/, '') // a byte order mark isn't part of the line
  return /^[ \t]*$/.test(indent) ? indent : ''
}

/** `text` without the indent every line after the first has, or null when a line has less (`indentContinuation` couldn't
 *  give it back). A blank line has none; one of a few spaces is a line too. */
function dedent(text: string, indent: string): string | null {
  const ls = text.split('\n')
  if (ls.some((l, k) => k > 0 && l !== '' && l !== '\r' && (!l.startsWith(indent) || l === indent || l === indent + '\r'))) return null
  return ls.map((l, k) => (k > 0 && l.startsWith(indent) ? l.slice(indent.length) : l)).join('\n')
}

/** `text` with up to `indent` taken off every line after the first, as Markdown reads the lines of indented code. */
function outdent(text: string, indent: string): string {
  const own = (l: string) => { let n = 0; while (n < indent.length && l[n] === indent[n]) n++; return n }
  return text.split('\n').map((l, k) => (k > 0 ? l.slice(own(l)) : l)).join('\n')
}

/** What one block reads as on its own, or null when `text` isn't one block. */
function readBlock(text: string): { node: Doc['blocks'][number]['node']; content: string } | null {
  const doc = parse(text)
  if (doc.blocks.length !== 1) return null
  const { node } = doc.blocks[0]
  return { node, content: JSON.stringify(comparable(blockToPM(node, doc.text))) }
}

/** The Markdown tree of a text that is one block with a list in it, without positions; null for anything else. */
function listTree(text: string): string | null {
  const { blocks } = parse(text)
  const tree = blocks.length === 1 ? JSON.stringify(blocks[0].node, (k, v) => (k === 'position' || k === 'spread' || k === 'data' ? undefined : v)) : ''
  return tree.includes('"type":"list"') ? tree : null
}

/** An item's source bytes without the block's indent. A block whose lines have less indent than its first one (or a tab)
 *  can read differently then, as a list item that moves to another level: it is rendered instead (bug_d67). Null when
 *  that isn't possible (a read-only list). */
function flattened(it: Item, indent: string, eol: string): string | null {
  const flat = outdent(it.base, indent)
  if (it.node.type.name === 'rawBlock') {
    // Its Markdown tree is compared, where HTML and formulas are already without the indent of what holds them.
    const tree = listTree(indent + it.base)
    return tree === null || listTree(flat) === tree ? flat : null
  }
  const before = readBlock(indent + it.base)
  if (!before || readBlock(flat)?.content === before.content) return flat
  const written = fit(renderBlock(pmToBlock(it.node.toJSON()), it.base), eol)
  return readBlock(written)?.content.normalize('NFC') === before.content.normalize('NFC') ? written : null // a rendered block is written in NFC
}

function indentContinuation(md: string, indent: string): string {
  return indent ? md.split('\n').map((l, k) => (k === 0 || l === '' || l === '\r' ? l : indent + l)).join('\n') : md
}

/** The box of the item that starts here. */
const CHECKBOX = /^(?:[-*+]|\d+[.)])[ \t]+\[(?=[ xX]\](?:[ \t\r\n]|$))/

/** Where the box characters of a list's items are in its source, in document order (never box-like text in code). */
function boxPositions(block: Doc['blocks'][number]): number[] {
  const out: number[] = []
  const walk = (n: { type: string; children?: unknown[]; position?: { start: { offset?: number } } }) => {
    if (n.type === 'listItem') {
      const at = n.position!.start.offset! - block.range[0]
      const m = CHECKBOX.exec(block.raw.slice(at))
      if (m) out.push(at + m[0].length)
    }
    n.children?.forEach((c) => walk(c as typeof n))
  }
  walk(block.node)
  return out
}

/**
 * D-192: a list whose only change is checkbox state is written by patching the marker characters of its original
 * source, so toggling one item never re-renders (and normalizes) the rest of the list.
 */
function checkboxPatch(original: PMNode, node: PMNode, block: Doc['blocks'][number]): string | null {
  if (!/List$/.test(node.type.name)) return null
  const strip = (j: JSONContent): JSONContent => ({
    ...j,
    ...(j.attrs ? { attrs: { ...j.attrs, checked: j.attrs.checked === null || j.attrs.checked === undefined ? null : 'box' } } : {}),
    ...(j.content ? { content: j.content.map(strip) } : {}),
  })
  if (JSON.stringify(strip(original.toJSON())) !== JSON.stringify(strip(node.toJSON()))) return null
  const before: boolean[] = []
  const after: boolean[] = []
  original.descendants((n) => { if (n.type.name === 'listItem' && n.attrs.checked !== null) before.push(!!n.attrs.checked); return true })
  node.descendants((n) => { if (n.type.name === 'listItem' && n.attrs.checked !== null) after.push(!!n.attrs.checked); return true })
  const boxes = boxPositions(block)
  if (boxes.length !== after.length) return null
  let out = ''
  let at = 0
  boxes.forEach((pos, i) => {
    if (before[i] === after[i]) return
    out += block.raw.slice(at, pos) + (after[i] ? 'x' : ' ')
    at = pos + 1
  })
  return (out + block.raw.slice(at)).replace(/\r\n/g, '\n')
}

/**
 * FR-FMT-07 AC-41, FR-FMT-12 AC-19 (new-object-menu.md R237): an edited paragraph whose source is written as Tegg
 * would render it (up to Unicode normalization and line endings) keeps its bytes outside the changed range: only the
 * span between the first and last rendered difference is replaced, so NFD text around an inserted link stays NFD and
 * the new text is NFC. Null when the source is written otherwise (another syntax): the paragraph is rendered.
 */
function paragraphPatch(original: PMNode, node: PMNode, raw: string, md: string): string | null {
  if (node.type.name !== 'paragraph' || original.type.name !== 'paragraph') return null
  const lf = raw.replace(/\r\n/g, '\n')
  if (lf === lf.normalize('NFC')) return null // nothing to keep: the rendered block is the same bytes
  let before: string
  try { before = renderBlock(pmToBlock(original.toJSON()), raw).normalize('NFC') } catch { return null }
  // The source split into a base character and its marks, each with its NFC length.
  const chunks = lf.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []
  const nfc = chunks.map((c) => c.normalize('NFC'))
  if (nfc.join('') !== before) return null
  const after = md.normalize('NFC')
  let p = 0
  while (p < before.length && p < after.length && before[p] === after[p]) p++
  let q = 0
  while (q < before.length - p && q < after.length - p && before[before.length - 1 - q] === after[after.length - 1 - q]) q++
  // Whole chunks only: the kept prefix and suffix end on a character boundary of the source.
  let rawStart = 0
  let at = 0
  let k = 0
  while (k < chunks.length && at + nfc[k].length <= p) { at += nfc[k].length; rawStart += chunks[k].length; k++ }
  const p2 = at
  let rawEnd = lf.length
  let at2 = 0
  let j = chunks.length - 1
  while (j >= k && at2 + nfc[j].length <= q) { at2 += nfc[j].length; rawEnd -= chunks[j].length; j-- }
  const q2 = at2
  return lf.slice(0, rawStart) + after.slice(p2, after.length - q2) + lf.slice(rawEnd)
}

/**
 * Bug AND-3 (FR-FMT-07, FR-SYN-06): a changed list is written from the source of its items: each untouched item keeps
 * its bytes, and so do the gaps between untouched neighbours. Rendering the whole list would rewrite its spacing: a
 * list with one blank line between two items reads as loose, so every item would get a blank line after it. Each
 * changed item is rendered as a one-item list (its own marker and number); the result must read back as `node`,
 * otherwise null (the whole list is rendered, as before).
 *
 * Issue #173: a list split in two (Backspace at an item's start or Enter on an empty item lifts it out) leaves two
 * lists that both come from `original`. Each half is written from the source of the original's items it holds, so
 * `- [ ] Zavolat\n- [x] Hotovo` keeps its bytes. A half keeps the original's list-level `spread`, which its own items
 * may not have (a one-item list is never loose); that attribute is hidden in the editor (schema.ts), so the half is
 * written as its items read and returned with the `spread` the written text has.
 *
 * Issue #176: items added or removed (the item count changes) no longer render the whole list. The list's items are
 * matched to the original's in order (longest common subsequence); an unmatched item between two matched ones takes
 * the place of an unmatched original there (its marker, number and gaps), and an added item takes its previous
 * neighbour's marker, follows it with the list's smallest gap and is followed by the gap that followed that neighbour.
 */
function listItemPatch(original: PMNode, node: PMNode, raw: string): { text: string; node: PMNode } | null {
  if (!/List$/.test(node.type.name) || original.type !== node.type || !node.childCount) return null
  const lf = raw.replace(/\r\n/g, '\n')
  const parsed = parse(lf)
  const list = parsed.blocks.length === 1 ? (parsed.blocks[0].node as { type: string; children?: { position?: { start: { offset?: number }; end: { offset?: number } } }[] }) : null
  const m = original.childCount
  if (!list || list.type !== 'list' || list.children?.length !== m) return null
  const span: [number, number][] = []
  for (const c of list.children) {
    const from = c.position?.start.offset
    const to = c.position?.end.offset
    if (from === undefined || to === undefined) return null
    span.push([from, to])
  }
  const n = node.childCount
  // The original item each item is (k), or the one whose place it takes (a changed item), else null (an added item).
  const at: (number | null)[] = new Array(n).fill(null)
  const same: boolean[] = new Array(n).fill(false)
  if (n === m) {
    for (let j = 0; j < n; j++) { at[j] = j; same[j] = node.child(j).eq(original.child(j)) }
  } else {
    const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
    for (let j = n - 1; j >= 0; j--) for (let k = m - 1; k >= 0; k--) lcs[j][k] = node.child(j).eq(original.child(k)) ? lcs[j + 1][k + 1] + 1 : Math.max(lcs[j + 1][k], lcs[j][k + 1])
    if (!lcs[0][0]) return null
    for (let j = 0, k = 0; j < n && k < m;) {
      if (node.child(j).eq(original.child(k))) { at[j] = k; same[j] = true; j++; k++ } else if (lcs[j + 1][k] >= lcs[j][k + 1]) j++
      else k++
    }
    // Unmatched items between two matched ones take the places of the unmatched originals there, in order.
    for (let j = 0; j < n;) {
      if (at[j] !== null) { j++; continue }
      let e = j
      while (e < n && at[e] === null) e++
      const lo = j > 0 ? at[j - 1]! + 1 : 0
      const hi = e < n ? at[e]! : m
      // An open end (before the first or after the last matched item) only takes places in a whole list: a split half
      // holds a run of the original's items, and the places past it belong to the other half.
      const free = (j === 0 || e === n) && n < m ? 0 : hi - lo
      for (let q = 0; q < Math.min(free, e - j); q++) at[j + q] = lo + q
      j = e
    }
  }
  // A later item starts at its marker, which must open its line (an indented list is rendered instead).
  if (n !== m && span.some(([from], k) => k > 0 && lf[from - 1] !== '\n')) return null
  const gap = (k: number) => lf.slice(span[k][1], span[k + 1][0]) // between original items k and k + 1
  const gaps = span.slice(1).map((_s, k) => gap(k))
  const smallest = gaps.length ? gaps.reduce((a, b) => (b.length < a.length ? b : a)) : original.attrs.spread ? '\n\n' : '\n'
  let out = ''
  let prev: number | null = null // the original place of the previous item (an added item: its previous neighbour's)
  for (let j = 0; j < n; j++) {
    const item = node.child(j)
    const k = at[j]
    const place: number | null = k ?? prev
    if (j > 0) {
      if (k === null) out += smallest // an added item follows its neighbour closely
      else if (at[j - 1] === null) out += prev !== null && prev + 1 < m ? gap(prev) : smallest // after an added item: the gap that followed its neighbour
      else if (k === prev! + 1) out += gap(prev!)
      else if (k > prev! + 1) out += [gap(prev!), gap(k - 1)].reduce((a, b) => (b.length > a.length ? b : a)) // items removed in between
      else return null
    } else if (k === 0) out += lf.slice(0, span[0][0])
    if (k !== null && same[j]) out += lf.slice(span[k][0], span[k][1])
    else {
      const hint = place ?? (n === m ? j : 0)
      if (k === null && node.type.name === 'orderedList') return null // its number: the whole list is rendered
      const itemRaw = lf.slice(span[hint][0], span[hint][1])
      const num = /^(\d+)[.)]/.exec(itemRaw)
      const one = { type: node.type.name, attrs: { ...node.attrs, spread: false, ...(num ? { start: Number(num[1]) } : {}) }, content: [item.toJSON()] }
      // Issue #179 (FR-FMT-12, D-2570 (3)): a changed item is written in NFC, as every rendered block is.
      try { out += renderBlock(pmToBlock(one), itemRaw).replace(/\n+$/, '').normalize('NFC') } catch { return null }
    }
    prev = place
  }
  if (at[n - 1] === m - 1) out += lf.slice(span[m - 1][1])
  // Read back as the verify step will (`verify`): one block, the same editor content (but its `spread`, unless the
  // list is the original's items in place).
  const back = parse(out)
  if (back.blocks.length !== 1) return null
  try {
    const reread = node.type.schema.nodeFromJSON(blockToPM(back.blocks[0].node, back.text))
    const keepSpread = n === m || reread.attrs.spread === node.attrs.spread
    const shown = keepSpread ? node : node.type.create({ ...node.attrs, spread: reread.attrs.spread }, node.content, node.marks)
    if (JSON.stringify(comparable(reread.toJSON())) !== JSON.stringify(comparable(shown.toJSON()))) return null
    return { text: out, node: shown }
  } catch {
    return null
  }
}

/**
 * A table with the columns it had is written by replacing only the rows that changed, each as `| cell | cell |`, and
 * the changed alignments of the delimiter row; a row that only moved keeps its line (FR-EDT-02 AC-20, AC-29, AC-33).
 * Pipes in cells are escaped; only the new text is put in NFC, so the other lines keep their bytes.
 */
function tablePatch(original: PMNode, node: PMNode, raw: string): string | null {
  if (node.type.name !== 'table' || original.type.name !== 'table') return null
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  if (lines.length !== original.childCount + 1) return null // header, delimiter, one line per body row
  const columns = original.child(0).childCount
  for (let r = 0; r < node.childCount; r++) if (node.child(r).childCount !== columns) return null
  const delimiter = alignLine(original, node, lines[1])
  if (delimiter === null) return null
  // D-3607 (FR-EDT-02 AC-29, AC-33): a row that only moved keeps its line; one still in its place comes first.
  const line = (r: number) => lines[r === 0 ? 0 : r + 1]
  const free = new Map<string, number[]>()
  const key = (row: PMNode) => JSON.stringify(row.toJSON())
  const stays = (r: number) => r < original.childCount && node.child(r).eq(original.child(r))
  for (let r = 1; r < original.childCount; r++) if (!(r < node.childCount && stays(r))) free.set(key(original.child(r)), [...(free.get(key(original.child(r))) ?? []), r])
  // D-3608 (AC-41): an unchanged cell with headings or lists keeps its source in a row that is written anew.
  const kept = new Map<string, string>()
  const own = (r: number, c: number) => `${r} ${c}`
  original.forEach((row, _, r) => {
    const cells = splitRow(line(r))
    if (cells.length === columns) row.forEach((cell, _o, c) => { if (/<(?:h[1-6]|ul|ol)\b/i.test(cells[c])) kept.set(own(r, c), cells[c]).set(JSON.stringify(cell.content.toJSON()), cells[c]) })
  })
  const out: string[] = []
  for (let r = 0; r < node.childCount; r++) {
    const row = node.child(r)
    const from = stays(r) ? r : r > 0 ? free.get(key(row))?.shift() : undefined
    if (from !== undefined) { out.push(line(from)); continue }
    const cells: string[] = []
    row.forEach((cell, _, c) => {
      const as = (r < original.childCount && cell.content.eq(original.child(r).child(c).content) ? kept.get(own(r, c)) : undefined) ?? kept.get(JSON.stringify(cell.content.toJSON()))
      if (as !== undefined) { cells.push(as); return }
      const md = renderBlock(pmToBlock({ type: 'paragraph', content: cellInline(cell.toJSON().content ?? []) }))
      cells.push(md.replace(/\n/g, ' ').replace(/(\\*)\|/g, (m, b: string) => (b.length % 2 ? m : `${b}\\|`)))
    })
    out.push(`| ${cells.join(' | ')} |`.normalize('NFC'))
  }
  out.splice(1, 0, delimiter)
  return out.join('\n')
}

/** The delimiter row with only the changed columns' alignments rewritten; null when it can't be patched. */
function alignLine(original: PMNode, node: PMNode, line: string): string | null {
  const was = (original.attrs.align ?? []) as (string | null)[]
  const now = (node.attrs.align ?? []) as (string | null)[]
  const parts = line.split('|')
  const first = parts[0].trim() === '' ? 1 : 0
  for (let c = 0; c < original.child(0).childCount; c++) {
    if ((was[c] ?? null) === (now[c] ?? null)) continue
    const part = parts[first + c]
    if (part === undefined || !/^\s*:?-+:?\s*$/.test(part)) return null
    const a = now[c] ?? null
    parts[first + c] = part.replace(/:?(-+):?/, (_, dashes: string) => `${a === 'left' || a === 'center' ? ':' : ''}${dashes}${a === 'right' || a === 'center' ? ':' : ''}`)
  }
  return parts.join('|')
}

const isNestedQuery = (j: JSONContent) => j.type === 'codeBlock' && String(j.attrs?.language ?? '') === 'query'
const queryBodies = (n: PMNode): string[] => {
  const out: string[] = []
  n.descendants((c) => { if (c.type.name === 'codeBlock' && String(c.attrs.language ?? '') === 'query') { out.push(c.textContent); return false } return true })
  return out
}

/** The message of the VerifyError a container's query-fence write throws when its fences can't be patched (D-1885). */
export const QUERY_PATCH_FAILED = 'A query block inside this block could not be written without changing its other text; nothing was saved'

/** A container (a callout, a quote, a list) whose only change from `original` is the text of nested `query` fences. */
function onlyQueryBodiesChanged(original: PMNode, node: PMNode): boolean {
  if (node.isTextblock || node.type.name === 'codeBlock' || node.type.name === 'rawBlock' || original.type !== node.type) return false
  const strip = (j: JSONContent): JSONContent => (isNestedQuery(j) ? { ...j, content: [] } : { ...j, ...(j.content ? { content: j.content.map(strip) } : {}) })
  if (JSON.stringify(strip(original.toJSON())) !== JSON.stringify(strip(node.toJSON()))) return false
  const before = queryBodies(original)
  const after = queryBodies(node)
  return before.length === after.length && before.some((b, i) => b !== after[i])
}

/**
 * Whether a save of `pmDoc` can write it: false when a container whose only change is the text of nested query fences
 * can't be patched, so `reconcile` would throw instead of re-rendering it (D-1885). A usage write checks this before it
 * applies, so nothing is written and the app shows `query.saveFailed`.
 */
export function queryWritesFit(loaded: Loaded, pmDoc: PMNode): boolean {
  const used = new Set<number>()
  let ok = true
  pmDoc.forEach((shown) => {
    if (!ok) return
    const src = shown.attrs.srcIndex as number | null
    const original = src !== null && src < loaded.originals.length && !used.has(src) ? loaded.originals[src] : null
    if (src === null || !original) return
    used.add(src)
    const node = shown.eq(original) ? shown : writable(shown, original)
    if (node.eq(original) || !onlyQueryBodiesChanged(original, node)) return
    if (queryBodyPatch(original, node, loaded.doc.blocks[src]!.raw) === null) ok = false
  })
  return ok
}

/**
 * Slice Q2.1 (v1-views §13.3, R195; D-1839): a container (a callout, a quote, a list) whose only change is the text of
 * nested `query` fences, as a block's sort or columns write gives it, is written by replacing only the changed lines of
 * those fences' bodies in its original source: the container's other lines, its prefixes (`> `, list indentation) and
 * the gaps between its children keep their bytes; new lines get the prefix of the fence's opening line.
 */
function queryBodyPatch(original: PMNode, node: PMNode, raw: string): string | null {
  if (!onlyQueryBodiesChanged(original, node)) return null
  const before = queryBodies(original)
  const after = queryBodies(node)
  const text = raw.replace(/\r\n/g, '\n')
  const fences = queryFences(text).filter((f) => f.nested)
  if (fences.length !== after.length) return null
  const enc = new TextEncoder()
  const dec = new TextDecoder()
  const bytes = enc.encode(text)
  let out = ''
  let at = 0
  for (let i = 0; i < fences.length; i++) {
    if (before[i] === after[i]) continue
    const f = fences[i]!
    const src = dec.decode(bytes.subarray(f.range[0], f.range[1]))
    const lines = src.split('\n')
    const trailing = lines[lines.length - 1] === '' ? (lines.pop(), '\n') : ''
    if (lines.length < 2) return null
    // The opening line's container prefix lies before the fence's range (`> ` of a callout, list indentation).
    const startAt = dec.decode(bytes.subarray(0, f.range[0])).length
    const lead = text.slice(text.lastIndexOf('\n', startAt - 1) + 1, startAt)
    let prefix = lead + (/^([ \t]*)(`{3,}|~{3,})/.exec(lines[0]!)?.[1] ?? '')
    if (/[^ \t>]/.test(prefix)) prefix = lead.replace(/[^ \t>]/g, ' ') // a list marker: its width in spaces
    const close = /^[ \t>]*(`{3,}|~{3,})[ \t]*$/.test(lines[lines.length - 1]!) ? lines.length - 1 : lines.length
    const oldBody = lines.slice(1, close)
    const bodyText = (l: string) => (l.startsWith(prefix) ? l.slice(prefix.length) : l.replace(/^[ \t>]*/, ''))
    if (oldBody.map(bodyText).join('\n') !== before[i]) return null
    const nextBody = after[i] === '' ? [] : after[i]!.split('\n')
    let head = 0
    while (head < oldBody.length && head < nextBody.length && bodyText(oldBody[head]!) === nextBody[head]) head++
    let tail = 0
    while (tail < oldBody.length - head && tail < nextBody.length - head && bodyText(oldBody[oldBody.length - 1 - tail]!) === nextBody[nextBody.length - 1 - tail]) tail++
    const body = [...oldBody.slice(0, head), ...nextBody.slice(head, nextBody.length - tail).map((l) => prefix + l), ...oldBody.slice(oldBody.length - tail)]
    const rebuilt = [lines[0]!, ...body, ...lines.slice(close)].join('\n') + trailing
    out += dec.decode(bytes.subarray(at, f.range[0])) + rebuilt
    at = f.range[1]
  }
  return out + dec.decode(bytes.subarray(at))
}

// An empty item is a bare marker at the end of its line (bug_4a_fr_edt_08_empty_list_after_checklist_saves).
const LIST_MARKER = /^[ \t]*(?:([-*+])|\d+([.)]))(?=[ \t]|\r?\n|$)/

function listMarker(text: string): string | null {
  const m = text.match(LIST_MARKER)
  return m ? (m[1] ?? m[2]) : null
}

// ------------------------------------------------------------------------------------------------ labels (SM-1)

const inLabelForm = (n: PMNode) => n.type.name === 'callout' && n.attrs.form === 'label'

function holdsLabel(node: PMNode): boolean {
  let found = inLabelForm(node)
  if (!found && !node.isTextblock) node.descendants((n) => { found ||= inLabelForm(n); return !found && !n.isTextblock })
  return found
}

/**
 * Standard-markdown §6, FR-FMT-14 AC-9: a changed callout or mindmap in label form keeps the form. Of its source only
 * what changed is written again: the label line, the body's changed blocks, the list's changed items. When that doesn't
 * read back as `node` the block is rendered whole, and content a label can't hold (a bold word in the title, a type
 * without a word, a titled map, a map inside another block) is written in the old form: nothing the user wrote is lost.
 */
function labelPatch(original: PMNode | null, node: PMNode, raw: string | undefined): { text: string; node: PMNode } | null {
  const reads = (text: string | null, as: PMNode): { text: string; node: PMNode } | null => {
    if (text === null) return null
    try {
      const back = parse(text)
      if (back.blocks.length !== 1) return null
      const got = as.type.schema.nodeFromJSON(blockToPM(back.blocks[0].node, back.text))
      return JSON.stringify(comparable(got.toJSON())) === JSON.stringify(comparable(as.toJSON())) ? { text, node: as } : null
    } catch {
      return null
    }
  }
  // SM3: the label line of a new callout ends with two spaces, the line break other editors and Docs keep.
  const added = !original || !inLabelForm(original)
  const render = (n: PMNode) => {
    try {
      const md = renderBlock(pmToBlock(n.toJSON()), raw)
      return added && inLabelForm(n) && !isMap(n) ? md.replace(/^(> \*\*.*\*\*)(?:[ \t]*|\\)(?=\n|$)/, '$1  ') : md
    } catch { return null }
  }
  // A map without its list is the label and one empty item (D-3166).
  let as = node
  if (inLabelForm(node) && isMap(node) && node.childCount === 1) {
    const s = node.type.schema.nodes
    as = node.copy(node.content.addToEnd(s.bulletList.create({ spread: false }, s.listItem.create(null, s.paragraph.create()))))
  }
  const old = (j: JSONContent): JSONContent => ({
    ...j,
    ...(j.type === 'callout' && j.attrs ? { attrs: { ...j.attrs, form: 'obsidian' } } : {}),
    ...(j.content ? { content: j.content.map(old) } : {}),
  })
  return (original && raw !== undefined && inLabelForm(original) && inLabelForm(as) ? reads(labelSourcePatch(original, as, raw.replace(/\r\n/g, '\n')), as) : null)
    ?? (titled(as) ? null : reads(render(as), as))
    ?? (() => { const o = node.type.schema.nodeFromJSON(old(as.toJSON())); return reads(render(o), o) })()
}

const isMap = (n: PMNode) => String(n.attrs.calloutType).toLowerCase() === 'mindmap'
/** A callout whose type has no label word, or a map with a title: no label can hold it. */
const titled = (n: PMNode) => inLabelForm(n) && (isMap(n) ? n.child(0).content.size > 0 : labelWord(n.attrs.calloutType) === null)

function labelSourcePatch(original: PMNode, node: PMNode, raw: string): string | null {
  if (isMap(original) !== isMap(node) || titled(node)) return null
  const nl = raw.indexOf('\n')
  const first = nl < 0 ? raw : raw.slice(0, nl)
  if (isMap(node)) {
    const line = original.attrs.calloutMeta === node.attrs.calloutMeta ? first : setMindmapLayout(first + '\n- x', node.attrs.calloutMeta === 'spider' ? 'spider' : 'right').split('\n')[0]
    const at = nl + 1 + /^(?:[ \t]*\n)*/.exec(raw.slice(nl + 1))![0].length
    const list = raw.slice(at)
    const [a, b] = [original.childCount === 2 ? original.child(1) : null, node.childCount === 2 ? node.child(1) : null]
    if (!a || !b) return null
    const body = a.eq(b) ? list : listItemPatch(a, b, list)?.text ?? renderBlock(pmToBlock(b.toJSON()), list)
    return line + raw.slice(first.length, at) + body
  }
  const quote = markdownTree(raw).children[0]
  if (quote?.type !== 'blockquote') return null
  const head = /^( {0,3}>[ \t]?)\*\*.*\*\*([ \t]*\\?)$/.exec(first)
  if (!head) return null
  const sameHead = original.child(0).eq(node.child(0)) && original.attrs.calloutType === node.attrs.calloutType
  const line = sameHead ? first : head[1] + renderBlock({ type: 'paragraph', children: labelLine(node.toJSON()) }) + head[2]
  if (line.includes('\n')) return null
  // The source of each body block: the label's paragraph goes on as the first one when it is joined.
  const joined = !!original.attrs.joined
  if (joined !== !!node.attrs.joined) return null
  // A list's range can take in the quote's empty lines after it: they stand between the blocks.
  const spans = quote.children.slice(1).map((c) => {
    const [from, to] = [c.position!.start.offset!, c.position!.end.offset!]
    return [from, from + raw.slice(from, to).replace(/(?:\n[ \t>]*)+$/, '').length]
  })
  if (joined) spans.unshift([nl + 1, quote.children[0].position!.end.offset!])
  const [m, n] = [original.childCount - 1, node.childCount - 1]
  if (spans.length !== m) return null
  let p = 0
  while (p < m && p < n && original.child(p + 1).eq(node.child(p + 1))) p++
  let q = 0
  while (q < m - p && q < n - p && original.child(m - q).eq(node.child(n - q))) q++
  if (joined && p === 0 && (m - q < 1 || n - q < 1)) return null
  const inQuote = (md: string) => md.split('\n').map((l) => (l === '' ? '>' : `> ${l}`)).join('\n')
  const written = (k: number, from: number) => {
    const hint = from < raw.length ? raw.slice(from).replace(/^> ?/gm, '') : undefined
    const md = inQuote(renderBlock(pmToBlock(node.child(k + 1).toJSON()), hint).normalize('NFC'))
    // A block's range starts after its line's `> `; the joined text's starts at its line.
    return raw[from - 1] === '\n' || from === 0 ? md : md.replace(/^> /, '')
  }
  let out = line
  let at = first.length
  if (m - q - p === n - q - p) {
    for (let k = p; k < m - q; k++) {
      if (original.child(k + 1).eq(node.child(k + 1))) continue
      out += raw.slice(at, spans[k][0]) + written(k, spans[k][0])
      at = spans[k][1]
    }
  } else {
    const fresh = Array.from({ length: n - q - p }, (_x, k) => inQuote(renderBlock(pmToBlock(node.child(p + k + 1).toJSON())).normalize('NFC')))
    const lineEnd = (i: number) => i + /^[ \t]*/.exec(raw.slice(i))![0].length // a block's range leaves out its last spaces
    const before = p > 0 ? lineEnd(spans[p - 1][1]) : first.length
    out += raw.slice(at, before) + fresh.map((f) => `\n>\n${f}`).join('')
    at = m - q > p ? lineEnd(spans[m - q - 1][1]) : before
  }
  return out + raw.slice(at)
}

/**
 * The list `text` with another `marker`, every other byte kept (D-67). Deeper lists that had the same marker take the new
 * one too, unless two of them would then merge. `lead` is the indent before the first line when the other lines have it
 * too. Null when the result would read differently.
 */
function remarked(text: string, lead: string, marker: string): string | null {
  const before = readBlock(lead + text)
  const old = listMarker(text)
  if (before?.node.type !== 'list' || !old) return null
  const list = before.node
  for (const deep of [true, false]) {
    let out = text
    const mark = (list: List) => {
      for (const item of list.children) {
        const at = item.position!.start.offset! - lead.length
        const sign = at + (/^\d+/.exec(text.slice(at))?.[0].length ?? 0)
        if (text[sign] === old) out = out.slice(0, sign) + marker + out.slice(sign + 1) // one character: every offset stays
        if (deep) for (const c of item.children) if (c.type === 'list') mark(c)
      }
    }
    mark(list)
    if (listMarker(out) === marker && readBlock(lead + out)?.content === before.content) return out
  }
  return null
}

/** Re-mark lists that would merge with an adjacent same-marker list. Returns true if any changed. `apart`: a hidden
 *  separator already stands between the two (D-1020). */
function separateLists(items: Item[], eol: string, lead: (it: Item) => string, apart: (a: Item, b: Item) => boolean): boolean {
  let changed = false
  const markerOf = (it: Item | undefined) => {
    if (!it || !['bulletList', 'orderedList'].includes(it.node.type.name)) return null
    const m = it.text.match(LIST_MARKER)
    return m ? (m[1] ?? m[2]) : null
  }
  for (let k = 1; k < items.length; k++) {
    const a = items[k - 1]
    const b = items[k]
    if (a.node.type.name !== b.node.type.name || markerOf(a) === null || markerOf(a) !== markerOf(b) || apart(a, b)) continue
    // Prefer re-marking a block the user changed; otherwise the one that lost its original neighbours (the moved
    // one), so blocks away from the edit keep their bytes.
    // A list behind a hidden separator counts as staying there: another marker would make the separator show.
    const kept = (i: number) => {
      const near = (a: Item | undefined, b: Item | undefined) => (!a || !b || a.src === null || b.src === null ? 0 : apart(a, b) ? 3 : b.src === a.src + 1 ? 1 : 0)
      return near(items[i - 1], items[i]) + near(items[i], items[i + 1])
    }
    const [heldA, heldB] = [kept(k - 1) >= 3, kept(k) >= 3]
    let victimIndex = heldA !== heldB ? (heldA ? k : k - 1) : !b.unchanged ? k : !a.unchanged ? k - 1 : kept(k - 1) <= kept(k) ? k - 1 : k
    // FR-FMT-07 AC-15: a list holding an embed line keeps its marker (its embed line keeps its bytes); the other list
    // is re-marked, and when both hold one, the end-list comment separates them instead.
    const hasEmbed = (it: Item) => it.unchanged && /!\[\[/.test(it.text)
    if (hasEmbed(items[victimIndex])) {
      const other = victimIndex === k ? k - 1 : k
      if (hasEmbed(items[other])) continue
      victimIndex = other
    }
    const victim = items[victimIndex]
    const ordered = victim.node.type.name === 'orderedList'
    const taken = new Set([markerOf(items[victimIndex - 1]), markerOf(items[victimIndex + 1])])
    const marker = (ordered ? ['.', ')'] : ['-', '*', '+']).find((m) => !taken.has(m))
    if (!marker) continue
    // Only the marker changes (D-67): the list's other bytes, and those around it, stay as they are.
    const patched = remarked(victim.base, victim.asIs ? lead(victim) : '', marker)
    if (patched !== null) {
      victim.base = victim.text = patched
      changed = true
      continue
    }
    const hint = ordered ? `1${marker} x` : `${marker} x`
    victim.base = victim.text = fit(renderBlock(pmToBlock(victim.node.toJSON()), hint), eol)
    victim.hint = hint
    victim.unchanged = victim.asIs = false
    changed = true
  }
  return changed
}

export const END_LIST = '<!-- -->'

/**
 * Re-parse `out`: one block per item (ignoring separator comments we inserted); unchanged blocks byte-identical; and
 * every changed block reads back to the same editor content, so what the user saw is what the file means.
 */
function verify(out: string, items: Item[]): boolean {
  const after = parse(out)
  const blocks = withoutSeparators(after.blocks, items.map((i) => i.text))
  if (blocks.length !== items.length) return false
  return items.every((it, k) => {
    if (it.unchanged) return blocks[k].raw === it.text
    if (it.node.type.name === 'rawBlock') return true
    try {
      const reread = it.node.type.schema.nodeFromJSON(blockToPM(blocks[k].node, after.text))
      return JSON.stringify(comparable(reread.toJSON())) === JSON.stringify(comparable(it.node.toJSON()))
    } catch {
      return false
    }
  })
}

/**
 * Editor content in a form that ignores what saving legitimately normalizes: source bookkeeping (`srcIndex`),
 * verbatim inline pieces vs plain text, adjacent text runs, spaces / hard breaks at the edges of a textblock.
 */
export function comparable(json: JSONContent): JSONContent {
  const attrs = { ...(json.attrs ?? {}) }
  delete attrs.srcIndex
  // `spread` is only the blank lines between a list's items or an item's blocks. The editor doesn't show it, a split, a
  // join or a deletion can leave it where it can't be written, and the parser doesn't always read it back: a save is
  // never refused for it (FR-EDT-08; bug_v0190). Items, blocks, boxes and text are all compared.
  if (/^(bulletList|orderedList|listItem)$/.test(json.type ?? '')) delete attrs.spread
  // In a table cell a link's pipe is written `\|`; it is the same link (dialect §6).
  // A rendered block's link target is written in NFC (FR-FMT-12; issue #179): an NFD target is the same link.
  if (json.type === 'wikiLink' && typeof attrs.value === 'string') attrs.value = (attrs.href ? attrs.value : attrs.value.replace(/\\\|/g, '|')).normalize('NFC')
  if (json.type === 'wikiLink' && typeof attrs.href === 'string') attrs.href = attrs.href.normalize('NFC')
  if (json.type === 'hardBreak' && attrs.html == null) delete attrs.html // a table cell's `<br>` (D-3607)
  // A table without alignment reads back as one `null` per column.
  if (json.type === 'table' && Array.isArray(attrs.align) && attrs.align.every((a: unknown) => a === null)) attrs.align = null
  // A cell is compared as the line it is written on (D-3608): a list, and its tags shown as source, are the same content.
  if (json.type === 'tableCell' || json.type === 'tableHeader') {
    const line = comparable({ type: 'paragraph', content: cellInline(json.content ?? []) })
    for (const n of line.content ?? []) if (n.text) n.text = n.text.replace(/[ \t\n]*<\/?(?:h[1-6]|ul|ol|li)\b[^<>]*>[ \t\n]*/gi, (t) => t.trim().toLowerCase())
    return { type: json.type, content: [line] }
  }
  const out: JSONContent = { type: json.type }
  if (Object.keys(attrs).length) out.attrs = attrs
  // An e-mail address in text always reads back as a GFM autolink literal (`mailto:` link with the address as its
  // text), even when written `\@`; it is the same content as the typed text (bug_3d_fr_edt_08_email_in_body_saves).
  // `code` on a chip, a tag or a line break has no written form: the text around it carries it (D-3607, FR-EDT-08).
  const marks = json.marks?.filter((m) => !(m.type === 'code' && json.type !== 'text') && !(m.type === 'link' && json.text !== undefined && m.attrs?.href === `mailto:${json.text}`))
  if (marks?.length) out.marks = marks
  if (json.text !== undefined) out.text = json.text.replace(/\r\n/g, '\n').normalize('NFC')
  if (json.content) {
    let content: JSONContent[] = []
    for (const c of edgeSpacesOutside(json.content).map(comparable)) {
      const t = c.type === 'rawInline' ? { type: 'text', text: String(c.attrs?.source ?? ''), ...(c.marks ? { marks: c.marks } : {}) } : c
      const prev = content[content.length - 1]
      if (t.type === 'text' && prev?.type === 'text' && JSON.stringify(prev.marks ?? []) === JSON.stringify(t.marks ?? [])) prev.text += t.text!
      else content.push({ ...t })
    }
    if (['paragraph', 'heading', 'calloutTitle'].includes(json.type!)) content = trimTextblock(content)
    if (content.length) out.content = content
  }
  return out
}

function trimTextblock(content: JSONContent[]): JSONContent[] {
  const c = [...content]
  while (c.length && (c[0].type === 'hardBreak' || (c[0].type === 'text' && !c[0].text!.trim()))) c.shift()
  while (c.length && (c[c.length - 1].type === 'hardBreak' || (c[c.length - 1].type === 'text' && !c[c.length - 1].text!.trim()))) c.pop()
  if (c[0]?.type === 'text') c[0] = { ...c[0], text: c[0].text!.replace(/^[ \t\n]+/, '') }
  const l = c.length - 1
  if (c[l]?.type === 'text') c[l] = { ...c[l], text: c[l].text!.replace(/[ \t\n]+$/, '') }
  return c
}

/** Drop `<!-- -->` blocks that don't correspond to an item (i.e. that reconcile inserted). */
export function withoutSeparators<T extends string | { raw: string }>(blocks: T[], expected: string[]): T[] {
  const out: T[] = []
  let j = 0
  for (const b of blocks) {
    const raw = typeof b === 'string' ? b : b.raw
    if (raw === END_LIST && expected[j] !== END_LIST) continue
    out.push(b)
    j++
  }
  return out
}

function fit(s: string, eol: string): string {
  return fitEol(s.normalize('NFC'), eol)
}

function fitEol(s: string, eol: string): string {
  return eol === '\r\n' ? s.replace(/\r?\n/g, '\r\n') : s
}

/**
 * Put a loaded document into an editor. Editor plugins may normalize content on load (e.g. the table plugin adds
 * cells to ragged rows): any top-level block the editor changed by itself is replaced by a read-only raw block, so
 * opening a note can never rewrite it (normalization guard, FR-EDT-01 AC-2).
 */
export function attach(editor: Editor, loaded: Loaded): void {
  setContent(editor, loaded.json)
  const normalized = new Set<number>()
  editor.state.doc.forEach((n) => {
    const i = n.attrs.srcIndex as number | null
    if (i !== null && loaded.originals[i] && !n.eq(loaded.originals[i]!)) normalized.add(i)
  })
  if (!normalized.size) return
  loaded.json = {
    type: 'doc',
    content: (loaded.json.content ?? []).map((c) => {
      const i = c.attrs?.srcIndex as number | null
      return i !== null && normalized.has(i) ? { type: 'rawBlock', attrs: { source: loaded.doc.blocks[i].raw, kind: 'raw', srcIndex: i } } : c
    }),
  }
  for (const i of normalized) loaded.readonly.add(i)
  const pm = editor.schema.nodeFromJSON(loaded.json)
  pm.forEach((n) => {
    const i = n.attrs.srcIndex as number | null
    if (i !== null) loaded.originals[i] = n
  })
  setContent(editor, loaded.json)
}

// The parser already found tags with the same rules as the tag plugin, so skip the plugin's full re-scan for the
// load transaction (open-time cost, S2 perf probe). Loading is never an undo step.
function setContent(editor: Editor, json: JSONContent): void {
  editor.chain().setMeta('tagRules', true).setMeta('addToHistory', false).setContent(json, { emitUpdate: false }).run()
}
