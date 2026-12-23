// Slice 5B (docs/contracts/ms5-capture.md §3.1; D-539): the title, body and trailing tags of a capture's text (R57).
// The title line's plain text follows the conversion's first-line rules (D-491, `objectFromUnit`).

import { plain, trailingTags } from './convert.js'

export type CaptureParts = {
  /** '' when no line has non-space characters (the UI saves `Untitled`, D-523). */
  title: string
  /** '' or ending with exactly one '\n'. */
  body: string
  /** Trailing `#tag` tokens of the title line, in order, as written (without '#'). */
  tags: string[]
  /** The title line is kept as the body's first paragraph (it held a link, D-491). */
  keptTitleLine: boolean
}

/** R57: a leading heading, quote, list or checklist marker of the title line. */
const MARKER = /^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?|(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)/

/** The same without the numbered list marker (AP-SH19). */
const BULLET_MARKER = /^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+(?:\[[ xX]\][ \t]+)?)/

/** D-3556 (android-share §8.2): at most `max` code points, cut before the last space at or before that index; with no
 *  such space after `max` code points. No ellipsis, and no character is split. */
export function cutTitle(title: string, max: number): string {
  const chars = Array.from(title)
  if (chars.length <= max) return title
  let space = max
  while (space > 0 && chars[space] !== ' ' && chars[space] !== '\t') space--
  return chars.slice(0, space > 0 ? space : max).join('').trimEnd()
}

/** R57 (D-539): NFC, CRLF → LF. `linkTitle` gives a link's target title when it has no alias; without one, the
 *  target's file name (no folder, no `.md`) is used (ms5-capture §12 item 2). Shared text (android-share §8.2):
 *  `numbered: false` keeps a leading `12.` or `12)` in the title; a title longer than `maxTitle` is cut and its line
 *  stays as the body's first paragraph. */
export function captureParts(text: string, linkTitle: (target: string) => string | null, opts: { numbered?: boolean; maxTitle?: number } = {}): CaptureParts {
  const lines = text.normalize('NFC').replace(/\r\n?/g, '\n').split('\n')
  const at = lines.findIndex((l) => l.trim() !== '')
  if (at < 0) return { title: '', body: '', tags: [], keptTitleLine: false }
  const numbered = opts.numbered ?? true
  let line = lines[at].replace(numbered ? MARKER : BULLET_MARKER, '')
  if (/^#{1,6}[ \t]/.test(lines[at].trimStart())) line = line.replace(/[ \t]+#+[ \t]*$/, '')
  const t = trailingTags(line)
  // Escaped, so the plain-text step doesn't read a number as an ordered list's marker.
  const source = numbered ? t.rest : t.rest.replace(/^([ \t]*\d{1,9})([.)])(?=[ \t]|$)/, '$1\\$2')
  const p = plain(source, (target) => linkTitle(target) ?? (target.split('/').pop() ?? target).replace(/\.md$/i, ''))
  const rest = lines.slice(at + 1)
  while (rest.length > 0 && rest[0].trim() === '') rest.shift()
  while (rest.length > 0 && rest[rest.length - 1].trim() === '') rest.pop()
  const full = p.text.normalize('NFC').trim()
  const title = opts.maxTitle === undefined ? full : cutTitle(full, opts.maxTitle)
  const keep = p.link || title !== full
  const body = [keep ? t.rest.trim() : '', rest.join('\n')].filter((s) => s !== '').join('\n\n')
  return { title, body: body === '' ? '' : body + '\n', tags: t.tags, keptTitleLine: keep }
}
