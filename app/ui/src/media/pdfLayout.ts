// D-3606 (docs/contracts/ms6-trash-media.md §13): where a PDF's pages lie in their scroller, and which of them are drawn.
// No DOM, no pdf.js.

export const ZOOMS = [1, 1.5, 2, 3, 4] as const;
/** The room between two pages, in px. */
export const GAP = 12;
/** FR-ATT-02 AC-2: at most this many pages hold a drawing. */
export const MAX_DRAWN = 12;

export type Box = { top: number; height: number };

/** The pages' places at `width` px, from their height ÷ width. */
export function placePages(ratios: readonly number[], width: number): Box[] {
  let top = 0;
  return ratios.map((r) => {
    const box = { top, height: width * r };
    top += box.height + GAP;
    return box;
  });
}

/** The last of `boxes` that begins at or above `y`, or -1. */
function lastFrom(boxes: readonly Box[], y: number): number {
  let i = boxes.length - 1;
  while (i >= 0 && boxes[i].top > y) i--;
  return i;
}

/** The first and last page (indexes) to draw: those within one view of the visible part, the middle ones if too many. */
export function drawnRange(boxes: readonly Box[], scrollTop: number, view: number): [number, number] {
  const a = boxes.findIndex((box) => box.top + box.height >= scrollTop - view);
  const b = lastFrom(boxes, scrollTop + 2 * view);
  if (a < 0 || b < a) return [0, -1];
  if (b - a < MAX_DRAWN) return [a, b];
  const mid = pageAt(boxes, scrollTop + view / 2).page;
  const first = Math.min(Math.max(a, mid - MAX_DRAWN / 2), b - MAX_DRAWN + 1);
  return [first, first + MAX_DRAWN - 1];
}

/** The page at `y` and how far down it `y` lies (0…1); in a gap, the end of the page above. */
export function pageAt(boxes: readonly Box[], y: number): { page: number; part: number } {
  const page = Math.max(0, lastFrom(boxes, y));
  const b = boxes[page];
  return { page, part: b ? Math.min(1, Math.max(0, (y - b.top) / b.height)) : 0 };
}
