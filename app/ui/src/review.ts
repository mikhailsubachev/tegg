// D-591 (inbox.md FR-INB-03 AC-7): which objects show the review toggle at the top of their page and get the palette's
// `Mark reviewed` / `Mark unreviewed`: a `review` of `unreviewed` or `reviewed`, or a type whose review workflow is on,
// even without a value; the same for every type (D-3462, D-3463: Quick Notes and Daily Notes follow their switch). A
// Daily Note with any `review` value keeps the control while its type's review is off (D-3486, D-3495). Never templates
// or files without frontmatter.

/** `review` as the Inbox reads it: a string, NFC, trimmed; anything else is no value. */
function reviewText(review: unknown): string | null {
  return typeof review === 'string' ? review.normalize('NFC').trim() : null
}

export function reviewable(o: { path: string; type: string; hasFrontmatter: boolean; review: unknown; typeReview?: string | null }): boolean {
  if (!o.hasFrontmatter || o.path.normalize('NFC').startsWith('_templates/')) return false
  const v = reviewText(o.review)
  // A type not read yet (no `review` in the summary): Quick and Daily Notes start with review on (D-3462).
  const typeReview = o.typeReview ?? (o.type === 'quick-note' || o.type === 'daily-note' ? 'on' : null)
  if (v === 'unreviewed' || v === 'reviewed' || typeReview === 'on') return true
  return o.type === 'daily-note' && o.review !== undefined
}

/** The Inbox membership rule, the UI's twin of the core's (ms5-capture §18.1, D-3463; FR-INB-01 AC-17): an object with
 *  frontmatter, outside `_templates/` and `.trash/`, whose `review` is exactly `unreviewed`, whatever its type. */
export function inboxMember(o: { path: string; hasFrontmatter: boolean; review: unknown }): boolean {
  const p = o.path.normalize('NFC')
  if (!o.hasFrontmatter || p.startsWith('_templates/') || p.startsWith('.trash/')) return false
  return reviewText(o.review) === 'unreviewed'
}
