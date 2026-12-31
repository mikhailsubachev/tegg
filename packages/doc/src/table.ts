// D-606 (AP-528; FR-EDT-02 AC-22): tables the editor can't edit losslessly are still shown as tables. `tableCells`
// splits a GFM table more leniently than GFM: a bare `|` inside `[[…]]` (an alias written without `\|`), a code span,
// an HTML tag or an escape doesn't end a cell. `displayTable` rewrites such a table, for display only, into a table every row of
// which has the header's width, with `\|` inside links; the line count is kept. The file is never changed by this.

import type { Heading, List, ListItem, Paragraph, PhrasingContent } from 'mdast'

export type TableAlign = 'left' | 'center' | 'right' | null
export type TableCells = { align: TableAlign[]; rows: string[][] }

/** A cell's inline children with each `<br>` tag as a `break` node (D-3607, FR-EDT-02 AC-36): a GFM cell is one line of
 *  source, so its line breaks are tags. `html` keeps the tag as it was written. */
export function cellBreaks<T extends { type: string }>(children: readonly T[]): T[] {
  return children.map((n) => {
    const x = n as unknown as { type: string; value?: string; children?: T[]; position?: unknown }
    if (x.type === 'html' && /^<br\s*\/?\s*>$/i.test(x.value ?? '')) return { type: 'break', html: x.value, ...(x.position ? { position: x.position } : {}) } as unknown as T
    return x.children ? { ...n, children: cellBreaks(x.children) } : n
  })
}

/** A heading or list tag of a cell (D-3608): only `start` on an `<ol>` may stand in it. */
const CELL_TAG = /^<(\/?)(h[1-6]|ul|ol|li)(?:\s+start="(\d{1,9})")?\s*>$/i
type Tag = { close: boolean; name: string; start: number | null }
function cellTag(n: PhrasingContent): Tag | null {
  const m = n.type === 'html' ? CELL_TAG.exec(n.value) : null
  if (!m || (m[3] !== undefined && (m[1] || m[2].toLowerCase() !== 'ol'))) return null
  return { close: m[1] === '/', name: m[2].toLowerCase(), start: m[3] === undefined ? null : Number(m[3]) }
}
/** A tag that separates words in a cell: a line break, a heading or a list (`excerpt.ts`; the core's twin does the same). */
export const isCellBreak = (html: string): boolean => /^<(?:br\s*\/?|\/?(?:h[1-6]|ul|ol|li)(?:\s[^<>]*)?)\s*>$/i.test(html)

export type CellBlock = Paragraph | Heading | List

/** Inline content without the spaces at its edges and without `<br>` tags on a side that meets a tag; null for none. */
function cellRun(run: PhrasingContent[], after: boolean, before: boolean): PhrasingContent[] | null {
  const kids = [...run]
  // Only what Markdown itself drops at a line's edge: a no-break space is text.
  const blank = (n: PhrasingContent | undefined) => n?.type === 'text' && /^[ \t\r\n]*$/.test(n.value)
  const goes = (n: PhrasingContent | undefined, tag: boolean) => blank(n) || (tag && n?.type === 'break')
  while (goes(kids[0], after)) kids.shift()
  while (goes(kids[kids.length - 1], before)) kids.pop()
  const z = kids.length - 1
  const [first, last] = [kids[0], kids[z]]
  if (first?.type === 'text') kids[0] = { ...first, value: first.value.replace(/^[ \t\r\n]+/, '') }
  if (last?.type === 'text') kids[z] = { ...last, value: (kids[z] as { value: string }).value.replace(/[ \t\r\n]+$/, '') }
  return kids.length ? kids : null
}

/** A cell's mdast children as blocks: text, headings and lists from its bare `<h1>`…`<h6>`, `<ul>`, `<ol>` and `<li>` tags
 *  (D-3608, FR-EDT-02 AC-41). Tags that don't match leave it one paragraph with all of it, the tags as `html` nodes. */
export function cellBlocks(children: PhrasingContent[]): CellBlock[] {
  const kids = cellBreaks(children)
  if (!kids.length) return []
  let i = 0
  /** The blocks up to the closing tag of `inside` (null: the cell's end); null when a tag doesn't belong there. */
  const read = (inside: 'li' | null): CellBlock[] | null => {
    const out: CellBlock[] = []
    let run: PhrasingContent[] = []
    const flush = (before: boolean) => {
      const c = cellRun(run, inside !== null || out.length > 0, before)
      run = []
      if (c) out.push({ type: 'paragraph', children: c })
    }
    for (; i < kids.length; i++) {
      const tag = cellTag(kids[i])
      if (!tag) { run.push(kids[i]); continue }
      if (tag.close) {
        if (tag.name !== inside) return null
        flush(true)
        return out
      }
      if (tag.name === 'li' || (inside && tag.name[0] === 'h')) return null
      flush(true)
      i++
      const b = tag.name[0] === 'h' ? heading(tag) : list(tag)
      if (!b) return null
      out.push(b)
    }
    if (inside) return null
    flush(false)
    return out
  }
  const heading = (open: Tag): Heading | null => {
    const from = i
    while (i < kids.length && !cellTag(kids[i])) i++
    const end = i < kids.length ? cellTag(kids[i])! : null
    if (!end?.close || end.name !== open.name) return null
    return { type: 'heading', depth: Number(open.name[1]) as Heading['depth'], children: cellRun(kids.slice(from, i), true, true) ?? [] }
  }
  const list = (open: Tag): List | null => {
    const items: ListItem[] = []
    for (; i < kids.length; i++) {
      const n = kids[i]
      const tag = cellTag(n)
      if (!tag && n.type === 'text' && n.value.trim() === '') continue
      if (tag?.close && tag.name === open.name) break
      if (!tag || tag.close || tag.name !== 'li') return null
      i++
      const inside = read('li')
      if (!inside) return null
      items.push({ type: 'listItem', spread: false, checked: null, children: inside as ListItem['children'] })
    }
    if (i >= kids.length || !items.length) return null
    const ordered = open.name === 'ol'
    return { type: 'list', ordered, start: ordered ? open.start ?? 1 : null, spread: false, children: items }
  }
  return read(null) ?? [{ type: 'paragraph', children: kids }]
}

/** `cellBlocks` as inline content with a `break` between lines, for places that draw a cell as text: a heading is bold,
 *  an item starts with `• ` or its number (AC-41). */
export function cellLines(children: PhrasingContent[]): PhrasingContent[] {
  const lines: PhrasingContent[][] = []
  const list = (l: List, depth: number) => l.children.forEach((item, k) => {
    const mark = `${'\u00a0\u00a0'.repeat(depth)}${l.ordered ? `${(l.start ?? 1) + k}. ` : '• '}`
    const [first, ...rest] = item.children as CellBlock[]
    const own = first?.type === 'paragraph' ? first.children : []
    lines.push([{ type: 'text', value: mark }, ...own])
    walk(first?.type === 'paragraph' ? rest : (item.children as CellBlock[]), depth + 1)
  })
  const walk = (blocks: CellBlock[], depth: number) => {
    for (const b of blocks) {
      if (b.type === 'list') list(b, depth)
      else if (b.type === 'paragraph') lines.push(b.children)
      else if (b.children.length) lines.push([{ type: 'strong', children: b.children }])
    }
  }
  walk(cellBlocks(children), 0)
  return lines.flatMap((l, i): PhrasingContent[] => (i ? [{ type: 'break' }, ...l] : l))
}

const DELIM = /^\s*:?-+:?\s*$/

/** The cells of one table line, trimmed; leading and trailing pipes are optional. */
export function splitRow(line: string): string[] {
  const cells: string[] = []
  let cur = ''
  let link = 0
  let code = 0
  let tag = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    // An HTML tag (`<span title="a|b">`) is one piece.
    if (tag) { cur += c; if (c === '>') tag = false; continue }
    if (code === 0 && c === '<' && /[A-Za-z/!]/.test(line[i + 1] ?? '')) { tag = true; cur += c; continue }
    if (c === '\\' && i + 1 < line.length) { cur += c + line[i + 1]; i++; continue }
    if (code === 0 && c === '[' && line[i + 1] === '[') { link++; cur += '[['; i++; continue }
    if (code === 0 && link > 0 && c === ']' && line[i + 1] === ']') { link--; cur += ']]'; i++; continue }
    if (c === '`') {
      let n = 1
      while (line[i + n] === '`') n++
      if (code === 0) code = n
      else if (code === n) code = 0
      cur += '`'.repeat(n)
      i += n - 1
      continue
    }
    if (c === '|' && link === 0 && code === 0) { cells.push(cur); cur = ''; continue }
    cur += c
  }
  cells.push(cur)
  const t = line.trim()
  if (t.startsWith('|')) cells.shift()
  if (t.endsWith('|') && !t.endsWith('\\|') && cells.length > 0) cells.pop()
  return cells.map((x) => x.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '')) // a no-break space is text
}

/** The table of `raw` (a block's source), or null when it isn't one (no delimiter row in line 2). */
export function tableCells(raw: string): TableCells | null {
  const lines = raw.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  if (lines.length < 2 || !lines[0].includes('|')) return null
  const delim = splitRow(lines[1])
  if (delim.length === 0 || !delim.every((d) => DELIM.test(d))) return null
  const align = delim.map((d): TableAlign => {
    const s = d.trim()
    const l = s.startsWith(':'), r = s.endsWith(':')
    return l && r ? 'center' : r ? 'right' : l ? 'left' : null
  })
  const rows = [lines[0], ...lines.slice(2)].map(splitRow)
  return { align, rows }
}

/** Every bare `|` left in a split cell (in a link, code span or tag) as `\|`, which GFM reads as part of the cell. */
const escapeLinks = (cell: string) => cell.replace(/\\?\|/g, (m) => (m === '|' ? '\\|' : m))

/** `raw` as a table GFM reads the same way `tableCells` does, or null when it isn't a table. */
export function displayTable(raw: string): string | null {
  const t = tableCells(raw)
  if (!t) return null
  const width = Math.max(t.align.length, ...t.rows.map((r) => r.length))
  const pad = (r: string[]) => [...r, ...Array.from({ length: width - r.length }, () => '')]
  const line = (r: string[]) => `| ${pad(r).map((c) => escapeLinks(c)).join(' | ')} |`
  const delim = pad(t.align.map((a) => (a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---'))).map((d) => d || '---')
  return [line(t.rows[0]), `| ${delim.join(' | ')} |`, ...t.rows.slice(1).map(line)].join('\n')
}

/** Whether GFM would read `raw` differently from `tableCells`: a bare `|` left in a cell (in a link, code span or tag),
 *  or a row whose width isn't the header's (the cases the editor can't edit losslessly). */
export function needsDisplayTable(raw: string): boolean {
  const t = tableCells(raw)
  if (!t) return false
  const w = t.align.length
  return t.rows.some((r) => r.length !== w || r.some((c) => /(^|[^\\])\|/.test(c)))
}

/** `text` with every table that `needsDisplayTable` rewritten by `displayTable`, for display; lines are kept. */
export function displayTables(text: string): string {
  return displayTablesAt(text).text
}

/** `displayTables`, with the 1-based first lines of the rewritten tables (the read view marks them read-only). */
export function displayTablesAt(text: string): { text: string; lines: number[] } {
  const at: number[] = []
  const lines = text.split('\n')
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!lines[i].includes('|')) continue
    let j = i + 2
    while (j < lines.length && lines[j].includes('|') && lines[j].trim() !== '') j++
    const raw = lines.slice(i, j).join('\n')
    if (!tableCells(raw)) continue
    if (needsDisplayTable(raw)) { lines.splice(i, j - i, ...displayTable(raw)!.split('\n')); at.push(i + 1) }
    i = j - 1
  }
  return { text: lines.join('\n'), lines: at }
}
