// D-184: the wikilink text written for an object chosen in `[[` autocomplete or the link field (FR-EDT-06 AC-3,
// FR-LNK-14, FR-FMT-12 AC-2). The target is the file name when it resolves to that file from the current note, else
// the vault path without `.md`; `|title` is added when the title differs from the written target, `|alias` when the
// object was matched through an alias.

import { decodePath, fileLink, isAttachmentTarget } from '@tegg/doc'

/** `wikilink`: the link stays `[[…]]`, as no path names its target (D-3225: a day without a note in a vault with other
 *  daily file names). */
export type LinkChoice = { path: string; title: string; viaAlias?: string; fromPath: string; stemResolves: boolean; wikilink?: boolean }

export function linkText(c: LinkChoice): string {
  const path = c.path.normalize('NFC').replace(/\.md$/i, '')
  const stem = path.slice(path.lastIndexOf('/') + 1)
  const target = c.stemResolves ? stem : path
  const shown = (c.viaAlias ?? c.title).normalize('NFC')
  // D-2633: a title holding `|`, `[[` or `]]` can't be an alias (it would end or break the wikilink); the chip shows
  // the object's title anyway.
  if (/\||\[\[|\]\]/.test(shown)) return target
  return shown && shown !== target ? `${target}|${shown}` : target
}

/** 4F (D-426, ms4-embeds §6): the embed target written for a chosen object: the D-184 target (stem when it resolves
 *  to that file from the current note, else the vault path without `.md`), never `|title` or `|alias` (`|` holds
 *  the embed mode, D-416). */
export function embedTarget(c: LinkChoice): string {
  const path = c.path.normalize('NFC').replace(/\.md$/i, '')
  return c.stemResolves ? path.slice(path.lastIndexOf('/') + 1) : path
}

/** A Markdown link URL that names a note in the vault (relative, no scheme, not an attachment): its decoded path and
 *  fragment, as the read view resolves it (ms3-shell §11.1). */
export function noteHref(url: string): { target: string; fragment: string | null } | null {
  if (!url || url.startsWith('#') || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(url) || url.startsWith('//')) return null
  const hash = url.indexOf('#')
  const target = decodePath(hash < 0 ? url : url.slice(0, hash)).normalize('NFC')
  if (!target || (isAttachmentTarget(target) && !fileLink(url))) return null // standard-markdown §4: a PDF of the vault
  return { target, fragment: hash < 0 ? null : decodePath(url.slice(hash + 1)) || null }
}
