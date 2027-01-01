// Table editing (docs/contracts/tables.md §1; D-3607, FR-EDT-02 AC-29…AC-35): the row and column actions as one
// transaction each. A Markdown table is a plain grid whose first row is the header, with one alignment per column.

import { Extension } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as PMNode } from '@tiptap/pm/model'
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { CellSelection } from '@tiptap/pm/tables'
import { wikiLabel } from './schema'

export type TableAction =
  | 'addRowAbove' | 'addRowBelow' | 'moveRowUp' | 'moveRowDown' | 'duplicateRow' | 'clearRow' | 'deleteRow'
  | 'sortAscending' | 'sortDescending'
  | 'addColumnLeft' | 'addColumnRight' | 'moveColumnLeft' | 'moveColumnRight'
  | 'alignLeft' | 'alignCenter' | 'alignRight' | 'duplicateColumn' | 'clearColumn' | 'deleteColumn'
  | 'appendRow' | 'appendColumn'

type Align = 'left' | 'center' | 'right' | null
/** The table at the selection: its document position, the selected rows and columns (one each for a caret), its size. */
export type TableInfo = { pos: number; row: number; rowTo: number; column: number; columnTo: number; rows: number; columns: number; align: Align[] }

type Place = { row: number; column: number }
type Grid = PMNode[][]

const isCell = (n: PMNode) => n.type.name === 'tableCell' || n.type.name === 'tableHeader'
const width = (table: PMNode) => table.firstChild?.childCount ?? 0
const alignOf = (table: PMNode): Align[] => {
  const a = Array.isArray(table.attrs.align) ? (table.attrs.align as Align[]) : []
  return Array.from({ length: width(table) }, (_, i) => a[i] ?? null)
}
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i)

/** Document position of a cell (before it). */
function cellPos(table: PMNode, pos: number, at: Place): number {
  let p = pos + 1
  for (let r = 0; r < at.row; r++) p += table.child(r).nodeSize
  p++
  for (let c = 0; c < at.column; c++) p += table.child(at.row).child(c).nodeSize
  return p
}

/** The table, row and column around a resolved position in or right before a cell. */
function placeOf($p: ReturnType<PMNode['resolve']>): (Place & { pos: number; table: PMNode }) | null {
  for (let d = $p.depth; d > 0; d--) {
    if ($p.node(d).type.name !== 'tableRow') continue
    return { pos: $p.before(d - 1), table: $p.node(d - 1), row: $p.index(d - 1), column: $p.index(d) }
  }
  return null
}

export function tableInfo(state: EditorState): TableInfo | null {
  const sel = state.selection
  const cells = sel instanceof CellSelection
  const a = placeOf(cells ? sel.$anchorCell : sel.$from)
  const b = placeOf(cells ? sel.$headCell : sel.$to)
  if (!a || !b || a.pos !== b.pos) return null
  return {
    pos: a.pos, row: Math.min(a.row, b.row), rowTo: Math.max(a.row, b.row),
    column: Math.min(a.column, b.column), columnTo: Math.max(a.column, b.column),
    rows: a.table.childCount, columns: width(a.table), align: alignOf(a.table),
  }
}

export function canTableAction(state: EditorState, a: TableAction): boolean {
  const t = tableInfo(state)
  if (!t) return false
  switch (a) {
    case 'addRowAbove': case 'duplicateRow': case 'deleteRow': return t.row > 0
    case 'moveRowUp': return t.row > 1
    case 'moveRowDown': return t.row > 0 && t.rowTo < t.rows - 1
    case 'moveColumnLeft': return t.column > 0
    case 'moveColumnRight': return t.columnTo < t.columns - 1
    case 'deleteColumn': return t.columnTo - t.column + 1 < t.columns
    default: return true
  }
}

// ------------------------------------------------------------------ rebuilding

/** `state`'s transaction that gives the table at `pos` the cells `grid`; null when nothing changes. `place` tells where
 *  each old cell went (the selection stays in it), or is the cell the caret goes to. */
function rebuild(state: EditorState, pos: number, grid: Grid, align: Align[], place: Place | ((p: Place) => Place)): Transaction | null {
  const table = state.doc.nodeAt(pos)!
  const s = state.schema
  const rows = grid.map((cells, r) => {
    const type = r === 0 ? s.nodes.tableHeader : s.nodes.tableCell
    const old = table.maybeChild(r)
    const typed = cells.map((c) => (c.type === type ? c : type.create(c.attrs, c.content, c.marks)))
    return s.nodes.tableRow.create(old?.attrs ?? null, typed)
  })
  const same = rows.length === table.childCount && rows.every((r, i) => r.eq(table.child(i)))
  const kept = JSON.stringify(align) === JSON.stringify(alignOf(table))
  if (same && kept) return null
  const tr = closeHistory(state.tr)
  const sel = state.selection
  if (!same) tr.replaceWith(pos + 1, pos + 1 + table.content.size, rows)
  if (!kept) tr.setNodeMarkup(pos, undefined, { ...table.attrs, align })
  const now = tr.doc.nodeAt(pos)!
  if (tableInfo(state)?.pos !== pos) return tr // the caret is elsewhere: it stays there
  if (typeof place !== 'function') {
    tr.setSelection(TextSelection.near(tr.doc.resolve(cellPos(now, pos, place) + 1)))
  } else if (sel instanceof CellSelection) {
    // The same cells where they still stand together (a move), else the same places (a sort).
    const t = tableInfo(state)!
    const span = (from: number, to: number, went: (i: number) => number): [number, number] => {
      const at = range(from, to).map(went)
      const [lo, hi] = [Math.min(...at), Math.max(...at)]
      return hi - lo === to - from ? [lo, hi] : [from, to]
    }
    const [r0, r1] = span(t.row, t.rowTo, (row) => place({ row, column: t.column }).row)
    const [c0, c1] = span(t.column, t.columnTo, (column) => place({ row: t.row, column }).column)
    tr.setSelection(new CellSelection(tr.doc.resolve(cellPos(now, pos, { row: r0, column: c0 })), tr.doc.resolve(cellPos(now, pos, { row: r1, column: c1 }))))
  } else {
    const at = ($p: typeof sel.$from) => {
      const from = placeOf($p)!
      const cell = cellPos(now, pos, place(from))
      const [to, end] = [cell + ($p.pos - cellPos(table, pos, from)), cell + now.resolve(cell - pos - 1).nodeAfter!.nodeSize - 1]
      return tr.doc.resolve(to < end ? to : TextSelection.near(tr.doc.resolve(end), -1).head) // never into the next cell
    }
    tr.setSelection(TextSelection.between(at(sel.$anchor), at(sel.$head)))
  }
  return tr.scrollIntoView()
}

const gridOf = (table: PMNode): Grid => {
  const g: Grid = []
  table.forEach((row) => { const cells: PMNode[] = []; row.forEach((c) => { cells.push(c) }); g.push(cells) })
  return g
}

/** `list` with the items `from…to` moved so that the first of them stands at index `at` of the result. */
function moved<T>(list: T[], from: number, to: number, at: number): T[] {
  const part = list.slice(from, to + 1)
  const rest = [...list.slice(0, from), ...list.slice(to + 1)]
  return [...rest.slice(0, at), ...part, ...rest.slice(at)]
}

/** The transaction that puts rows (or columns) in `order` (old indexes); the selection stays in its cells. */
function reorder(state: EditorState, pos: number, order: number[], what: 'row' | 'column'): Transaction | null {
  if (order.every((x, i) => x === i)) return null
  const table = state.doc.nodeAt(pos)!
  const g = gridOf(table)
  const align = alignOf(table)
  const to = (i: number) => order.indexOf(i)
  return what === 'row'
    ? rebuild(state, pos, order.map((r) => g[r]), align, (p) => ({ ...p, row: to(p.row) }))
    : rebuild(state, pos, g.map((row) => order.map((c) => row[c])), order.map((c) => align[c]), (p) => ({ ...p, column: to(p.column) }))
}

export function moveTableRow(state: EditorState, pos: number, from: number, to: number): Transaction | null {
  const table = state.doc.nodeAt(pos)
  if (table?.type.name !== 'table' || from < 1 || to < 1 || from >= table.childCount || to >= table.childCount) return null
  return reorder(state, pos, moved(range(0, table.childCount - 1), from, from, to), 'row')
}

export function moveTableColumn(state: EditorState, pos: number, from: number, to: number): Transaction | null {
  const table = state.doc.nodeAt(pos)
  if (table?.type.name !== 'table' || from < 0 || to < 0 || from >= width(table) || to >= width(table)) return null
  return reorder(state, pos, moved(range(0, width(table) - 1), from, from, to), 'column')
}

/** The transaction of `a` at the selection; null when it isn't available or changes nothing. */
export function tableAction(state: EditorState, a: TableAction): Transaction | null {
  const t = tableInfo(state)
  if (!t || !canTableAction(state, a)) return null
  const { pos } = t
  const table = state.doc.nodeAt(pos)!
  const g = gridOf(table)
  const empty = state.schema.nodes.tableCell.createAndFill()!
  const rowsN = range(0, t.rows - 1)
  const colsN = range(0, t.columns - 1)
  const row = () => colsN.map(() => empty)
  const addRow = (at: number, column: number) => rebuild(state, pos, [...g.slice(0, at), row(), ...g.slice(at)], t.align, { row: at, column })
  /** `n` columns at `at`, from `cell(row, i)`. */
  const addColumns = (at: number, n: number, cell: (r: PMNode[], i: number) => PMNode, align: Align[], r: number) =>
    rebuild(state, pos, g.map((x) => [...x.slice(0, at), ...range(0, n - 1).map((i) => cell(x, i)), ...x.slice(at)]), [...t.align.slice(0, at), ...align, ...t.align.slice(at)], { row: r, column: at })
  const clear = (hit: (p: Place) => boolean) => rebuild(state, pos, g.map((x, r) => x.map((c, i) => (hit({ row: r, column: i }) ? empty : c))), t.align, (p) => p)
  const align = (to: Align) => {
    const cols = range(t.column, t.columnTo)
    const next = cols.every((c) => t.align[c] === to) ? null : to
    return rebuild(state, pos, g, t.align.map((x, c) => (cols.includes(c) ? next : x)), (p) => p)
  }
  switch (a) {
    case 'addRowAbove': return addRow(t.row, t.column)
    case 'addRowBelow': return addRow(t.rowTo + 1, t.column)
    case 'appendRow': return addRow(t.rows, 0)
    case 'moveRowUp': return reorder(state, pos, moved(rowsN, t.row, t.rowTo, t.row - 1), 'row')
    case 'moveRowDown': return reorder(state, pos, moved(rowsN, t.row, t.rowTo, t.row + 1), 'row')
    case 'duplicateRow': return rebuild(state, pos, [...g.slice(0, t.rowTo + 1), ...g.slice(t.row)], t.align, { row: t.rowTo + 1, column: t.column })
    case 'clearRow': return clear((p) => p.row >= t.row && p.row <= t.rowTo)
    case 'deleteRow': {
      const left = g.filter((_, r) => r < t.row || r > t.rowTo)
      return rebuild(state, pos, left, t.align, { row: Math.min(t.row, left.length - 1), column: t.column })
    }
    case 'addColumnLeft': return addColumns(t.column, 1, () => empty, [null], t.row)
    case 'addColumnRight': return addColumns(t.columnTo + 1, 1, () => empty, [null], t.row)
    case 'appendColumn': return addColumns(t.columns, 1, () => empty, [null], 0)
    case 'moveColumnLeft': return reorder(state, pos, moved(colsN, t.column, t.columnTo, t.column - 1), 'column')
    case 'moveColumnRight': return reorder(state, pos, moved(colsN, t.column, t.columnTo, t.column + 1), 'column')
    case 'duplicateColumn': return addColumns(t.columnTo + 1, t.columnTo - t.column + 1, (x, i) => x[t.column + i], t.align.slice(t.column, t.columnTo + 1), t.row)
    case 'clearColumn': return clear((p) => p.column >= t.column && p.column <= t.columnTo)
    case 'deleteColumn': {
      const keep = (_: unknown, c: number) => c < t.column || c > t.columnTo
      const align2 = t.align.filter(keep)
      return rebuild(state, pos, g.map((x) => x.filter(keep)), align2, { row: t.row, column: Math.min(t.column, align2.length - 1) })
    }
    case 'alignLeft': return align('left')
    case 'alignCenter': return align('center')
    case 'alignRight': return align('right')
    case 'sortAscending': return sorted(1)
    case 'sortDescending': return sorted(-1)
  }

  function sorted(dir: 1 | -1): Transaction | null {
    const texts = g.map((x) => cellText(x[t!.column]))
    const order = range(1, t!.rows - 1).sort((x, y) => {
      if (texts[x] === '' || texts[y] === '') return Number(texts[x] === '') - Number(texts[y] === '')
      return dir * compareCells(texts[x], texts[y])
    })
    return reorder(state, pos, [0, ...order], 'row')
  }
}

/** The caret at the start of the last selected cell in place of selected cells; null when none are selected. */
export function caretInCell(state: EditorState): Transaction | null {
  const s = state.selection
  return s instanceof CellSelection ? state.tr.setSelection(TextSelection.near(state.doc.resolve(s.$headCell.pos + 1))) : null
}

export function selectTableRow(state: EditorState, pos: number, row: number): Transaction | null {
  const table = state.doc.nodeAt(pos)
  if (table?.type.name !== 'table' || row < 0 || row >= table.childCount) return null
  const at = (column: number) => state.doc.resolve(cellPos(table, pos, { row, column }))
  return state.tr.setSelection(new CellSelection(at(0), at(width(table) - 1)))
}

export function selectTableColumn(state: EditorState, pos: number, column: number): Transaction | null {
  const table = state.doc.nodeAt(pos)
  if (table?.type.name !== 'table' || column < 0 || column >= width(table)) return null
  const at = (row: number) => state.doc.resolve(cellPos(table, pos, { row, column }))
  return state.tr.setSelection(new CellSelection(at(0), at(table.childCount - 1)))
}

// ------------------------------------------------------------------ sorting (AC-33)

/** A cell's shown text, without marks. */
function cellText(cell: PMNode): string {
  return cell.textBetween(0, cell.content.size, ' ', (leaf) => {
    if (leaf.type.name === 'wikiLink') return wikiLabel(String(leaf.attrs.value), !!leaf.attrs.embed)
    if (leaf.type.name === 'tag') return `#${leaf.attrs.value}`
    return leaf.type.name === 'rawInline' ? String(leaf.attrs.source) : ' '
  }).trim()
}

const MONEY = '(?:[€$£¥]|Kč|CZK|EUR|USD|GBP|%)'
const NUMBER = new RegExp(`^([-+]?)\\s*(?:${MONEY}\\s*)?([-+]?)\\s*(\\d(?:[\\d ., ]*\\d)?)(?:,-)?\\s*${MONEY}?$`, 'iu')

function numberOf(text: string): number | null {
  const m = NUMBER.exec(text)
  if (!m) return null
  let b = m[3]
  if (/^\d{1,3}(?: \d{3})+(?:[.,]\d+)?$/.test(b)) b = b.replaceAll(' ', '').replace(',', '.')
  else if (/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(b)) b = b.replaceAll(',', '')
  else if (/^\d{1,3}(?:(?:\.\d{3})+,\d+|(?:\.\d{3}){2,})$/.test(b)) b = b.replaceAll('.', '').replace(',', '.')
  else if (/^\d+(?:[.,]\d+)?$/.test(b)) b = b.replace(',', '.')
  else return null
  return Number(b) * (m[1] === '-' || m[2] === '-' ? -1 : 1)
}

function dateOf(text: string): number | null {
  const iso = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d))?.*)?$/.exec(text)
  const cs = iso ? null : /^(\d{1,2})\. ?(\d{1,2})\. ?(\d{4})(?: (\d{1,2}):(\d\d))?$/.exec(text)
  const [y, mo, d, h, mi, s] = iso ? iso.slice(1, 7) : cs ? [cs[3], cs[2], cs[1], cs[4], cs[5], undefined] : []
  if (!y || +mo! < 1 || +mo! > 12 || +d! < 1 || +d! > 31) return null
  return Date.UTC(+y, +mo! - 1, +d!, +(h ?? 0), +(mi ?? 0), +(s ?? 0))
}

const collator = new Intl.Collator('cs', { numeric: true, sensitivity: 'accent' })

/** Compares two cells' shown texts, ascending: numbers by value, then dates, then text in Czech order. */
export function compareCells(a: string, b: string): number {
  const key = (text: string): [number, number] => {
    const t = text.trim().replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/[\u2212\u2013]/g, '-')
    const n = numberOf(t)
    if (n !== null) return [0, n]
    const d = dateOf(t)
    return d !== null ? [1, d] : [2, 0]
  }
  const [x, y] = [key(a), key(b)]
  return x[0] - y[0] || x[1] - y[1] || (x[0] === 2 ? collator.compare(a.trim(), b.trim()) : 0)
}

// ------------------------------------------------------------------ keys (AC-34, AC-35)

/** ⏎ in a cell: the caret goes to the end of the cell below; in the last row it stays. False outside a cell. */
export function enterCell(state: EditorState, dispatch: (tr: Transaction) => void): boolean {
  const { $from } = state.selection
  let inCell = state.selection instanceof CellSelection
  for (let d = $from.depth; d > 0 && !inCell; d--) inCell = isCell($from.node(d))
  if (!inCell) return false
  const t = tableInfo(state)
  if (!t || state.selection instanceof CellSelection || t.rowTo + 1 >= t.rows) return true
  const table = state.doc.nodeAt(t.pos)!
  const cell = table.child(t.rowTo + 1).child(t.columnTo)
  const end = cellPos(table, t.pos, { row: t.rowTo + 1, column: t.columnTo }) + cell.nodeSize - 1
  dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(end), -1)).scrollIntoView())
  return true
}

/** ⌫, ⌦ and ⌘⌫ on selected cells. */
export const TableKeys = Extension.create({
  name: 'teggTableKeys',
  priority: 1001, // before TipTap's own, which deletes a table whose cells are all selected
  addKeyboardShortcuts() {
    const empty = () => {
      const { state, view } = this.editor
      if (!(state.selection instanceof CellSelection)) return false
      const t = tableInfo(state)
      if (!t) return false
      const blank = state.schema.nodes.tableCell.createAndFill()!
      const g = gridOf(state.doc.nodeAt(t.pos)!).map((x, r) => x.map((c, i) => (r >= t.row && r <= t.rowTo && i >= t.column && i <= t.columnTo ? blank : c)))
      const tr = rebuild(state, t.pos, g, t.align, (p) => p)
      if (tr) view.dispatch(tr)
      return true
    }
    const remove = () => {
      const { state, view } = this.editor
      if (!(state.selection instanceof CellSelection)) return false
      const t = tableInfo(state)
      if (!t) return false
      const allColumns = t.column === 0 && t.columnTo === t.columns - 1
      const allRows = t.row === 0 && t.rowTo === t.rows - 1
      if (allColumns && allRows) return this.editor.commands.deleteTable()
      if (allRows) { const tr = tableAction(state, 'deleteColumn'); if (tr) view.dispatch(tr); return true }
      if (!allColumns || t.rowTo === 0) return empty()
      // The header stays: the other selected rows go.
      const g = gridOf(state.doc.nodeAt(t.pos)!).filter((_, r) => r === 0 || r < t.row || r > t.rowTo)
      const tr = rebuild(state, t.pos, g, t.align, { row: Math.min(Math.max(1, t.row), g.length - 1), column: 0 })
      if (tr) view.dispatch(tr)
      return true
    }
    return { Backspace: empty, Delete: empty, 'Mod-Backspace': remove, 'Mod-Delete': remove }
  },
})
