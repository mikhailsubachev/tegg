// Slices SM-2 and SM-3 (docs/contracts/standard-markdown-writing.md §1…§3): the one place that writes the standard forms.
// Stubs until the build: each compiles and gives a wrong result.

/** What a written link leads to. `path` is from the vault root. `title`: the note's title; for an image, its object's title. */
export type StandardTarget = { path: string; title: string; kind: 'note' | 'day' | 'file' }

/** null: no such target; undefined: not known yet. In both cases the link keeps its form (D-3193). */
export type TargetLookup = (written: string, embed: boolean) => StandardTarget | null | undefined

/** §1: `text`, written for the note `source`, with its old forms in SM3's forms. */
export function standardize(_source: string, text: string, _target: TargetLookup, _opts?: { header?: boolean }): string {
  return text
}

/** §1: one link or image in SM3's form. */
export function standardLink(_source: string, _t: StandardTarget, _opts?: { text?: string; subpath?: string; embed?: boolean; width?: string; inTable?: boolean }): string {
  return ''
}

/** §2 (SM4): the text with its header in the standard layout. */
export function standardHeader(text: string): string {
  return text
}

/** §2: the header is in the standard layout. */
export function isStandardHeader(_text: string): boolean {
  return false
}

/** §3: `text` written in the note `from`, as it must read in the note `to`. */
export function moveText(text: string, _from: string, _to: string): string {
  return text
}
