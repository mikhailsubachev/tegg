// Slice SM-1 (docs/contracts/standard-markdown.md §2…§4): the standard Markdown forms the engine reads like the Obsidian
// ones. The twin is `tegg_format::standard`; both follow tests/fixtures/format/standard/.
import type { Image, Link, Nodes, Paragraph } from 'mdast'
import { markdownTree } from './parse.js'

/** SM1 (D-3118): the words of a callout label, case-sensitive and English only. */
const WORDS = 'Note|Abstract|Info|Todo|Tip|Success|Question|Warning|Failure|Danger|Bug|Example|Quote'
/** The words, for a callout type Tegg can write as a label. */
export const LABEL_WORDS: readonly string[] = WORDS.split('|')
/** The label word of each callout type and of its other names in Obsidian (D-157, D-3202), in lower case. */
export const CALLOUT_WORDS: Readonly<Record<string, string | undefined>> = Object.assign(Object.create(null), Object.fromEntries(LABEL_WORDS.map((w) => [w.toLowerCase(), w])), {
  summary: 'Abstract', tldr: 'Abstract', hint: 'Tip', important: 'Tip', check: 'Success', done: 'Success', help: 'Question', faq: 'Question',
  caution: 'Warning', attention: 'Warning', fail: 'Failure', missing: 'Failure', error: 'Danger', cite: 'Quote',
})
const CALLOUT = new RegExp(`^ {0,3}>[ \\t]?\\*\\*(${WORDS})(?:: (.+))?\\*\\*[ \\t]*\\\\?$`)
const MINDMAP = /^\*\*Mindmap(?:: (right|spider))?\*\*[ \t]*\\?$/

/** The word and title of a callout label, the first line of a quote (`> **Note: Title**`); null for any other line. */
export function calloutLabel(line: string): { word: string; title: string } | null {
  const m = CALLOUT.exec(line)
  if (!m) return null
  const title = m[2] ?? ''
  return title.includes('**') || /^\s|\s$/.test(title) ? null : { word: m[1], title }
}

/** The layout name of a `**Mindmap: spider**` line (`''` when it names none); null for any other text. */
export function mapLabel(line: string): '' | 'right' | 'spider' | null {
  const m = MINDMAP.exec(line)
  return m ? ((m[1] ?? '') as '' | 'right' | 'spider') : null
}

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const bytes = new TextEncoder()

/** `%XX` decoding of a path or fragment: an invalid sequence stays as written (D-3172); so does the whole text when its
 *  bytes aren't UTF-8. The twin of Rust's `percent_decode`. */
export function decodePath(s: string): string {
  if (!s.includes('%')) return s
  const b = bytes.encode(s)
  const out = new Uint8Array(b.length)
  const hex = (c: number | undefined) => (c === undefined ? -1 : c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1)
  let n = 0
  for (let i = 0; i < b.length; i++) {
    const hi = b[i] === 37 ? hex(b[i + 1]) : -1
    const lo = hi < 0 ? -1 : hex(b[i + 2])
    if (lo >= 0) { out[n++] = hi * 16 + lo; i += 2 } else out[n++] = b[i]
  }
  try { return utf8.decode(out.subarray(0, n)) } catch { return s }
}

/** A link's or image's destination as a local path with its fragment, decoded and NFC; null for a web address (any
 *  scheme), a bare `#…` and an empty one. */
export function localPath(url: string): { path: string; subpath: string | null } | null {
  const u = url.trim()
  if (u === '' || u.startsWith('#') || u.startsWith('//')) return null
  const hash = u.indexOf('#')
  const path = hash < 0 ? u : u.slice(0, hash)
  if (path.split('/')[0].includes(':')) return null
  return { path: decodePath(path).trim().normalize('NFC'), subpath: hash < 0 ? null : decodePath(u.slice(hash + 1)) }
}

/** A target with a `./` or `../` at its start: a path from the linking note's folder (§3). */
export const isRelativeTarget = (target: string): boolean => /^\.\.?\//.test(target)

const FILE_EXT = /\.([A-Za-z0-9]{1,6})$/
const isFile = (path: string) => { const m = FILE_EXT.exec(path); return !!m && m[1].toLowerCase() !== 'md' }
export const isImage = (path: string): boolean => /\.(?:png|jpe?g|gif|webp|svg|heic|avif|bmp|tiff?)$/i.test(path)
export const isPdf = (path: string): boolean => /\.pdf$/i.test(path)

/** The width at the end of an image's text (`shot|400`, `shot|400x300`), and the text without it (§4, AC-5). */
export function imageText(alt: string): { text: string; width: string | null } {
  const m = /^([\s\S]*)\|(\d+(?:x\d+)?)$/.exec(alt)
  return m ? { text: m[1], width: m[2] } : { text: alt, width: null }
}

/** A standard link to a file (§4): `../_attachments/a.xlsx` and any `.pdf` path; null for every other link. */
export function fileLink(url: string): { path: string; subpath: string | null } | null {
  const l = localPath(url)
  return l && (isPdf(l.path) || (isRelativeTarget(l.path) && isFile(l.path))) ? l : null
}

/** The standard image, or link to a PDF, a paragraph consists of (§4, §5): the block form of `![[a.png]]`. */
export function soleFile(n: Nodes): Image | Link | null {
  if (n.type !== 'paragraph' || (n as Paragraph).children.length !== 1) return null
  const only = (n as Paragraph).children[0]
  if (only.type === 'image') return isFile(localPath(only.url)?.path ?? '') ? only : null
  if (only.type !== 'link') return null
  const l = localPath(only.url)
  return l && isPdf(l.path) ? only : null
}

/** The inside of a block embed's source, as `![[…]]` writes it: a standard image or PDF link gives `<path>[#fragment]
 *  [|width]` too, so both forms are read alike. Any other text comes back as it is. */
export function embedValue(source: string): string {
  const t = source.trim()
  if (t.startsWith('![[')) return t.replace(/^!\[\[|\]\]$/g, '')
  return standardFile(t)?.value ?? t
}

/** The standard image, or link to a PDF, that `source` consists of: its value as in `embedValue`, the text it is named
 *  by (an image's without the width; `''` without one) and its width. */
export function standardFile(source: string): { value: string; text: string; width: string | null } | null {
  if (!/^!?\[/.test(source) || source.startsWith('![[')) return null
  const first = markdownTree(source).children[0]
  const n = first && soleFile(first)
  if (!n) return null
  const l = localPath(n.url)!
  const { text, width } = n.type === 'image' ? imageText(n.alt ?? '') : { text: plainText(n), width: null }
  return { value: `${l.path}${l.subpath === null ? '' : `#${l.subpath}`}${width === null ? '' : `|${width}`}`, text, width }
}

function plainText(n: Nodes): string {
  return n.type === 'text' || n.type === 'inlineCode' ? n.value : 'children' in n ? n.children.map((c) => plainText(c as Nodes)).join('') : ''
}
