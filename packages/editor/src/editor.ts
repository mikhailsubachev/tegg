// `createEditor` (docs/contracts/ms3-shell.md §13.3): a TipTap editor on a note's source blocks (ADR 0002). Saving
// reconciles the body against the loaded file and takes the frontmatter from the last saved text, so unchanged
// blocks keep their bytes across any number of autosaves; `ensureIdentity` and `touchModified` run on each real
// change (FR-FMT-02 AC-5…AC-7, D-174). Pure TypeScript: no Tauri, no app imports (AR-03 AC-2).

import { Editor, Extension, type JSONContent } from '@tiptap/core'
import { Fragment, Mark, Slice, type Node as PMNode } from '@tiptap/pm/model'
import { undoInputRule } from '@tiptap/pm/inputrules'
import { EditorState, NodeSelection, Plugin, PluginKey, Selection, TextSelection, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { closeHistory, undoDepth } from '@tiptap/pm/history'
import { ensureIdentity, parse, setAttribute, touchModified } from '@tegg/doc'
import { embedSection, isAttachmentTarget, renderBlock, withEmbedMode, type EmbedMode } from '@tegg/doc'
import { conversionUnit as unitOf, replaceUnitWithEmbed, type ConvertUnit, type Doc } from '@tegg/doc'
import { embedValue, newQueryFence, toObsidianForm, unwrapMindmap, wrapMindmap } from '@tegg/doc'
import { outlineHeadingsOf, type OutlineHeading } from '@tegg/doc'
import type { Mapping } from '@tiptap/pm/transform'
import type { List } from 'mdast'
import { labelWord, pmToBlock } from './convert'
import { encodePath, moveText, standardize } from '@tegg/doc'
import { addedEmbed, addedWikiLink, chosenLink, isPending, markPending, pendingKey, pendingLinks, settlePending, standardOf, uiOfView } from './added'
import { htmlToMarkdown } from './html'
import { noteHref, type LinkChoice } from './links'
import { calloutFolds, chipAtCaret as chipAt, emptyNote, focusedMindmap, hintPlugin, isQueryCode, isQueryNode, linkTarget as linkParts, mindmapViews, PENDING_EMBED, presentation, QUERY_SOURCE_META, querySource, uiRefresh, type EditorUi } from './present'
import { TeggRules } from './rules'
import { cellContentOf, CellKeys, cellLinesOf, inCell, isCellKind, setCellBlock } from './cells'
import { canTableAction, caretInCell, moveTableColumn, moveTableRow, selectTableColumn, selectTableRow, tableAction, TableKeys, tableInfo, type TableAction, type TableInfo } from './tables'
import { teggExtensions, wikiLabel } from './schema'
import { protectMindmaps } from './protect'
import { attach, END_LIST, isUnwritten, loadDoc, queryWritesFit, reconcile, VerifyError, writtenItem, type Loaded } from './sourceDoc'

export type Now = () => string

export interface EditorOptions {
  text: string
  element?: HTMLElement
  now: Now
  newId: () => string
  /** Accessible name of the body (catalog text from the app; default `Note body`). */
  label?: string
  onChange?: (dirty: boolean) => void
  /** Called on every transaction (selection or content), for the app's menus and toolbar. */
  onUpdate?: () => void
  /** The selection moved (not by a content change). */
  onSelection?: () => void
  /** A clipboard image was pasted (FR-EDT-14 AC-5): the app shows its notice; nothing is inserted. */
  onImagePaste?: () => void
  extensions?: import('@tiptap/core').AnyExtension[]
  /** Presentation and interaction of chips, source blocks, checkboxes and the hint (the app's strings). */
  ui?: EditorUi
  /** 4F (D-421, D-422; ms4-embeds §7): show and edit only this part of the body. `null` = whole body; a heading
   *  text = that section without its heading line, recomputed after each `markSaved`. */
  section?: string | null
  /** 4F (D-428): ↑ on the first line / ↓ on the last line of a nested editor, and Esc. Return true when handled. */
  onLeave?(how: 'up' | 'down' | 'escape'): boolean
  /** 4F (D-428): ⏎ / ⌘↩ / `Display embed as…` on a selected block embed at `pos`. Return true when handled. */
  /** Slice P (FR-LNK-09 AC-6, AC-7): `preview` is ⌥Space on a selected embed or figure (D-928, D-938). */
  onEmbedKey?(pos: number, key: 'enter' | 'open' | 'displayAs' | 'preview'): boolean
  /** 5A-2 (ms5-tasks §11.3, D-494): false in `_templates/` notes and nested embed editors; `conversionUnit()` is then
   *  null. Default true. */
  convertible?: boolean
  /** Slice MM2 (mm-mindmap §6.6): false makes the editor read-only (ProseMirror `editable`); the mindmap map is then navigation only. Default true. */
  editable?: boolean
  /** 5A-2 (D-492): undo / redo of a conversion step. `afterUndo` runs after the undo applied; `beforeRedo` runs before
   *  the redo applies and returns the embed target to write, or false to cancel the redo. */
  conversion?: { afterUndo(r: ConversionRecord): void; beforeRedo(r: ConversionRecord): Promise<string | false> }
  /** 5A-2 (D-496): called before a user action removes block embeds (never for moves, undo, redo or conversions).
   *  Null removes at once; a promise defers the removal, which happens as one undo step only if it resolves true. */
  guardEmbedRemoval?(embeds: { pos: number; source: string }[]): Promise<boolean> | null
  /** 5A-2 (ms5-tasks §11.5): hint shown in an empty body, never saved (the Task card's `Add details…`). */
  emptyHint?: string
  /** Slice Q (v1-queries §3.2, R144): ⌘↩ on a selected query block at `pos` (the app opens its query editor). Return
   *  true when handled. Falls back to `ui.onQueryKey`. */
  onQueryKey?(pos: number, key: 'open'): boolean
  /** Slice AND-3 (android-edit §5.2, FR-MMP-02 AC-37, D-2516): every mindmap callout is a protected range (no caret
   *  inside it, every user edit narrowed to the text outside it). Default false; only the phone passes true. */
  protectMindmaps?: boolean
}

/** Slice Q (v1-queries §3.2, L5 `queryBlocks()`): a query block of the open editor. */
export type QueryBlockInfo = { pos: number; source: string; nested: boolean; draft: boolean }

/** 5A-2 (ms5-tasks §11.3): what a conversion step remembers for undo / redo. */
export type ConversionRecord = { path: string; created: string; type: string; title: string }

export interface TeggEditor {
  view: EditorView
  editor: Editor
  save(): Promise<string | null>
  markSaved(text: string): void
  reload(text: string): void
  readonlyBlocks(): number[]
  /** The text a save would write now, without saving (test hook `editor.text()`, §13.6). */
  text(): string
  dirty(): boolean
  historyDepth(): number
  /** ms3-shell §14.6 (3D): a committed frontmatter edit as one undo step, saved with the next save(). */
  applyFrontmatter(next: string): void
  /** Pending title (FR-EDT-01 AC-10): written as `title:` by the next save; null = unchanged. */
  setTitle(title: string | null): void
  /** Top-level blocks in the block selection (0-based, inclusive), or null (FR-EDT-13). */
  blockSelection(): { from: number; to: number } | null
  clearBlockSelection(): void
  /** A document position followed through every later edit (appended transactions too); `null` once the node
   *  starting there is deleted (FR-LNK-04 AC-7: the Create offer's chip, D-287). */
  trackPos(pos: number): () => number | null
  /** Top-level block index of the caret. */
  caretBlock(): number
  /** The next paste is literal text (⇧⌘V, FR-EDT-14 AC-2). */
  pastePlainNext(): void
  /** Re-renders chips after the app learnt new link resolutions. */
  refreshUi(): void
  /** Slice P (v1-previews §5.2, D-924): the caret right after the chip at `pos`, and the focus in the editor. */
  focusAfterChip(pos: number): void
  /** Slice P (§5.3): the link chip at `pos`, or null. */
  linkAt(pos: number): { target: string; fragment: string | null; alias: string | null } | null
  /** Slice P (§5.3, D-927): rewrites the chip at `pos` as `[[target|alias]]` (`[[target]]` without an alias), keeping
   *  its section, as one undo step; false without a link chip there, in a read-only editor, or when the target or text
   *  can't be written inside `[[…]]` (FR-FMT-07). Unchanged parts write nothing (FR-SYN-06). */
  editLink(pos: number, next: { target: string; alias: string | null }): boolean
  /** Slice P (D-209, D-928): the chip at the caret (selected, directly before, else directly after), or null. */
  chipAtCaret(): { pos: number; target: string; fragment: string | null } | null
  /** Markdown source of the selected blocks, or null without a block selection (FR-EDT-13 AC-5). */
  selectedSource(): string | null
  /** 4F (ms4-embeds §7): the block embed at the selection (one selected embed block, or a node selection), or null. */
  selectedEmbed(): { pos: number; index: number; source: string } | null
  /** 5A-2 (ms5-tasks §11.3): the conversion unit of the current selection, or null. */
  conversionUnit(): ConvertUnit | null
  /** Slice Q (v1-queries §3.2): the query blocks in document order (the app's `__TEGG_TEST__.queryBlocks()`). */
  queryBlocks(): QueryBlockInfo[]
  /** Slice OL (v1-outline §2): the outline of the current document, computed now: `outlineHeadings` of the text the
   *  editor shows plus, per heading, the position of the node that renders it and whether that is a heading node
   *  (`false`: a read-only block holds it; `pos` is that block). `version` changes with every doc-changing transaction. */
  outline(): { version: number; headings: OutlineHeading[]; pos: number[]; heading: boolean[] }
  /** `pos` from `outline()` at `version`, mapped through every later edit; null when that node was deleted or is no
   *  longer a heading (a stale row, R172 rule 9). */
  headingPos(version: number, pos: number): number | null
  /** Opens, as view state only, every folded callout that contains `pos` (R172 rule 3, D-159); writes nothing, no
   *  transaction. False when nothing was folded. */
  revealPos(pos: number): boolean
  /** A node decoration `data-outline-flash` (or, `attr`, `data-outline-fade`) on the node at `pos`; null clears it. A
   *  decoration only: no doc change, no history step, `dirty()` unchanged (R172 rule 7). */
  flash(pos: number | null, attr?: 'data-outline-flash' | 'data-outline-fade'): void
  /** D-1610, D-112: a function that returns `sel` mapped through every edit since this call; a deleted position maps to
   *  the end of the nearest preceding text block, else the start of the body. Null after `destroy()`. */
  followSelection(sel: { anchor: number; head: number }): () => { anchor: number; head: number } | null
  /** Slice OL (§3.3): `f` runs after each change of the document version (a doc-changing transaction, appended ones
   *  too, or a load); it must not dispatch. Returns the unsubscribe. */
  onVersion(f: () => void): () => void
  /** As `onVersion`, for changes of the blocks only, called after the change is in the state: a save or a reload that
   *  changes just the header doesn't count (D-3607). */
  onBlocks(f: () => void): () => void
  /** The table at the selection (tables.md §1); null outside a table. */
  tableInfo(): TableInfo | null
  commands: {
    turnInto(kind: string, opts?: { level?: number; calloutType?: string }): boolean
    /** Slice MM (mm-mindmap §3.2): switch the mindmap block holding the caret; false elsewhere. */
    mindmapView(view: 'map' | 'list'): boolean
    /** Slice MM2 (mm-mindmap §6.3, D-791): the layout of the mindmap block holding the caret or the focused map; false elsewhere or when already so. */
    mindmapLayout(layout: 'right' | 'spider'): boolean
    /** Slice MM (D-768): whether `Turn into › Mindmap` is offered for the current block or selection. */
    canTurnIntoMindmap(): 'yes' | 'disabled' | 'no'
    toggleMark(mark: 'bold' | 'italic' | 'strike' | 'code' | 'highlight'): boolean
    moveBlock(dir: 'up' | 'down'): boolean
    duplicateBlock(): boolean
    deleteBlocks(): boolean
    selectBlock(): boolean
    extendBlockSelection(dir: 'up' | 'down'): boolean
    selectBlockRange(from: number, to: number): boolean
    toggleChecklist(): boolean
    insertLink(target: LinkChoice): boolean
    insertTag(spelling: string): boolean
    /** ms4-links §5.3 (D-299): replaces the wikilink node at `pos` with `[[linkText]]` (no brackets given) as one step. */
    replaceLink(pos: number, linkText: string): boolean
    /** 4F (D-416): rewrites the block embed at `pos` with `withEmbedMode`, as one undo step. */
    setEmbedMode(pos: number, mode: EmbedMode | null): boolean
    /** 4F (D-426): replaces `from…to` with a block embed `![[linkText]]` (after the caret's block when it has other
     *  text, FR-EDT-03 AC-4), as one undo step. */
    insertEmbed(from: number, to: number, linkText: string): boolean
    /** 4F (D-428): selects the top-level block at `index` as a block. */
    selectBlockAt(index: number): boolean
    /** 5A-2 (ms5-tasks §11.3, D-490, D-492): replaces `unit` by its embed as one undo step; the embed's pos or false.
     *  `keepSelection` (D-689): the user moved on while the object was created, so their selection stays (mapped past
     *  the replaced blocks) and nothing scrolls; otherwise the embed is selected and scrolled into view. */
    convertUnit(unit: ConvertUnit, target: string, record: ConversionRecord, opts?: { keepSelection?: boolean }): number | false
    setUrlLink(href: string): boolean
    removeLink(): boolean
    /** `from`: the note the text was copied from; its relative paths then lead to the same files (slice SM-2). */
    pasteText(text: string, plain?: boolean, from?: string): boolean
    pasteHtml(html: string): boolean
    /** Table editing (tables.md §1, D-3607): one undo step; false when the action isn't available or changes nothing. */
    tableAction(a: TableAction): boolean
    canTableAction(a: TableAction): boolean
    selectTableRow(pos: number, row: number): boolean
    /** Selected cells give way to a caret in one of them (a row or column menu that ended without an action). */
    caretInCell(): boolean
    selectTableColumn(pos: number, column: number): boolean
    /** Moves one row or column to stand at index `to`; the header row neither moves nor is a target. */
    moveTableRow(pos: number, from: number, to: number): boolean
    moveTableColumn(pos: number, from: number, to: number): boolean
    insertBlock(kind: string, opts?: { level?: number }): boolean
    /** Replaces `from…to` (the typed `[[query` or `#tag`) with a link or tag, as its own undo step (FR-EDT-06 AC-6). */
    replaceWithLink(from: number, to: number, target: LinkChoice): boolean
    replaceWithTag(from: number, to: number, spelling: string): boolean
    /** new-object-menu §3 (D-2603, D-2631): replaces `from…to` (the typed `/` or `+` trigger and its query, inside one
     *  text block) with the link chip for `c` (D-184, `linkText`); the caret goes right after it. One undo step that
     *  leaves the text as it was before the trigger (the trigger and query don't come back); false when the range is
     *  not inside one text block. */
    insertObjectLink(from: number, to: number, c: LinkChoice): boolean
    /** Moves top-level blocks `from…to` before block `before` (drag, FR-EDT-01 AC-4, FR-EDT-13 AC-3). */
    moveBlocksTo(from: number, to: number, before: number): boolean
    /** Deletes `from…to` and turns the caret's block into / inserts `kind` after it (slash menu, FR-EDT-03 AC-4). */
    slashInsert(from: number, to: number, kind: string, opts?: { level?: number }): boolean
    setCalloutType(type: string): boolean
    /** Slice Q (v1-queries §3.2, FR-QRY-06 AC-9, AC-10): deletes `from…to` (the typed `/quer`) and inserts after the
     *  caret's block (in place of an empty paragraph) a query block `newQueryFence(name)`, or with `name: null` an
     *  empty `draft` block that is never written; the block is selected; one undo step. */
    insertQuery(from: number, to: number, name: string | null): boolean
    /** Slice Q (D-1471): removes the draft query block at `pos` without a history entry; false when there is none. */
    dropQueryDraft(pos: number): boolean
    undo(): boolean
    redo(): boolean
    /** Slice AND-3 (android-edit §5.1, FR-EDT-02 AC-27): the phone's formatting bar. Each is one undo step and
     *  `false` without effect. The caret's top-level paragraph or heading becomes a paragraph or a heading (R6). */
    setBlock(kind: 'paragraph' | 'heading', level?: 1 | 2 | 3): boolean
    /** A paragraph → a `- ` item; a bulleted item → a paragraph after its list; a checklist item → a bulleted item. */
    toggleBulletList(): boolean
    /** A paragraph → a `- [ ] ` item; a checklist item → a paragraph after its list; a bulleted item → a checklist
     *  item. A checklist item, never a Task (FR-TSK-11). */
    toggleChecklistBlock(): boolean
    /** Nests the caret's list item one level (Tab, FR-EDT-02 AC-17). */
    indent(): boolean
    /** Un-nests it (⇧Tab). */
    outdent(): boolean
    /** Inserts `[[` or `#` as typed text (a space before `#` after a non-space), so the suggestion plugins open. */
    insertTrigger(t: '[[' | '#'): boolean
  }
  destroy(): void
}

type Faults = { editorLoad?: boolean; verify?: boolean }
const faults = (): Faults => ((globalThis as { __TEGG_TEST__?: { faults?: Faults } }).__TEGG_TEST__?.faults ?? {})

/** prosemirror-history's meta key (`{ redo }` on undo and redo transactions). */
const HISTORY = 'history$'

/** 5A-2 (D-492): a conversion step: the documents and source models on both sides, for undo and redo. */
type Conversion = {
  /** null: a slice MM source step (wrap, unwrap, type change), which has no file of its own to follow. */
  record: ConversionRecord | null
  target: string
  before: PMNode
  after: PMNode
  loadedBefore: Loaded
  loadedAfter: Loaded
  state: 'done' | 'undone'
  pending: boolean
}

// ------------------------------------------------------------------------------------------------ block selection

type BlockSel = { anchor: number; head: number } | null
export const blockSelKey = new PluginKey<BlockSel>('teggBlockSelection')

const BlockSelection = Extension.create({
  name: 'teggBlockSelection',
  addProseMirrorPlugins() {
    return [
      new Plugin<BlockSel>({
        key: blockSelKey,
        state: {
          init: () => null,
          apply(tr, value) {
            const meta = tr.getMeta(blockSelKey) as BlockSel | undefined
            if (meta !== undefined) return meta
            if (!value) return null
            // Load bookkeeping (the saved frontmatter attribute) keeps it: a conversion's flushed save leaves the new embed
            // selected (FR-CNV-01 AC-7).
            if ((tr.docChanged && !tr.getMeta('teggLoad')) || tr.selectionSet) return null
            return value
          },
        },
        props: {
          decorations(state) {
            const sel = blockSelKey.getState(state)
            if (!sel) return null
            const from = Math.min(sel.anchor, sel.head)
            const to = Math.max(sel.anchor, sel.head)
            const decos: Decoration[] = []
            let pos = 0
            state.doc.forEach((n, _o, i) => {
              if (i >= from && i <= to) decos.push(Decoration.node(pos, pos + n.nodeSize, { 'data-block-selected': '' }))
              pos += n.nodeSize
            })
            return DecorationSet.create(state.doc, decos)
          },
        },
      }),
    ]
  },
})

// ------------------------------------------------------------------------------------------------ helpers

function blockPos(doc: PMNode, k: number): number {
  let pos = 0
  for (let i = 0; i < k; i++) pos += doc.child(i).nodeSize
  return pos
}

function topIndex(state: EditorState, pos?: number): number {
  const $p = state.doc.resolve(pos ?? state.selection.from)
  return $p.depth === 0 ? Math.min($p.index(0), state.doc.childCount - 1) : $p.index(0)
}

/** First text position inside top-level block `k` (or near it). */
function startOf(doc: PMNode, k: number): number {
  const pos = blockPos(doc, k)
  return TextSelection.near(doc.resolve(Math.min(pos + 1, doc.content.size))).from
}

/** Same node, ignoring `srcIndex` (load bookkeeping: a reloaded document numbers its blocks afresh, a live one doesn't). */
function sameIgnoringSrc(a: PMNode, b: PMNode): boolean {
  if (a.type !== b.type || a.text !== b.text || !Mark.sameSet(a.marks, b.marks) || a.childCount !== b.childCount) return false
  const keys = new Set([...Object.keys(a.attrs), ...Object.keys(b.attrs)])
  for (const k of keys) if (k !== 'srcIndex' && JSON.stringify(a.attrs[k]) !== JSON.stringify(b.attrs[k])) return false
  for (let i = 0; i < a.childCount; i++) if (!sameIgnoringSrc(a.child(i), b.child(i))) return false
  return true
}

const isEmptyParagraph = (n: PMNode) => n.type.name === 'paragraph' && n.content.size === 0

/**
 * D-689: `sel` (in `before`) carried over to `after`, which a conversion made from `before` by replacing some top-level
 * blocks and reloading the rest. The blocks are aligned from both ends, ignoring `srcIndex`; an empty paragraph of
 * `before` with no counterpart was dropped by the reload (it is never written, #64) and maps to where it was. A position
 * in an aligned block keeps its offset in it; a text selection with an end in a dropped paragraph becomes a caret in the
 * nearest text block (after that place first), never a selected block: the next keystroke would replace it. A node
 * selection is kept inside its aligned block. Null when the selection touches the replaced blocks or is not a text or
 * node selection (the caller then selects the embed).
 */
function keptSelection(before: PMNode, after: PMNode, sel: Selection): Selection | null {
  const nb = before.childCount
  const na = after.childCount
  // For each block of `before`: its block in `after`, or { at } (dropped: the index in `after` it stood before).
  const to: (number | { at: number } | undefined)[] = new Array(nb)
  let i = 0
  let j = 0
  for (; i < nb && j < na; i++) {
    if (sameIgnoringSrc(before.child(i), after.child(j))) to[i] = j++
    else if (isEmptyParagraph(before.child(i))) to[i] = { at: j }
    else break
  }
  for (let a = nb - 1, b = na - 1; a >= i; a--) {
    if (b >= j && sameIgnoringSrc(before.child(a), after.child(b))) to[a] = b--
    else if (isEmptyParagraph(before.child(a))) to[a] = { at: b + 1 }
    else break
  }
  const starts = (doc: PMNode) => { const s = [0]; doc.forEach((c) => s.push(s[s.length - 1] + c.nodeSize)); return s }
  const sa = starts(before)
  const sb = starts(after)
  // The block of `before` holding `p` (a position between blocks belongs to the one after it).
  const blockOf = (p: number) => { let k = 0; while (k < nb - 1 && sa[k + 1] <= p) k++; return k }
  const map = (p: number): { pos: number; exact: boolean } | null => {
    const k = blockOf(p)
    const t = to[k]
    if (t === undefined) return null
    return typeof t === 'number' ? { pos: sb[t] + (p - sa[k]), exact: true } : { pos: sb[t.at], exact: false }
  }
  if (sel instanceof NodeSelection) {
    const k = blockOf(sel.from)
    const t = to[k]
    return typeof t === 'number' && sel.to <= sa[k + 1] ? NodeSelection.create(after, sb[t] + (sel.from - sa[k])) : null
  }
  if (!(sel instanceof TextSelection)) return null
  const x = map(sel.anchor)
  const y = map(sel.head)
  if (!x || !y) return null
  if (x.exact && y.exact) return TextSelection.create(after, x.pos, y.pos)
  const $p = after.resolve(Math.min(y.pos, after.content.size))
  return Selection.findFrom($p, 1, true) ?? Selection.findFrom($p, -1, true)
}

function endOf(doc: PMNode, k: number): number {
  const pos = blockPos(doc, k) + doc.child(k).nodeSize
  return TextSelection.near(doc.resolve(Math.max(pos - 1, 0)), -1).from
}

/** The note a Tegg copy comes from (`data-tegg-source`, §3). */
const copiedFrom = (html: string): string | undefined => new DOMParser().parseFromString(html, 'text/html').querySelector('[data-tegg-source]')?.getAttribute('data-tegg-source') ?? undefined

const sizeOf = (nodes: PMNode[]) => nodes.reduce((n, x) => n + x.nodeSize, 0)

const SAFE_URL = /^(https?:\/\/|mailto:)/i

/** Markdown text → editor blocks, through the real @tegg/doc parser and the load path's lossless check, so a pasted
 *  block the editor can't write back is kept as a source block (FR-EDT-14 AC-1, ADR 0002). */
function markdownToNodes(md: string, schema: import('@tiptap/pm/model').Schema): PMNode[] {
  const loaded = loadDoc(md.replace(/\r\n?/g, '\n').normalize('NFC'), schema)
  if (!loaded.doc.blocks.length) return []
  return (loaded.json.content ?? []).map((json, i) => {
    const raw = () => schema.nodes.rawBlock.create({ source: loaded.doc.blocks[i].raw, kind: 'raw' })
    try {
      const { srcIndex: _s, ...attrs } = json.attrs ?? {}
      const n = schema.nodeFromJSON({ ...json, attrs })
      n.check()
      // The table plugin would add cells to a ragged table after insertion (normalization guard, FR-EDT-01 AC-2).
      if (n.type.name === 'table') {
        const widths = new Set<number>()
        n.forEach((row) => widths.add(row.childCount))
        if (widths.size > 1) return raw()
      }
      return n
    } catch {
      return raw()
    }
  })
}

/** Two adjacent top-level lists of one kind are one list in Markdown; after a paste, join them so the editor shows
 *  what the file will mean (otherwise ordered lists may have no marker left to keep them apart, D-67). */
function joinAdjacentLists(tr: Transaction): void {
  for (let again = true; again; ) {
    again = false
    let pos = 0
    for (let i = 0; i + 1 < tr.doc.childCount; i++) {
      const a = tr.doc.child(i)
      const b = tr.doc.child(i + 1)
      pos += a.nodeSize
      if (/List$/.test(a.type.name) && a.type === b.type && (a.attrs.srcIndex === null || b.attrs.srcIndex === null)) {
        tr.join(pos)
        again = true
        break
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ createEditor

/** Everything before the body (BOM and frontmatter). */
const headOf = (text: string): string => text.slice(0, parse(text).bodyStart)

export function createEditor(opts: EditorOptions): TeggEditor {
  if (typeof opts.section === 'string') return createSectionEditor(opts, opts.section)
  return createNoteEditor(opts)
}

/** 4F (D-421, D-422; ms4-embeds §7): an editor on one `#Heading` section of a file. It edits the file's frontmatter
 *  plus the section text with the note editor's own save path (source-preserving, D-54, D-55), and splices the result
 *  back between the untouched text before and after the section. */
function createSectionEditor(opts: EditorOptions, heading: string): TeggEditor {
  let full = opts.text
  const view = (text: string): { inner: string; before: string; after: string } => {
    const head = headOf(text)
    const s = embedSection(text, heading)
    const [from, to] = s.kind === 'heading' ? [s.from, s.to] : [head.length, text.length]
    return { inner: head + text.slice(from, to), before: text.slice(head.length, from), after: text.slice(to) }
  }
  let parts = view(full)
  const ed = createNoteEditor({ ...opts, section: null, text: parts.inner })
  const outer = (inner: string): string => {
    const head = headOf(inner)
    return head + parts.before + inner.slice(head.length) + parts.after
  }
  let lastInner: string | null = null
  return {
    ...ed,
    async save() {
      const out = await ed.save()
      lastInner = out
      return out === null ? null : outer(out)
    },
    text: () => outer(ed.text()),
    markSaved(text) {
      full = text
      const next = view(full)
      const computed = lastInner
      parts = next
      lastInner = null
      // A heading typed into the section ends it (D-422): the editor then shows the shorter section.
      if (computed !== null && computed !== next.inner) ed.reload(next.inner)
      else ed.markSaved(next.inner)
    },
    reload(text) {
      full = text
      parts = view(full)
      ed.reload(parts.inner)
    },
  }
}

function createNoteEditor(opts: EditorOptions): TeggEditor {
  if (faults().editorLoad) throw new Error('editor load failed (test fault, NFR-REL-03 AC-8)')
  let dirty = false
  let loading = false
  let pendingTitle: string | null = null
  let loaded: Loaded
  let lastSaved = opts.text
  // 4F: while a text is loaded the views are built twice (attach, then the fresh state); embeds mount only on the
  // second build, so the app's embed (and its nested editor) is created once per block.
  const ui: EditorUi | undefined = opts.ui && {
    ...opts.ui,
    ...(opts.emptyHint !== undefined ? { hint: opts.emptyHint } : {}),
    embed: opts.ui.embed && ((source, dom, getPos) => (loading ? PENDING_EMBED : opts.ui!.embed!(source, dom, getPos))),
    // Slice MM: the map is drawn once the document is loaded (the load's own node views are replaced right after).
    mindmap: opts.ui.mindmap && ((dom, ctl) => (loading ? null : opts.ui!.mindmap!(dom, ctl))),
    media: opts.ui.media && ((source, dom, getPos) => (loading ? PENDING_EMBED : opts.ui!.media!(source, dom, getPos))),
    // Slice Q: as embeds, the app's query block is mounted once the document is loaded.
    query: opts.ui.query && ((source, dom, ctl) => (loading ? PENDING_EMBED : opts.ui!.query!(source, dom, ctl))),
  }

  /** The `scrollAskKey` state the view last scrolled for (see `handleScrollToSelection`). */
  let scrolledFor: object = NO_SCROLL_ASK
  const editor = new Editor({
    element: opts.element ?? document.createElement('div'),
    extensions: teggExtensions([embedKeys(() => api), QueryGuard, ScrollAsk, MindmapKeys, CellKeys, TableKeys, TeggRules.configure({ ui: () => ui }), BlockSelection, ...(ui ? [presentation(ui)] : []), ...(opts.emptyHint !== undefined && !ui ? [emptyHint(opts.emptyHint)] : []), ...(opts.protectMindmaps ? [protectMindmaps(() => loading)] : []), ...(opts.extensions ?? [])]),
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
    editable: opts.editable ?? true,
    enableInputRules: false,
    enablePasteRules: false,
    injectCSS: false,
    editorProps: {
      attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': opts.label ?? 'Note body', spellcheck: 'true' },
      handlePaste: (view, event) => {
        if (inEmbedDom(view)) return true // 4F: a read-only embed's content takes no input (FR-EMB-03 AC-11)
        const dt = event.clipboardData
        if (!dt) return false
        const files = [...(dt.files ?? [])]
        const hasImage = files.some((f) => f.type.startsWith('image/')) || [...(dt.items ?? [])].some((i) => i.kind === 'file' && i.type.startsWith('image/'))
        const html = dt.getData('text/html')
        const plain = dt.getData('text/plain')
        if (inSourceBlock(view.state)) return true
        // 6A (FR-ATT-01 AC-1): files on the clipboard are added as media; an image wins over text (D-186 changed).
        if (files.length > 0 && opts.ui?.onFiles?.(files, view.state.selection.from)) return true
        if (hasImage && !plain && !html) {
          opts.onImagePaste?.()
          return true
        }
        if (plainNext) {
          plainNext = false
          return commands.pasteText(plain, true) || true
        }
        // Our own copies carry the Markdown source as text/plain; HTML from elsewhere is converted (FR-EDT-14 AC-3).
        if (html && !html.includes('data-tegg-copy')) return commands.pasteHtml(html) || true
        if (plain) return commands.pasteText(plain, false, /data-tegg-source=/.test(html) ? copiedFrom(html) : undefined) || true
        return false
      },
      handleTextInput: (view) => inSourceBlock(view.state) || inEmbedDom(view),
      // A DOM without layout (no Range.getClientRects, as jsdom) has nothing to scroll to.
      // Issue 112 b (D-255): only a transaction that asks for it scrolls the caret into view. ProseMirror also scrolls
      // when it puts its selection back after a focus (DOMObserver.flush, "the browser reset the selection"): that
      // moved a note off the scroll position Back had just restored.
      handleScrollToSelection: (view) => {
        if (typeof Range === 'undefined' || typeof Range.prototype.getClientRects !== 'function') return true
        const asked = scrollAskKey.getState(view.state) ?? NO_SCROLL_ASK
        if (asked === NO_SCROLL_ASK || asked === scrolledFor) return true
        scrolledFor = asked
        return false
      },
      // 4F (AP-349): a click on a block embed's frame (outside its controls and content) selects it as a block.
      handleClickOn: (view, _pos, node, nodePos, event, direct) => {
        const el = event.target as HTMLElement | null
        // D-606: a click on a read-only table (outside its links) selects it as a block, as a source block is.
        if (direct && node.type.name === 'rawBlock' && el?.closest?.('[data-table-readonly]') && !el.closest('a, [role="link"]')) {
          view.dispatch(view.state.tr.setMeta(blockSelKey, { anchor: view.state.doc.resolve(nodePos).index(0), head: view.state.doc.resolve(nodePos).index(0) }))
          return true
        }
        if (!direct || node.type.name !== 'rawBlock' || node.attrs.kind !== 'embed' || !opts.onEmbedKey) return false
        if (el?.closest?.('[data-embed-body], button, a, [role="menu"], [role="link"]')) return false
        const k = view.state.doc.resolve(nodePos).index(0)
        view.dispatch(view.state.tr.setMeta(blockSelKey, { anchor: k, head: k }))
        return true
      },
      // 4F (FR-EMB-03 AC-11): with the DOM selection inside an embed's own content (a read-only embed, or another
      // editor's), keys that would edit this document do nothing here.
      handleKeyDown: (view, event) => !formField(event) && inEmbedDom(view) && (event.key.length === 1 || ['Backspace', 'Delete', 'Enter', 'Tab'].includes(event.key)) && !event.metaKey && !event.ctrlKey,
      handleDOMEvents: {
        copy: (_v, event) => copyBlocks(event, false),
        cut: (v, event) => (inEmbedDom(v) ? (event.preventDefault(), true) : copyBlocks(event, true)),
        // A form field inside an embed (the Task card's date field, 5A-2) types normally.
        beforeinput: (v, event) => (formField(event) ? true : inEmbedDom(v) ? (event.preventDefault(), true) : false),
      },
    },
    onTransaction: ({ transaction }) => {
      followConversions(transaction)
      // `teggEmptyBlock` (D-1356): an empty paragraph added by a click below the last block isn't an edit; it has no
      // Markdown form (FR-EDT-01 AC-3), and a virtual Daily Note stays virtual until text is typed (D-322).
      if (transaction.docChanged && !loading && !transaction.getMeta('teggLoad') && !transaction.getMeta('teggEmptyBlock')) {
        dirty = true
        opts.onChange?.(true)
      }
      if (transaction.selectionSet && !transaction.docChanged) opts.onSelection?.()
      opts.onUpdate?.()
    },
  })
  // Slice MM2 (D-794): a link chip counts as its label in `textContent` (ProseMirror's `leafText`), so the caret
  // helpers that read an item's text see `Lisabon` for `[[Lisabon]]`. TipTap's node config has no `leafText`.
  editor.schema.nodes.wikiLink.spec.leafText = (n) => wikiLabel(String(n.attrs.value), !!n.attrs.embed)
  let plainNext = false
  const view = editor.view
  if (ui) uiOfView.set(view, ui)
  editor.registerPlugin(pendingLinks())
  // Bug v0.123 (FR-EDT-08): ProseMirror redraws the whole document when the document node's attributes change (its
  // view only updates in place for the same markup). The `frontmatter` attribute changes after every save (`modified:`,
  // `syncHead`) and with every panel edit (`applyFrontmatter`, its undo and redo), so each autosave destroyed and
  // rebuilt every block and node view of the note: query blocks, drawn a moment later, made the note jump while typing.
  // The document node has no DOM of its own to redraw, so its view takes the new attributes before the update.
  // A load still goes through ProseMirror's own update (`load`): its redraw replaces the node views made while loading.
  const updateState = view.updateState.bind(view)
  view.updateState = (state) => {
    const docView = (view as unknown as { docView?: { node: PMNode } | null }).docView
    const shown = docView?.node
    if (docView && shown && shown !== state.doc && shown.type === state.doc.type && !shown.sameMarkup(state.doc)) {
      docView.node = shown.type.create(state.doc.attrs, shown.content, state.doc.marks)
      updateState(state)
      // The redraw used to re-create every mindmap, which is how a map's root followed the note's title (FR-MMP-02 AC-2).
      view.dom.querySelectorAll<HTMLElement>('figure').forEach((f) => mindmapViews.get(f)?.redraw())
      return
    }
    updateState(state)
  }
  // Slice OL (D-1660, QA review): a folded callout opens when the selection reaches past its title (arrow keys, a
  // restored caret, a node selection), so the caret, an edit or a deletion never happens in hidden text. View state only.
  editor.registerPlugin(new Plugin({
    view: () => ({
      update: (v, prev) => {
        if (prev && prev.selection.eq(v.state.selection)) return
        const sel = v.state.selection
        const open = (pos: number) => {
          const dom = v.nodeDOM(pos) as HTMLElement | null
          const f = dom ? calloutFolds.get(dom) : undefined
          if (f?.folded) f.setFolded(false)
        }
        if (sel instanceof NodeSelection && sel.node.type.name === 'callout') open(sel.from)
        for (const $p of [sel.$from, sel.$to]) {
          for (let d = 1; d <= $p.depth; d++) {
            if ($p.node(d).type.name !== 'callout') continue
            // Inside the title (the callout's first child) the fold stays as it is.
            if (d < $p.depth && $p.index(d) === 0) continue
            open($p.before(d))
          }
        }
      },
    }),
  }))
  // 4F (FR-EMB-01 AC-9, D-419): a top-level paragraph that becomes a sole note embed is a block embed.
  editor.registerPlugin(new Plugin({
    appendTransaction: (trs, _old, state) => {
      if (loading || !trs.some((tr) => tr.docChanged) || trs.some((tr) => tr.getMeta('teggLoad'))) return null
      let tr: Transaction | null = null
      let pos = 0
      state.doc.forEach((n) => {
        const only = n.type.name === 'paragraph' && n.childCount === 1 ? n.firstChild! : null
        if (only && only.type.name === 'wikiLink' && only.attrs.embed && !only.marks.length) {
          tr ??= state.tr
          const at = tr.mapping.map(pos)
          // An embed just typed takes its final form (slice SM-2); one that was there keeps its own.
          const added = isPending(state, pos + 1) ? addedEmbed(ui, String(only.attrs.value)) : { source: `![[${String(only.attrs.value)}]]`, pending: false }
          const embed = state.schema.nodes.rawBlock.create({ source: added.source, kind: 'embed' })
          tr.replaceWith(at, at + n.nodeSize, embed)
          if (added.pending) tr.setMeta(pendingKey, { add: [at] })
          const after = at + embed.nodeSize
          // Typing goes on below the embed: at the end of the note in a new empty paragraph (never written).
          if (after >= tr.doc.content.size) tr.insert(after, state.schema.nodes.paragraph.create())
          tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1)))
        }
        pos += n.nodeSize
      })
      return tr
    },
  }))
  const tracked = new Set<{ pos: number | null }>()
  editor.registerPlugin(new Plugin({
    state: {
      init: () => null,
      apply: (tr: Transaction) => {
        if (tr.docChanged) for (const t of tracked) {
          if (t.pos === null) continue
          const r = tr.mapping.mapResult(t.pos, 1)
          t.pos = r.deletedAfter ? null : r.pos
        }
        return null
      },
    },
  }))

  // Slice OL (v1-outline §2): document versions and the mappings between them (every transaction, appended ones too). A
  // new state (a load) starts a new epoch: positions from before it are stale.
  let version = 0
  let loadVersion = 0
  let destroyed = false
  const maps: { v: number; map: Mapping }[] = []
  const versionListeners = new Set<() => void>()
  const versionChanged = () => { for (const f of versionListeners) { try { f() } catch { /* a listener's own fault */ } } }
  editor.registerPlugin(new Plugin({
    state: {
      init: () => { version++; loadVersion = version; maps.length = 0; versionChanged(); return null },
      apply: (tr: Transaction) => {
        if (tr.docChanged) {
          version++
          maps.push({ v: version, map: tr.mapping })
          if (maps.length > 2000) maps.splice(0, maps.length - 2000)
          versionChanged()
        }
        return null
      },
    },
  }))
  /** `pos` at document version `v`, mapped to now; null when a load (or a dropped mapping) lies between. */
  const mapFrom = (v: number, pos: number, assoc: 1 | -1): { pos: number; deleted: boolean; deletedAfter: boolean } | null => {
    if (v < loadVersion || v > version) return null
    if (v < version && (!maps.length || maps[0].v > v + 1)) return null
    let deleted = false
    let deletedAfter = false
    for (const m of maps) {
      if (m.v <= v) continue
      const r = m.map.mapResult(pos, assoc)
      if (r.deleted) deleted = true
      if (r.deletedAfter) deletedAfter = true
      pos = r.pos
    }
    return { pos, deleted, deletedAfter }
  }
  const flashKey = new PluginKey<{ pos: number; attr: string } | null>('teggOutlineFlash')
  editor.registerPlugin(new Plugin({
    key: flashKey,
    state: {
      init: () => null,
      apply: (tr: Transaction, cur: { pos: number; attr: string } | null) => {
        const meta = tr.getMeta(flashKey) as { pos: number; attr: string } | null | undefined
        if (meta !== undefined) return meta
        if (!cur || !tr.docChanged) return cur
        const r = tr.mapping.mapResult(cur.pos, 1)
        return r.deletedAfter ? null : { ...cur, pos: r.pos }
      },
    },
    props: {
      decorations: (state) => {
        const f = flashKey.getState(state)
        const n = f ? state.doc.nodeAt(f.pos) : null
        return f && n ? DecorationSet.create(state.doc, [Decoration.node(f.pos, f.pos + n.nodeSize, { [f.attr]: '' })]) : null
      },
    },
  }))

  // 5A-2 (D-492, D-496): a conversion's redo waits for the app (it recreates the file first); user actions that remove
  // block embeds wait for the app's removal guard.
  let conversions: Conversion[] = []
  let allowRedo: Conversion | null = null
  editor.registerPlugin(new Plugin({
    filterTransaction: (tr, state) => {
      if (loading || tr.getMeta('teggLoad')) return true
      // D-1885 (v1-views §13.3): a query block's write inside a container applies only when the save can patch the
      // fence's lines; otherwise nothing changes and `setSource` returns false (the app shows `query.saveFailed`).
      if (tr.getMeta(QUERY_SOURCE_META) && tr.docChanged && !queryWritesFit(loaded, tr.doc)) return false
      const h = tr.getMeta(HISTORY) as { redo: boolean } | undefined
      if (h?.redo && opts.conversion) {
        const c = conversions.find((x) => x.state === 'undone' && x.before.content.eq(state.doc.content) && x.after.content.eq(tr.doc.content))
        if (c && c.record) {
          if (allowRedo === c) { allowRedo = null; return true }
          if (!c.pending) {
            c.pending = true
            void opts.conversion.beforeRedo(c.record!).then((target) => {
              c.pending = false
              if (target === false || !editor.state.doc.content.eq(c.before.content)) return
              allowRedo = c
              editor.commands.redo()
              if (target !== c.target) retarget(c, target)
            }, () => { c.pending = false })
          }
          return false
        }
      }
      if (h || !tr.docChanged || !opts.guardEmbedRemoval || tr.getMeta('teggConvert') || tr.getMeta('teggGuardOk') || tr.getMeta('teggEmbedMode')) return true
      const removed = removedEmbeds(state.doc, tr)
      if (!removed.length) return true
      const ask = opts.guardEmbedRemoval(removed)
      if (!ask) return true
      void ask.then((ok) => {
        if (ok && editor.state.doc.eq(tr.before)) view.dispatch(tr.setMeta('teggGuardOk', true))
      }, () => {})
      return false
    },
  }))

  /** Undo / redo of a conversion step switches the source model, so unchanged blocks keep their bytes (D-492). */
  function followConversions(tr: Transaction) {
    const h = tr.getMeta(HISTORY) as { redo: boolean } | undefined
    if (!h || !conversions.length) return
    const doc = editor.state.doc
    if (!h.redo) {
      const c = conversions.find((x) => x.state === 'done' && x.before.content.eq(doc.content))
      if (!c) return
      c.state = 'undone'
      loaded = c.loadedBefore
      if (c.record) opts.conversion?.afterUndo(c.record)
    } else {
      const c = conversions.find((x) => x.state === 'undone' && x.after.content.eq(doc.content))
      if (!c) return
      c.state = 'done'
      loaded = c.loadedAfter
    }
  }

  /** FR-CNV-06 AC-2: after a redo, the embed names the file the app actually recreated (outside the history). */
  function retarget(c: Conversion, target: string) {
    const from = `![[${c.target}]]`
    const value = target.normalize('NFC')
    const tr = editor.state.tr
    editor.state.doc.descendants((n, pos) => {
      if (n.type.name === 'rawBlock' && n.attrs.kind === 'embed' && n.attrs.source === from) tr.setNodeMarkup(pos, undefined, { ...n.attrs, source: `![[${value}]]` })
      else if (n.type.name === 'wikiLink' && n.attrs.embed && n.attrs.value === c.target) tr.setNodeMarkup(pos, undefined, { ...n.attrs, value })
      return true
    })
    if (tr.docChanged) view.dispatch(tr.setMeta('addToHistory', false).setMeta('teggConvert', true))
  }

  /** D-496: the top-level block embeds `tr` deletes that don't reappear elsewhere (a move keeps them). */
  function removedEmbeds(doc: PMNode, tr: Transaction): { pos: number; source: string }[] {
    const left = new Map<string, number>()
    tr.doc.forEach((n) => {
      if (n.type.name === 'rawBlock' && n.attrs.kind === 'embed') left.set(String(n.attrs.source), (left.get(String(n.attrs.source)) ?? 0) + 1)
    })
    const out: { pos: number; source: string }[] = []
    let pos = 0
    doc.forEach((n) => {
      if (n.type.name === 'rawBlock' && n.attrs.kind === 'embed') {
        const source = String(n.attrs.source)
        const r = tr.mapping.mapResult(pos, 1)
        const kept = left.get(source) ?? 0
        if (r.deletedAfter && kept === 0) out.push({ pos, source })
        else if (kept > 0) left.set(source, kept - 1)
      }
      pos += n.nodeSize
    })
    return out
  }

  /** The parsed block behind each top-level node of the current text (null for nodes a save skips: empty lines). */
  function sourceBlocks(text: string): { doc: Doc; at: (Doc['blocks'][number] | null)[] } {
    const d = parse(text)
    const at: (Doc['blocks'][number] | null)[] = []
    let j = 0
    editor.state.doc.forEach((n) => {
      const src = n.attrs.srcIndex as number | null | undefined
      const original = typeof src === 'number' ? loaded.originals[src] : null
      if ((n.type.name === 'rawBlock' && n.attrs.draft) || (isUnwritten(n) && !original?.eq(n))) { at.push(null); return }
      while (j < d.blocks.length && d.blocks[j].raw === END_LIST && !(n.type.name === 'rawBlock' && n.attrs.source === END_LIST)) j++
      at.push(d.blocks[j++] ?? null)
    })
    return { doc: d, at }
  }

  /** The text offset of a document position: a list item's start inside lists, else its block's start. */
  function offsetAt(map: ReturnType<typeof sourceBlocks>, pos: number): number | null {
    const $p = editor.state.doc.resolve(pos)
    const k = $p.depth === 0 ? Math.min($p.index(0), editor.state.doc.childCount - 1) : $p.index(0)
    const b = map.at[k]
    if (!b) return null
    if (b.node.type !== 'list' || $p.depth < 2) return b.range[0]
    // The deepest list item around the position that only lists hold (not one in a quote), as the file has it.
    let d = 1
    for (let k = 2; k <= $p.depth && /^(listItem|.*List)$/.test($p.node(k).type.name); k++) if ($p.node(k).type.name === 'listItem') d = k
    if (d < 2) return b.range[0]
    const list = $p.node(1)
    const src = list.attrs.srcIndex as number | null
    const item = writtenItem(list, src !== null ? loaded.originals[src] ?? null : null, b.node as List, $p.before(d) - $p.before(1))
    return item ? item.position!.start.offset! : null
  }

  /** §11.3: the unit the caret, text selection or block selection converts (R51, D-490, D-493, D-494). */
  function conversionUnit(): ConvertUnit | null {
    if (opts.convertible === false || !editor.isEditable || inEmbedDom(view)) return null
    let text: string
    try { text = candidate() } catch { return null }
    const map = sourceBlocks(text)
    const s = blockSel()
    let from: number | null
    let to: number | null
    if (s) {
      const a = Math.min(s.anchor, s.head)
      const b = Math.max(s.anchor, s.head)
      const hit = map.at.slice(a, b + 1).filter((x) => x !== null)
      if (!hit.length) return null
      from = hit[0]!.range[0]
      to = hit[hit.length - 1]!.range[1]
    } else {
      from = offsetAt(map, editor.state.selection.from)
      to = offsetAt(map, editor.state.selection.to)
    }
    if (from === null || to === null) return null
    return unitOf(text, from, to)
  }

  /** §3: the copied HTML, with the note it comes from. */
  function copiedHtml(slice: Slice): string {
    const div = document.createElement('div')
    div.setAttribute('data-tegg-copy', '')
    const from = standardOf(ui)?.source
    if (from) div.setAttribute('data-tegg-source', from)
    div.innerHTML = editor.view.serializeForClipboard(slice).dom.innerHTML
    return div.outerHTML
  }

  /** §3: selected text holding links or pictures of the vault is copied as its Markdown, so its targets can follow it. */
  function copyText(event: ClipboardEvent, cut: boolean): boolean {
    const { selection, doc, schema } = editor.state
    if (!event.clipboardData || !standardOf(ui) || !(selection instanceof TextSelection) || selection.empty || blockSel() || inEmbedDom(view) || inSourceBlock(editor.state)) return false
    const { $from, $to, from, to } = selection
    let linked = false
    doc.nodesBetween(from, to, (n) => {
      if (['wikiLink', 'rawInline', 'rawBlock'].includes(n.type.name) || n.marks.some((m) => m.type.name === 'link' && noteHref(String(m.attrs.href)))) linked = true
      return !linked
    })
    if (!linked || $from.parent.type.spec.code) return false
    const part = $from.sameParent($to) ? schema.nodes.paragraph.create(null, $from.parent.cut($from.parentOffset, $to.parentOffset).content) : null
    const blocks: PMNode[] = []
    if (part) blocks.push(part)
    else doc.cut(from, to).forEach((n) => { blocks.push(n) })
    let md: string
    try { md = blocks.map((n) => (n.type.name === 'rawBlock' ? String(n.attrs.source) : renderBlock(pmToBlock(n.toJSON())))).join('\n\n') } catch { return false }
    event.clipboardData.setData('text/plain', md)
    event.clipboardData.setData('text/html', copiedHtml(selection.content()))
    event.preventDefault()
    if (cut && editor.isEditable) dispatch(editor.state.tr.deleteSelection().scrollIntoView())
    return true
  }

  function copyBlocks(event: ClipboardEvent, cut: boolean): boolean {
    const src = selectedSource()
    if (src === null) return copyText(event, cut)
    if (!event.clipboardData) return false
    const s = blockSel()!
    const from = Math.min(s.anchor, s.head)
    const to = Math.max(s.anchor, s.head)
    const start = blockPos(editor.state.doc, from)
    const end = blockPos(editor.state.doc, to) + editor.state.doc.child(to).nodeSize
    event.clipboardData.setData('text/plain', src)
    event.clipboardData.setData('text/html', copiedHtml(editor.state.doc.slice(start, end)))
    event.preventDefault()
    if (cut) commands.deleteBlocks()
    return true
  }

  function inSourceBlock(state: EditorState): boolean {
    const sel = state.selection
    if (sel instanceof NodeSelection && (sel.node.type.name === 'rawBlock' || isQueryCode(sel.node))) return true
    // Slice Q (D-1470): typing never edits a nested query fence.
    if (isQueryCode(sel.$from.parent) || isQueryCode(sel.$to.parent)) return true
    return false
  }

  /** Loads `text` into the editor with an empty history. */
  function load(text: string) {
    loading = true
    loaded = loadDoc(text, editor.schema)
    try { attach(editor, loaded) } finally { loading = false }
    conversions = [] // D-178: the history starts empty, and with it every conversion step
    // A fresh state: the load is never an undo step and the history starts empty (AP-122, D-178).
    const d = editor.state.doc
    const withHead = d.type.create({ ...d.attrs, frontmatter: headOf(text) }, d.content, d.marks)
    const fresh = EditorState.create({ doc: withHead, plugins: editor.state.plugins, selection: TextSelection.atStart(withHead) })
    // ProseMirror's own update: the new `frontmatter` attribute redraws the document, which replaces the node views
    // made while loading (embeds, media, mindmaps and query blocks are mounted by the app only after the load).
    updateState(fresh)
    dirty = false
  }
  load(opts.text)
  // Slice MM: the caret going into the text forgets the map that last had the focus (FR-UX-03 AC-15: the palette's
  // mindmap commands act on a focused map, or on the mindmap holding the caret, and nowhere else).
  view.dom.addEventListener('focusin', (e) => { if (!(e.target as Element | null)?.closest?.('[data-map-area]')) focusedMindmap.delete(view) })

  /** The frontmatter text in effect: the doc attribute (panel edits, §14.6), else the last saved text's. */
  function head(): string {
    const h = editor.state.doc.attrs.frontmatter as string | null
    return h ?? headOf(lastSaved)
  }

  function candidate(): string {
    const r = reconcile(loaded, editor.state.doc)
    const bodyStart = loaded.doc.bodyStart
    const body = r.text.slice(bodyStart)
    const h = head()
    const base = parse(h)
    let out = h + body
    if (!base.frontmatter && loaded.doc.frontmatter) out = r.text // never drop a frontmatter the file had
    if (pendingTitle !== null) {
      const cur = parse(out).frontmatter?.data?.title
      if (cur !== pendingTitle) out = setAttribute(parse(out), 'title', pendingTitle)
    }
    return out
  }

  /** The last compute's result and the frontmatter attribute it used (markSaved syncs the attribute, §14.6). */
  let computed: { out: string; head: unknown } | null = null

  function compute(): string | null {
    const next = candidate()
    if (next === lastSaved) return null
    computed = null
    // Invalid frontmatter is never rewritten automatically (NFR-REL-03); such notes open read-only in the app.
    if (parse(next).frontmatter?.error || parse(lastSaved).frontmatter?.error) return next
    const withId = ensureIdentity(parse(next), { now: opts.now(), newId: opts.newId })
    const out = touchModified(lastSaved, withId, opts.now())
    computed = { out, head: editor.state.doc.attrs.frontmatter }
    return out
  }

  /** Sets the frontmatter attribute outside the history (load bookkeeping, never an undo step or a change). */
  function syncHead(text: string) {
    const h = headOf(text)
    if (editor.state.doc.attrs.frontmatter === h) return
    view.dispatch(editor.state.tr.setDocAttribute('frontmatter', h).setMeta('addToHistory', false).setMeta('teggLoad', true))
  }

  /** A reload that changes no block (a rename, a newer header): only the frontmatter is taken, and the document stays as it
   *  is, with what the file can't hold: a space typed at a paragraph's end, a word still being composed, the caret
   *  (FR-EDT-01 AC-19, T1). The history starts empty as after any reload (D-178). */
  function reloadHead(text: string): boolean {
    const next = parse(text)
    if (!next.frontmatter && (loaded.doc.frontmatter || parse(head()).frontmatter)) return false
    let cur: string
    try { cur = candidate() } catch { return false }
    if (cur.slice(parse(cur).bodyStart) !== text.slice(next.bodyStart)) return false
    lastSaved = text
    pendingTitle = null
    computed = null
    conversions = []
    const { doc: d, selection, plugins, storedMarks } = editor.state
    const doc = d.type.create({ ...d.attrs, frontmatter: headOf(text) }, d.content, d.marks)
    view.updateState(EditorState.create({ doc, plugins, storedMarks, selection: Selection.fromJSON(doc, selection.toJSON()) }))
    dirty = false
    return true
  }

  /** The caret's text block, counted within top-level block `k`, and the offset in it: a list's nesting doesn't move it. */
  function textBlockAt(state: EditorState, k: number): { index: number; offset: number } | null {
    const { $from } = state.selection
    if (!$from.parent.isTextblock) return null
    if ($from.depth === 1) return { index: 0, offset: $from.parentOffset }
    const at = $from.before() - blockPos(state.doc, k) - 1
    let index = 0
    state.doc.child(k).descendants((n, pos) => { if (n.isTextblock && pos < at) index++; return !n.isTextblock })
    return { index, offset: $from.parentOffset }
  }
  /** Where text block `index` of top-level block `k` starts and ends; null when there is none. */
  function textBlockRange(doc: PMNode, k: number, index: number): { from: number; to: number } | null {
    const node = doc.child(k), base = blockPos(doc, k)
    if (node.isTextblock) return index === 0 ? { from: base + 1, to: base + 1 + node.content.size } : null
    let i = 0
    let out: { from: number; to: number } | null = null
    node.descendants((n, pos) => {
      if (n.isTextblock && i++ === index) out = { from: base + pos + 2, to: base + pos + 2 + n.content.size }
      return !n.isTextblock
    })
    return out
  }

  /** The spaces typed at the end of the caret's text block, where Markdown keeps none; null when there are none. */
  function spaceAtCaret(state: EditorState): { from: number; text: string } | null {
    const { empty, $from } = state.selection
    if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code || $from.parentOffset !== $from.parent.content.size) return null
    const text = /[ \t\u00a0]+$/.exec($from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc'))?.[0]
    return text ? { from: $from.pos - text.length, text } : null
  }

  /** A block's text with its text blocks on lines of their own, without the range `cut` (positions inside the block). */
  function blockText(node: PMNode, cut?: { from: number; length: number } | null): string {
    const part = (a: number, b: number) => node.textBetween(a, b, '\n', '\ufffc')
    return cut ? part(0, cut.from) + part(cut.from + cut.length, node.content.size) : part(0, node.content.size)
  }

  const dispatch = (tr: Transaction) => view.dispatch(tr)
  const ranTable = (tr: Transaction | null): boolean => {
    if (!tr || !editor.isEditable) return false
    dispatch(tr)
    return true
  }

  /** Source of the block selection: unchanged blocks as written in the file, others rendered (FR-EDT-13 AC-5). */
  function selectedSource(): string | null {
    const s = blockSel()
    if (!s) return null
    const from = Math.min(s.anchor, s.head)
    const to = Math.max(s.anchor, s.head)
    const out: string[] = []
    for (let k = from; k <= to; k++) {
      const n = editor.state.doc.child(k)
      const i = n.attrs.srcIndex as number | null
      if (i !== null && loaded.originals[i] && n.eq(loaded.originals[i]!)) out.push(loaded.doc.blocks[i].raw.replace(/\r\n/g, '\n'))
      else if (n.type.name === 'rawBlock') { if (!n.attrs.draft) out.push(String(n.attrs.source)) }
      else out.push(renderBlock(pmToBlock(n.toJSON())))
    }
    return out.join('\n\n')
  }
  const blockSel = (): BlockSel => blockSelKey.getState(editor.state) ?? null
  /** The top-level blocks a block command acts on: the block selection, else the caret's block. */
  const targetRange = (): [number, number] => {
    const s = blockSel()
    if (s) return [Math.min(s.anchor, s.head), Math.max(s.anchor, s.head)]
    const k = topIndex(editor.state)
    return [k, k]
  }

  // ---------------------------------------------------------------------------------------------- slice MM

  const isMindmap = (n: PMNode | null | undefined) => !!n && n.type.name === 'callout' && String(n.attrs.calloutType).toLowerCase() === 'mindmap'
  /** mm-mindmap §1.3, §3.2: replace top-level blocks `from…to` with Markdown made by @tegg/doc, as one undo step whose
   *  source model is the result, so every byte the step didn't make is written back unchanged (as a conversion, D-492). */
  function sourceStep(from: number, to: number, make: (raws: string[], gaps: string[]) => string, caret?: (doc: PMNode) => number | null): boolean {
    let text: string
    try { text = candidate() } catch { return false }
    const map = sourceBlocks(text)
    const hit = map.at.slice(from, to + 1)
    if (hit.some((b) => b === null)) return false
    const bs = hit as Doc['blocks']
    const gaps = bs.slice(1).map((b, i) => text.slice(bs[i].range[1], b.range[0]))
    const next = text.slice(0, bs[0].range[0]) + make(bs.map((b) => b.raw), gaps) + text.slice(bs[bs.length - 1].range[1])
    const loadedNext = loadDoc(next, editor.schema)
    const content = editor.schema.nodeFromJSON(loadedNext.json).content
    const before = editor.state.doc
    const tr = closeHistory(editor.state.tr).replaceWith(0, before.content.size, content)
    const at = caret?.(tr.doc) ?? null
    tr.setSelection(at === null ? TextSelection.near(tr.doc.resolve(Math.min(blockPos(tr.doc, Math.min(from, tr.doc.childCount - 1)) + 1, tr.doc.content.size))) : TextSelection.near(tr.doc.resolve(at)))
    const loadedBefore = loaded
    loaded = loadedNext
    conversions = conversions.filter((c) => c.state === 'done')
    conversions.push({ record: null, target: '', before, after: tr.doc, loadedBefore, loadedAfter: loadedNext, state: 'done', pending: false })
    dispatch(tr.setMeta('teggConvert', true).scrollIntoView())
    dispatch(closeHistory(editor.state.tr))
    return true
  }
  /** D-768: `Mindmap` in `Turn into` for one list, one paragraph or heading, or a selection of only those text blocks. */
  function mindmapOffer(): 'yes' | 'disabled' | 'no' {
    const s = blockSel()
    const doc = editor.state.doc
    const [a, b] = s ? [Math.min(s.anchor, s.head), Math.max(s.anchor, s.head)] : [topIndex(editor.state), topIndex(editor.state)]
    const kinds = []
    for (let k = a; k <= b; k++) kinds.push(doc.child(k).type.name)
    const text = (t: string) => t === 'paragraph' || t === 'heading'
    const list = (t: string) => t === 'bulletList' || t === 'orderedList'
    if (kinds.length === 1) return text(kinds[0]) || list(kinds[0]) ? 'yes' : 'no'
    if (kinds.every(text)) return 'yes'
    if (kinds.every((t) => text(t) || list(t))) return 'disabled'
    return 'no'
  }

  /** Slice P (D-927, D-184): the chip at `pos` with a new target and link text, its section kept; one undo step. */
  const editLinkAt = (pos: number, next: { target: string; alias: string | null }): boolean => {
    // A type move or the merge dialog holds the note read-only (D-804, FR-SYN-03 AC-13): no edit reaches the text.
    if (!editor.isEditable) return false
    const node = editor.state.doc.nodeAt(pos)
    const cur = linkAtPos(editor.state.doc, pos)
    if (!node || !cur || cur.embed) return false
    const target = next.target.trim().normalize('NFC')
    const text = next.alias?.trim().normalize('NFC') || null
    // FR-FMT-07: a value that wouldn't parse back to the same target and text isn't written.
    if (!target || UNWRITABLE.test(target) || (text !== null && UNWRITABLE.test(text))) return false
    const same = (a: string | null, b: string | null) => (a ?? '').normalize('NFC') === (b ?? '').normalize('NFC')
    const { target: t0, fragment: f0 } = linkParts(target)
    const keep = target.includes('#') ? f0 : cur.fragment
    if (same(t0, cur.target) && same(keep, cur.fragment) && same(text, cur.alias)) return true
    const frag = target.includes('#') || cur.fragment === null ? '' : `#${cur.fragment}`
    const value = `${target}${frag}${text ? `|${text}` : ''}`
    if (node.attrs.href) return relink(pos, node, value, same(t0, cur.target) ? String(node.attrs.href).replace(/#.*$/, '') : null, keep, text)
    dispatch(editor.state.tr.replaceWith(pos, pos + node.nodeSize, editor.schema.nodes.wikiLink.create({ ...node.attrs, value }, null, node.marks)))
    return true
  }
  /** Standard-markdown-writing §4: a standard link stays one (D-3210 for the old form): the same path with another
   *  text or section, or the path of its new target; `[[…]]` until the app knows that target. */
  const relink = (pos: number, node: PMNode, value: string, path: string | null, fragment: string | null, text: string | null): boolean => {
    const tr = editor.state.tr
    const shown = text ?? (path === null ? null : ui?.resolve(linkParts(value).target)?.title ?? linkParts(value).target.split('/').pop()!.replace(/\.md$/i, ''))
    const nodes = path !== null && shown
      ? [editor.schema.nodes.wikiLink.create({ embed: false, value: `${value.split('|')[0]}|${shown}`, href: path + (fragment ? `#${encodePath(fragment)}` : '') }, null, node.marks)]
      : addedWikiLink(ui, editor.schema, value, false, editor.state.doc.resolve(pos), node.marks).nodes
    dispatch(markPending(ui, tr.replaceWith(pos, pos + node.nodeSize, nodes)))
    return true
  }
  const commands: TeggEditor['commands'] = {
    turnInto(kind, o = {}) {
      const [from, to] = targetRange()
      const doc = editor.state.doc
      for (let k = from; k <= to; k++) if (doc.child(k).type.name === 'rawBlock') return false
      const node = doc.child(from)
      // Slice MM (D-767): wrap in a mindmap, or unwrap one, at the source level so the list keeps its bytes.
      if (kind === 'mindmap') {
        if (mindmapOffer() !== 'yes') return false
        return sourceStep(from, to, (raws, gaps) => wrapMindmap(raws, gaps), (d) => startOf(d, from))
      }
      if (from === to && isMindmap(node) && (kind === 'bulletList' || kind === 'orderedList' || kind === 'checklist')) {
        return sourceStep(from, from, ([raw]) => unwrapMindmap(raw, kind))
      }
      const start = blockPos(doc, from)
      const end = blockPos(doc, to) + doc.child(to).nodeSize
      const textSel = () => editor.chain().setTextSelection({ from: startOf(doc, from), to: endOf(doc, to) })
      if (kind === 'callout') {
        if (from === to && node.type.name === 'callout') {
          if (!o.calloutType) return false
          if (String(node.attrs.calloutType).toLowerCase() === o.calloutType) return false
          // D-767 (W7, W10): to or from `mindmap` only the type in the title line changes.
          if (isMindmap(node) || o.calloutType === 'mindmap') {
            const type = o.calloutType
            return sourceStep(from, from, ([raw]) => toObsidianForm(raw, type))
          }
          dispatch(editor.state.tr.setNodeMarkup(start, undefined, { ...node.attrs, calloutType: o.calloutType }))
          return true
        }
        if (from !== to || !node.isTextblock) return false
        const s = editor.schema
        const callout = s.nodes.callout.create({ calloutType: o.calloutType ?? 'note', form: labelWord(o.calloutType ?? 'note') ? 'label' : 'obsidian', fold: '', joined: false, srcIndex: node.attrs.srcIndex }, [s.nodes.calloutTitle.create(null, node.content)])
        const tr = editor.state.tr.replaceWith(start, end, callout)
        tr.setSelection(TextSelection.near(tr.doc.resolve(start + 2)))
        dispatch(tr)
        return true
      }
      // Lists and quotes of several blocks become one list / quote (FR-EDT-13 AC-4).
      const c = textSel()
      // The converted block keeps its source position, so the gaps around it keep their bytes (FR-EDT-01 AC-6).
      const src = node.attrs.srcIndex as number | null
      const keepSrc = (ok: boolean) => {
        if (!ok || src === null) return ok
        const st = editor.state
        if (from >= st.doc.childCount) return ok
        const n = st.doc.child(from)
        if (n.attrs.srcIndex === null && 'srcIndex' in n.attrs) {
          dispatch(st.tr.setNodeMarkup(blockPos(st.doc, from), undefined, { ...n.attrs, srcIndex: src }).setMeta('appendedTransaction', st.tr).setMeta('addToHistory', true))
        }
        return ok
      }
      switch (kind) {
        case 'paragraph': return keepSrc(c.setParagraph().run())
        case 'heading': return keepSrc(c.setHeading({ level: (o.level ?? 1) as 1 }).run())
        case 'bulletList': return node.type.name === 'bulletList' && from === to ? false : keepSrc(c.toggleBulletList().run())
        case 'orderedList': return keepSrc(c.toggleOrderedList().run())
        case 'checklist': {
          if (!c.toggleBulletList().run()) return false
          const tr = editor.state.tr
          const a = blockPos(editor.state.doc, from)
          const b = Math.min(editor.state.doc.content.size, a + editor.state.doc.child(Math.min(from, editor.state.doc.childCount - 1)).nodeSize)
          editor.state.doc.nodesBetween(a, b, (n, p) => {
            if (n.type.name === 'listItem' && n.attrs.checked === null) tr.setNodeMarkup(p, undefined, { ...n.attrs, checked: false })
            return true
          })
          if (tr.docChanged) dispatch(tr.setMeta('addToHistory', true))
          return true
        }
        case 'blockquote': return keepSrc(c.toggleBlockquote().run())
        case 'codeBlock': return keepSrc(c.setCodeBlock().run())
        default: return false
      }
    },
    toggleMark(mark) {
      if (editor.state.selection.$from.parent.type.spec.code) return false
      return editor.commands.toggleMark(mark)
    },
    moveBlock(dir) {
      const [from, to] = targetRange()
      const doc = editor.state.doc
      if (dir === 'up' ? from === 0 : to === doc.childCount - 1) return false
      const sel = blockSel()
      const start = blockPos(doc, from)
      const end = blockPos(doc, to) + doc.child(to).nodeSize
      const slice = doc.slice(start, end)
      const tr = editor.state.tr
      const relSel = editor.state.selection.from - start
      if (dir === 'down') {
        const after = end + doc.child(to + 1).nodeSize
        tr.insert(after, slice.content)
        tr.delete(start, end)
      } else {
        const before = start - doc.child(from - 1).nodeSize
        tr.delete(start, end)
        tr.insert(before, slice.content)
      }
      const nf = dir === 'down' ? from + 1 : from - 1
      const newStart = blockPos(tr.doc, nf)
      if (sel) tr.setMeta(blockSelKey, { anchor: sel.anchor + (nf - from), head: sel.head + (nf - from) })
      else tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(newStart + Math.max(relSel, 0), tr.doc.content.size))))
      dispatch(tr.scrollIntoView())
      return true
    },
    duplicateBlock() {
      const [from, to] = targetRange()
      const doc = editor.state.doc
      const start = blockPos(doc, from)
      const end = blockPos(doc, to) + doc.child(to).nodeSize
      const tr = editor.state.tr.insert(end, doc.slice(start, end).content)
      dispatch(tr.scrollIntoView())
      return true
    },
    deleteBlocks() {
      const [from, to] = targetRange()
      const doc = editor.state.doc
      const start = blockPos(doc, from)
      const end = blockPos(doc, to) + doc.child(to).nodeSize
      const tr = editor.state.tr
      if (from === 0 && to === doc.childCount - 1) tr.replaceWith(start, end, editor.schema.nodes.paragraph.create())
      else tr.delete(start, end)
      const k = Math.min(from, tr.doc.childCount - 1)
      const target = from > 0 ? endOf(tr.doc, from - 1) : startOf(tr.doc, k)
      tr.setSelection(TextSelection.near(tr.doc.resolve(target)))
      tr.setMeta(blockSelKey, null)
      dispatch(tr.scrollIntoView())
      return true
    },
    selectBlock() {
      const k = topIndex(editor.state)
      dispatch(editor.state.tr.setMeta(blockSelKey, { anchor: k, head: k }))
      return true
    },
    extendBlockSelection(dir) {
      const s = blockSel() ?? { anchor: topIndex(editor.state), head: topIndex(editor.state) }
      const head = Math.max(0, Math.min(editor.state.doc.childCount - 1, s.head + (dir === 'down' ? 1 : -1)))
      dispatch(editor.state.tr.setMeta(blockSelKey, { anchor: s.anchor, head }))
      return true
    },
    selectBlockRange(from, to) {
      dispatch(editor.state.tr.setMeta(blockSelKey, { anchor: from, head: to }))
      return true
    },
    toggleChecklist() {
      const { $from } = editor.state.selection
      for (let d = $from.depth; d > 0; d--) {
        const n = $from.node(d)
        if (n.type.name === 'listItem' && n.attrs.checked !== null) {
          dispatch(editor.state.tr.setNodeMarkup($from.before(d), undefined, { ...n.attrs, checked: !n.attrs.checked }))
          return true
        }
      }
      return false
    },
    insertLink(target) {
      const { from, to, empty } = editor.state.selection
      if (editor.state.selection.$from.parent.type.spec.code) return false
      const text = empty ? '' : editor.state.doc.textBetween(from, to, ' ').normalize('NFC')
      const nodes = chosenLink(ui, editor.schema, target, text || undefined)
      const tr = editor.state.tr.replaceWith(from, to, nodes)
      tr.setSelection(TextSelection.near(tr.doc.resolve(from + sizeOf(nodes))))
      dispatch(tr.scrollIntoView())
      return true
    },
    replaceLink(pos, text) {
      const node = editor.state.doc.nodeAt(pos)
      if (!node || node.type.name !== 'wikiLink') return false
      const value = text.replace(/^\[\[|\]\]$/g, '').normalize('NFC')
      if (node.attrs.href) { return relink(pos, node, value, null, null, null) }
      const next = editor.schema.nodes.wikiLink.create({ value, embed: !!node.attrs.embed })
      dispatch(editor.state.tr.replaceWith(pos, pos + node.nodeSize, next))
      return true
    },
    insertTag(spelling) {
      const { from, to, $from } = editor.state.selection
      if ($from.parent.type.spec.code) return false
      const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 1), $from.parentOffset, undefined, '￼')
      const pad = before && !/[\s(]/.test(before) ? ' ' : ''
      const value = spelling.replace(/^#/, '').normalize('NFC')
      const nodes = [...(pad ? [editor.schema.text(pad)] : []), editor.schema.nodes.tag.create({ value })]
      const tr = editor.state.tr.replaceWith(from, to, nodes)
      tr.setSelection(TextSelection.near(tr.doc.resolve(from + pad.length + 1)))
      dispatch(tr.scrollIntoView())
      return true
    },
    setUrlLink(href) {
      if (!SAFE_URL.test(href.trim())) return false
      const { empty } = editor.state.selection
      if (empty) return false
      return editor.chain().setMark('link', { href: href.trim() }).run()
    },
    removeLink() {
      if (!editor.isEditable) return false // D-804, FR-SYN-03 AC-13
      const state = editor.state
      const { $from, empty } = state.selection
      // A wikilink chip before or at the caret becomes its shown text.
      const sel = state.selection
      let chipPos: number | null = null
      let chip: PMNode | null = null
      if (sel instanceof NodeSelection && sel.node.type.name === 'wikiLink') { chipPos = sel.from; chip = sel.node }
      else if (empty) {
        const before = $from.nodeBefore
        const after = $from.nodeAfter
        if (before?.type.name === 'wikiLink') { chip = before; chipPos = $from.pos - before.nodeSize }
        else if (after?.type.name === 'wikiLink') { chip = after; chipPos = $from.pos }
      }
      if (chip && chipPos !== null) {
        const v = String(chip.attrs.value)
        const pipe = /\\?\|/.exec(v)
        const shown = pipe ? v.slice(pipe.index + pipe[0].length) : v
        dispatch(state.tr.replaceWith(chipPos, chipPos + chip.nodeSize, state.schema.text(shown, chip.marks)))
        return true
      }
      if (editor.isActive('link')) return editor.chain().extendMarkRange('link').unsetMark('link').run()
      return false
    },
    pasteText(text, plain = false, from) {
      const state = editor.state
      if (inSourceBlock(state)) return false
      const norm = text.replace(/\r\n?/g, '\n').normalize('NFC')
      const std = standardOf(ui)
      /** Added Markdown in its final form: its paths lead on from this note, its old forms are SM3's (D-3205). */
      const added = (md: string): string => {
        if (!std) return md
        const inMap = !!mindmapItem(state)
        return standardize(std.source, from === undefined ? md : moveText(md, from, std.source), (w, embed) => (embed && inMap ? null : std.target(w, embed)), { header: false })
      }
      const dispatch = (tr: Transaction) => view.dispatch(markPending(ui, tr))
      // Pasting over a block selection replaces those blocks (D-496: the removal guard sees the embeds it removes).
      const bs = blockSel()
      if (bs) {
        const a = Math.min(bs.anchor, bs.head)
        const b = Math.max(bs.anchor, bs.head)
        const nodes = plain
          ? norm.split('\n').map((l) => state.schema.nodes.paragraph.create(null, l ? state.schema.text(l) : null))
          : markdownToNodes(added(norm), state.schema)
        if (!nodes.length) return false
        const start = blockPos(state.doc, a)
        const tr = state.tr.replaceWith(start, blockPos(state.doc, b) + state.doc.child(b).nodeSize, nodes)
        tr.setSelection(TextSelection.near(tr.doc.resolve(start + nodes.reduce((n, x) => n + x.nodeSize, 0)), -1)).setMeta(blockSelKey, null)
        if (plain) tr.setMeta('tagRules', true)
        joinAdjacentLists(tr)
        dispatch(tr.scrollIntoView())
        return true
      }
      const { $from, empty } = state.selection
      if ($from.parent.type.spec.code) {
        dispatch(state.tr.insertText(norm).scrollIntoView())
        return true
      }
      if (plain) {
        // Literal text: no tags or links are made from it (FR-EDT-14 AC-2); the save escapes what would be syntax.
        const lines = norm.split('\n')
        if (lines.length === 1) { dispatch(state.tr.insertText(norm).setMeta('tagRules', true).scrollIntoView()); return true }
        const nodes = lines.map((l) => state.schema.nodes.paragraph.create(null, l ? state.schema.text(l) : null))
        dispatch(state.tr.replaceSelection(new Slice(Fragment.from(nodes), 1, 1)).setMeta('tagRules', true).scrollIntoView())
        return true
      }
      // A URL pasted on a selection links it (FR-EDT-14 AC-4); other schemes stay literal text.
      const one = norm.trim()
      if (!empty && /^\S+$/.test(one) && /^[a-z][a-z0-9+.-]*:/i.test(one)) {
        if (SAFE_URL.test(one)) return editor.chain().setMark('link', { href: one }).run()
        dispatch(state.tr.insertText(one).scrollIntoView())
        return true
      }
      const nodes = markdownToNodes(added(norm), state.schema)
      if (!nodes.length) return false
      if (nodes.length === 1 && nodes[0].type.name === 'paragraph' && $from.parent.isTextblock) {
        // One paragraph: its inline content goes in at the caret (marks, links and tags kept).
        const lead = norm.match(/^[ \t]+/)?.[0] ?? ''
        let inline = nodes[0].content
        // In a table cell a picture's width stands after `\|` (dialect §6).
        if (/^table(Cell|Header)$/.test($from.depth > 1 ? $from.node(-1).type.name : '')) {
          const list: PMNode[] = []
          inline.forEach((c) => { list.push(c.type.name === 'rawInline' && String(c.attrs.source).startsWith('![') ? c.type.create({ source: String(c.attrs.source).replace(/(?<!\\)\|/g, '\\|') }, null, c.marks) : c) })
          inline = Fragment.from(list)
        }
        if (inCell(state)) inline = cellLinesOf(inline, state.schema)
        const content = lead ? Fragment.from(state.schema.text(lead)).append(inline) : inline
        dispatch(state.tr.replaceSelection(new Slice(content, 0, 0)).scrollIntoView())
        return true
      }
      // D-3608 (AC-48): in a table cell, text, headings and lists; other blocks as their text.
      if (inCell(state)) {
        const blocks = cellContentOf(nodes, state.schema)
        if (!blocks.length) return true
        const open = (n: PMNode) => (n.type.name === 'paragraph' ? 1 : 0)
        dispatch(state.tr.replaceSelection(new Slice(Fragment.from(blocks), open(blocks[0]), open(blocks[blocks.length - 1]))).scrollIntoView())
        return true
      }
      // Slice MM (D-773): in a mindmap's List, lists, paragraphs and headings become items after the caret's item; in
      // Map nothing is pasted.
      const mm = mindmapItem(state)
      if (mm) {
        const dom = view.nodeDOM($from.before(mm.callout)) as HTMLElement | null
        if (dom && mindmapViews.get(dom)?.current() === 'map') return true
        if (nodes.every((n) => /List$/.test(n.type.name) || n.type.name === 'paragraph' || n.type.name === 'heading')) {
          const s = state.schema
          const items: PMNode[] = []
          for (const n of nodes) {
            if (/List$/.test(n.type.name)) n.forEach((li) => items.push(li))
            else items.push(s.nodes.listItem.create(null, s.nodes.paragraph.create(null, n.content)))
          }
          const at = $from.after(mm.item)
          const tr2 = state.tr.insert(at, items)
          const end = at + items.reduce((n, x) => n + x.nodeSize, 0)
          tr2.setSelection(TextSelection.near(tr2.doc.resolve(end - 1), -1))
          dispatch(tr2.scrollIntoView())
          return true
        }
      }
      const tr = state.tr
      const atEmpty = $from.depth === 1 && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0
      if (atEmpty) {
        const start = $from.before(1)
        tr.replaceWith(start, $from.after(1), nodes)
        const end = start + nodes.reduce((s, n) => s + n.nodeSize, 0)
        tr.setSelection(TextSelection.near(tr.doc.resolve(end), -1))
      } else if ($from.depth > 1) {
        // Inside a list, quote, callout or table, pasted blocks go after that block: nesting other blocks into it
        // could give structures Markdown can't write back (ADR 0002 verification).
        const after = $from.after(1)
        tr.insert(after, nodes)
        const end = after + nodes.reduce((s, n) => s + n.nodeSize, 0)
        tr.setSelection(TextSelection.near(tr.doc.resolve(end), -1))
      } else {
        tr.replaceSelection(new Slice(Fragment.from(nodes), 0, 0))
      }
      joinAdjacentLists(tr)
      dispatch(tr.scrollIntoView())
      return true
    },
    pasteHtml(html) {
      const md = htmlToMarkdown(html)
      if (!md.trim()) return false
      return commands.pasteText(md)
    },
    tableAction(a) {
      return ranTable(tableAction(editor.state, a))
    },
    canTableAction(a) {
      return editor.isEditable && canTableAction(editor.state, a)
    },
    caretInCell() {
      return ranTable(caretInCell(editor.state))
    },
    selectTableRow(pos, row) {
      return ranTable(selectTableRow(editor.state, pos, row))
    },
    selectTableColumn(pos, column) {
      return ranTable(selectTableColumn(editor.state, pos, column))
    },
    moveTableRow(pos, from, to) {
      return ranTable(moveTableRow(editor.state, pos, from, to))
    },
    moveTableColumn(pos, from, to) {
      return ranTable(moveTableColumn(editor.state, pos, from, to))
    },
    insertBlock(kind, o = {}) {
      const s = editor.schema
      const state = editor.state
      const k = topIndex(state)
      const cur = state.doc.child(k)
      const empty = cur.type.name === 'paragraph' && cur.content.size === 0
      const make = (): PMNode | PMNode[] | null => {
        switch (kind) {
          case 'paragraph': return s.nodes.paragraph.create()
          case 'heading': return s.nodes.heading.create({ level: o.level ?? 1 })
          case 'bulletList': return s.nodes.bulletList.create(null, s.nodes.listItem.create(null, s.nodes.paragraph.create()))
          case 'orderedList': return s.nodes.orderedList.create({ start: 1 }, s.nodes.listItem.create(null, s.nodes.paragraph.create()))
          case 'checklist': return s.nodes.bulletList.create(null, s.nodes.listItem.create({ checked: false }, s.nodes.paragraph.create()))
          case 'blockquote': return s.nodes.blockquote.create(null, s.nodes.paragraph.create())
          case 'callout': return s.nodes.callout.create({ calloutType: 'note', form: 'label', fold: '', joined: false }, s.nodes.calloutTitle.create())
          // Slice MM (W1, D-765): an empty mindmap with one empty item for the caret; it opens in List (D-776).
          case 'mindmap': return s.nodes.callout.create({ calloutType: 'mindmap', form: 'label', fold: '', joined: false }, [
            s.nodes.calloutTitle.create(), s.nodes.bulletList.create(null, s.nodes.listItem.create(null, s.nodes.paragraph.create()))])
          case 'codeBlock': return s.nodes.codeBlock.create()
          case 'divider': return [s.nodes.horizontalRule.create(), s.nodes.paragraph.create()]
          case 'table': {
            const cell = (h: boolean) => (h ? s.nodes.tableHeader : s.nodes.tableCell).create(null, s.nodes.paragraph.create())
            const row = (h: boolean) => s.nodes.tableRow.create(null, [cell(h), cell(h), cell(h)])
            return s.nodes.table.create({ align: [null, null, null] }, [row(true), row(false), row(false)])
          }
          default: return null
        }
      }
      const made = make()
      if (!made) return false
      const nodes = Array.isArray(made) ? made : [made]
      // Slice MM (FR-MMP-02 AC-22): a block typed in a mindmap's item nests in that item, after its text, so the
      // mindmap keeps one list; another mindmap goes after the mindmap (D-769).
      const mm = kind !== 'mindmap' && kind !== 'divider' ? mindmapItem(state) : null
      if (mm) {
        const $f = state.selection.$from
        const item = $f.node(mm.item)
        const idx = $f.index(mm.item - 1)
        const tr = state.tr
        let at: number
        if (item.childCount === 1 && item.child(0).content.size === 0 && idx > 0) {
          // An empty item (⏎ after `Porady`, then `/code`): the block goes into the item above, which it belongs to.
          tr.delete($f.before(mm.item), $f.after(mm.item))
          at = $f.before(mm.item) - 1
        } else at = $f.after(mm.item + 1)
        tr.insert(at, nodes)
        tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(at + 1, tr.doc.content.size))))
        dispatch(tr.scrollIntoView())
        return true
      }
      const start = blockPos(state.doc, k)
      const tr = state.tr
      let at: number
      if (empty) { tr.replaceWith(start, start + cur.nodeSize, nodes); at = start }
      else { at = start + cur.nodeSize; tr.insert(at, nodes) }
      // Caret: inside the first node's first text position (divider: the paragraph after it; mindmap: its item).
      const focusAt = kind === 'divider' ? at + nodes[0].nodeSize : kind === 'mindmap' ? at + nodes[0].firstChild!.nodeSize + 1 : at
      if (kind === 'mindmap') ui?.mindmapState?.set(String(empty ? k : k + 1), 'list')
      tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(focusAt + 1, tr.doc.content.size))))
      dispatch(tr.scrollIntoView())
      return true
    },
    replaceWithLink(from, to, target) {
      const nodes = chosenLink(ui, editor.schema, target)
      const tr = closeHistory(editor.state.tr).replaceWith(from, to, nodes)
      tr.setSelection(TextSelection.near(tr.doc.resolve(from + sizeOf(nodes))))
      dispatch(tr.scrollIntoView())
      return true
    },
    insertObjectLink(from, to, c) {
      const doc = editor.state.doc
      if (from < 0 || to > doc.content.size || from > to) return false
      const $a = doc.resolve(from)
      const $b = doc.resolve(to)
      if (!$a.parent.isTextblock || $a.parent !== $b.parent || $a.parent.type.spec.code) return false
      // The trigger is `/` or `+`, never a space: a space typed before it stays (D-533's rule, FR-EDT-03 AC-13).
      while (from < to && /\s/.test(doc.textBetween(from, from + 1, '\n', '\ufffc'))) from++
      // The trigger and query go outside the history (D-2631: undo never brings them back); the link is its own step.
      if (to > from) dispatch(editor.state.tr.delete(from, to).setMeta('addToHistory', false))
      const nodes = chosenLink(ui, editor.schema, c)
      const tr = closeHistory(editor.state.tr).replaceWith(from, from, nodes)
      tr.setSelection(TextSelection.near(tr.doc.resolve(from + sizeOf(nodes))))
      dispatch(tr.scrollIntoView())
      return true
    },
    replaceWithTag(from, to, spelling) {
      const node = editor.schema.nodes.tag.create({ value: spelling.replace(/^#/, '').normalize('NFC') })
      const tr = closeHistory(editor.state.tr).replaceWith(from, to, node)
      tr.setSelection(TextSelection.near(tr.doc.resolve(from + node.nodeSize)))
      dispatch(tr.setMeta('tagRules', true).scrollIntoView())
      return true
    },
    moveBlocksTo(from, to, before) {
      const doc = editor.state.doc
      if (before >= from && before <= to + 1) return false
      const start = blockPos(doc, from)
      const end = blockPos(doc, to) + doc.child(to).nodeSize
      const slice = doc.slice(start, end)
      const at = blockPos(doc, before)
      const tr = editor.state.tr
      if (before > to) { tr.insert(at, slice.content); tr.delete(start, end) }
      else { tr.delete(start, end); tr.insert(at, slice.content) }
      const nf = before > to ? before - (to - from + 1) : before
      if (blockSel()) tr.setMeta(blockSelKey, { anchor: nf, head: nf + (to - from) })
      else tr.setSelection(TextSelection.near(tr.doc.resolve(blockPos(tr.doc, nf) + (tr.doc.child(nf).isLeaf ? 0 : 1))))
      dispatch(tr.scrollIntoView())
      return true
    },
    setEmbedMode(pos, mode) {
      const node = editor.state.doc.nodeAt(pos)
      if (!node || node.type.name !== 'rawBlock' || node.attrs.kind !== 'embed') return false
      const source = String(node.attrs.source)
      const m = /^(\s*!\[\[)([\s\S]*)(\]\]\s*)$/.exec(source)
      if (!m) return false
      const next = m[1] + withEmbedMode(m[2], mode) + m[3]
      if (next === source) return true
      dispatch(closeHistory(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, source: next })).setMeta('teggEmbedMode', true))
      return true
    },
    insertEmbed(from, to, linkText) {
      const value = linkText.replace(/^\[\[|\]\]$/g, '').normalize('NFC')
      if (!value) return false
      const tr = editor.state.tr.delete(from, to)
      const k = topIndex(editor.state.apply(tr), tr.mapping.map(from))
      const node = tr.doc.child(k)
      const at = blockPos(tr.doc, k)
      const embed = editor.schema.nodes.rawBlock.create({ source: addedEmbed(ui, value).source, kind: 'embed' })
      let embedAt: number
      if (node.type.name === 'paragraph' && node.textContent.trim() === '' && !hasInline(node)) {
        tr.replaceWith(at, at + node.nodeSize, embed)
        embedAt = at
      } else {
        embedAt = at + node.nodeSize
        tr.insert(embedAt, embed)
      }
      const after = embedAt + embed.nodeSize
      tr.setSelection(after < tr.doc.content.size ? TextSelection.near(tr.doc.resolve(after)) : NodeSelection.create(tr.doc, embedAt))
      tr.setMeta(blockSelKey, null)
      dispatch(closeHistory(markPending(ui, tr)).scrollIntoView())
      return true
    },
    convertUnit(unit, target, record, opts) {
      // D-82: the bytes come from @tegg/doc; the editor then shows the result's blocks as one undo step, with the
      // result as its source model, so every unchanged block is written back byte for byte (D-490, D-492).
      let text: string
      try { text = candidate() } catch { return false }
      const now = unitOf(text, unit.from, unit.to)
      if (!now || JSON.stringify(now) !== JSON.stringify(unit)) return false
      const value = target.normalize('NFC')
      const r = replaceUnitWithEmbed(text, unit, value)
      const next = loadDoc(r.text, editor.schema)
      const content = editor.schema.nodeFromJSON(next.json).content
      const before = editor.state.doc
      const tr = closeHistory(editor.state.tr).replaceWith(0, before.content.size, content)
      // The embed: a block embed paragraph, or (a nested item) the list holding it.
      const at = next.doc.blocks.findIndex((b) => b.range[0] <= r.embedFrom && r.embedFrom < Math.max(b.range[1], b.range[0] + 1))
      let k = 0
      let pos = 0
      tr.doc.forEach((n, p, i) => { if (n.attrs.srcIndex === at) { k = i; pos = p } })
      const block = unit.kind !== 'nested-item'
      const kept = opts?.keepSelection ? keptSelection(before, tr.doc, editor.state.selection) : null
      if (kept) tr.setSelection(kept)
      else {
        if (block) tr.setMeta(blockSelKey, { anchor: k, head: k })
        tr.setSelection(block ? NodeSelection.create(tr.doc, pos) : TextSelection.near(tr.doc.resolve(pos + 1)))
      }
      const loadedBefore = loaded
      loaded = next
      conversions = conversions.filter((c) => c.state === 'done')
      conversions.push({ record, target: value, before, after: tr.doc, loadedBefore, loadedAfter: next, state: 'done', pending: false })
      dispatch(kept ? tr.setMeta('teggConvert', true) : tr.setMeta('teggConvert', true).scrollIntoView())
      dispatch(closeHistory(editor.state.tr))
      return pos
    },
    selectBlockAt(index) {
      if (index < 0 || index >= editor.state.doc.childCount) return false
      dispatch(editor.state.tr.setMeta(blockSelKey, { anchor: index, head: index }))
      return true
    },
    insertQuery(from, to, name) {
      if (!view.editable) return false
      const tr = editor.state.tr.delete(from, to)
      const k = topIndex(editor.state.apply(tr), tr.mapping.map(from))
      const node = tr.doc.child(k)
      const at = blockPos(tr.doc, k)
      const block = name === null
        ? editor.schema.nodes.rawBlock.create({ source: '```query\n```', kind: 'query', draft: true })
        : editor.schema.nodes.rawBlock.create({ source: newQueryFence(name), kind: 'query' })
      let blockAt: number
      if (node.type.name === 'paragraph' && node.textContent.trim() === '' && !hasInline(node)) {
        tr.replaceWith(at, at + node.nodeSize, block)
        blockAt = at
      } else {
        blockAt = at + node.nodeSize
        tr.insert(blockAt, block)
      }
      tr.setSelection(NodeSelection.create(tr.doc, blockAt))
      tr.setMeta(blockSelKey, null)
      dispatch(closeHistory(tr).scrollIntoView())
      return true
    },
    dropQueryDraft(pos) {
      const node = editor.state.doc.nodeAt(pos)
      if (!node || node.type.name !== 'rawBlock' || node.attrs.kind !== 'query' || !node.attrs.draft) return false
      const tr = editor.state.tr
      if (editor.state.doc.childCount === 1) tr.replaceWith(pos, pos + node.nodeSize, editor.schema.nodes.paragraph.create())
      else tr.delete(pos, pos + node.nodeSize)
      dispatch(tr.setMeta('addToHistory', false).setMeta('teggEmptyBlock', true))
      return true
    },
    slashInsert(from, to, kind, o = {}) {
      if (inCell(editor.state)) return isCellKind(kind) && setCellBlock(editor, kind, { level: o.level, from, to })
      dispatch(editor.state.tr.delete(from, to))
      return commands.insertBlock(kind, o)
    },
    setCalloutType(type) {
      return commands.turnInto('callout', { calloutType: type })
    },
    mindmapView(v) {
      const nv = mindmapAtCaret()
      if (!nv) return false
      nv.setView(v, true)
      return true
    },
    canTurnIntoMindmap() {
      return mindmapOffer()
    },
    mindmapLayout(layout) {
      // Slice MM2 (mm-mindmap §6.3, D-791): the mindmap holding the caret, else the focused map; one undo step.
      const nv = mindmapAtCaret()
      return nv ? nv.setLayout(layout) : false
    },
    undo() {
      // As ⌘Z (rules.ts): right after a Markdown shortcut it gives the literal text back first (FR-EDT-04 AC-5).
      return undoInputRule(editor.state, editor.view.dispatch) || editor.commands.undo()
    },
    redo() {
      return editor.commands.redo()
    },
    setBlock(kind, level = 1) {
      // The caret's own top-level text block only (R6's forms); the caret stays where it is.
      const st = editor.state
      if (inCell(st)) return oneStep(() => setCellBlock(editor, kind, { level }))
      const { $from } = st.selection
      const p = $from.parent
      if (!editor.isEditable || $from.depth !== 1 || (p.type.name !== 'paragraph' && p.type.name !== 'heading')) return false
      if (kind === 'paragraph' ? p.type.name === 'paragraph' : p.type.name === 'heading' && p.attrs.level === level) return false
      const type = kind === 'heading' ? editor.schema.nodes.heading : editor.schema.nodes.paragraph
      const attrs = kind === 'heading' ? { srcIndex: p.attrs.srcIndex, level } : { srcIndex: p.attrs.srcIndex }
      return oneStep(() => {
        dispatch(closeHistory(editor.state.tr.setNodeMarkup($from.before(1), type, attrs)))
        return true
      })
    },
    toggleBulletList() {
      const item = caretItem()
      if (!editor.isEditable) return false
      if (inCell(editor.state)) return oneStep(() => setCellBlock(editor, item && !item.ordered ? 'paragraph' : 'bulletList'))
      if (!item) return topParagraph() && oneStep(() => wrapInList(false))
      if (item.ordered) return false
      if (item.checked) return oneStep(() => setChecked(item.pos, null))
      return oneStep(() => liftOut(item.depth))
    },
    toggleChecklistBlock() {
      const item = caretItem()
      if (!editor.isEditable || inCell(editor.state)) return false
      if (!item) return topParagraph() && oneStep(() => wrapInList(true))
      if (item.ordered) return false
      if (item.checked) return oneStep(() => liftOut(item.depth))
      return oneStep(() => setChecked(item.pos, false))
    },
    indent() {
      if (!editor.isEditable || !caretItem()) return false
      return oneStep(() => editor.chain().command(({ tr }) => { closeHistory(tr); return true }).sinkListItem('listItem').run())
    },
    outdent() {
      if (!editor.isEditable || !caretItem()) return false
      return oneStep(() => editor.chain().command(({ tr }) => { closeHistory(tr); return true }).liftListItem('listItem').run())
    },
    insertTrigger(t) {
      if (!editor.isEditable) return false
      // FR-UX-04 AC-10: a bar tap never replaces selected text; the trigger goes after the selection.
      if (!editor.state.selection.empty) {
        const sel = editor.state.selection
        if (!sel.$to.parent.isTextblock) return false
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, sel.to)))
      }
      const { $from } = editor.state.selection
      if (!$from.parent.isTextblock || $from.parent.type.spec.code || inSourceBlock(editor.state)) return false
      const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 1), $from.parentOffset, undefined, '\ufffc')
      const text = t === '#' && before && !/\s/.test(before) ? ' #' : t
      return oneStep(() => {
        let first = true
        for (const ch of text) {
          const { from, to } = view.state.selection
          // As typed text: the input handlers (and through them the suggestion plugins) see each character.
          const handled = view.someProp('handleTextInput', (f) => f(view, from, to, ch, () => view.state.tr.insertText(ch, from, to)))
          if (!handled) {
            const tr = view.state.tr.insertText(ch, from, to)
            dispatch(first ? closeHistory(tr) : tr)
          }
          first = false
        }
        return true
      })
    },
  }

  /** Slice AND-3 (§5.1): runs a bar command as its own undo step (nothing typed before or after joins it). */
  function oneStep(run: () => boolean): boolean {
    dispatch(closeHistory(editor.state.tr))
    const ok = run()
    dispatch(closeHistory(editor.state.tr))
    return ok
  }
  /** The caret's innermost list item: its position, depth, and whether it is a checklist item or ordered. */
  function caretItem(): { pos: number; depth: number; checked: boolean; ordered: boolean } | null {
    const { $from } = editor.state.selection
    if (editor.state.selection instanceof NodeSelection) return null
    for (let d = $from.depth; d > 0; d--) {
      const n = $from.node(d)
      if (n.type.name === 'listItem') return { pos: $from.before(d), depth: d, checked: n.attrs.checked !== null, ordered: $from.node(d - 1).type.name === 'orderedList' }
      if (n.type.name === 'blockquote' || n.type.name === 'callout' || n.type.name === 'table') return null
    }
    return null
  }
  /** Whether the caret is in a top-level paragraph (the list buttons' paragraph case). */
  function topParagraph(): boolean {
    const { $from } = editor.state.selection
    return !(editor.state.selection instanceof NodeSelection) && $from.depth === 1 && $from.parent.type.name === 'paragraph'
  }
  /** The caret's paragraph → a `- ` (or `- [ ] `) item, in one transaction; the list keeps the paragraph's source
   *  position, so the gaps around it keep their bytes (FR-EDT-01 AC-6). */
  function wrapInList(checklist: boolean): boolean {
    const k = editor.state.selection.$from.index(0)
    const src = editor.state.doc.child(k).attrs.srcIndex as number | null
    return editor.chain()
      .command(({ tr }) => { closeHistory(tr); return true })
      .toggleBulletList()
      .command(({ tr }) => {
        const $f = tr.selection.$from
        for (let d = $f.depth; d > 0; d--) {
          const n = $f.node(d)
          if (n.type.name === 'listItem') {
            if (checklist) tr.setNodeMarkup($f.before(d), undefined, { ...n.attrs, checked: false })
            break
          }
        }
        const top = tr.doc.child($f.index(0))
        if (src !== null && top.attrs.srcIndex === null && top.type.name === 'bulletList') tr.setNodeMarkup($f.before(1), undefined, { ...top.attrs, srcIndex: src })
        return true
      })
      .run()
  }
  /** Lifts the caret's item (at `depth`) out of every list: a paragraph after the list's items before it. */
  function liftOut(depth: number): boolean {
    let ch = editor.chain().command(({ tr }) => { closeHistory(tr); return true })
    for (let i = 0; i < Math.ceil(depth / 2); i++) ch = ch.liftListItem('listItem')
    return ch.run()
  }
  function setChecked(pos: number, checked: boolean | null): boolean {
    const n = editor.state.doc.nodeAt(pos)
    if (!n) return false
    dispatch(closeHistory(editor.state.tr.setNodeMarkup(pos, undefined, { ...n.attrs, checked })))
    return true
  }

  /** 4F: the selected block embed (one selected block, or a node selection), or null. */
  /** The mindmap holding the caret, else the one whose map has (or last had) the focus (mm-mindmap §3.2). */
  function mindmapAtCaret() {
    const k = topIndex(editor.state)
    const node = editor.state.doc.child(k)
    let dom = isMindmap(node) ? (view.nodeDOM(blockPos(editor.state.doc, k)) as HTMLElement | null) : null
    if (!dom) {
      const f = focusedMindmap.get(view)
      const active = document.activeElement
      if (f && f.isConnected && (f.contains(active) || !view.hasFocus())) dom = f
    }
    return dom ? mindmapViews.get(dom) : undefined
  }

  /** Slice Q (R144): the selected query block (a node selection, or one block selected as a block), or null. */
  function selectedQuery(): { pos: number } | null {
    const sel = editor.state.selection
    if (sel instanceof NodeSelection && isQueryNode(sel.node)) return { pos: sel.from }
    const s = blockSel()
    if (s && s.anchor === s.head && s.anchor < editor.state.doc.childCount && isQueryNode(editor.state.doc.child(s.anchor))) return { pos: blockPos(editor.state.doc, s.anchor) }
    return null
  }

  function selectedEmbed(): { pos: number; index: number; source: string } | null {
    const doc = editor.state.doc
    let index: number | null = null
    const s = blockSel()
    if (s && s.anchor === s.head) index = s.anchor
    else if (!s && editor.state.selection instanceof NodeSelection && editor.state.selection.$from.depth === 0) index = editor.state.selection.$from.index(0)
    if (index === null || index >= doc.childCount) return null
    const n = doc.child(index)
    if (n.type.name !== 'rawBlock' || n.attrs.kind !== 'embed') return null
    const source = String(n.attrs.source)
    if (isAttachmentTarget(linkTargetOf(embedValue(source)))) return null
    return { pos: blockPos(doc, index), index, source }
  }

  /** ↑ on the first line of the first block / ↓ on the last line of the last block (D-428). */
  function atEdge(dir: 'up' | 'down'): boolean {
    if (blockSel()) return false
    const k = topIndex(editor.state)
    if (dir === 'up' ? k !== 0 : k !== editor.state.doc.childCount - 1) return false
    try {
      return view.endOfTextblock(dir)
    } catch {
      return false
    }
  }

  /** D-428: ↓ at the end of a block before a block embed (↑ at the start of one after it) selects that embed. */
  function intoEmbed(dir: 'up' | 'down'): boolean {
    const s = blockSel()
    const doc = editor.state.doc
    let k: number
    if (s) {
      if (s.anchor !== s.head) return false
      k = s.head + (dir === 'down' ? 1 : -1)
    } else {
      const sel = editor.state.selection
      if (!sel.empty || sel.$from.depth === 0) return false
      let edge = false
      try { edge = view.endOfTextblock(dir) } catch { edge = false }
      if (!edge) return false
      k = topIndex(editor.state) + (dir === 'down' ? 1 : -1)
    }
    if (k < 0 || k >= doc.childCount) return false
    const n = doc.child(k)
    if (n.type.name === 'rawBlock' && n.attrs.kind === 'embed') {
      dispatch(editor.state.tr.setMeta(blockSelKey, { anchor: k, head: k }))
      return true
    }
    if (!s) return false
    const at = blockPos(doc, k)
    // From a selected embed to a neighbouring atom block (a query block): that block, as a whole (FR-EDT-02 AC-24).
    if (n.isAtom && !n.isInline && NodeSelection.isSelectable(n)) {
      dispatch(editor.state.tr.setSelection(NodeSelection.create(doc, at)).setMeta(blockSelKey, null))
      return true
    }
    // From a selected embed to the neighbouring block's text.
    dispatch(editor.state.tr.setSelection(dir === 'down' ? TextSelection.near(doc.resolve(at + 1)) : TextSelection.near(doc.resolve(at + n.nodeSize - 1), -1)).setMeta(blockSelKey, null))
    return true
  }

  /**
   * Slice Q (FR-EDT-02 AC-24): ↑ / ↓ on a selected top-level atom block (a query block) whose neighbour is another atom
   * block select that neighbour as a whole (a block embed as a block, D-428), the way ↑ from a paragraph's start selects
   * the block above, instead of stopping on a gap cursor between the two. Other neighbours: the default (their text).
   */
  function atomStep(dir: 'up' | 'down'): boolean {
    const sel = editor.state.selection
    if (!(sel instanceof NodeSelection) || sel.$from.depth !== 0 || !sel.node.isAtom || blockSel()) return false
    const doc = editor.state.doc
    const k = sel.$from.index(0) + (dir === 'down' ? 1 : -1)
    if (k < 0 || k >= doc.childCount) return false
    const n = doc.child(k)
    if (!n.isAtom || n.isInline || !NodeSelection.isSelectable(n)) return false
    if (n.type.name === 'rawBlock' && n.attrs.kind === 'embed' && opts.onEmbedKey && noteEmbedAt(k)) {
      dispatch(editor.state.tr.setMeta(blockSelKey, { anchor: k, head: k }))
      return true
    }
    dispatch(editor.state.tr.setSelection(NodeSelection.create(doc, blockPos(doc, k))).scrollIntoView())
    return true
  }
  /** A block embed of a note (not an attachment), which is selected as a block (D-428). */
  function noteEmbedAt(k: number): boolean {
    const source = String(editor.state.doc.child(k).attrs.source)
    return !isAttachmentTarget(linkTargetOf(embedValue(source)))
  }

  const api: TeggEditor & { atEdge(dir: 'up' | 'down'): boolean; hasBlockSel(): boolean; intoEmbed(dir: 'up' | 'down'): boolean; atomStep(dir: 'up' | 'down'): boolean; opts: EditorOptions; selectedQuery(): { pos: number } | null } = {
    opts,
    atEdge,
    atomStep,
    intoEmbed: (d) => (opts.onEmbedKey ? intoEmbed(d) : false),
    hasBlockSel: () => !!blockSel(),
    selectedEmbed,
    selectedQuery,
    conversionUnit,
    queryBlocks() {
      const out: QueryBlockInfo[] = []
      editor.state.doc.descendants((n, pos) => {
        if (!isQueryNode(n)) return true
        out.push({ pos, source: querySource(n), nested: n.type.name !== 'rawBlock', draft: !!n.attrs.draft })
        return false
      })
      return out
    },
    view,
    editor,
    async save() {
      if (faults().verify) throw new VerifyError('verification refused (test fault, NFR-REL-03 AC-9)')
      return compute()
    },
    markSaved(text) {
      // The saved head (identity keys, `modified`) becomes the frontmatter in effect unless a panel edit was committed
      // after the save was computed; that edit stays pending (§14.6).
      const attr = editor.state.doc.attrs.frontmatter
      if ((computed && computed.out === text && computed.head === attr) || attr === headOf(lastSaved) || attr === null) syncHead(text)
      computed = null
      lastSaved = text
      const t = parse(text).frontmatter?.data?.title
      if (pendingTitle !== null && t === pendingTitle) pendingTitle = null
      dirty = false
      // D-3193: a link saved as `[[A]]` stays so when its note appears.
      if (pendingKey.getState(editor.state)?.length) view.dispatch(editor.state.tr.setMeta(pendingKey, { set: [] }).setMeta('addToHistory', false))
      opts.onChange?.(false)
    },
    reload(text) {
      if (reloadHead(text)) return
      const state = editor.state
      const k = topIndex(state)
      const unsaved = spaceAtCaret(state)
      const at = textBlockAt(state, k)
      const node = state.doc.child(k)
      const src = node.attrs.srcIndex as number | null
      const oldRaw = (i: number): string | null => {
        const n = state.doc.child(i)
        const s = n.attrs.srcIndex as number | null
        return s !== null && loaded.originals[s] && n.eq(loaded.originals[s]!) ? loaded.doc.blocks[s].raw : null
      }
      const $from = state.selection.$from
      const offset = $from.depth > 0 ? $from.pos - startOf(state.doc, k) : 0
      void src
      lastSaved = text
      pendingTitle = null
      load(text)
      const blocks = loaded.doc.blocks.map((b) => b.raw)
      const doc = editor.state.doc
      let target: number | null = null
      const mine = oldRaw(k)
      const idx = mine !== null ? blocks.indexOf(mine) : -1
      // The caret's block as it is now, less a last space no file holds: the nearest block with that text is the same one.
      const wanted = blockText(node, unsaved && { from: unsaved.from - blockPos(state.doc, k) - 1, length: unsaved.text.length })
      let same = -1
      if (mine === null && wanted !== '') doc.forEach((n, _o, i) => { if (n.type === node.type && blockText(n) === wanted && (same < 0 || Math.abs(i - k) < Math.abs(same - k))) same = i })
      let space = ''
      if (idx >= 0 && idx < doc.childCount) target = Math.min(startOf(doc, idx) + offset, endOf(doc, idx))
      else if (same >= 0) {
        // By text block, not by position: an item indented or outdented elsewhere has the same text at another place.
        const range = at && textBlockRange(doc, same, at.index)
        if (range) {
          target = Math.min(range.from + at.offset - (unsaved?.text.length ?? 0), range.to)
          if (unsaved && target === range.to) space = unsaved.text
        } else target = endOf(doc, same)
      } else {
        for (let i = k - 1; i >= 0 && target === null; i--) {
          const r = oldRaw(i)
          const j = r !== null ? blocks.indexOf(r) : -1
          if (j >= 0 && j < doc.childCount) target = endOf(doc, j)
        }
        if (target === null && mine === null && k < doc.childCount) target = Math.min(startOf(doc, k) + offset, endOf(doc, k))
      }
      if (target !== null) view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(target))).setMeta('addToHistory', false).setMeta('teggLoad', true))
      if (space) {
        const plain = editor.state
        view.dispatch(plain.tr.insertText(space).setMeta('addToHistory', false).setMeta('teggLoad', true))
        // Only a space the file can't hold is kept: where it would make the next save write something, it goes again.
        let same = false
        try { same = candidate() === text } catch { /* not kept */ }
        if (!same) view.updateState(plain)
      }
      // The selection change above isn't an undo step; start the history empty again (D-178).
      view.updateState(EditorState.create({ doc: editor.state.doc, plugins: editor.state.plugins, selection: editor.state.selection }))
      dirty = false
    },
    readonlyBlocks() {
      // Top-level blocks shown read-only now (source blocks and placeholders); at load these are the source-block
      // indices the normalization guard and the raw kinds produced (FR-EDT-01 AC-2, AC-8).
      const out: number[] = []
      editor.state.doc.forEach((n, _o, i) => { if (n.type.name === 'rawBlock') out.push(i) })
      return out
    },
    text() {
      try {
        return compute() ?? lastSaved
      } catch {
        return lastSaved
      }
    },
    dirty: () => dirty,
    historyDepth: () => undoDepth(editor.state),
    applyFrontmatter(next) {
      // ms3-shell §14.6 (D-240, FR-EDT-07 AC-4, AC-16): only the frontmatter of `next` is taken, as one undo step.
      const nd = parse(next)
      const cur = candidate()
      if (next.slice(nd.bodyStart) !== cur.slice(parse(cur).bodyStart)) throw new Error('applyFrontmatter: the body differs from the editor body')
      const h = next.slice(0, nd.bodyStart)
      if (h === head()) return
      dispatch(closeHistory(editor.state.tr.setDocAttribute('frontmatter', h)))
    },
    setTitle(title) {
      pendingTitle = title === null ? null : title.normalize('NFC')
      dirty = true
      opts.onChange?.(true)
    },
    blockSelection() {
      const s = blockSel()
      return s ? { from: Math.min(s.anchor, s.head), to: Math.max(s.anchor, s.head) } : null
    },
    trackPos(pos) {
      const t = { pos: pos as number | null }
      tracked.add(t)
      return () => t.pos
    },
    clearBlockSelection() {
      if (blockSel()) dispatch(editor.state.tr.setMeta(blockSelKey, null))
    },
    caretBlock: () => topIndex(editor.state),
    tableInfo: () => tableInfo(editor.state),
    pastePlainNext() {
      plainNext = true
    },
    refreshUi() {
      view.dispatch(editor.state.tr.setMeta(uiRefresh, true).setMeta('addToHistory', false))
      const settled = view.composing ? null : settlePending(ui, editor.state)
      if (settled) view.dispatch(settled)
    },
    focusAfterChip(pos) {
      const node = editor.state.doc.nodeAt(pos)
      const at = node ? Math.min(pos + node.nodeSize, editor.state.doc.content.size) : pos
      view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, at)).setMeta('addToHistory', false))
      view.focus()
    },
    linkAt: (pos) => { const l = linkAtPos(editor.state.doc, pos); return l && { target: l.target, fragment: l.fragment, alias: l.alias } },
    editLink: (pos, next) => editLinkAt(pos, next),
    chipAtCaret() {
      const c = chipAt(editor.state, opts.ui)
      if (!c) return null
      const l = linkAtPos(editor.state.doc, c.pos)!
      return { pos: c.pos, target: l.target, fragment: l.fragment }
    },
    selectedSource,
    commands,
    outline() {
      let text: string
      try { text = candidate() } catch { text = lastSaved }
      return { version, ...outlineMap(text) }
    },
    headingPos(v, pos) {
      const r = mapFrom(v, pos, 1)
      if (!r || r.deletedAfter) return null
      const n = editor.state.doc.nodeAt(r.pos)
      return n && (n.type.name === 'heading' || n.type.name === 'rawBlock') ? r.pos : null
    },
    revealPos(pos) {
      if (pos < 0 || pos > editor.state.doc.content.size) return false
      const $p = editor.state.doc.resolve(pos)
      let changed = false
      for (let d = 1; d <= $p.depth; d++) {
        if ($p.node(d).type.name !== 'callout') continue
        const dom = view.nodeDOM($p.before(d)) as HTMLElement | null
        const f = dom ? calloutFolds.get(dom) : undefined
        if (f?.folded) { f.setFolded(false); changed = true }
      }
      return changed
    },
    flash(pos, attr = 'data-outline-flash') {
      const cur = flashKey.getState(editor.state)
      const next = pos === null ? null : { pos, attr }
      if (cur === next || (cur && next && cur.pos === next.pos && cur.attr === next.attr)) return
      view.dispatch(editor.state.tr.setMeta(flashKey, next).setMeta('addToHistory', false))
    },
    followSelection(sel) {
      const v0 = version
      return () => {
        if (destroyed) return null
        const doc = editor.state.doc
        const size = doc.content.size
        const one = (p: number): number => {
          const r = mapFrom(v0, p, -1)
          if (!r) return Math.max(0, Math.min(p, size))
          if (!r.deleted) return r.pos
          // D-112: a deleted position: inside a text block that is still there it stays; otherwise the end of the
          // nearest preceding text block, else the start of the body.
          let inside: number | null = null
          let before: number | null = null
          let first: number | null = null
          doc.descendants((n, at) => {
            if (n.type.name === 'rawBlock' || (n.isAtom && n.isBlock)) return false
            if (!n.isTextblock) return true
            const s = at + 1, e = at + n.nodeSize - 1
            if (first === null) first = s
            if (r.pos >= s && r.pos <= e) inside = r.pos
            else if (e <= r.pos) before = e
            return false
          })
          return inside ?? before ?? first ?? 0
        }
        return { anchor: one(sel.anchor), head: one(sel.head) }
      }
    },
    onBlocks(f) {
      let blocks = editor.state.doc.content
      const changed = () => queueMicrotask(() => {
        if (destroyed || !versionListeners.has(changed) || blocks.eq(editor.state.doc.content)) return
        blocks = editor.state.doc.content
        f()
      })
      versionListeners.add(changed)
      return () => { versionListeners.delete(changed) }
    },
    onVersion(f) {
      versionListeners.add(f)
      return () => { versionListeners.delete(f) }
    },
    destroy() {
      destroyed = true
      versionListeners.clear()
      editor.destroy()
    },
  }
  return api

  /** Slice OL (v1-outline §2): headings of `text` and the nodes that render them. The text's top-level blocks follow
   *  the editor's top-level nodes in order (empty paragraphs and draft query blocks write nothing; the `<!-- -->`
   *  separators have no node); inside a block the n-th mdast heading is the n-th heading node. */
  function outlineMap(text: string): { headings: OutlineHeading[]; pos: number[]; heading: boolean[] } {
    const d = parse(text)
    const headings = outlineHeadingsOf(d)
    const nodes: { node: PMNode; pos: number }[] = []
    editor.state.doc.forEach((n, off) => {
      if (n.type.name === 'rawBlock' && n.attrs.draft) return
      if (isUnwritten(n)) return
      nodes.push({ node: n, pos: off })
    })
    const pairOf: number[] = []
    let j = 0
    d.blocks.forEach((b, i) => {
      pairOf[i] = -1
      if (j >= nodes.length) return
      const sep = b.raw.trim() === END_LIST && !(nodes[j].node.type.name === 'rawBlock' && String(nodes[j].node.attrs.source) === b.raw)
      if (!sep) pairOf[i] = j++
    })
    const pos: number[] = []
    const heading: boolean[] = []
    let bi = 0
    for (const h of headings) {
      while (bi < d.blocks.length - 1 && d.blocks[bi].range[1] <= h.from) bi++
      const b = d.blocks[bi]
      const pair = b ? nodes[pairOf[bi]] : undefined
      if (!pair) { pos.push(0); heading.push(false); continue }
      if (pair.node.type.name === 'rawBlock') { pos.push(pair.pos); heading.push(false); continue }
      const starts: number[] = []
      const walk = (n: { type: string; position?: { start: { offset?: number } }; children?: unknown[] }) => {
        if (n.type === 'heading') starts.push(n.position?.start.offset ?? -1)
        if (Array.isArray(n.children)) for (const c of n.children) walk(c as typeof n)
      }
      walk(b.node as never)
      const k = starts.indexOf(h.from)
      let found: number | null = null
      let seen = 0
      if (k >= 0) {
        if (pair.node.type.name === 'heading') found = k === 0 ? pair.pos : null
        else pair.node.descendants((c, p) => {
          if (found !== null) return false
          if (c.type.name === 'heading') { if (seen++ === k) found = pair.pos + 1 + p; return false }
          return true
        })
      }
      pos.push(found ?? pair.pos)
      heading.push(found !== null)
    }
    return { headings, pos, heading }
  }
}

/** Slice P (§5.3): a wikilink chip's target, section and alias at `pos`. */
function linkAtPos(doc: PMNode, pos: number): { target: string; fragment: string | null; alias: string | null; embed: boolean } | null {
  if (pos < 0 || pos > doc.content.size) return null
  const node = doc.nodeAt(pos)
  if (!node || node.type.name !== 'wikiLink') return null
  const v = String(node.attrs.value)
  const pipe = /\\?\|/.exec(v)
  const alias = pipe ? v.slice(pipe.index + pipe[0].length).trim() || null : null
  const { target, fragment } = linkParts(v)
  // An inline embed's text after `|` is its mode word (`link`), not a link text.
  if (node.attrs.embed) return { target, fragment, alias: null, embed: true }
  return { target, fragment, alias, embed: false }
}

/** Characters a wikilink target or text can't hold without changing what it parses to (FR-FMT-07). */
const UNWRITABLE = /\[\[|\]\]|\||[\r\n]/

/** The event comes from a form field (input, textarea, select) the app rendered inside the document (an embed). */
function formField(event: Event): boolean {
  const el = event.target as HTMLElement | null
  return !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
}

/** The DOM selection is inside the app-rendered content of a block embed (not this editor's own text). */
function inEmbedDom(view: EditorView): boolean {
  const sel = typeof window !== 'undefined' ? window.getSelection() : null
  const node = sel?.anchorNode ?? null
  const el = node ? (node.nodeType === 1 ? (node as Element) : node.parentElement) : null
  // D-606: a read-only table is guarded like an embed's content (its text isn't this document's).
  const block = el?.closest?.('.embed-block, [data-table-readonly]')
  return !!block && view.dom.contains(block) && block !== view.dom
}

/** The target part of an embed's inner text. */
function linkTargetOf(value: string): string {
  const left = value.split(/\\?\|/)[0]
  const hash = left.indexOf('#')
  return (hash >= 0 ? left.slice(0, hash) : left).trim()
}

function hasInline(node: PMNode): boolean {
  let found = false
  node.descendants((n) => { if (n.isInline && !n.isText) found = true; return !found })
  return found
}

/** Slice MM (D-772): list keys inside a mindmap keep its body one list. The caret's mindmap callout, the depth of its
 *  list item and whether that item is top-level, or null outside a mindmap item. */
function mindmapItem(state: EditorState): { callout: number; item: number; top: boolean } | null {
  const { $from, empty } = state.selection
  if (!empty || $from.parent.type.name !== 'paragraph') return null
  for (let d = $from.depth - 1; d > 0; d--) {
    const n = $from.node(d)
    if (n.type.name === 'callout') {
      if (String(n.attrs.calloutType).toLowerCase() !== 'mindmap' || d !== 1) return null
      const item = $from.depth - 1
      if ($from.node(item).type.name !== 'listItem') return null
      return { callout: d, item, top: item === d + 2 }
    }
  }
  return null
}
const MindmapKeys = Extension.create({
  name: 'teggMindmapKeys',
  priority: 1001,
  addKeyboardShortcuts() {
    /** The mindmap becomes one empty paragraph (its only item was empty). */
    const toParagraph = (state: EditorState, dispatch: (tr: Transaction) => void, callout: number) => {
      const $f = state.selection.$from
      // D-780: a titled mindmap keeps its block and title; ⌫ goes to the end of the title (⏎ is handled by the caller).
      const title = $f.node(callout).firstChild
      if (title?.type.name === 'calloutTitle' && title.content.size > 0) {
        const end = $f.before(callout) + 1 + title.nodeSize - 1
        dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(end), -1)).scrollIntoView())
        return true
      }
      const start = $f.before(callout)
      const end = $f.after(callout)
      const tr = closeHistory(state.tr).replaceWith(start, end, state.schema.nodes.paragraph.create())
      tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1)))
      dispatch(tr.scrollIntoView())
      return true
    }
    return {
      Enter: ({ editor }) => {
        const st = editor.state
        // ⏎ in a mindmap's title moves the caret to the end of its first item (D-771).
        const $t = st.selection.$from
        if ($t.parent.type.name === 'calloutTitle' && $t.depth === 2 && String($t.node(1).attrs.calloutType).toLowerCase() === 'mindmap' && $t.node(1).childCount > 1) {
          const list = $t.node(1).child(1)
          if (/List$/.test(list.type.name) && list.firstChild?.firstChild) {
            const at = $t.after(2) + 2 + list.firstChild.firstChild.nodeSize - 1
            editor.view.dispatch(st.tr.setSelection(TextSelection.near(st.doc.resolve(at), -1)).scrollIntoView())
            return true
          }
        }
        const m = mindmapItem(st)
        if (!m || !m.top) return false
        const $f = st.selection.$from
        const item = $f.node(m.item)
        if (item.childCount !== 1 || item.child(0).content.size !== 0) return false
        const list = $f.node(m.item - 1)
        const titled = ($f.node(m.callout).firstChild?.type.name === 'calloutTitle') && $f.node(m.callout).firstChild!.content.size > 0
        if (list.childCount === 1 && !titled) return toParagraph(st, editor.view.dispatch, m.callout)
        // ⏎ on an empty top-level item: the caret moves to a new paragraph after the mindmap; the item goes, unless it
        // is a titled mindmap's only item (D-780: it stays, the block keeps its title and nothing is written).
        const tr = list.childCount === 1 ? st.tr : st.tr.delete($f.before(m.item), $f.after(m.item))
        const after = tr.mapping.map($f.after(m.callout))
        tr.insert(after, st.schema.nodes.paragraph.create())
        tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1)))
        editor.view.dispatch(tr.scrollIntoView())
        return true
      },
      'Shift-Tab': ({ editor }) => {
        const m = mindmapItem(editor.state)
        return !!m && m.top
      },
      Backspace: ({ editor }) => {
        const st = editor.state
        const m = mindmapItem(st)
        if (!m || !m.top || st.selection.$from.parentOffset !== 0) return false
        const $f = st.selection.$from
        const list = $f.node(m.item - 1)
        const item = $f.node(m.item)
        if (list.childCount !== 1 || item.childCount !== 1 || item.child(0).content.size !== 0) return false
        return toParagraph(st, editor.view.dispatch, m.callout)
      },
    }
  },
})

/** 4F (D-428): keys on a selected block embed, and leaving a nested editor. Runs before every other keymap. */
function embedKeys(get: () => { opts: EditorOptions; selectedEmbed(): { pos: number } | null; selectedQuery(): { pos: number } | null; atEdge(d: 'up' | 'down'): boolean; hasBlockSel(): boolean; intoEmbed(d: 'up' | 'down'): boolean; atomStep(d: 'up' | 'down'): boolean }) {
  return Extension.create({
    name: 'teggEmbedKeys',
    priority: 1000,
    addKeyboardShortcuts() {
      const key = (k: 'enter' | 'open' | 'preview') => () => {
        const a = get()
        // Slice Q (R144): ⌘↩ on a selected query block opens its editor in the app.
        if (k === 'open') {
          const q = a.selectedQuery()
          const onKey = a.opts.onQueryKey ?? a.opts.ui?.onQueryKey
          if (q && onKey) return !!onKey(q.pos, 'open')
        }
        const e = a.selectedEmbed()
        return !!e && !!a.opts.onEmbedKey?.(e.pos, k)
      }
      const leave = (how: 'up' | 'down') => () => {
        const a = get()
        if (a.atomStep(how)) return true
        if (a.intoEmbed(how)) return true
        return !!a.opts.onLeave && a.atEdge(how) && a.opts.onLeave(how)
      }
      return {
        Enter: key('enter'),
        'Mod-Enter': key('open'),
        'Meta-Enter': key('open'),
        'Alt-Space': key('preview'),
        Escape: () => {
          const a = get()
          return !!a.opts.onLeave && !a.hasBlockSel() && a.opts.onLeave('escape')
        },
        ArrowUp: leave('up'),
        ArrowDown: leave('down'),
      }
    },
  })
}

/** Issue 112 b: a new value for every transaction that asked to scroll the selection into view (`tr.scrollIntoView()`),
 *  so the view can tell their scroll from ProseMirror's own after a focus (`handleScrollToSelection`). */
const NO_SCROLL_ASK: object = {}
const scrollAskKey = new PluginKey<object>('teggScrollAsk')
const ScrollAsk = Extension.create({
  name: 'teggScrollAsk',
  addProseMirrorPlugins() {
    return [new Plugin<object>({ key: scrollAskKey, state: { init: () => NO_SCROLL_ASK, apply: (tr, last) => (tr.scrolledIntoView ? {} : last) } })]
  },
})

/** Slice Q (D-1470): the caret never rests inside a nested query fence; a collapsed selection there selects the block. */
const QueryGuard = Extension.create({
  name: 'teggQueryGuard',
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction: (_trs, _old, state) => {
        const sel = state.selection
        if (!(sel instanceof TextSelection) || !sel.empty || !isQueryCode(sel.$from.parent)) return null
        return state.tr.setSelection(NodeSelection.create(state.doc, sel.$from.before())).setMeta('addToHistory', false)
      },
    })]
  },
})

/** 5A-2 (ms5-tasks §11.5): the hint of an empty body without the app's presentation (`emptyHint`): a widget, never
 *  part of the text. */
function emptyHint(text: string) {
  return Extension.create({
    name: 'teggEmptyHint',
    addProseMirrorPlugins() {
      return [hintPlugin(text, (state) => (emptyNote(state) ? 1 : null))]
    },
  })
}
