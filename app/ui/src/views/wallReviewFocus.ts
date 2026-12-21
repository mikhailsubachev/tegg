// v1-views part seven §66 (FR-INB-02 AC-23; FR-UX-03, D-562): the Wall card the palette's review commands act on: the
// card that had the focus last outside a dialog, menu or listbox (the palette takes the focus while it lists commands).
// Kept by path, so a card drawn again after a run (a new element) is still the one meant.

let lastCard: string | null = null;
let watching = false;

/** Starts following the focus (once; a Wall with review toggles calls it when it mounts). */
export function watchWallFocus(): void {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  document.addEventListener('focusin', (e) => {
    const el = e.target as Element | null;
    if (!el || el.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return;
    lastCard = el.closest('article[data-board-card]')?.getAttribute('data-board-card') ?? null;
  }, true);
}

const BUTTON = 'button.card-review[data-command="card.review"]';

function cardButton(path: string): HTMLButtonElement | null {
  for (const card of document.querySelectorAll<HTMLElement>('article[data-board-card]')) {
    if (card.getAttribute('data-board-card') !== path) continue;
    const b = card.querySelector<HTMLButtonElement>(BUTTON);
    if (b) return b;
  }
  return null;
}

/** The focused Wall card with a review pill, or null. `act(value)` presses its button when that changes it. */
export function focusedWallReview(): { act: (value: 'reviewed' | 'unreviewed') => void } | null {
  if (typeof document === 'undefined' || !lastCard) return null;
  const path = lastCard;
  if (!cardButton(path)) return null;
  return {
    act: (value) => {
      const b = cardButton(path);
      if (!b || b.getAttribute('aria-disabled') === 'true') return;
      if ((b.getAttribute('aria-pressed') === 'true') !== (value === 'reviewed')) b.click();
    },
  };
}
