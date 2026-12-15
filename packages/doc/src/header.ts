// Slice SM-2 (docs/contracts/standard-markdown-writing.md §2, SM4): a header Google Docs can't join or change. Every
// `key: value` line ends with two spaces, a list is `- a` without an indent and an empty line after it, and one empty line
// precedes the closing `---`. New files go through `standardHeader`; an existing header keeps the layout it has (D-3206).
import { isMap, isScalar, isSeq, parseDocument, visit, type Node as YamlNode, type Pair, type Scalar } from 'yaml'
import { formatScalar } from './edit.js'
import { frontmatterOf, type Doc, type FrontmatterEntry, type Range } from './parse.js'

const CONTROL = /[\x00-\x1f\x7f-\x9f]/
/** Docs reads `\_` as an escaped `_` and drops the backslash. */
const ESCAPE = /\\[!-/:-@[-`{-~]/

/** A text as a header value that reads the same after Docs: as `formatScalar` writes it, without escapes; else double
 *  quotes with `\n`, `\t`, `\x22`, `\x5C`. */
export function standardScalar(v: string): string {
  const s = v.normalize('NFC')
  if (!CONTROL.test(s)) {
    let out = formatScalar(s)
    if (out.startsWith('"') && out.includes('\\')) out = `'${s.replace(/'/g, "''")}'`
    if (!ESCAPE.test(out)) return out
  }
  const hex = (c: string) => `\\x${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`
  return `"${s.replace(/[\x00-\x1f\x7f-\x9f"\\]/g, (c) => (c === '\n' ? '\\n' : c === '\t' ? '\\t' : hex(c)))}"`
}

/** Whether the header is in the layout; true for a text without one, and for one that is never rewritten. */
export function isStandardHeader(text: string): boolean {
  return standardHeader(text) === text
}

/** The text with its header in the standard layout. An invalid, missing or joined one comes back unchanged. */
export function standardHeader(text: string): string {
  return converted(text) ?? text
}

/** null: the header has no standard form that says the same. */
function converted(text: string): string | null {
  const fm = frontmatterOf(text)
  if (!fm || fm.error || !fm.data || fm.entries.length === 0) return null
  const [from, to] = fm.innerRange
  const eol = headerEol(text)
  let inner = standardEntries(text.slice(from, to), eol)
  if (inner === null) return null
  if (!/(?:^|\n)\r?\n$/.test(inner)) inner += eol
  const out = text.slice(0, from) + inner + text.slice(to)
  const said = (t: string) => JSON.stringify(frontmatterOf(t)?.data).normalize('NFC')
  return said(out) === said(text) ? out : null
}

const headerEol = (text: string) => (text.startsWith('\r\n', text.indexOf('---') + 3) ? '\r\n' : '\n')

/** Header lines in the layout, without the empty line at the header's end; null when they aren't valid. */
export function standardEntries(inner: string, eol: string = '\n'): string | null {
  const yaml = parseDocument(inner, { uniqueKeys: true })
  if (yaml.errors.length || !isMap(yaml.contents)) return null
  let out = ''
  let pos = 0
  for (const pair of yaml.contents.items as Pair[]) {
    if (!isScalar(pair.key) || !pair.key.range) return null
    const start = inner.lastIndexOf('\n', pair.key.range[0] - 1) + 1
    const value = pair.value as YamlNode | null
    const end = lineEnd(inner, value?.range?.[1] ?? pair.key.range[1])
    const raw = inner.slice(start, end)
    const made = entry(raw, pair.key.range[1] - start, value, inner, eol)
    out += inner.slice(pos, start) + made.text
    pos = end
    if (made.list && !/^\r?\n/.test(inner.slice(pos))) out += eol
  }
  return out + inner.slice(pos)
}

function lineEnd(s: string, i: number): number {
  if (i > 0 && s[i - 1] === '\n') return i
  const nl = s.indexOf('\n', i)
  return nl < 0 ? s.length : nl + 1
}

const oneLine = (raw: string) => !raw.replace(/\r?\n$/, '').includes('\n')
const plain = (n: YamlNode | null) => !n || !((n as { anchor?: string }).anchor || n.tag)

/** One entry's lines. `list`: an empty line must follow. Any shape Tegg doesn't write stays as it is. */
function entry(raw: string, keyLength: number, value: YamlNode | null, inner: string, eol: string): { text: string; list: boolean } {
  const same = { text: raw, list: false }
  const colon = /^[ \t]*:/.exec(raw.slice(keyLength))
  if (!colon) return same // `? key`
  const key = raw.slice(0, keyLength + colon[0].length)
  if (oneLine(raw)) {
    let line = raw.replace(/\r?\n$/, '')
    if (value && isScalar(value) && plain(value) && value.range) {
      const at = value.range[0] - (inner.lastIndexOf('\n', value.range[0] - 1) + 1)
      const source = inner.slice(value.range[0], value.range[1])
      line = line.slice(0, at) + scalarText(value, source) + line.slice(at + source.length)
    }
    return { text: `${line.replace(/[ \t]+$/, '')}  ${eol}`, list: false }
  }
  let comment = false
  if (value) visit(value, { Node: (_, n) => { if (n.comment || n.commentBefore) comment = true } })
  if (comment || !plain(value)) return same
  if (isScalar(value) && typeof value.value === 'string') return { text: `${key} ${standardScalar(value.value)}  ${eol}`, list: false }
  if (!isSeq(value) || value.flow || /#/.test(raw.slice(key.length).split('\n', 1)[0])) return same
  const items: string[] = []
  for (const item of value.items) {
    if (!isScalar(item) || !plain(item) || !item.range) return same
    const source = inner.slice(item.range[0], item.range[1])
    if (source.includes('\n') && typeof item.value !== 'string') return same
    items.push(`-${source === '' ? '' : ` ${scalarText(item, source)}`}${eol}`)
  }
  return { text: key + eol + items.join(''), list: true }
}

/** A scalar's source, rewritten only when Docs would change what it says. */
function scalarText(node: Scalar, source: string): string {
  if (typeof node.value !== 'string') return source
  const unsafe = source.includes('\n') || (source.startsWith('"') ? /\\(?!n|t|x22|x5C|x[01][0-9A-F]|x7F|x[89][0-9A-F])/.test(source) : ESCAPE.test(source))
  return unsafe ? standardScalar(node.value) : source
}

// ---------------------------------------------------------------- writing into an existing header

/** How entries are written into this file's header (D-3206): as today, or in the layout the header has. */
export interface HeaderLayout {
  standard: boolean
  /** New lines, as the writers make them, in the header's layout. */
  lines(text: string): string
  /** `e` with `text` in its place; `''` removes it. The empty lines of lists and of the header's end stay right. */
  replace(e: FrontmatterEntry, text: string): { range: Range; text: string }
  /** Where new entries go, and their text there. */
  append(text: string): { range: Range; text: string }
}

export function headerLayout(doc: Doc): HeaderLayout {
  const fm = doc.frontmatter
  const { text } = doc
  if (!fm) {
    const eol = doc.eol
    // D-3211: the first header of a note has the standard layout.
    const at = doc.bom ? 1 : 0
    return {
      standard: true,
      lines: (s) => standardEntries(s, eol) ?? s,
      replace: (e, s) => ({ range: e.range, text: s }),
      append: (s) => ({ range: [at, at], text: standardHeader(`---${eol}${s}---${eol}`) }),
    }
  }
  const [from, end] = fm.innerRange
  const eol = headerEol(text)
  const standard = converted(text) === text
  const blank = (at: number) => /^\r?\n/.exec(text.slice(at, end))?.[0].length ?? 0
  // An empty line right after `---` is Google Docs' mark: removing the first entry takes the one after it along.
  const first = (e: FrontmatterEntry) => e.range[0] === from
  if (!standard) {
    const needsNl = end > from && text[end - 1] !== '\n'
    const replace = (e: FrontmatterEntry, s: string) => ({ range: [e.range[0], e.range[1] + (s === '' && first(e) ? blank(e.range[1]) : 0)] as Range, text: s })
    return { standard, lines: (s) => s, replace, append: (s) => ({ range: [end, end], text: (needsNl ? eol : '') + s }) }
  }
  const lines = (s: string) => standardEntries(s, eol) ?? s
  const isList = (e: FrontmatterEntry) => /\n[ \t]*-(?:[ \t]|\r?\n)/.test(text.slice(e.range[0], e.range[1]))
  const after = (e: FrontmatterEntry) => e.range[1] + blank(e.range[1])
  const replace = (e: FrontmatterEntry, s: string): { range: Range; text: string } => {
    const made = s === '' ? '' : lines(s)
    const closes = after(e) === end
    const before = text.slice(from, e.range[0])
    // Whether an empty line is there already: the new list's own, the list's before it, or the header starts here.
    const has = made === '' ? first(e) || /\n\r?\n$/.test(before) : /\n\r?\n$/.test(made)
    if (closes) return { range: [e.range[0], end], text: made + (has ? '' : eol) }
    return { range: [e.range[0], isList(e) || has ? after(e) : e.range[1]], text: made }
  }
  const last = fm.entries[fm.entries.length - 1]
  const afterList = isList(last) && after(last) === end
  return {
    standard, lines, replace,
    append: (s) => {
      const made = lines(s)
      // `modified`, which Tegg adds by itself, goes before a list that ends the header: only its own line is new.
      if (afterList && /^modified:/.test(s)) return { range: [last.range[0], last.range[0]], text: made }
      if (afterList) return { range: [end, end], text: /\n\r?\n$/.test(made) ? made : made + eol }
      const at = end - eol.length
      return { range: [at, at], text: made.replace(/(\n)\r?\n$/, '$1') }
    },
  }
}

/** `after`, in the standard layout when `before` had it: for writers that edit the header's own text. */
export function keepLayout(before: string, after: string): string {
  if (after === before) return after
  // Several entries removed from the header's start: no empty line may be left there (Google Docs' mark).
  const open = /^(\uFEFF?---\r?\n)(?:\r?\n)+/
  const out = open.test(after) && !open.test(before) ? after.replace(open, '$1') : after
  return converted(before) === before ? standardHeader(out) : out
}
