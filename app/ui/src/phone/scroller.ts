// Slice AND-6 (docs/contracts/android-note-tabs.md §5): on the phone a note with tabs scrolls inside its Note panel
// (`section[data-note-scroller]`), not `main`. Everything that measures or restores a note's scroll position asks here;
// without that panel (the desktop, every other page) the answer is `main`, as before.

/** The scroller of the note content holding `from` (or held by `from`, the note page's root); null without `from`. */
export function noteScroller(from: Element | null | undefined): HTMLElement | null {
  if (!from) return null;
  return (from.closest('[data-note-scroller]') ?? from.querySelector('[data-note-scroller]') ?? from.closest('main')) as HTMLElement | null;
}

/** The shown note's scroller in the document, else `main`. */
export function docNoteScroller(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return (document.querySelector('[data-note-scroller]') ?? document.querySelector('main')) as HTMLElement | null;
}
