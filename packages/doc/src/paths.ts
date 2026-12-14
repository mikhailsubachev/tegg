// Vault paths and the place of a Markdown link's address: what `transform.ts` and `standardize.ts` share.
import type { Definition, Image, Link } from 'mdast'
import type { Range } from './parse.js'

const key = (s: string) => s.normalize('NFC').trim().toLowerCase()

/** `to` (a vault path) relative to the folder `from`. */
export function relPath(from: string, to: string): string {
  const a = from ? from.split('/') : []
  const b = to.split('/')
  let i = 0
  while (i < a.length && i < b.length - 1 && key(a[i]) === key(b[i])) i++
  return '../'.repeat(a.length - i) + b.slice(i).join('/')
}

/** `p` without `.` and `..`; null when it leaves the vault. */
export function normalizePath(p: string): string | null {
  const out: string[] = []
  for (const seg of p.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') {
      if (!out.length) return null
      out.pop()
    } else out.push(seg)
  }
  return out.join('/')
}

/** The source range of an inline link's or image's address (`<…>` included); null for a reference or an autolink. */
export function inlineUrl(text: string, n: Link | Image): Range | null {
  const p = n.position
  if (!p) return null
  const s = p.start.offset!
  const raw = text.slice(s, p.end.offset!)
  if (!raw.endsWith(')')) return null
  const open = raw.lastIndexOf('](')
  if (open === -1) return null
  let i = open + 2
  while (raw[i] === ' ' || raw[i] === '\t') i++
  let j: number
  if (raw[i] === '<') j = raw.indexOf('>', i) + 1
  else {
    j = i
    let depth = 0
    while (j < raw.length - 1 && !/\s/.test(raw[j])) {
      if (raw[j] === '(') depth++
      else if (raw[j] === ')') {
        if (depth === 0) break
        depth--
      }
      j++
    }
  }
  return j > i ? [s + i, s + j] : null
}

/** The source range of a reference definition's address (`[a]: ./b.md`). */
export function definitionUrl(text: string, n: Definition): Range | null {
  const p = n.position
  if (!p) return null
  const m = /^(\[(?:\\[^]|[^\]\\])*\]:\s*)(<[^>\n]*>|\S+)/.exec(text.slice(p.start.offset!, p.end.offset!))
  return m ? [p.start.offset! + m[1].length, p.start.offset! + m[0].length] : null
}
