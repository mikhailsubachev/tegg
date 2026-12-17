// Slice 4C (docs/contracts/ms4-jobs.md §2.3): the text side of the job engine. Rust plans and writes; every byte change
// comes from here (one text engine, D-82). Link form rules: D-383; frontmatter links: D-388; NFC: FR-FMT-12.
// All ops of one call are computed as patches on the original text, so `edits` are ranges of the input.

import type { Link, Nodes } from 'mdast'
import { applyPatches, entryKeyText, entryPatch, formatEntry, formatKey, type Patch, type Value } from './edit.js'
import { headerLayout, keepLayout } from './header.js'
import { wikilinks } from './links.js'
import { parse, type Doc, type FrontmatterEntry, type Range } from './parse.js'
import { inlineUrl, normalizePath, relPath } from './paths.js'
import { decodePath, isRelativeTarget } from './standard.js'
import { undocs } from './undocs.js'
import { encodePath, linkText, moveText, standardize, standardLink, standardPath, type StandardTarget } from './standardize.js'
import { applyInboxChange, type InboxChange } from './inbox.js'
import { mergeInto, removeTagPatches, renameTagPatches } from './tagops.js'
import { relinkFenceLaneOrderPatches, renameSavedQueryPatches } from './queryfence.js'
import { importNew, importNote, importScan, type ImportNewSpec, type ImportNoteSpec } from './import.js'
import { isAlias, isMap, isScalar, isSeq, parseDocument, visit, type Node as YamlNode, type Pair } from 'yaml'

export type TextOp =
  | { op: 'retarget-links'; fromPath: string; fromStem: string; fromTitle: string; toPath: string; toStem: string; toTitle: string; paths: string[] }
  | { op: 'set-title'; title: string; now: string }
  // Slice 5B (ms5-capture §7.3): thin wrappers of `applyInboxChange` for the `inbox` job kind (not mixed with the others).
  | { op: 'set-review'; value: 'reviewed' | 'unreviewed'; now: string }
  | { op: 'set-type'; type: string; now: string }
  | { op: 'add-tags'; tags: string[]; now: string }
  | { op: 'append-link'; target: string; now: string }
  // D-573: a bulk `Link to…`; each file gets the D-184 text of `toPath` from its own folder (D-291 over `paths`).
  | { op: 'append-link-to'; toPath: string; toTitle: string; paths: string[]; now: string }
  // Slice 4D-lite (ms4-tags §4.2): tag jobs, merge and restore through an open editor.
  | { op: 'rename-tag'; key: string; to: string }
  | { op: 'remove-tag'; key: string }
  | { op: 'merge-into'; others: { path: string; title: string; text: string }[]; now: string }
  | { op: 'replace'; text: string }
  // Slice 4E-1 (ms4-jobs §14.4, D-804, D-810, D-813, D-826, D-829).
  | { op: 'map-properties'; map: { from: string; to: string | 'content' }[]; labels: Record<string, string> }
  | { op: 'keep-targets'; fromPath: string; toPath: string; paths: string[] }
  // A type move's own type change: `type` and, unless `now` is null (a template, D-829), `modified`; never `review` (D-826).
  | { op: 'change-type'; type: string; now: string | null; id?: string }
  // D-838: in a note that doesn't move, keep every link on its target when `fromPath` becomes `toPath`.
  | { op: 'hold-targets'; fromPath: string; toPath: string; paths: string[] }
  // 4E-1 (D-810, D-838): every link of the note at `source` keeps its target when all `moves` happen together (the
  // note itself may be one of them); `paths` are the vault's note paths before the moves, `files` its other files
  // (attachments): a relative link to one follows a moved note only when it names one of them (QA 4E-1 4 N2).
  | { op: 'relink'; moves: { from: string; to: string }[]; paths: string[]; files?: string[] }
  // Slice 4E-2 (ms4-jobs §14.4, §14.9.2, D-814): removes the frontmatter entry `key` with its value lines; full-line
  // comments above it stay; `modified` is not touched. Any entry it is given goes, empty or not (D-843: the planner
  // never gives it an empty one).
  | { op: 'remove-key'; key: string }
  /** ms4-jobs §15.2: sets `review` to `value` and nothing else (no `modified`). */
  | { op: 'put-review'; value: 'reviewed' | 'unreviewed' }
  // Slice Q (v1-queries §3.1, D-1468): the `query-rename` job's usages: every `saved:` line of a query fence (any depth)
  // naming `from` (name key: NFC, case-insensitive) gets `to`; nothing else, no `modified` change.
  | { op: 'rename-saved-query'; from: string; to: string }
  // Slice I1 (v1-import §7.1, D-1534): the Capacities import. Each is the only op of its call and answers `bytes` with
  // no edits: `import-scan` the scan as JSON (never written to disk), the other two a new file's whole text.
  | { op: 'import-scan' }
  // Slice SM-3 (standard-markdown-writing §5): the whole note in the standard forms, the only op of its call.
  | { op: 'standardize'; targets: Record<string, StandardTarget | null> }
  | { op: 'import-note'; spec: ImportNoteSpec }
  | { op: 'import-new'; spec: ImportNewSpec }

export type Transformed = { kind: 'bytes'; text: string; edits: { start: number; end: number }[] } | { kind: 'unchanged' }

type Retarget = Extract<TextOp, { op: 'retarget-links' }>
type MapProps = Extract<TextOp, { op: 'map-properties' }>
type KeepTargets = Extract<TextOp, { op: 'keep-targets' }>
const MOVE_OPS = new Set(['map-properties', 'keep-targets', 'change-type', 'hold-targets', 'relink'])
type Relink = Extract<TextOp, { op: 'relink' }>
type HoldTargets = Extract<TextOp, { op: 'hold-targets' }>

/** Applies `ops` in order (D-82). Byte offsets in `edits` are UTF-8 offsets into the input.
 *  Standard-markdown §1 (D-3162): a note Google Docs saved is changed as its cleaned text, in one edit; when the ops
 *  change nothing it stays as it is. An import reads another program's text, and `replace` brings its own. */
export function transform(source: string, text: string, ops: TextOp[]): Transformed {
  const whole = ops.some((o) => o.op === 'import-scan' || o.op === 'import-note' || o.op === 'import-new' || o.op === 'replace')
  const clean = whole ? text : undocs(text)
  const r = apply(source, clean, ops)
  if (r.kind === 'unchanged' || whole) return r
  // A change inside the header's own text (a tag, a list) leaves the layout it found (D-3206).
  const out = keepLayout(clean, r.text)
  return clean === text && out === r.text ? r : span(text, out)
}

function apply(source: string, text: string, ops: TextOp[]): Transformed {
  // I1 (v1-import §7.1): an import op makes a text, it doesn't edit one; it is never mixed with other ops.
  if (ops.some((o) => o.op === 'import-scan' || o.op === 'import-note' || o.op === 'import-new')) {
    if (ops.length !== 1) throw new Error('An import op is the only op of its call')
    const o = ops[0]
    const out = o.op === 'import-scan' ? JSON.stringify(importScan(text)) : o.op === 'import-note' ? importNote(source, text, o.spec) : o.op === 'import-new' ? importNew(source, o.spec) : text
    return { kind: 'bytes', text: out, edits: [] }
  }
  // Slice SM-3: the whole note in the standard forms; the edit is the changed span.
  if (ops.some((o) => o.op === 'standardize')) {
    let out = text
    for (const o of ops) if (o.op === 'standardize') out = standardize(source, out, (w) => (Object.hasOwn(o.targets, w) ? o.targets[w] : undefined))
    return span(text, out)
  }
  // 4D-lite (ms4-tags §4.2): merge and replace are whole-text changes; the edit is the changed span.
  if (ops.some((o) => o.op === 'merge-into' || o.op === 'replace')) {
    let out = text
    for (const o of ops) {
      if (o.op === 'replace') out = o.text
      else if (o.op === 'merge-into') out = mergeInto(out, o.others.map((x) => ({ ...x, text: moveText(undocs(x.text), x.path, source) })), o.now)
    }
    return span(text, out)
  }
  // 5B Inbox ops (ms5-capture §7.3) are whole-text changes of `applyInboxChange`; the edit is the changed span.
  if (ops.length > 0 && ops.every((o) => o.op === 'set-review' || o.op === 'set-type' || o.op === 'add-tags' || o.op === 'append-link' || o.op === 'append-link-to')) {
    let out = text
    const changes = ops.map((o): InboxChange => (o.op === 'append-link-to' ? { op: 'append-link', target: d184Text(source, o.toPath, o.toTitle, o.paths), now: o.now, source, toPath: o.toPath, toTitle: o.toTitle } : (o as InboxChange)))
    for (const op of changes) {
      const r = applyInboxChange(out, op)
      if (r.kind === 'bytes') out = r.text
    }
    if (out === text) return { kind: 'unchanged' }
    let a = 0
    while (a < text.length && a < out.length && text[a] === out[a]) a++
    let b = 0
    while (b < text.length - a && b < out.length - a && text[text.length - 1 - b] === out[out.length - 1 - b]) b++
    const bytes = byteOffsets(text)
    return { kind: 'bytes', text: out, edits: [{ start: bytes(a), end: bytes(text.length - b) }] }
  }
  // 4E-1: a moved note gets map-properties, change-type and keep-targets in that order, each on the text the previous one
  // left (the Content lines may hold links keep-targets must see from the new folder); the edit is the changed span.
  if (ops.length > 1 && ops.some((o) => MOVE_OPS.has(o.op))) {
    let out = text
    for (const o of ops) {
      const r = apply(source, out, [o])
      if (r.kind === 'bytes') out = r.text
    }
    return span(text, out)
  }
  const doc = parse(text)
  const patches: Patch[] = []
  for (const op of ops) {
    if (op.op === 'map-properties') patches.push(...mapPatches(doc, op))
    else if (op.op === 'keep-targets') patches.push(...keepPatches(doc, op))
    else if (op.op === 'hold-targets') patches.push(...holdPatches(doc, source, op))
    else if (op.op === 'relink') patches.push(...relinkPatches(doc, source, op))
    else if (op.op === 'change-type') {
      // D-174: the edited key, then the identity keys a file without them gets (`id`, `modified`).
      const vals: [string, Value][] = [['type', op.type]]
      if (op.id && !doc.frontmatter?.entries.some((e) => e.key === 'id')) vals.push(['id', op.id])
      if (op.now !== null) vals.push(['modified', { datetime: op.now }])
      patches.push(...entryPatches(doc, vals))
    }
    if (op.op === 'set-title') patches.push(...titlePatches(doc, op.title, op.now))
    else if (op.op === 'retarget-links') patches.push(...linkPatches(doc, source, op), ...relinkFenceLaneOrderPatches(text, op))
    else if (op.op === 'rename-tag') patches.push(...renameTagPatches(doc, op.key, op.to))
    else if (op.op === 'remove-tag') patches.push(...removeTagPatches(doc, op.key))
    else if (op.op === 'remove-key') patches.push(...removeKeyPatches(doc, op.key))
    else if (op.op === 'put-review') patches.push(...putReviewPatches(doc, op.value))
    else if (op.op === 'rename-saved-query') patches.push(...renameSavedQueryPatches(text, op.from, op.to))
  }
  const changed = patches.filter((p) => text.slice(p.range[0], p.range[1]) !== p.text)
  if (changed.length === 0) return { kind: 'unchanged' }
  const out = applyPatches(text, changed)
  if (out === text) return { kind: 'unchanged' }
  const bytes = byteOffsets(text)
  const edits = [...changed].sort((a, b) => a.range[0] - b.range[0]).map((p) => ({ start: bytes(p.range[0]), end: bytes(p.range[1]) }))
  return { kind: 'bytes', text: out, edits }
}

/** D-813 (ms4-jobs §14.4): the Content line of `map-properties` for one property, e.g. `**Autor:** Frank Herbert`:
 *  the stored value, not its display form (dates `YYYY-MM-DD`, lists joined with `, `, relations as their `[[links]]`,
 *  booleans `true`/`false`, no quotes). Exported for the Change type dialog's preview and the L1 tests. */
export function contentLine(label: string, value: unknown): string {
  return `**${nfc(label)}:** ${shownValue(value)}`
}

function shownValue(v: unknown): string {
  if (Array.isArray(v)) return v.filter((x) => !isEmpty(x)).map(shownValue).join(', ')
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (v !== null && typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.every(isEmpty))

/** D-184: the link text for the note at `toPath` written in `source`: its stem when the stem resolves to it from there
 *  (D-291), else its vault path without `.md`; `|title` when the title differs from that. */
export function d184Text(source: string, toPath: string, toTitle: string, paths: string[]): string {
  const path = nfc(toPath).replace(/\.md$/i, '')
  const stem = path.slice(path.lastIndexOf('/') + 1)
  const hit = resolveFrom(source, stem, false, paths.includes(toPath) ? paths : [...paths, toPath])
  const target = hit !== null && key(hit) === key(toPath) ? stem : path
  const shown = nfc(toTitle).trim()
  return shown && shown !== target ? `${target}|${shown}` : target
}

/** The link rewrite alone (FR-LNK-03 AC-7, AC-9, AC-20). Same edit rules as `transform`. */
export function rewriteLinks(source: string, text: string, op: Retarget): Transformed {
  return transform(source, text, [op])
}

// ---------------------------------------------------------------- set-title

function titlePatches(doc: Doc, title: string, now: string): Patch[] {
  return entryPatches(doc, [['title', title], ['modified', { datetime: now }]])
}

/** Sets each `[key, value]` in the frontmatter: an existing entry keeps its key text; missing ones are appended. */
function entryPatches(doc: Doc, values: [string, Value][]): Patch[] {
  const fm = doc.frontmatter
  // A note without frontmatter (common in Obsidian vaults, D-05) gets one with the title, as editor AC-10 does.
  if (fm ? fm.error : doc.frontmatterError) throw new Error('No valid frontmatter to write in (NFR-REL-03)')
  const layout = headerLayout(doc)
  const out: Patch[] = []
  let missing = ''
  for (const [key, value] of values) {
    const e = fm?.entries.find((x) => x.key === key)
    const entry = fit(doc, formatEntry(key, value))
    if (e) out.push(layout.replace(e, entryKeyText(doc, e.range) + entry.slice(entry.indexOf(':'))))
    else missing += entry
  }
  if (missing) out.push(layout.append(missing))
  return out
}

function fit(doc: Doc, s: string): string {
  const nfc = s.normalize('NFC')
  return doc.eol === '\r\n' ? nfc.replace(/\r?\n/g, '\r\n') : nfc
}

// ---------------------------------------------------------------- retarget-links

const nfc = (s: string) => s.normalize('NFC')
const key = (s: string) => nfc(s).trim().toLowerCase()

function linkPatches(doc: Doc, source: string, op: Retarget): Patch[] {
  const out: Patch[] = []
  const toStem = nfc(op.toStem)
  const toTitle = nfc(op.toTitle)
  const stemChanges = key(op.fromStem) !== key(toStem) || nfc(op.fromStem) !== toStem
  // The title needs an alias only when sanitizing changed it, not for a duplicate's ` (2)` suffix (D-383, FR-FMT-08 AC-10).
  // 4E (FR-STO-04 AC-9): a move's ` (2)` suffix keeps the link reading as the title, so it gets the alias.
  const moving = key(folder(op.fromPath)) !== key(folder(op.toPath))
  const needsAlias = toTitle !== toStem && (moving || toTitle !== toStem.replace(/ \(\d+\)$/, ''))
  // An alias can't hold `[`, `]`, `|` or a line break without ending the link; such a title is shown from the file name.
  const aliasOk = !/[[\]|\r\n]/.test(toTitle)
  // 4E (D-810): a move into another folder changes path forms and relative Markdown links even with the same stem.
  const moved = moving
  const toNoExt = nfc(op.toPath).replace(/\.md$/i, '')
  for (const l of wikilinks(doc)) {
    if (!resolvesTo(source, l.target, false, op)) continue
    const [s, e] = l.range
    const raw = doc.text.slice(s, e)
    const [ts, te] = [l.targetRange[0] - s, l.targetRange[1] - s]
    let name = doc.text.slice(l.targetRange[0], l.targetRange[1])
    if (moved && name.includes('/')) name = toNoExt + (/\.md$/i.exec(name)?.[0] ?? '')
    else if (stemChanges) name = renameLast(name, toStem)
    let tail = raw.slice(te, raw.length - 2) // `#sub`, `|alias` (or `\|alias`), as written
    if (!l.embed) {
      const sep = l.escapedPipe ? '\\|' : '|'
      if (l.alias !== null) {
        if (key(l.alias) === key(op.fromTitle)) {
          const at = tail.lastIndexOf(sep + l.alias)
          tail = tail.slice(0, at) + (needsAlias && aliasOk ? sep + toTitle : '')
        }
      } else if (needsAlias && aliasOk && stemChanges) {
        tail = tail + '|' + toTitle
      }
    }
    const text = raw.slice(0, ts) + name + tail + ']]'
    if (text !== raw) out.push({ range: [s, e], text: nfc(text) })
  }
  for (const m of markdownLinks(doc)) {
    if (!resolvesTo(source, m.target, true, op)) continue
    const url = doc.text.slice(m.url[0], m.url[1])
    // The written path stays, with a `./` in front (D-3101), when it names the note's place; a link that found the note
    // by its name gets the path to it.
    const exact = !moved && key(normalizePath(`${folder(source)}/${withMd(nfc(m.target))}`) ?? '') === key(op.fromPath)
    const next = exact ? rewriteUrl(url, toStem) : relativeUrl(url, folder(source), op.toPath)
    // AP-288: a text that was the note's title follows it; any other text is the user's own.
    const retitled = m.label !== null && m.text === nfc(op.fromTitle) && toTitle !== m.text
    if (sameUrl(url, next) && !retitled) continue // FR-SYN-06: `./` alone is no reason to write
    if (!retitled) out.push({ range: m.url, text: next })
    else out.push({ range: [m.label![0], m.url[1]], text: linkText(toTitle, pipeAt(doc, m.url[0]) === '\\|') + doc.text.slice(m.label![1], m.url[0]) + next })
  }
  return out
}

/** The last path segment's stem replaced, folder and `.md` kept. */
function renameLast(name: string, stem: string): string {
  const slash = name.lastIndexOf('/')
  const dir = slash === -1 ? '' : name.slice(0, slash + 1)
  const base = name.slice(slash + 1)
  const ext = /\.md$/i.exec(base)?.[0] ?? ''
  return dir + stem + ext
}

/** A Markdown link URL as written: its path, and its `#…` (with `#`; `""` without one). A character reference's `#`
 *  (`&#38;`) isn't a fragment. */
function urlParts(url: string): { angle: boolean; path: string; fragment: string } {
  const angle = url.startsWith('<') && url.endsWith('>')
  const inner = angle ? url.slice(1, -1) : url
  for (const m of inner.matchAll(/&#x?[0-9a-f]+;|\\?#/gi)) {
    if (!m[0].startsWith('&')) return { angle, path: inner.slice(0, m.index), fragment: inner.slice(m.index) }
  }
  return { angle, path: inner, fragment: '' }
}

/** A Markdown link URL with its file stem replaced; encoding style kept, spaces encoded when it had none (D-383, D-413). */
function rewriteUrl(url: string, stem: string): string {
  const { angle, path: inner, fragment } = urlParts(url)
  if (isStandardUrl(url)) return inner.slice(0, inner.lastIndexOf('/') + 1) + encodePath(stem) + (/\.md$/i.exec(inner)?.[0] ?? '') + fragment
  const encoded = /%[0-9A-Fa-f]{2}/.test(inner)
  const slash = inner.lastIndexOf('/')
  const dir = slash === -1 ? '' : inner.slice(0, slash + 1)
  const ext = /\.md$/i.exec(inner.slice(slash + 1))?.[0] ?? ''
  let s = stem.replace(/%/g, '%25') // a bare `%` could read as an escape
  if (encoded) s = encodeURIComponent(stem)
  else if (!angle) s = s.replace(/ /g, '%20')
  const next = (isRelativeTarget(dir) ? '' : './') + dir + s + ext + fragment
  return angle ? `<${next}>` : next
}

/** An address as Tegg writes it (D-3196): it is written so again. */
function isStandardUrl(url: string): boolean {
  const { angle, path } = urlParts(url)
  return !angle && isRelativeTarget(path) && encodePath(decodePath(path)) === nfc(path)
}

/** Two URLs that name the same file but for a `./` at the start. */
const sameUrl = (a: string, b: string) => { const p = (u: string) => nfc(decodePath(u.replace(/^<|>$/g, ''))).replace(/^\.\//, ''); return p(a) === p(b) }

/** A Markdown link URL pointing at `toPath` from a note in `fromFolder`: the relative path, `<…>` kept, encoding only
 *  the characters the original encoded (D-825; spaces and parentheses always when it isn't in `<…>`). */
function relativeUrl(url: string, fromFolder: string, toPath: string): string {
  const { angle, path: inner, fragment } = urlParts(url)
  if (isStandardUrl(url)) return standardPath(`${fromFolder}/x`.replace(/^\//, ''), toPath) + fragment
  const encoded = new Set<string>()
  for (const run of inner.match(/(?:%[0-9A-Fa-f]{2})+/g) ?? []) {
    try {
      for (const ch of decodeURIComponent(run)) encoded.add(ch)
    } catch {
      /* not a valid escape: nothing learnt */
    }
  }
  const nonAscii = [...encoded].some((c) => c.codePointAt(0)! > 0x7f)
  const path = relPath(fromFolder, nfc(toPath))
  const rel = isRelativeTarget(path) ? path : `./${path}` // D-3101
  let out = ''
  for (const ch of rel) {
    // Outside `<…>`, a space or a parenthesis (a ` (2)` name) would end or unbalance the destination: always encoded.
    const enc = ch !== '/' && (ch === '%' || encoded.has(ch) || (nonAscii && ch.codePointAt(0)! > 0x7f) || (!angle && (ch === ' ' || ch === '(' || ch === ')')))
    out += !enc ? ch : ch === '(' ? '%28' : ch === ')' ? '%29' : encodeURIComponent(ch) // encodeURIComponent keeps ( )
  }
  return angle ? `<${out}${fragment}>` : out + fragment
}

type MdLink = { target: string; url: Range; /** A link's text and where it is, when it has no formatting. */ label: Range | null; text: string | null }

/** Inline Markdown links in the body with a local destination: `target` is the decoded path without `#…`, as in the
 *  index (contract standard-markdown §3); `url` is the destination's whole source range. */
function markdownLinks(doc: Doc): MdLink[] {
  const out: MdLink[] = []
  const walk = (n: Nodes): void => {
    // An image's destination is a path too (QA M6: an attachment next to a moved note).
    if (n.type === 'link' || n.type === 'image') {
      const found = destination(doc.text, n as Link)
      if (found) out.push(found)
    }
    if ('children' in n) for (const c of n.children) walk(c as Nodes)
  }
  walk(doc.mdast)
  return out
}

function plainLabel(n: Link): { label: Range | null; text: string | null } {
  if (n.type !== 'link' || !n.children.length || n.children.some((c) => c.type !== 'text')) return { label: null, text: null }
  const text = n.children.map((c) => (c as { value: string }).value).join('')
  return { label: [n.children[0].position!.start.offset!, n.children[n.children.length - 1].position!.end.offset!], text: nfc(text) }
}

function destination(text: string, n: Link): MdLink | null {
  const p = n.position
  if (!p || /^[a-z][a-z0-9+.-]*:/i.test(n.url) || n.url.startsWith('#')) return null
  const range = inlineUrl(text, n)
  if (!range) return null
  const hash = n.url.indexOf('#')
  // a `#` that only a character reference writes: nothing to cut in the source, so the link is left alone
  if (hash !== -1 && !urlParts(text.slice(range[0], range[1])).fragment) return null
  return { target: decodePath(hash === -1 ? n.url : n.url.slice(0, hash)), url: range, ...plainLabel(n) }
}

// ---------------------------------------------------------------- map-properties (D-804, D-813, D-827)

function mapPatches(doc: Doc, op: MapProps): Patch[] {
  const fm = doc.frontmatter
  if (!fm || fm.error || !fm.data) return []
  const out: Patch[] = []
  const lines: string[] = []
  const entries = fm.entries
  const { values: stored, anchored } = storedValues(doc)
  for (const m of op.map) {
    const at = entries.findIndex((e) => nfc(e.key) === nfc(m.from))
    if (at === -1) continue
    const e = entries[at]
    // QA N8: an entry whose anchor an alias uses stays where it is (removing it would break the YAML, NFR-REL-03).
    if (anchored.has(e.key) && m.to === 'content') continue
    const value = stored[e.key] ?? fm.data[e.key]
    // A target key the note already has can't take the value: it goes into the content instead (nothing is lost).
    const to = m.to !== 'content' && nfc(m.to) !== nfc(m.from) && entries.some((x) => nfc(x.key) === nfc(m.to)) ? 'content' : m.to
    if (to === 'content') {
      // R101: an empty value writes no Content line; its key leaves with the old type's other properties.
      if (!isEmpty(value)) lines.push(contentLine(op.labels[m.from] ?? m.from, value))
      const gone = headerLayout(doc).replace(e, '')
      out.push({ range: [commentStart(doc, entries, at), gone.range[1]], text: gone.text })
    } else if (nfc(to) !== nfc(m.from)) {
      const keyText = entryKeyText(doc, e.range)
      out.push({ range: [e.range[0], e.range[0] + keyText.length], text: nfc(formatKey(to)) })
    }
  }
  if (lines.length) {
    const at = doc.bodyStart
    out.push({ range: [at, at], text: lines.map((l) => fit(doc, l)).join(doc.eol) + doc.eol + doc.eol })
  }
  return out
}

/** 4E-2 (D-807, D-814): the entry `key` (matched by NFC) with its value lines; the comments above it stay. An entry
 *  whose anchor an alias uses stays too (removing it would leave the alias unresolvable, NFR-REL-03, as QA N8). */
function removeKeyPatches(doc: Doc, key: string): Patch[] {
  const fm = doc.frontmatter
  if (!fm || fm.error) return []
  const e = fm.entries.find((x) => nfc(x.key) === nfc(key))
  if (!e || storedValues(doc).anchored.has(e.key)) return []
  return [headerLayout(doc).replace(e, '')]
}

/** ms4-jobs §15.2 (D-3338, D-3341): `review` set to `value` in place (quotes and a comment after it kept) or appended.
 *  An entry whose anchor an alias uses stays, as in `removeKeyPatches`. */
function putReviewPatches(doc: Doc, value: 'reviewed' | 'unreviewed'): Patch[] {
  const fm = doc.frontmatter
  if (!fm || fm.error) return []
  const now = fm.data?.review
  if (typeof now === 'string' && now.trim() === value) return []
  const e = fm.entries.find((x) => x.key === 'review')
  if (!e) return [headerLayout(doc).append(fit(doc, formatEntry('review', value)))]
  if (storedValues(doc).anchored.has(e.key)) return []
  const p = entryPatch(doc, 'review', value)!
  const comment = /^[^\n]*?[ \t](#[^\r\n]*?)[ \t]*\r?\n?$/.exec(doc.text.slice(e.range[0], e.range[1]))?.[1]
  if (comment && !p.text.includes(comment)) p.text = p.text.replace(/([ \t]*(?:\r?\n)?)$/, (end) => ` ${comment}${end}`)
  return [p]
}

/** D-813: each frontmatter value as stored: strings as their value (quotes dropped), every other scalar as written
 *  (`0123`, `1.50`, `0x1F` stay as they are), lists item by item. */
function storedValues(doc: Doc): { values: Record<string, unknown>; anchored: Set<string> } {
  const fm = doc.frontmatter!
  const inner = doc.text.slice(fm.innerRange[0], fm.innerRange[1])
  const y = parseDocument(inner)
  const values: Record<string, unknown> = {}
  const one = (n: unknown): unknown => {
    if (isAlias(n)) return one(n.resolve(y)) // QA N8: an alias is shown as the value it stands for
    if (isScalar(n)) return typeof n.value === 'string' || n.value === null || !n.range ? n.value : inner.slice(n.range[0], n.range[1])
    if (isSeq(n)) return n.items.map(one)
    return (n as YamlNode | null)?.toJSON?.() ?? n
  }
  // Keys whose value carries an anchor that an alias elsewhere uses: removing them would leave the alias unresolvable.
  const used = new Set<string>()
  visit(y, { Alias: (_, a) => { used.add(a.source) } })
  const anchored = new Set<string>()
  if (isMap(y.contents)) for (const it of y.contents.items as Pair[]) {
    if (!isScalar(it.key)) continue
    const k = String(it.key.value)
    values[k] = one(it.value)
    let hit = false
    if (it.value) visit(it.value as YamlNode, { Node: (_, n) => { if ((n as { anchor?: string }).anchor && used.has((n as { anchor?: string }).anchor!)) hit = true } })
    if (hit) anchored.add(k)
  }
  return { values, anchored }
}

/** Where entry `at` starts once the full-line comments directly above it are counted with it. */
function commentStart(doc: Doc, entries: FrontmatterEntry[], at: number): number {
  const fm = doc.frontmatter!
  const floor = at > 0 ? entries[at - 1].range[1] : fm.innerRange[0]
  let start = entries[at].range[0]
  while (start > floor) {
    const prevEnd = start
    const lineStart = doc.text.lastIndexOf('\n', prevEnd - 2) + 1
    const line = doc.text.slice(Math.max(lineStart, floor), prevEnd)
    if (!/^\s*#/.test(line)) break
    start = Math.max(lineStart, floor)
  }
  return start
}

// ---------------------------------------------------------------- keep-targets (D-810)

function keepPatches(doc: Doc, op: KeepTargets): Patch[] {
  const out: Patch[] = []
  const before = op.paths
  const after = op.paths.some((p) => key(p) === key(op.fromPath)) ? op.paths.map((p) => (key(p) === key(op.fromPath) ? op.toPath : p)) : [...op.paths, op.toPath]
  const was = (target: string, md: boolean): string | null => {
    const b = resolveFrom(op.fromPath, target, md, before)
    return b === null ? null : key(b) === key(op.fromPath) ? op.toPath : b
  }
  for (const l of wikilinks(doc)) {
    const b = was(l.target, false)
    if (b === null) continue
    const a = resolveFrom(op.toPath, l.target, false, after)
    if (a !== null && key(a) === key(b) && !losesPath(l.target, false, op.fromPath, before, op.toPath, b)) continue
    const [s, e] = l.range
    const raw = doc.text.slice(s, e)
    const [ts, te] = [l.targetRange[0] - s, l.targetRange[1] - s]
    const written = doc.text.slice(l.targetRange[0], l.targetRange[1])
    const ext = /\.md$/i.exec(written)?.[0] ?? ''
    const noExt = nfc(b).replace(/\.md$/i, '')
    const stem = noExt.slice(noExt.lastIndexOf('/') + 1)
    const viaStem = resolveFrom(op.toPath, stem, false, after)
    const name = (viaStem !== null && key(viaStem) === key(b) ? stem : noExt) + ext
    let tail = raw.slice(te, raw.length - 2)
    if (!l.embed && l.alias === null) tail += pipeAt(doc, s) + written.trim()
    out.push({ range: [s, e], text: raw.slice(0, ts) + nfc(name) + tail + ']]' })
  }
  for (const m of markdownLinks(doc)) {
    const b = was(m.target, true)
    if (b === null) continue
    const a = resolveFrom(op.toPath, m.target, true, after)
    if (a !== null && key(a) === key(b) && !losesPath(m.target, true, op.fromPath, before, op.toPath, b)) continue
    const url = doc.text.slice(m.url[0], m.url[1])
    out.push({ range: m.url, text: relativeUrl(url, folder(op.toPath), b) })
  }
  return out
}

/** For a note that moves itself: a `../Pages/A.md` in a note that now lies in `Pages/` itself: it leads there, but out of the folder and back. */
function detour(target: string, now: string, b: string): boolean {
  const ups = (p: string) => /^(?:\.\.\/)*/.exec(p)![0].length
  return ups(nfc(target)) > ups(relPath(folder(now), b))
}

/** A path (every Markdown link; `[[./…]]`, `[[../…]]`) that led to the note's place before the move and doesn't lead to
 *  its new place `b` after it: the link still finds the note by its name, but not in another Markdown program, so it is
 *  rewritten. One that only found it by its name before keeps its bytes. `from`, `now`: the linking note's paths. */
function losesPath(target: string, markdown: boolean, from: string, before: string[], now: string, b: string): boolean {
  if (!markdown && !isRelativeTarget(nfc(target))) return false
  const at = (source: string) => key(normalizePath(`${folder(source)}/${withMd(nfc(target).trim())}`) ?? '')
  const old = resolveFrom(from, target, true, before)
  return old !== null && at(from) === key(old) && at(now) !== key(b)
}

/** `\|` inside a table cell (a bare `|` would end the cell), else `|`. */
function pipeAt(doc: Doc, at: number): string {
  return doc.blocks.some((b) => b.kind === 'table' && b.range[0] <= at && at < b.range[1]) ? '\\|' : '|'
}

// ---------------------------------------------------------------- hold-targets (D-838)

function holdPatches(doc: Doc, source: string, op: HoldTargets): Patch[] {
  const out: Patch[] = []
  const before = op.paths
  const after = before.some((p) => key(p) === key(op.fromPath)) ? before.map((p) => (key(p) === key(op.fromPath) ? op.toPath : p)) : [...before, op.toPath]
  const was = (target: string, md: boolean): string | null => {
    const b = resolveFrom(source, target, md, before)
    return b === null ? null : key(b) === key(op.fromPath) ? op.toPath : b
  }
  for (const l of wikilinks(doc)) {
    const b = was(l.target, false)
    if (b === null) continue
    const a = resolveFrom(source, l.target, false, after)
    if (a !== null && key(a) === key(b) && !losesPath(l.target, false, source, before, source, b)) continue
    const [s, e] = l.range
    const raw = doc.text.slice(s, e)
    const [ts, te] = [l.targetRange[0] - s, l.targetRange[1] - s]
    const written = doc.text.slice(l.targetRange[0], l.targetRange[1])
    const ext = /\.md$/i.exec(written)?.[0] ?? ''
    const noExt = nfc(b).replace(/\.md$/i, '')
    const stem = noExt.slice(noExt.lastIndexOf('/') + 1)
    // A path form stays a path form; a name gets the shortest form that resolves, the written text as its alias.
    let name: string
    if (written.includes('/')) name = noExt + ext
    else {
      const viaStem = resolveFrom(source, stem, false, after)
      name = (viaStem !== null && key(viaStem) === key(b) ? stem : noExt) + ext
    }
    let tail = raw.slice(te, raw.length - 2)
    if (!l.embed && l.alias === null && !written.includes('/') && key(name.replace(/\.md$/i, '')) !== key(written.trim().replace(/\.md$/i, ''))) tail += pipeAt(doc, s) + written.trim()
    out.push({ range: [s, e], text: raw.slice(0, ts) + nfc(name) + tail + ']]' })
  }
  for (const m of markdownLinks(doc)) {
    const b = was(m.target, true)
    if (b === null) continue
    const a = resolveFrom(source, m.target, true, after)
    if (a !== null && key(a) === key(b) && !losesPath(m.target, true, source, before, source, b)) continue
    out.push({ range: m.url, text: relativeUrl(doc.text.slice(m.url[0], m.url[1]), folder(source), b) })
  }
  return out
}

// ---------------------------------------------------------------- relink (4E-1: the whole move set at once)

function relinkPatches(doc: Doc, source: string, op: Relink): Patch[] {
  const out: Patch[] = []
  const to = new Map(op.moves.map((m) => [key(m.from), nfc(m.to)]))
  const moved = (p: string) => to.get(key(p)) ?? p
  const before = op.paths
  const after = [...new Set([...before.map(moved), ...op.moves.map((m) => nfc(m.to))])]
  const from = nfc(source)
  const now = moved(from)
  const was = (target: string, md: boolean): string | null => {
    const b = resolveFrom(from, target, md, before)
    return b === null ? null : moved(b)
  }
  const files = new Set((op.files ?? []).map(key))
  for (const l of wikilinks(doc)) {
    const b = was(l.target, false)
    if (b === null) {
      // A `./` or `../` target that names another file (`![[./photo.png]]`) when the note itself moves (D-3168).
      if (key(now) === key(from) || !/^\.\.?\//.test(l.target)) continue
      const abs = normalizePath(`${folder(from)}/${nfc(l.target)}`)
      if (abs !== null && files.has(key(abs))) out.push({ range: l.targetRange, text: abs })
      continue
    }
    const a = resolveFrom(now, l.target, false, after)
    if (a !== null && key(a) === key(b) && !losesPath(l.target, false, from, before, now, b)) continue
    const [s, e] = l.range
    const raw = doc.text.slice(s, e)
    const [ts, te] = [l.targetRange[0] - s, l.targetRange[1] - s]
    const written = doc.text.slice(l.targetRange[0], l.targetRange[1])
    const ext = /\.md$/i.exec(written)?.[0] ?? ''
    const noExt = nfc(b).replace(/\.md$/i, '')
    const stem = noExt.slice(noExt.lastIndexOf('/') + 1)
    // A path form stays a path form (FR-STO-04 AC-7); a name gets the shortest form that resolves, with the written
    // text as its alias when that differs (D-838, FR-STO-04 AC-8, AC-9).
    let name: string
    if (written.includes('/')) name = noExt + ext
    else {
      const viaStem = resolveFrom(now, stem, false, after)
      name = (viaStem !== null && key(viaStem) === key(b) ? stem : noExt) + ext
    }
    let tail = raw.slice(te, raw.length - 2)
    if (!l.embed && l.alias === null && !written.includes('/') && key(name.replace(/\.md$/i, '')) !== key(written.trim().replace(/\.md$/i, ''))) tail += pipeAt(doc, s) + written.trim()
    out.push({ range: [s, e], text: raw.slice(0, ts) + nfc(name) + tail + ']]' })
  }
  for (const m of markdownLinks(doc)) {
    const b = was(m.target, true)
    if (b === null) {
      // QA M6: a relative link to a file that isn't a note (an attachment, a PDF) when the note itself moves: the same
      // file by path arithmetic from the new folder. Only when that file exists: a name (`photo.png`), a vault-root path
      // or an address without a scheme isn't broken by the move and stays as written (D-810, QA 4 N2).
      if (key(now) === key(from) || /\.md$/i.test(m.target)) continue
      const abs = normalizePath(`${folder(from)}/${nfc(m.target)}`)
      if (abs === null || !files.has(key(abs))) continue
      const url = doc.text.slice(m.url[0], m.url[1])
      const next = relativeUrl(url, folder(now), abs)
      if (next !== url) out.push({ range: m.url, text: next })
      continue
    }
    const a = resolveFrom(now, m.target, true, after)
    if (a !== null && key(a) === key(b) && !losesPath(m.target, true, from, before, now, b) && !(key(now) !== key(from) && detour(m.target, now, b))) continue
    out.push({ range: m.url, text: relativeUrl(doc.text.slice(m.url[0], m.url[1]), folder(now), b) })
  }
  return out
}

// ---------------------------------------------------------------- resolution (D-291, ms3-shell §11.1)

const withMd = (s: string) => (/\.md$/i.test(s) ? s : `${s}.md`)
const excluded = (p: string) => /^(_templates|\.trash)\//i.test(p)
const folder = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')

interface PathTable { size: number; byKey: Map<string, string>; byStem: Map<string, string[]> }
const tables = new WeakMap<string[], PathTable>()
/** The paths a link can lead to, by path and by name, kept per list: an op asks for each link of a note. */
function tableOf(paths: string[]): PathTable {
  const old = tables.get(paths)
  if (old?.size === paths.length) return old
  const t: PathTable = { size: paths.length, byKey: new Map(), byStem: new Map() }
  for (const p of paths) {
    if (excluded(p)) continue
    const k = key(p)
    if (!t.byKey.has(k)) t.byKey.set(k, p)
    const stem = k.slice(k.lastIndexOf('/') + 1).replace(/\.md$/, '')
    const same = t.byStem.get(stem)
    if (same) same.push(p)
    else t.byStem.set(stem, [p])
  }
  tables.set(paths, t)
  return t
}

/** Where `target`, written in `source`, resolves among `paths`; `null` when nowhere or to a Daily Note date. */
export function resolveFrom(source: string, target: string, markdown: boolean, paths: string[]): string | null {
  const t = nfc(target).trim()
  if (!t || /^\d{4}-\d{2}-\d{2}$/.test(t)) return null
  const table = tableOf(paths)
  const byKey = (k: string) => table.byKey.get(k) ?? null
  // Standard-markdown §3: `./` and `../` are paths from the note's folder (D-3168, in `[[…]]` too, as in the Rust
  // resolvers): the file there, else the day its name is, else the note with that name (D-3109, D-3163).
  if (isRelativeTarget(t)) {
    const rel = t.endsWith('/') ? null : normalizePath(`${folder(source)}/${t}`)
    if (rel === null) return null
    return byKey(key(withMd(rel))) ?? resolveFrom(source, t.slice(t.lastIndexOf('/') + 1).replace(/\.md$/i, ''), false, paths)
  }
  // The linking note's folder first, for `[[…]]` too, as in the Rust resolvers (D-155).
  const rel = normalizePath(`${folder(source)}/${t}`)
  const beside = rel && byKey(key(withMd(rel)))
  if (beside) return beside
  const asPath = byKey(key(withMd(t)))
  if (asPath) return asPath
  if (t.includes('/')) return null
  const stem = key(t.replace(/\.md$/i, ''))
  const hits = table.byStem.get(stem)
  if (!hits) return null
  const here = hits.filter((p) => key(folder(p)) === key(folder(source)))
  const pick = [...(here.length ? here : hits)].sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0))
  return pick[0]
}

const known = new WeakMap<string[], { from: string; paths: string[] }>()
/** The op's paths, with the one its links still name. */
function withOld(op: Retarget): string[] {
  const old = known.get(op.paths)
  if (old?.from === op.fromPath) return old.paths
  const paths = op.paths.some((p) => key(p) === key(op.fromPath)) ? op.paths : [...op.paths, op.fromPath]
  known.set(op.paths, { from: op.fromPath, paths })
  return paths
}

function resolvesTo(source: string, target: string, markdown: boolean, op: Retarget): boolean {
  const hit = resolveFrom(source, target, markdown, withOld(op))
  return hit !== null && key(hit) === key(op.fromPath)
}

// ---------------------------------------------------------------- offsets

/** UTF-16 index → UTF-8 byte offset in `text`. */
function byteOffsets(text: string): (i: number) => number {
  const enc = new TextEncoder()
  return (i) => enc.encode(text.slice(0, i)).length
}

/** A whole-text change as one edit over the changed span (byte offsets of the input). */
function span(text: string, out: string): Transformed {
  if (out === text) return { kind: 'unchanged' }
  let a = 0
  while (a < text.length && a < out.length && text[a] === out[a]) a++
  let b = 0
  while (b < text.length - a && b < out.length - a && text[text.length - 1 - b] === out[out.length - 1 - b]) b++
  const bytes = byteOffsets(text)
  return { kind: 'bytes', text: out, edits: [{ start: bytes(a), end: bytes(text.length - b) }] }
}
