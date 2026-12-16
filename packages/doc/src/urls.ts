// URLs inside plain text (docs/acceptance/property-links.md RL1; D-3327…D-3331): which ones are links, and where one
// ends. Only for showing them: the text itself never changes.

export type UrlPart = { text: string } | { url: string; kind: 'web' | 'file' }

const START = /(?<![\p{L}\p{N}])(?:https?|file):\/\/[^\s<>"]+/giu

/** The decoded path of a local `file:` URL (`file:///…`, `file://localhost/…`), without `?…` and `#…`; else null. */
export function localFilePath(url: string): string | null {
  const m = /^file:\/\/(?:localhost)?(\/[^?#]*)/i.exec(url.trim())
  if (!m) return null
  try {
    const path = decodeURIComponent(m[1])
    return path.includes('\0') ? null : path.normalize('NFC')
  } catch {
    return null
  }
}

/** Whether a whole text is one URL Tegg links: `http(s)` with a host, or a local `file:` URL. */
export function urlKind(text: string): 'web' | 'file' | null {
  const s = text.trim()
  if (/[\s<>"]/.test(s)) return null
  if (/^https?:\/\//i.test(s)) {
    try { return new URL(s).hostname !== '' ? 'web' : null } catch { return null }
  }
  return localFilePath(s) !== null ? 'file' : null
}

/** Punctuation after a URL belongs to the sentence: `.,;:!?'` and a closing bracket the URL doesn't open. */
function trimEnd(url: string): string {
  const count = { '(': 0, ')': 0, '[': 0, ']': 0 } as Record<string, number>
  for (const c of url) if (c in count) count[c]++
  let end = url.length
  for (; end > 0; end--) {
    const last = url[end - 1]
    if ('.,;:!?\''.includes(last)) continue
    const open = last === ')' ? '(' : last === ']' ? '[' : null
    if (!open || count[last] <= count[open]) break
    count[last]--
  }
  return url.slice(0, end)
}

/** The URLs of a text with the text between them, in order. */
export function urlParts(text: string): UrlPart[] {
  const out: UrlPart[] = []
  let at = 0
  for (const m of text.matchAll(START)) {
    const url = trimEnd(m[0])
    const kind = urlKind(url)
    if (!kind) continue
    if (m.index > at) out.push({ text: text.slice(at, m.index) })
    out.push({ url, kind })
    at = m.index + url.length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}
