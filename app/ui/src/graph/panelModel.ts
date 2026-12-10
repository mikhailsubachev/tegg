// Slice G2 (docs/contracts/v1-graph.md §15.2; graph-panel.md R114…R116): the right panel's pure model — the lower-depth
// offer (D-1033), the R115 state (D-1048), the footer text (R117) and the first-paint fit (D-1031, D-1047; GP §20.4.5:
// both views). Slice GP (§20.2.3): the stepper's step and the `Filters` count.
import { t } from '../i18n/catalog';
import type { GraphResultDto } from './types';
import type { NodeKey } from './graphModel';
import type { Point } from './layout';

export type PanelState = 'graph' | 'noLinks' | 'allHidden' | 'loading' | 'tooMany' | 'noFile' | 'deleted';
/** D-1048: the input of `panelState`. */
export type PanelStateInput = {
  /** The page's object path; null on `new/<type>` and a virtual day (R115 No file). */
  path: string | null;
  /** The last error of `graph_neighbourhood`, if any. */
  error: 'CentreInTrash' | 'CentreNotFound' | 'NotReady' | null;
  /** True once 300 ms passed after the request without an answer (D-912). */
  waiting: boolean;
  /** The latest answer, or null. */
  result: GraphResultDto | null;
  /** The panel's cap (R116: 60). */
  cap?: number;
};

/** R116: the panel draws at most this many objects. */
export const PANEL_CAP = 60;

/** R114 panel scale: since slice GR-1 only the pill's height and font; marks and labels are the full view's (D-2851,
 *  v1-graph §19.4.5). */
export const PANEL_SCALE = {
  pill: 22,
  pillFont: 11,
} as const;

/** D-1033: the largest d' < depth with depthTotals[d'−1] ≤ cap, or null. */
export function lowerDepthOffer(depthTotals: number[], depth: number, cap: number): number | null {
  for (let d = depth - 1; d >= 1; d--) {
    const n = depthTotals[d - 1];
    if (typeof n === 'number' && n <= cap) return d;
  }
  return null;
}

/** D-1048 precedence: No file, Deleted, Loading, Too many, No links / All hidden, Graph; null before any answer. */
export function panelState(input: PanelStateInput): PanelState | null {
  if (input.path === null) return 'noFile';
  if (input.error === 'CentreInTrash' || input.error === 'CentreNotFound') return 'deleted';
  if (input.waiting || input.error === 'NotReady') return 'loading';
  const r = input.result;
  if (!r) return null;
  if (r.total > (input.cap ?? PANEL_CAP)) return 'tooMany';
  if (r.unfiltered <= 1) return 'noLinks';
  if (r.total <= 1) return 'allHidden';
  return 'graph';
}

/** `<n> objects · click a node to preview` (R117); per Object preview setting (R128, AP-964 = D-1134). */
export function footerText(count: number, mode: 'click' | 'hover' | 'off' = 'click'): string {
  return t(mode === 'hover' ? 'graph.panel.footerHover' : mode === 'off' ? 'graph.panel.footerOff' : 'graph.panel.footer', { count });
}

/** D-2937 BP-3: below a 288 px panel (a canvas narrower than 260 px) the fill binds the height only: the first-paint
 *  camera fits the height and lets the drawing run past the canvas's sides (pan to see them). */
export const PANEL_NARROW_CANVAS = 260;

/** D-1031, D-1047: the largest scale in [0.25, 1] at which every node's box (at 100 %), scaled about the canvas centre
 *  (where the centre is pinned), lies inside `size` with `margin`; with `heightOnly` (BP-3) only the vertical extent
 *  counts. */
export function panelFit(positions: Map<NodeKey, Point>, nodeBoxes: Map<NodeKey, { w: number; top: number; bottom: number; lw?: number; lbelow?: number }>, size: { width: number; height: number }, margin = 12, heightOnly = false): number {
  // Boxes scale with the zoom; a label's `lw` / `lbelow` are screen pixels and don't (R243, D-2884): the largest zoom
  // ≤ 100 % that keeps every node inside the margin, found by bisection (the extent only grows with the zoom).
  const cx = size.width / 2, cy = size.height / 2;
  const fits = (s: number) => {
    for (const [k, p] of positions) {
      const b = nodeBoxes.get(k);
      if (!b) continue;
      const dx = p.x - cx, dy = p.y - cy;
      const half = Math.max(s * b.w / 2, (b.lw ?? 0) / 2);
      if (!heightOnly && (s * dx - half < margin - cx - 1e-9 || s * dx + half > size.width - margin - cx + 1e-9)) return false;
      if (s * (dy - b.top) < margin - cy - 1e-9 || s * (dy + b.bottom) + (b.lbelow ?? 0) > size.height - margin - cy + 1e-9) return false;
    }
    return true;
  };
  if (fits(1)) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
  return Math.min(1, Math.max(0.25, lo));
}

// Slice GP (docs/contracts/v1-graph.md §20.2.3; D-2911, D-2917).
/** D-2911: the depth one step down (−1) or up (+1), or null at the limit (1 or 3). */
export function stepDepth(depth: 1 | 2 | 3, dir: -1 | 1): 1 | 2 | null | 3 {
  const d = depth + dir;
  return d === 1 || d === 2 || d === 3 ? d : null;
}
/** D-2917: the number of `typeCounts` keys (the popover's `Types` rows) whose NFC form is in `hiddenTypes` (NFC); stored
 *  keys that aren't rows (`kniha`, D-977) don't count. */
export function hiddenTypeCount(typeCounts: [string, number][], hiddenTypes: string[]): number {
  const hidden = new Set(hiddenTypes.map((k) => k.normalize('NFC')));
  const rows = new Set(typeCounts.map(([k]) => k.normalize('NFC')));
  let n = 0;
  for (const k of rows) if (hidden.has(k)) n++;
  return n;
}
