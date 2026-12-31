// Tegg document engine: source-preserving Markdown documents (ADR 0001, ADR 0003).
// Public interface: docs/contracts/ms1-core.md §4. Ported from spike S1 (D-83).

import { parse, type Doc } from './parse.js'
import { isStandardHeader, standardHeader } from './header.js'
import { moveText } from './standardize.js'
import { flowList, formatEntry, formatKey, setAttribute, type Value } from './edit.js'

export type { Range, BlockKind, Block, FrontmatterEntry, Frontmatter, Doc } from './parse.js'
export { decode, encode, parse, markdownTree } from './parse.js'
export { editBlock, formatScalar, renderBlock, setAttribute, setDateRange, removeAttribute, renameLinkTarget, type Value } from './edit.js'
export { tags, tagKey, type Tag } from './links.js'
import { wikilinks as scanLinks } from './links.js'

/** A link as the contract defines it (§4); the engine's internal `targetRange` is used only for renames. */
export interface WikiLink {
  embed: boolean
  range: readonly [number, number]
  target: string
  subpath: string | null
  alias: string | null
  escapedPipe: boolean
  inFrontmatter: boolean
}
export function wikilinks(doc: Doc): WikiLink[] {
  return scanLinks(doc).map(({ embed, range, target, subpath, alias, escapedPipe, inFrontmatter }) => ({ embed, range, target, subpath, alias, escapedPipe, inFrontmatter }))
}
export { extract, type Extracted } from './extract.js'
export { undocs } from './undocs.js'
export { standardize, standardLink, standardWikiLink, encodePath, linkTarget, moveText, type StandardTarget, type TargetLookup } from './standardize.js'
export { standardHeader, isStandardHeader }
export { CALLOUT_WORDS, calloutLabel, decodePath, embedValue, fileLink, imageText, isImage, isPdf, isRelativeTarget, LABEL_WORDS, localPath, mapLabel, soleFile, standardFile } from './standard.js'
export { embedParts, withEmbedMode, embedSection, embedsIn, embedsInDoc, isAttachmentTarget, type EmbedMode, type Section } from './embed.js'
export { excerptWindow, atOf, type At, type BlockText, type Excerpt, type ExcerptSeg, type Mark, type Segment, type LinkTarget } from './excerpt.js'

/** FR-FMT-07: a Doc is the original text plus ranges, so serializing never regenerates anything. */
export function serialize(doc: Doc): string {
  return doc.text
}

/** D-96: `type` is the type name in lower case with spaces as `-` ('Quick Note' → `quick-note`). */
export function typeKey(type: string): string {
  return type.normalize('NFC').trim().toLowerCase().replace(/\s+/g, '-')
}

/** FR-FMT-02 AC-1, D-96: keys `id, type, title, <attributes>, created, modified`, then the body. */
export function newNote(opts: { type: string; title: string; attributes?: [string, Value][]; body?: string; now: string; newId: () => string }): string {
  const entries: [string, Value][] = [
    ['id', opts.newId()],
    ['type', typeKey(opts.type)],
    ['title', opts.title.normalize('NFC')],
    ...(opts.attributes ?? []).filter(([, v]) => v !== null),
    ['created', { datetime: opts.now }],
    ['modified', { datetime: opts.now }],
  ]
  const body = (opts.body ?? '').normalize('NFC')
  const head = '---\n' + entries.map(([k, v]) => formatEntry(k, v)).join('') + '---\n'
  // Canonical style: the body starts on the line after the closing `---` (as the Tegg fixtures).
  return standardHeader(head) + (body === '' || body.endsWith('\n') ? body : body + '\n')
}

/** FR-FMT-02 AC-3, D-54: the first edit of a file without `id` adds `id` and `type: page`, nothing else. */
export function ensureIdentity(doc: Doc, opts: { now: string; newId: () => string }): string {
  const data = doc.frontmatter?.data ?? null
  if (doc.frontmatter?.error) return doc.text // invalid YAML is never rewritten automatically (NFR-REL-03)
  if (data && typeof data.id === 'string' && data.id.trim() !== '') return doc.text
  let text = setAttribute(doc, 'id', opts.newId())
  const after = parse(text)
  if (!(after.frontmatter?.data && typeof after.frontmatter.data.type === 'string')) text = setAttribute(after, 'type', 'page')
  return text
}

/** FR-FMT-02 AC-4, D-55: `modified` changes only when content or attributes changed. */
export function touchModified(before: string, after: string, now: string): string {
  const strip = (t: string) => {
    const d = parse(t)
    const e = d.frontmatter?.entries.find((x) => x.key === 'modified')
    return e ? t.slice(0, e.range[0]) + t.slice(e.range[1]) : t
  }
  if (strip(before) === strip(after)) return after
  return setAttribute(parse(after), 'modified', { datetime: now })
}

// ---------------------------------------------------------------- slice 3D (ms3-shell §14.5)

export { setValue, setRange, setFlowList, flowList } from './edit.js'

/** D-232, FR-TYP-03 AC-12: the bytes of a new object. Order: `id`, `type`, `title`; each schema attribute (the
 *  template's entry verbatim, else its default, else omitted); the template's other entries verbatim (minus identity,
 *  `review`, `created`, `modified`); `review: unreviewed` when review is on (D-3463; an older `locked` reads as on, D-3462); `created`, `modified`; the
 *  template's body verbatim. A template with invalid frontmatter contributes only its body (§14.10 item 9). */
export function newObject(opts: {
  type: { key: string; attributes: { key: string; type: string; default?: unknown; options?: { label: string; color?: string | null; state?: string | null }[] }[]; review: 'off' | 'on' | 'locked' }
  title: string
  template: string | null
  /** standard-markdown-writing §3: the vault paths of the template and the new object, for the template's links. */
  paths?: { template: string; note: string }
  now: string
  newId: () => string
  /** ms5-tasks §5 (D-470): explicit values that win over template and default. Values for keys that aren't schema
   *  attributes are written after the template's keys, `tags` then `source` first; lists in flow style. */
  values?: [string, Value][]
  /** ms5-tasks §11.2 (5A-2, D-524): the body after the frontmatter instead of the template's body (the template's
   *  frontmatter entries still apply). */
  body?: string
  /** ms5-capture §3.2 (5B, D-540, D-595): a capture. With it: `review: unreviewed` only on review types (D-604), then
   *  `created`, `modified` (no `captured` key, D-595); the template's `id, type, title, tags, review, captured,
   *  created, modified` are ignored and its body is never used (D-540, D-567). */
  capture?: true
}): string {
  const tpl = opts.template === null ? null : parse(opts.template)
  const tplEntries = new Map<string, string>()
  if (tpl?.frontmatter && !tpl.frontmatter.error) {
    for (const e of tpl.frontmatter.entries) {
      let raw = tpl.text.slice(e.range[0], e.range[1]).replace(/\r\n/g, '\n')
      if (!raw.endsWith('\n')) raw += '\n'
      tplEntries.set(e.key.normalize('NFC'), raw.normalize('NFC'))
    }
  }
  let out = '---\n' + formatEntry('id', opts.newId()) + formatEntry('type', opts.type.key.normalize('NFC')) + formatEntry('title', opts.title.normalize('NFC'))
  const used = new Set<string>(['id', 'type', 'title', 'review', 'created', 'modified', 'captured'])
  if (opts.capture) for (const k of ['tags', 'captured']) tplEntries.delete(k)
  const values = new Map<string, Value>((opts.values ?? []).map(([k, v]) => [k.normalize('NFC'), v]))
  const entry = (k: string, v: Value) => (Array.isArray(v) ? `${formatKey(k)}: ${flowList(v)}\n` : formatEntry(k, v))
  for (const a of opts.type.attributes) {
    const key = a.key.normalize('NFC')
    if (a.type === 'date-range') {
      for (const half of [`${key}-start`, `${key}-end`]) {
        used.add(half)
        const t = tplEntries.get(half)
        if (t !== undefined) out += t
      }
      continue
    }
    used.add(key)
    const t = tplEntries.get(key)
    const given = values.get(key)
    if (given !== undefined) {
      if (given !== null && !(Array.isArray(given) && given.length === 0)) out += entry(key, given)
    } else if (t !== undefined) out += t
    else if (opts.type.key === 'task' && key === 'status' && a.options?.length) {
      // D-470, D-503: a new Task gets the first status whose state is Open (absent or unknown state counts as Open).
      const known = ['open', 'in-progress', 'done', 'cancelled']
      const first = a.options.find((o) => !o.state || !known.includes(o.state) || o.state === 'open')
      if (first) out += formatEntry(key, first.label)
    } else {
      const v = defaultValue(a.type, a.default)
      if (v !== null) out += formatEntry(key, v)
    }
  }
  for (const [k, raw] of tplEntries) if (!used.has(k) && !values.has(k)) out += raw
  const rest = [...values.keys()].filter((k) => !used.has(k))
  rest.sort((x, y) => rank(x) - rank(y))
  for (const k of rest) {
    const v = values.get(k)!
    if (v !== null && !(Array.isArray(v) && v.length === 0)) out += entry(k, v)
  }
  if (opts.type.review !== 'off') out += formatEntry('review', 'unreviewed') // a capture too only on review types (D-604)
  out += formatEntry('created', { datetime: opts.now }) + formatEntry('modified', { datetime: opts.now }) + '---\n'
  out = standardHeader(out)
  if (opts.body !== undefined) {
    const body = opts.body.normalize('NFC')
    if (body !== '') out += body.endsWith('\n') ? body : body + '\n'
  } else if (tpl && !opts.capture) {
    const body = tpl.text.slice(tpl.bodyStart)
    out += opts.paths ? moveText(body, opts.paths.template, opts.paths.note) : body
  }
  return out
}

/** D-470: universal keys Tegg writes, in this order, before other given keys. */
function rank(k: string): number {
  const i = ['tags', 'source'].indexOf(k)
  return i < 0 ? 2 : i
}

/** A schema default as the Value written for its attribute type (null = nothing written). */
function defaultValue(type: string, d: unknown): Value | null {
  if (d === null || d === undefined || d === '' || (Array.isArray(d) && d.length === 0)) return null
  if (typeof d === 'string') {
    const s = d.normalize('NFC')
    if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(s)) return { date: s }
    if (type === 'date-time') return { datetime: s }
    if (type === 'relation') {
      const m = /^\[\[(.*)\]\]$/.exec(s)
      return { link: m ? m[1] : s }
    }
    if (type === 'multi-select') return [s]
    return s
  }
  if (typeof d === 'number' || typeof d === 'boolean') return d
  if (Array.isArray(d)) return d.map((x) => defaultValue(type === 'multi-select' ? 'text' : type, x)).filter((x): x is Value => x !== null)
  return null
}

/** D-239, FR-TYP-13: the matched type key of a `type` value. Absent → Page (single); a value that isn't one
 *  non-empty string (list, number, null, blank) → Page, not single. */
export function typeMatch(value: unknown): { key: string; single: boolean } {
  if (value === undefined) return { key: 'page', single: true }
  if (typeof value === 'string' && value.trim() !== '') return { key: typeKey(value), single: true }
  return { key: 'page', single: false }
}

// ---------------------------------------------------------------- slice 4B (ms4-daily §1, §5, §6)

export { parseDate, localDate, localIso, localMidnight, addDays, formatDate, dailyFileStem, expandDailyTemplate, newDailyNote, fixDailyTitle, dateRows, instantOf, dailyOrder, firstWeekday, parseInstant } from './daily.js'

// ---------------------------------------------------------------- slice 4C (ms4-jobs §2.3)

export { transform, rewriteLinks, resolveFrom, d184Text, contentLine, type TextOp, type Transformed } from './transform.js'

// ---------------------------------------------------------------- slice 5A-1 (ms5-tasks §5)

export { applyTaskChange, completeTask, type TaskChange, type TaskState, type TaskDefsLike } from './task.js'

// ---------------------------------------------------------------- slice 5A-2 (ms5-tasks §11.1)

export { conversionUnit, objectFromUnit, replaceUnitWithEmbed, type ConvertUnit } from './convert.js'

// ---------------------------------------------------------------- slice 5B (ms5-capture §3.1, §7.3)

export { captureParts, type CaptureParts } from './capture.js'
// Slice SH (android-share §8): share to Tegg on Android.
export { shareState, shareBody, shareUrl, shareCanSave, shareNote, type ShareFile, type ShareInput, type ShareState } from './share.js'
export { applyInboxChange, appendSection, type InboxChange } from './inbox.js'
export { cellBlocks, cellBreaks, cellLines, type CellBlock, tableCells, displayTable, displayTables, displayTablesAt, needsDisplayTable, splitRow, type TableAlign, type TableCells } from './table.js'
export { cardBlocks, type CardBlock, type CardItem, type CardMark, type CardSpan } from './card.js'

// ---------------------------------------------------------------- slice 6A (ms6-trash-media §3.1, §3.3, §3.5)

export { mediaInfo, mediaNames, mediaObject, isGenericName, pastedImageName, sanitizeStem, type MediaInfo, type MediaNames, type MediaObjectFields, type NameRequest } from './media.js'

// ---------------------------------------------------------------- slice 4D-lite (ms4-tags §2)

export { tagName, tagFile, setTagColor, type TagNameResult } from './tags.js'
export { mindmapTree, toObsidianForm, wrapMindmap, unwrapMindmap, setMindmapLayout, layoutOf, calloutHead, mindmapLabel, calloutBody, isMindmapBlock, isMindmapHint, type MindInline, type MindItem, type MindRoot, type MindmapTree, type MindmapLayout } from './mindmap.js'

// ---------------------------------------------------------------- slice Q (v1-queries §3.1)

export { queryFences, savedName, withSavedName, referenceFence, newQueryFence, queryNameKey, type QueryFence } from './queryfence.js'
export { fenceUsage, withUsage, applyFenceUsage, relinkFenceLaneOrderPatches, type UsageSort, type FenceUsage, type UsageChange, type UsageView, type UsageLanes, type UsageGroup, type UsageWidths } from './queryfence.js'

// ---------------------------------------------------------------- slice I1 (v1-import §7.1)

export { importScan, importNote, importNew, type ImportScanDto, type ScannedLink, type ImportNoteSpec, type ImportNewSpec, type FmValue, type LinkEdit, type ReportData } from './import.js'

// ---------------------------------------------------------------- slice OL (v1-outline §1)

export { outlineHeadings, outlineHeadingsOf, outlineTree, foldKey, railDepth, railRows, headingForFragment, RAIL_MAX_ROWS, type HeadingLevel, type OutlineHeading, type OutlineNode } from './outline.js'

// ---------------------------------------------------------------- slice Q2 (v1-views §1.9)

export { applyBoardMove, applyPeriodMove, type BoardMove, type PeriodMove } from './board.js'
export { localFilePath, urlKind, urlParts, type UrlPart } from './urls.js'

// ---------------------------------------------------------------- slice EX-1 (v1-export §1)

export { exportMarkdown, exportQueries, exportText, type ExportTarget, type ExportProperty, type ExportBody, type ExportEmbed, type ExportRow, type ExportQuery, type ExportDoc, type ExportStrings, type ExportOut } from './export.js'
export { exportBlocks, type PrintAlign, type PrintBlock, type PrintDoc, type PrintInline, type PrintMark } from './print.js'
