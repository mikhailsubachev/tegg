// Lists and headings in a table cell (docs/contracts/tables.md §4; D-3608, FR-EDT-02 AC-41…AC-48). A cell holds
// paragraphs, headings and lists; its paragraphs are one per run of text, lines in them are `hardBreak` nodes.

import { Extension, type Editor } from '@tiptap/core'
import { joinTextblockBackward, joinTextblockForward } from '@tiptap/pm/commands'
import { closeHistory } from '@tiptap/pm/history'
import { InputRule, undoInputRule } from '@tiptap/pm/inputrules'
import { Fragment, type Node as PMNode, type ResolvedPos, type Schema } from '@tiptap/pm/model'
import { liftListItem, splitListItem } from '@tiptap/pm/schema-list'
import { EditorState, NodeSelection, Plugin, TextSelection, type Transaction } from '@tiptap/pm/state'
import { canJoin, findWrapping } from '@tiptap/pm/transform'

export type CellBlockKind = 'paragraph' | 'heading' | 'bulletList' | 'orderedList'
const KINDS = ['paragraph', 'heading', 'bulletList', 'orderedList']
export const isCellKind = (kind: string): kind is CellBlockKind => KINDS.includes(kind)

const isCell = (n: PMNode) => n.type.name === 'tableCell' || n.type.name === 'tableHeader'
const isList = (n: PMNode) => n.type.name === 'bulletList' || n.type.name === 'orderedList'

/** The depth of the table cell around `$p`; 0 outside a cell. */
export function cellDepth($p: ResolvedPos): number {
  for (let d = $p.depth; d > 0; d--) if (isCell($p.node(d))) return d
  return 0
}
/** The caret (or a text selection's start) in a cell: the cell's depth, else 0. */
export function inCell(state: { selection: EditorState['selection'] }): number {
  return state.selection instanceof TextSelection ? cellDepth(state.selection.$from) : 0
}
/** The depth of the innermost list item around `$p` inside its cell; 0 for none. */
function itemDepth($p: ResolvedPos): number {
  for (let d = $p.depth; d > 0 && !isCell($p.node(d)); d--) if ($p.node(d).type.name === 'listItem') return d
  return 0
}

// ------------------------------------------------------------------ what a cell may hold

/** Inline content with each line break of its source (`a\nb`) as a `hardBreak`: a cell is one line of the file. */
export function cellLinesOf(content: Fragment, schema: Schema): Fragment {
  const out: PMNode[] = []
  content.forEach((n) => {
    if (!n.isText || !n.text!.includes('\n')) { out.push(n); return }
    n.text!.split('\n').forEach((l, i) => {
      if (i) out.push(schema.nodes.hardBreak.create(null, null, n.marks.filter((m) => m.type.name !== 'code')))
      if (l) out.push(schema.text(l, n.marks))
    })
  })
  return Fragment.from(out)
}

/** `nodes` as blocks a cell (or an item in it) may hold: other blocks become text, neighbouring text one paragraph. */
export function cellContentOf(nodes: readonly PMNode[], schema: Schema, item = false): PMNode[] {
  const s = schema.nodes
  const lines = (text: string) => s.paragraph.create(null, text.split('\n').flatMap((l, i) => [...(i ? [s.hardBreak.create()] : []), ...(l ? [schema.text(l)] : [])]))
  const kids = (n: PMNode) => { const out: PMNode[] = []; n.forEach((c) => { out.push(c) }); return out }
  const flat = (n: PMNode): PMNode[] => {
    if (n.type === s.paragraph) return [n.copy(cellLinesOf(n.content, schema))]
    if (n.type === s.heading) return [(item ? s.paragraph.create(null, n.content) : n).copy(cellLinesOf(n.content, schema))]
    if (isList(n)) return [n.type.create(n.attrs, kids(n).map((li) => {
      const inside = cellContentOf(kids(li), schema, true)
      return li.type.create({ ...li.attrs, checked: null }, inside[0]?.type === s.paragraph ? inside : [s.paragraph.create(), ...inside])
    }))]
    if (n.type.spec.code) return [lines(n.textContent)]
    if (n.type === s.rawBlock) return [lines(String(n.attrs.source))]
    if (n.isTextblock) return [s.paragraph.create(null, cellLinesOf(n.content, schema))]
    return kids(n).flatMap(flat)
  }
  const out: PMNode[] = []
  for (const n of nodes.flatMap(flat)) {
    const last = out[out.length - 1]
    if (n.type === s.paragraph && last?.type === s.paragraph) out[out.length - 1] = last.copy(last.content.append(Fragment.from(s.hardBreak.create())).append(n.content))
    else out.push(n)
  }
  return out
}

/** The first step that brings `parent` (a cell or an item in it, content starting at `start`) to what it may hold. */
function tidy(tr: Transaction, parent: PMNode, start: number, schema: Schema): boolean {
  const s = schema.nodes
  const item = parent.type === s.listItem
  let pos = start
  for (let i = 0; i < parent.childCount; i++) {
    const n = parent.child(i)
    if (n.type === s.paragraph) {
      if (i > 0 && parent.child(i - 1).type === s.paragraph) {
        // The break goes in before the join, so a caret at either side stays on its line.
        tr.insert(pos + 1, s.hardBreak.create()).join(pos)
        return true
      }
    } else if (n.type === s.heading) {
      if (item) { tr.setNodeMarkup(pos, s.paragraph, null); return true }
    } else if (isList(n)) {
      let at = pos + 1
      for (let k = 0; k < n.childCount; k++) {
        const li = n.child(k)
        if ((li.attrs.checked ?? null) !== null) { tr.setNodeMarkup(at, undefined, { ...li.attrs, checked: null }); return true }
        if (tidy(tr, li, at + 1, schema)) return true
        at += li.nodeSize
      }
    } else {
      const to = cellContentOf([n], schema, item)
      tr.replaceWith(pos, pos + n.nodeSize, to.length || parent.childCount > 1 ? to : [s.paragraph.create()])
      return true
    }
    pos += n.nodeSize
  }
  return false
}

/** Keeps every changed cell to paragraphs, headings and lists, in the transaction's own undo step. */
const cellShape = new Plugin({
  appendTransaction(trs, old, state) {
    if (!trs.some((t) => t.docChanged)) return null
    const before = new Set<PMNode>()
    old.doc.forEach((n) => { before.add(n) })
    const tr = state.tr
    // Bounded, as a guard against a shape that no step brings nearer.
    for (let guard = 0; guard < 2000; guard++) {
      let hit = false
      tr.doc.forEach((top, offset) => {
        if (hit || before.has(top) || top.isTextblock || top.isAtom) return
        const look = (n: PMNode, pos: number): boolean => {
          if (hit) return false
          if (isCell(n)) { hit = tidy(tr, n, pos + 1, state.schema); return false }
          return !n.isTextblock
        }
        if (look(top, offset)) top.descendants((n, p) => look(n, offset + 1 + p))
      })
      if (!hit) break
    }
    return tr.docChanged ? tr : null
  },
})

// ------------------------------------------------------------------ the caret's line

/** Turns the line of the cell's text at the caret into `kind`; the caret must be in a block right in the cell. */
function turnLine(tr: Transaction, schema: Schema, kind: CellBlockKind, attrs: { level?: number; start?: number }): boolean {
  const s = schema.nodes
  const { $head } = tr.selection
  const d = cellDepth($head)
  if (!d || $head.depth !== d + 1 || !$head.parent.isTextblock) return false
  let pos = $head.before(d + 1)
  let caret = $head.parentOffset
  if ($head.parent.type === s.heading) {
    if (kind === 'heading' && $head.parent.attrs.level === attrs.level) return false
    tr.setNodeMarkup(pos, s.paragraph, null)
  } else {
    if (kind === 'paragraph') return false
    let [from, to] = [0, $head.parent.content.size]
    $head.parent.forEach((n, off) => {
      if (n.type !== s.hardBreak) return
      if (off < caret) from = off + 1
      else if (off < to) to = off
    })
    const size = $head.parent.content.size
    if (to < size) tr.delete(pos + 1 + to, pos + 2 + to).split(pos + 1 + to)
    if (from > 0) {
      tr.delete(pos + from, pos + 1 + from).split(pos + from)
      pos += from + 1
      caret -= from
    }
  }
  if (kind === 'heading') tr.setNodeMarkup(pos, s.heading, { level: attrs.level ?? 1 })
  else if (kind !== 'paragraph') {
    const range = tr.doc.resolve(pos + 1).blockRange()
    const wrap = range && findWrapping(range, s[kind], kind === 'orderedList' ? { start: attrs.start ?? 1 } : null)
    if (!range || !wrap) return false
    tr.wrap(range, wrap)
    const above = tr.doc.resolve(pos).nodeBefore
    const joins = above?.type === s[kind] && canJoin(tr.doc, pos)
    if (joins) tr.join(pos)
    pos += joins ? 0 : 2
    // After a join the item starts where the two lists met.
  }
  tr.setSelection(TextSelection.create(tr.doc, pos + 1 + caret))
  return true
}

/** AC-45: the caret's line, heading or item becomes `kind`; another list kind changes its list. False when it is that
 *  already or the caret isn't in a cell. `from…to` (the typed `/query`) is deleted in the same undo step. */
export function setCellBlock(editor: Editor, kind: CellBlockKind, o: { level?: number; from?: number; to?: number } = {}): boolean {
  if (!editor.isEditable || !inCell(editor.state)) return false
  const { schema } = editor
  const tr = closeHistory(editor.state.tr)
  const typed = o.from !== undefined && o.to !== undefined
  if (typed) tr.delete(o.from!, o.to!).setSelection(TextSelection.create(tr.doc, o.from!))
  else if (!tr.selection.empty) tr.setSelection(TextSelection.create(tr.doc, tr.selection.head)) // the caret's line alone
  const $f = tr.selection.$from
  const item = itemDepth($f)
  if (item && (kind === 'bulletList' || kind === 'orderedList')) {
    if ($f.node(item - 1).type.name !== kind) tr.setNodeMarkup($f.before(item - 1), schema.nodes[kind], kind === 'orderedList' ? { start: 1 } : null)
  } else {
    while (itemDepth(tr.selection.$from)) {
      // Each lift runs on a state of its own: the command reads positions of a document without steps before it.
      const lifted = liftListItem(schema.nodes.listItem)(EditorState.create({ doc: tr.doc, selection: tr.selection }), (t) => {
        for (const step of t.steps) tr.step(step)
        tr.setSelection(TextSelection.create(tr.doc, t.selection.head))
      })
      if (!lifted) break
    }
    turnLine(tr, schema, kind, { level: o.level ?? 1 })
  }
  if (!tr.docChanged) return false
  editor.view.dispatch(tr.scrollIntoView())
  return true
}

// ------------------------------------------------------------------ shortcuts (AC-43)

const LINE = '(?:^|\ufffc)'
/** `- `, `1. ` and `# ` at the start of a line of a cell's text. */
export function cellInputRules(schema: Schema): InputRule[] {
  const rule = (re: string, kind: CellBlockKind, attrs: (m: RegExpMatchArray) => { level?: number; start?: number }) =>
    new InputRule(new RegExp(`${LINE}${re}\\s$`), (state, match, start, end) => {
      const $s = state.doc.resolve(start)
      const d = cellDepth($s)
      if (!d || $s.depth !== d + 1 || $s.parent.type !== schema.nodes.paragraph) return null
      const after = match[0].startsWith('\ufffc')
      if (after ? $s.nodeAfter?.type !== schema.nodes.hardBreak : $s.parentOffset !== 0) return null
      const from = start + (after ? 1 : 0)
      const tr = state.tr.delete(from, end)
      tr.setSelection(TextSelection.create(tr.doc, from))
      return turnLine(tr, schema, kind, attrs(match)) ? tr.setMeta('appendedTransaction', state.tr) : null
    })
  return [
    rule('(#{1,6})', 'heading', (m) => ({ level: m[1].length })),
    rule('[-+*]', 'bulletList', () => ({})),
    rule('(\\d{1,9})[.)]', 'orderedList', (m) => ({ start: Number(m[1]) })),
  ]
}

// ------------------------------------------------------------------ keys (AC-44)

export const CellKeys = Extension.create({
  name: 'teggCellKeys',
  priority: 1002, // before the lists' and the table's own keys
  addProseMirrorPlugins: () => [cellShape],
  addKeyboardShortcuts() {
    const { editor } = this
    const caret = () => {
      const { selection } = editor.state
      return selection.empty && !(selection instanceof NodeSelection) && inCell(editor.state) ? selection.$from : null
    }
    const cell = (dir: 1 | -1) => () => {
      if (!inCell(editor.state) || !itemDepth(editor.state.selection.$from)) return false
      if (dir < 0) return editor.commands.goToPreviousCell() || true
      return editor.commands.goToNextCell() || editor.chain().addRowAfter().goToNextCell().run() || true
    }
    return {
      Enter: () => {
        if (!inCell(editor.state)) return false
        const { $from } = editor.state.selection
        const d = itemDepth($from)
        if (!d) return false
        const { listItem } = editor.schema.nodes
        const run = (c: ReturnType<typeof liftListItem>) => c(editor.state, editor.view.dispatch)
        if ($from.node(d).childCount === 1 && $from.parent.content.size === 0) return run(liftListItem(listItem))
        return run(splitListItem(listItem)) || true
      },
      'Shift-Enter': () => {
        const $c = caret()
        if ($c?.parent.type.name !== 'heading' || $c.parentOffset !== $c.parent.content.size) return false
        const tr = editor.state.tr.insert($c.after(), editor.schema.nodes.paragraph.create())
        editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, $c.after() + 1)).scrollIntoView())
        return true
      },
      Tab: cell(1),
      'Shift-Tab': cell(-1),
      Backspace: () => {
        const $c = caret()
        if (!$c || $c.parentOffset !== 0) return false
        const { state, view } = editor
        if (undoInputRule(state, view.dispatch)) return true
        const d = itemDepth($c)
        if ($c.parent.type.name === 'heading') view.dispatch(state.tr.setNodeMarkup($c.before(), editor.schema.nodes.paragraph, null).scrollIntoView())
        else if (d && $c.depth === d + 1 && $c.index(d) === 0) liftListItem(editor.schema.nodes.listItem)(state, view.dispatch)
        else if ($c.index($c.depth - 1) > 0) joinTextblockBackward(state, view.dispatch)
        return true // nothing leaves the cell
      },
      Delete: () => {
        const $c = caret()
        if (!$c || $c.parentOffset !== $c.parent.content.size) return false
        const { state, view } = editor
        let last = true
        for (let d = $c.depth - 1; d >= cellDepth($c); d--) if ($c.index(d) < $c.node(d).childCount - 1) last = false
        if (!last) joinTextblockForward(state, view.dispatch)
        return true
      },
    }
  },
})
