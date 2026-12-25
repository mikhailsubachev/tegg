// Slice SM-2 (docs/contracts/standard-markdown-writing.md §4; FR-FMT-14 AC-17, AC-19): text being added to the note is
// inserted in its final form. `[[A]]` becomes a standard link when the app knows its target; while the app doesn't know
// yet, the node is remembered and takes the standard form on the answer, unless the note was saved before (D-3193).
import { Fragment, type Mark, type Node as PMNode, type ResolvedPos, type Schema } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { embedValue, linkTarget as targetOf, markdownTree, standardLink, standardWikiLink } from '@tegg/doc'
import { blockToPM } from './convert'
import { linkText, type LinkChoice } from './links'
import { linkTarget, type EditorUi } from './present'

type Ui = EditorUi | undefined

/** The app's hooks; null: the editor writes the old forms. */
export const standardOf = (ui: Ui) => (ui?.standardTarget && ui.source ? { target: ui.standardTarget, source: ui.source() } : null)

/** Positions of added `[[A]]` nodes whose target isn't known yet. */
export const pendingKey = new PluginKey<readonly number[]>('teggPendingLinks')
export const pendingLinks = () => new Plugin<readonly number[]>({
  key: pendingKey,
  state: {
    init: () => [],
    apply: (tr, was) => {
      const meta = tr.getMeta(pendingKey) as { add?: number[]; set?: number[] } | undefined
      if (meta?.set) return meta.set
      const now = tr.docChanged ? was.map((p) => tr.mapping.mapResult(p, 1)).filter((r) => !r.deletedAfter).map((r) => r.pos) : was
      return meta?.add ? [...now, ...meta.add] : now
    },
  },
})
export const isPending = (state: EditorState, pos: number) => !!pendingKey.getState(state)?.includes(pos)

/** The editor's options by view, for `insertEmbeds`. */
export const uiOfView = new WeakMap<EditorView, EditorUi>()

const BARRED = new Set(['link', 'highlight', 'code'])
const place = ($p: ResolvedPos) => {
  let inTable = false
  let inMap = false
  for (let d = $p.depth; d > 0; d--) {
    const n = $p.node(d)
    if (n.type.name === 'tableCell' || n.type.name === 'tableHeader') inTable = true
    if (n.type.name === 'callout' && String(n.attrs.calloutType).toLowerCase() === 'mindmap') inMap = true
  }
  return { inTable, inMap }
}

/** Inline Markdown → editor nodes, with `marks` around them. */
function inlineNodes(md: string, schema: Schema, marks: readonly Mark[]): PMNode[] {
  const p = markdownTree(md).children[0]
  if (p?.type !== 'paragraph') return []
  return (blockToPM(p, md).content ?? []).map((j) => {
    const n = schema.nodeFromJSON(j)
    return n.mark(marks.reduce((set, m) => m.addToSet(set), n.marks))
  })
}

const unknown = (ui: Ui, value: string, embed: boolean) => {
  const { target } = linkTarget(value)
  return target !== '' && standardOf(ui)?.target(target.normalize('NFC'), embed) === undefined
}

/** What a `[[value]]` added at `$at` is inserted as; `pending`: ask again when the target is known. */
export function addedWikiLink(ui: Ui, schema: Schema, value: string, embed: boolean, $at: ResolvedPos, marks: readonly Mark[] = []): { nodes: PMNode[]; pending: boolean } {
  const old = schema.nodes.wikiLink.create({ value, embed }, null, marks)
  const std = standardOf(ui)
  if (!std || marks.some((m) => BARRED.has(m.type.name))) return { nodes: [old], pending: false }
  const md = standardWikiLink(`${embed ? '!' : ''}[[${value}]]`, std.source, std.target, place($at))
  const nodes = md === null ? [] : inlineNodes(md, schema, marks)
  return nodes.length ? { nodes, pending: false } : { nodes: [old], pending: unknown(ui, value, embed) }
}

/** A link to a chosen object; `text` replaces its title. */
export function chosenLink(ui: Ui, schema: Schema, c: LinkChoice, text?: string): PMNode[] {
  const std = c.wikilink ? null : standardOf(ui)
  if (std) {
    const nodes = inlineNodes(standardLink(std.source, targetOf(c.path.normalize('NFC'), c.title), { text: text ?? c.viaAlias }), schema, [])
    if (nodes.length) return nodes
  }
  let value = linkText(c)
  if (text) {
    const t = value.split('|')[0]
    value = text === t ? t : `${t}|${text}`
  }
  return [schema.nodes.wikiLink.create({ value, embed: false })]
}

/** The source of a block embed `![[value]]` being added. */
export function addedEmbed(ui: Ui, value: string): { source: string; pending: boolean } {
  const old = `![[${value}]]`
  const std = standardOf(ui)
  if (!std) return { source: old, pending: false }
  const md = standardWikiLink(old, std.source, std.target, { sole: true })
  return md === null ? { source: old, pending: unknown(ui, value, true) } : { source: md, pending: false }
}

/** `tr` with the `[[A]]` nodes it adds remembered while their targets aren't known. */
export function markPending(ui: Ui, tr: Transaction): Transaction {
  if (!standardOf(ui)) return tr
  const add: number[] = []
  tr.mapping.maps.forEach((map, i) => map.forEach((_a, _b, from, to) => {
    const rest = tr.mapping.slice(i + 1)
    const a = rest.map(from, 1)
    const b = rest.map(to, -1)
    if (b > a) tr.doc.nodesBetween(a, b, (n, pos) => {
      if (pos < a || add.includes(pos)) return true
      const raw = n.type.name === 'rawBlock' && n.attrs.kind === 'embed' && /^\s*!\[\[/.test(String(n.attrs.source))
      const value = raw ? embedValue(String(n.attrs.source)) : String(n.attrs.value)
      if ((raw || (n.type.name === 'wikiLink' && !n.attrs.href)) && unknown(ui, value, raw || !!n.attrs.embed)) add.push(pos)
      return true
    })
  }))
  return add.length ? tr.setMeta(pendingKey, { add }) : tr
}

/** The app knows more targets: the remembered nodes that have one now take the standard form (not an undo step). */
export function settlePending(ui: Ui, state: EditorState): Transaction | null {
  const waiting = pendingKey.getState(state) ?? []
  if (!waiting.length || !standardOf(ui)) return null
  const tr = state.tr
  const keep: number[] = []
  for (const pos of [...waiting].sort((a, b) => b - a)) {
    const n = state.doc.nodeAt(pos)
    if (n?.type.name === 'wikiLink') {
      const r = addedWikiLink(ui, state.schema, String(n.attrs.value), !!n.attrs.embed, state.doc.resolve(pos), n.marks)
      if (r.pending) keep.push(pos)
      else if (r.nodes[0].type !== n.type || r.nodes[0].attrs.href) tr.replaceWith(pos, pos + n.nodeSize, Fragment.from(r.nodes))
    } else if (n?.type.name === 'rawBlock') {
      const r = addedEmbed(ui, embedValue(String(n.attrs.source)))
      if (r.pending) keep.push(pos)
      else if (r.source !== n.attrs.source) tr.setNodeMarkup(pos, undefined, { ...n.attrs, source: r.source })
    }
  }
  if (!tr.docChanged && keep.length === waiting.length) return null
  return tr.setMeta(pendingKey, { set: keep.map((p) => tr.mapping.map(p, 1)) }).setMeta('addToHistory', false)
}
