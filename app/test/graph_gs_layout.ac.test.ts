// Slice GS, L1: a shown name stays inside the canvas (docs/acceptance/graph-spread.md R276, FR-GRP-05 AC-21 (1));
// docs/contracts/v1-graph.md §26.3: `graph/labels.ts` `labelShift` for the edge rule. (FR-GRP-01 AC-90, the room and fill
// of dots, was replaced by graph-clusters.md FR-GRP-01 AC-97 and AC-99 with slice GC, D-3440; its test is deleted.)
// Written from the ACs and the contract only (D-61). Modules load inside the test and a missing export or a thrown error
// is an assertion failure (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';

type Mod = Record<string, any>;
async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads (v1-graph §26)`);
  return m!;
}
function has(m: Mod, names: string[], what: string): Mod {
  for (const n of names) assert.ok(m[n] !== undefined, `${what} exports ${n} (v1-graph §26)`);
  return m;
}
/** Runs `f`; a thrown error is an assertion failure naming the call (TS-I1). */
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
const glabels = async (n: string[] = []) => has(await load('../ui/src/graph/labels.ts', 'ui/src/graph/labels.ts'), n, 'graph/labels.ts');

// ================================================================================================ FR-GRP-05 AC-21 (L1)

test('fr_grp_05_ac21_shown_names_stay_inside_the_canvas', async () => {
  const lb = await glabels(['LABEL', 'LABEL_EDGE', 'labelShift']);
  assert.equal(lb.LABEL_EDGE, 4, 'LABEL_EDGE is 4 px (D-3404)');
  assert.equal(typeof lb.labelShift, 'function', 'labels.ts exports labelShift (§26.3)');
  assert.equal(lb.LABEL.gap, 4, 'setup: LABEL.gap is 4 px');
  type Rect = { left: number; top: number; right: number; bottom: number };
  // A canvas off the origin, so the helper is checked on screen coordinates (§26.3).
  const canvas: Rect = { left: 100, top: 50, right: 400, bottom: 450 };
  const box = (l: number, t: number, w: number, h: number): Rect => ({ left: l, top: t, right: l + w, bottom: t + h });
  const shift = (label: Rect, mark: Rect) => call(`labelShift(${JSON.stringify(label)})`, () => lb.labelShift(label, mark, canvas) as { dx: number; dy: number; above: boolean });
  const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6;
  const bad: string[] = [];
  const want = (what: string, got: { dx: number; dy: number; above: boolean }, w: { dx: number; dy: number; above: boolean }) => {
    if (!got || !near(got.dx, w.dx) || !near(got.dy, w.dy) || got.above !== w.above) bad.push(`${what}: ${JSON.stringify(w)} (got ${JSON.stringify(got)})`);
  };
  // Inside: no shift, not above.
  want('inside', shift(box(210, 264, 80, 15), box(240, 230, 20, 20)), { dx: 0, dy: 0, above: false });
  // Exactly 4 px in on the left and the right, and the bottom at the canvas's bottom less 4: still inside.
  want('4 px in on the left', shift(box(104, 264, 80, 15), box(134, 230, 20, 20)), { dx: 0, dy: 0, above: false });
  want('4 px in on the right', shift(box(316, 264, 80, 15), box(346, 230, 20, 20)), { dx: 0, dy: 0, above: false });
  want('bottom at the canvas bottom less 4', shift(box(210, 431, 80, 15), box(240, 405, 20, 20)), { dx: 0, dy: 0, above: false });
  // 30 px past the left edge: +34 (4 px inside).
  want('30 px past the left edge', shift(box(70, 264, 80, 15), box(100, 230, 20, 20)), { dx: 34, dy: 0, above: false });
  // 30 px past the right edge: −34.
  want('30 px past the right edge', shift(box(350, 264, 80, 15), box(380, 230, 20, 20)), { dx: -34, dy: 0, above: false });
  // Wider than the canvas less 8 px (300 − 8 = 292): centred on the canvas (centre x 250).
  want('wider than the canvas less 8 px (296)', shift(box(80, 264, 296, 15), box(218, 230, 20, 20)), { dx: 250 - 228, dy: 0, above: false });
  want('wider than the canvas (340)', shift(box(150, 264, 340, 15), box(310, 230, 20, 20)), { dx: 250 - 320, dy: 0, above: false });
  // The bottom past the canvas's bottom less 4 px: above the mark, its bottom LABEL.gap (4 px) above the mark's top.
  want('bottom past the canvas bottom less 4', shift(box(210, 433, 80, 15), box(240, 405, 20, 20)), { dx: 0, dy: (405 - 4) - 448, above: true });
  want('bottom past the canvas', shift(box(210, 440, 80, 15), box(240, 412, 20, 20)), { dx: 0, dy: (412 - 4) - 455, above: true });
  // Both at once: past the right edge and the bottom.
  want('past the right edge and the bottom', shift(box(350, 440, 80, 15), box(380, 412, 20, 20)), { dx: -34, dy: (412 - 4) - 455, above: true });
  assert.deepEqual(bad, [], 'R276 Name inside the canvas: labelShift (D-3404; v1-graph.md §26.3)');
});
