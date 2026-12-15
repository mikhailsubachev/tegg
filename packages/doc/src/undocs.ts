// Slice SM-1 (docs/contracts/standard-markdown.md §1, FR-FMT-14 AC-10, AC-11, D-3116): undoing what Google Docs adds to a
// Markdown file it saves. The twin is `tegg_format::undocs`: the same scanner, step by step, so that both readers clean
// a text alike, and neither depends on its Markdown parser here. Change them together.
import { parse } from './parse.js'
import { calloutLabel } from './standard.js'

const PUNCT = /[!-/:-@[-`{-~]/
const isPunct = (c: string | undefined): c is string => c !== undefined && PUNCT.test(c)
const isSpace = (c: string | undefined) => c !== undefined && /[ \t\r\n\u00a0\u2000-\u200a\u202f\u3000]/.test(c)
const endsInWord = (s: string) => /[\p{L}\p{M}\p{N}]$/u.test(s)

/** The text without Docs' additions; `text` itself when it hasn't the Docs mark or its header stays unreadable. */
export function undocs(text: string): string {
  const bom = text.startsWith('\ufeff') ? '\ufeff' : ''
  if (!text.startsWith('---\n\n', bom.length)) return text
  const rest = text.slice(bom.length + 4).replace(/^\n+/, '')
  if (!/^[^\s:#-][^:\n]*:(?: |\n)/.test(rest)) return text
  const close = /\n---[ \t]*(?=\n|$)/.exec(rest)
  if (!close) return text
  const end = close.index + 1
  const head = `${bom}---\n${header(rest.slice(0, end))}---\n`
  const fm = parse(head).frontmatter
  if (!fm || fm.error || !fm.data || Object.keys(fm.data).length === 0) return text
  return head.slice(0, -1) + body(rest.slice(end + 3))
}

/** Backslashes before ASCII punctuation removed. */
function plain(s: string): string {
  let out = ''
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && isPunct(s[i + 1])) i++
    out += s[i]
  }
  return out
}

// ---------------------------------------------------------------- [T](U) where U is T (H3, B4)

/** A link at `i` whose text is its own web or e-mail address (D-3174): the address, and where the link ends. */
function ownAddress(s: string, i: number): { address: string; end: number } | null {
  if (s[i] !== '[') return null
  let j = i + 1
  while (j < s.length && s[j] !== ']' && s[j] !== '[' && s[j] !== '\n') j += s[j] === '\\' && isPunct(s[j + 1]) ? 2 : 1
  if (s[j] !== ']' || s[j + 1] !== '(' || j === i + 1) return null
  const from = j + 2
  let depth = 0
  for (j = from; j < s.length; j++) {
    if (s[j] === '(') depth++
    else if (s[j] === ')' && depth-- === 0) break
    else if (isSpace(s[j])) return null
  }
  if (s[j] !== ')') return null
  const [address, url] = [plain(s.slice(i + 1, from - 2)), s.slice(from, j)]
  const own = url === `mailto:${address}` || (url === address && /^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(url))
  return own ? { address, end: j + 1 } : null
}

// ---------------------------------------------------------------- the header (H1…H5)

function header(text: string): string {
  const lines = text.split('\n')
  const out: string[] = []
  lines.forEach((line, i) => {
    // H1: the empty line between `key:` and its first item.
    if (line === '' && i > 0 && /^[^\n]*:[ ]*$/.test(lines[i - 1]) && /^ *- /.test(lines[i + 1] ?? '')) return
    out.push(headerLine(line))
  })
  return out.join('\n')
}

function headerLine(raw: string): string {
  let line = ''
  for (let i = 0; i < raw.length;) {
    const own = ownAddress(raw, i)
    if (own) { line += own.address; i = own.end } else if (raw[i] === '\\' && isPunct(raw[i + 1])) { line += raw.slice(i, i + 2); i += 2 } else line += raw[i++]
  }
  const m = /^( *)(- |[^ \t:][^:]*:(?: |$))([^]*)$/.exec(line)
  if (!m) return plain(line)
  const item = m[2] === '- '
  return m[1] + plain(m[2]) + value(item ? m[3].replace(/[ \t]+$/, '') : m[3])
}

/** H4, H5: a value without Docs' backslashes; a quoted one, and a quoted item of a list in brackets, stays valid YAML. */
function value(v: string): string {
  const t = v.replace(/[ \t]+$/, '')
  const tail = v.slice(t.length)
  if (t.startsWith('"')) return quoted(t) + tail
  const open = t.startsWith('\\[') ? 2 : t.startsWith('[') ? 1 : 0
  const shut = t.endsWith('\\]') ? 2 : t.endsWith(']') ? 1 : 0
  if (open && shut && t.length >= open + shut) return `[${items(t.slice(open, t.length - shut))}]${tail}`
  return plain(t) + tail
}

const OWN_ESCAPE = /^(?:n|t|x(?:22|5[Cc]|[0189][0-9A-Fa-f]|7[Ff]))/

function quoted(t: string): string {
  const whole = t.length > 1 && t.endsWith('"')
  const inner = whole ? t.slice(1, -1) : t.slice(1)
  let out = '"'
  for (let i = 0; i < inner.length; i++) {
    let c = inner[i]
    if (c === '\\' && isPunct(inner[i + 1])) c = inner[++i]
    else if (c === '\\') { out += c; continue }
    // D-3195: Tegg writes `\\n`, `\\t`, `\\x22`, `\\x5C` and control characters so; Docs doubled their backslash.
    if (c === '\\' && OWN_ESCAPE.test(inner.slice(i + 1, i + 4))) { out += c; continue }
    out += c === '\\' ? '\\\\' : c === '"' && whole ? '\\"' : c
  }
  return whole ? `${out}"` : out
}

function items(s: string): string {
  let out = ''
  let i = 0
  while (i < s.length) {
    while (s[i] === ' ') out += s[i++]
    let end: number
    if (s[i] === '"') {
      // The item's closing quote is the first one before a comma or the end.
      end = i + 1
      while (end < s.length && !(s[end] === '"' && /^ *(?:,|$)/.test(s.slice(end + 1)))) end++
      end = Math.min(end + 1, s.length)
      out += quoted(s.slice(i, end))
    } else {
      end = i
      while (end < s.length && s[end] !== ',') end++
      out += plain(s.slice(i, end))
    }
    i = end
    while (s[i] === ' ') out += s[i++]
    if (s[i] === ',') out += s[i++]
  }
  return out
}

// ---------------------------------------------------------------- the body (B1…B5)

const HTML_BLOCK = /^<(?:!--|\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|pre|script|section|source|style|summary|table|tbody|td|textarea|tfoot|th|thead|title|tr|track|ul)(?:[ \t/>]|$)|\/?[a-z][a-z0-9-]*(?:[ \t][^<>]*)?>[ \t]*$)/i
const LIST_ITEM = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?: |$)/

/** Which lines hold code, display math or HTML blocks: nothing is undone there. */
function protectedLines(lines: string[]): boolean[] {
  const out: boolean[] = []
  let fence: { mark: string; length: number; quoted: boolean } | null = null
  let dollars = false
  let html: 'blank' | '-->' | null = null
  let list = false
  let code = false
  let blank = true
  for (const line of lines) {
    const inner = line.replace(/^[ \t>]*/, '')
    const isQuote = /^ {0,3}>/.test(line)
    const empty = /^[ \t\r]*$/.test(line)
    let held = true
    if (fence && fence.quoted && !isQuote) fence = null
    if (fence) {
      const run = runOf(inner, fence.mark)
      if (run >= fence.length && /^[ \t\r]*$/.test(inner.slice(run))) fence = null
    } else if (dollars) {
      if (inner.includes('$$')) dollars = false
    } else if (html) {
      if (html === '-->' ? line.includes('-->') : empty) html = null
      if (html === null && empty) held = false
    } else {
      const start = inner.replace(/^(?:[-*+]|\d{1,9}[.)]) +/, '')
      const mark = start[0] === '`' || start[0] === '~' ? start[0] : ''
      const run = mark ? runOf(start, mark) : 0
      const indented = /^(?: {4}| {0,3}\t)/.test(line) && !empty
      if (run >= 3 && !(mark === '`' && start.slice(run).includes('`'))) fence = { mark, length: run, quoted: isQuote }
      else if (indented && !list && (blank || code)) { out.push(true); code = true; blank = false; continue }
      else if (start.startsWith('$$')) dollars = !start.slice(2).includes('$$')
      else if (HTML_BLOCK.test(start)) html = start.startsWith('<!--') ? (start.includes('-->') ? null : '-->') : 'blank'
      else held = false
      if (!empty) {
        if (LIST_ITEM.test(line)) list = true
        else if (blank && !/^[ \t]/.test(line)) list = false
      }
    }
    if (!empty) code = false
    blank = empty
    out.push(held)
  }
  return out
}

function runOf(s: string, c: string): number {
  let n = 0
  while (s[n] === c) n++
  return n
}

function body(text: string): string {
  const lines = text.split('\n')
  const held = protectedLines(lines)
  const out: string[] = []
  // Runs of lines that aren't held are scanned together: a comment or a code span can cross a line break.
  for (let i = 0; i < lines.length;) {
    let j = i
    while (j < lines.length && held[j] === held[i]) j++
    const part = lines.slice(i, j).join('\n')
    out.push(held[i] ? part : inline(part))
    i = j
  }
  return callouts(out.join('\n').split('\n'), held).join('\n')
}

/** B1…B4 in one pass over the text as Docs wrote it. */
function inline(s: string): string {
  let out = ''
  let i = 0
  let lineStart = 0
  // Where the backslash of a highlight's closing `\==` is dropped.
  let closing = -1
  const eol = (at: number) => { const e = s.indexOf('\n', at); return e < 0 ? s.length : e }
  const inTable = () => /^[ \t]*\|/.test(s.slice(lineStart, eol(lineStart)))
  while (i < s.length) {
    const c = s[i]
    if (c === '\n') { out += c; lineStart = ++i; continue }
    const skip = skipAt(s, i)
    if (skip > i) {
      out += s.slice(i, skip)
      const nl = s.lastIndexOf('\n', skip - 1)
      if (nl >= i) lineStart = nl + 1
      i = skip
      continue
    }
    if (c === '\\') {
      if (i === closing) { i++; continue }
      // B2: `\[\[…\]\]`, `\!\[\[…\]\]`
      const bang = s[i + 1] === '!' ? 2 : 0
      if (s.startsWith('\\[\\[', i + bang)) {
        const from = i + bang + 4
        const end = s.slice(0, eol(i)).indexOf('\\]\\]', from + 1)
        if (end > 0) {
          const inner = s.slice(from, end)
          const name = inTable() ? inner.split('\\|').map(plain).join('\\|') : plain(inner)
          out += `${bang ? '!' : ''}[[${name}]]`
          i = end + 4
          continue
        }
      }
      // B1: `\#tag` where a tag could start
      if (s[i + 1] === '#' && (i === 0 || isSpace(s[i - 1]) || s[i - 1] === '(')) {
        const name = /^(?:[\p{L}\p{M}\p{N}_\-/]|\\[_-])+/u.exec(s.slice(i + 2, eol(i)))?.[0]
        if (name && /[\p{L}_\-/]/u.test(name)) { out += `#${name.replace(/\\/g, '')}`; i += 2 + name.length; continue }
      }
      // B3: `\==…==`, `\==…\==` on one line; a longer run of `=` is no highlight
      if (s.startsWith('==', i + 1) && s[i + 3] !== '=') {
        const end = s.slice(0, eol(i)).indexOf('==', i + 4)
        if (end > 0) {
          out += '=='
          closing = s[end - 1] === '\\' && end - 1 > i + 3 ? end - 1 : -1
          i += 3
          continue
        }
      }
      if (isPunct(s[i + 1])) { out += s.slice(i, i + 2); i += 2 } else { out += c; i++ }
      continue
    }
    const own = ownAddress(s, i)
    if (own) {
      out += bare(own.address, s.slice(Math.max(0, i - 2), i), s.slice(own.end, eol(own.end))) ? own.address : `<${own.address}>`
      i = own.end
      continue
    }
    out += c
    i++
  }
  return out
}

/** B4, D-3182: an address reads as one on its own when nothing beside it would join it. */
function bare(address: string, before: string, after: string): boolean {
  if (endsInWord(before) || /[?!.,:;*_~'"]$/.test(address)) return false
  const next = after.replace(/^[?!.,:;*_~'")]+/, '')
  return next === '' || isSpace(next[0]) || next[0] === '<'
}

/** Code spans, inline math, comments and HTML: where the one at `i` ends; `i` itself when none starts there. */
function skipAt(s: string, i: number): number {
  const c = s[i]
  if (c === '%' && s[i + 1] === '%') {
    const end = s.indexOf('%%', i + 2)
    return end < 0 ? i : end + 2
  }
  if (c === '<') {
    const m = /^<(?:!--[\s\S]*?-->|\/?[A-Za-z][^<>\n]*>)/.exec(s.slice(i))
    return m ? i + m[0].length : i
  }
  if (c !== '`' && c !== '$') return i
  if (s[i - 1] === c) return i
  const gap = s.indexOf('\n\n', i)
  const limit = gap < 0 ? s.length : gap
  const run = runOf(s.slice(i, limit), c)
  if (c === '$' && run === 1) {
    if (s[i + 1] === undefined || isSpace(s[i + 1])) return i
    for (let j = i + 2; j < limit && s[j] !== '\n'; j++) {
      if (s[j] === '$' && s[j - 1] !== '\\' && !isSpace(s[j - 1]) && !/[0-9]/.test(s[j + 1] ?? '')) return j + 1
    }
    return i
  }
  for (let j = i + run; j < limit;) {
    if (s[j] !== c) { j++; continue }
    const r = runOf(s.slice(j, limit), c)
    if (r === run) return j + r
    j += r
  }
  return i
}

/** B5 (D-3115): after a label, quotes one empty line apart are one callout, up to the next label or other block. */
function callouts(lines: string[], held: boolean[]): string[] {
  let open = false
  return lines.map((line, i) => {
    if (held[i] && !line.startsWith('>')) { open = false; return line }
    if (calloutLabel(line)) open = true
    else if (line === '' && open && (lines[i + 1] ?? '').startsWith('>') && !calloutLabel(lines[i + 1])) return '>'
    else if (!line.startsWith('>')) open = false
    return line
  })
}
