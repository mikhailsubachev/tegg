// Slice SH, share to Tegg (docs/contracts/android-share.md §8; FR-CAP-08, D-3540…D-3585): what the sheet starts with for
// a share (RSH1) and the bytes of the note Save writes. Pure; the shell classifies the shared files.

import { captureParts, cutTitle } from './capture.js'
import { newObject, tagKey, type Value } from './index.js'
import { isGenericName } from './media.js'

export type ShareFile = { index: number; name: string; mediaType: string | null; size: number; pages: number | null; error: 'unsupported' | 'tooLarge' | 'unreadable' | null }
export type ShareInput = {
  /** The Android action string. */
  action: string
  text?: string | null
  subject?: string | null
  title?: string | null
  processText?: string | null
  files?: ShareFile[]
}
export type ShareState = {
  /** 'nothing' is the message M1. */
  kind: 'sheet' | 'nothing'
  title: string
  text: string
  tags: string[]
  /** Accepted, in share order. */
  files: ShareFile[]
  /** In share order. */
  refused: ShareFile[]
}

const PROCESS_TEXT = 'android.intent.action.PROCESS_TEXT'
/** §8.1: a link is a run `http://…`, `https://…` or `www.…` up to white space, `<`, `>` or a quote mark. */
const LINK_RUN = '(?:https?:\\/\\/|www\\.)[^\\s<>"“”„]+'

const lf = (s: string) => s.normalize('NFC').replace(/\r\n?/g, '\n')
const lines = (s: string) => s.split('\n')

/** The host of a link: no scheme, user info, port, path, query or fragment; as written. */
function hostOf(link: string): string {
  const authority = link.replace(/^https?:\/\//i, '').split(/[/?#]/)[0]
  const at = authority.slice(authority.lastIndexOf('@') + 1)
  const host = at.startsWith('[') ? at.slice(0, at.indexOf(']') + 1) : at.split(':')[0]
  return host.replace(/[.,;:!)'}]+$/, '')
}

/** The line when it is one link and nothing else, else null. */
function loneLink(line: string): string | null {
  const t = line.trim()
  return new RegExp(`^${LINK_RUN}$`, 'i').test(t) ? t : null
}

/** AP-SH11: the title holds `http://`, `https://`, `www.` or the host of a link in the source text. */
function holdsLink(title: string, source: string): boolean {
  const low = title.toLowerCase()
  const hosts = [...source.matchAll(new RegExp(LINK_RUN, 'gi'))].map((m) => hostOf(m[0]).toLowerCase()).filter((h) => h !== '')
  return ['http://', 'https://', 'www.', ...hosts].some((x) => low.includes(x))
}

const QUOTES: Record<string, string[]> = { '"': ['"'], '„': ['“', '”'], '“': ['”'] }

/** D-3562 (§8.2): the first words of a shared quote, for a shared title that holds a link (D-3550). */
function firstWords(source: string): string {
  let line = (lines(source).find((l) => l.trim() !== '') ?? '').trim()
  const closing = QUOTES[line[0] ?? '']
  if (closing) {
    if (line.length > 1 && closing.includes(line[line.length - 1])) line = line.slice(1, -1)
    else if (!closing.some((c) => line.slice(1).includes(c))) line = line.slice(1)
    line = line.trim()
  }
  const link = loneLink(line)
  return link ? hostOf(link) : cutTitle(line, 80)
}

/** §8.1 (RSH1; AC-3…AC-10, AC-28, AC-30). */
export function shareState(input: ShareInput): ShareState {
  const selection = input.action === PROCESS_TEXT
  const source = lf((selection ? input.processText : input.text) ?? '')
  const shared = selection ? '' : lf([input.subject, input.title].find((s) => !!s && s.trim() !== '') ?? '').replace(/\n/g, ' ').trim()
  const all = input.files ?? []
  const files = all.filter((f) => f.error === null)
  const refused = all.filter((f) => f.error !== null)
  const blank = source.trim() === ''
  if (blank && files.length === 0) return { kind: 'nothing', title: '', text: '', tags: [], files, refused }

  let title = ''
  let text = ''
  let tags: string[] = []
  if (blank) {
    // AP-SH34 (D-3583): a shared title without a link, also when only files came with it.
    title = shared && !holdsLink(shared, source) ? shared : ''
    // AP-SH13 (D-3564): one PDF alone takes its file name, unless the name is generic (R73).
    if (title === '' && files.length === 1 && files[0].mediaType === 'application/pdf') {
      const stem = files[0].name.normalize('NFC').replace(/\.pdf$/i, '')
      if (!isGenericName(stem)) title = stem
    }
  } else if (shared) {
    title = holdsLink(shared, source) ? firstWords(source) : shared
    text = source
  } else {
    const all = lines(source)
    const first = all.findIndex((l) => l.trim() !== '')
    const link = loneLink(all[first])
    if (link) {
      // AP-SH16, CP-SH5: the host is the title and the whole text stays.
      let last = all.length - 1
      while (all[last].trim() === '') last--
      title = hostOf(link)
      text = all.slice(first, last + 1).join('\n') + '\n'
    } else {
      const parts = captureParts(source, () => null, { numbered: false, maxTitle: 80 })
      title = parts.title
      text = parts.body
      tags = parts.tags
    }
  }
  return { kind: 'sheet', title, text, tags, files, refused }
}

/** §8.3: the Text field's value as a note body. */
export function shareBody(text: string): string {
  const t = lf(text)
  if (t.trim() === '') return ''
  return t.endsWith('\n') ? t : t + '\n'
}

/** AP-SH15: the last line that is one `http(s)` URL and nothing else. */
export function shareUrl(text: string): string | null {
  const found = lines(lf(text)).map((l) => l.trim()).filter((l) => /^https?:\/\/[^\s<>"“”„]+$/i.test(l))
  return found.length ? found[found.length - 1] : null
}

/** AC-18 (D-3557): chips don't count. */
export function shareCanSave(title: string, text: string, files: number): boolean {
  return title.trim() !== '' || text.trim() !== '' || files > 0
}

/** §8.3 (AC-15, AC-21…AC-23): the note file without its media embeds. The title is not parsed again (AP-SH17). */
export function shareNote(o: {
  type: { key: string; review: string; attributes: { key: string; type: string; default?: unknown; options?: { label: string; color?: string | null; state?: string | null }[] }[] }
  title: string
  text: string
  tags: string[]
  template: string | null
  now: string
  newId: () => string
  /** The text with its links already written in the standard form (D-3216); without it the text as it is. */
  body?: string
}): string {
  const values: [string, Value][] = []
  const url = shareUrl(o.text)
  if (url !== null && o.type.attributes.some((a) => a.key === 'url' && a.type === 'url')) values.push(['url', url])
  const seen = new Set<string>()
  const tags = o.tags.map((t) => t.normalize('NFC')).filter((t) => (seen.has(tagKey(t)) ? false : (seen.add(tagKey(t)), true)))
  if (tags.length) values.push(['tags', tags])
  return newObject({
    type: { ...o.type, review: o.type.review as 'off' | 'on' | 'locked' },
    title: o.title.trim() || 'Untitled',
    template: o.template,
    now: o.now,
    newId: o.newId,
    values,
    body: o.body ?? shareBody(o.text),
    capture: true,
  })
}
