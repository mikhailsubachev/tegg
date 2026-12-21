// Slice GL real-app helpers (L6; docs/acceptance/graph.md part six "Real-app tests"): the overlay
// tests/fixtures/vaults/graph-hubs copied over a temporary copy of the graph vault (without its README),
// and the nodes' accessibility frames. Synthetic data only (D-62). No assertions about AC outcomes here.
import { cpSync } from 'node:fs';
import { join, relative } from 'node:path';
import { FX, osa, BUNDLE_ID, type Driver } from './capture.ts';

/** Copies graph-hubs over `vault` (README.md left out). */
export function copyHubs(vault: string) {
  const src = join(FX, 'graph-hubs');
  cpSync(src, vault, { recursive: true, filter: (s) => relative(src, s) !== 'README.md' });
}
export type Frame = { x: number; y: number; width: number; height: number };
/** The accessibility frame of the graph node labelled `<title>, <Type>` (the shown element), or null. */
export async function nodeFrame(d: Driver, label: string): Promise<Frame | null> {
  const l = label.normalize('NFC').replace(/"/g, '\\"');
  for (const e of await d.$$(`-ios predicate string:label == "${l}"`).catch(() => [] as any[])) {
    if (!(await e.isDisplayed().catch(() => false))) continue;
    const r = await d.getElementRect(e.elementId).catch(() => null);
    if (r && r.width > 0 && r.height > 0) return r as Frame;
  }
  return null;
}
/** The frame centres of the given page titles' nodes (`<title>, Page`); missing ones are absent. */
export async function nodeCentres(d: Driver, titles: string[]): Promise<Record<string, { x: number; y: number }>> {
  const out: Record<string, { x: number; y: number }> = {};
  for (const t of titles) {
    const f = await nodeFrame(d, `${t}, Page`);
    if (f) out[t] = { x: f.x + f.width / 2, y: f.y + f.height / 2 };
  }
  return out;
}
/** The frame of the graph canvas (the group named `Local graph: …`), or null. */
export async function canvasFrame(d: Driver): Promise<Frame | null> {
  for (const e of await d.$$('-ios predicate string:label BEGINSWITH "Local graph: "').catch(() => [] as any[])) {
    const r = await d.getElementRect(e.elementId).catch(() => null);
    if (r && r.width > 0 && r.height > 0) return r as Frame;
  }
  return null;
}
/** Sets Tegg's main window to `w` × `h` at the top left of the screen (System Events; the system may refuse a size). */
export function windowTo(w: number, h: number) {
  try {
    osa(`tell application "System Events" to tell (first process whose bundle identifier is "${BUNDLE_ID}")`, 'set position of window 1 to {0, 25}', `set size of window 1 to {${w}, ${h}}`, 'end tell');
  } catch { /* refused: the test checks at the size reached */ }
}
/** The main screen's size in points (Finder's desktop bounds). */
export function screenSize(): { width: number; height: number } {
  const b = osa('tell application "Finder" to get bounds of window of desktop').trim().split(/,\s*/).map(Number);
  return { width: b[2] - b[0], height: b[3] - b[1] };
}
/** The circle through three points (centre and radius). */
export function circleThrough(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): { x: number; y: number; r: number } {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  const s = (p: { x: number; y: number }) => p.x * p.x + p.y * p.y;
  const x = (s(a) * (b.y - c.y) + s(b) * (c.y - a.y) + s(c) * (a.y - b.y)) / d;
  const y = (s(a) * (c.x - b.x) + s(b) * (a.x - c.x) + s(c) * (b.x - a.x)) / d;
  return { x, y, r: Math.hypot(a.x - x, a.y - y) };
}
