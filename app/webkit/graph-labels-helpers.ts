// Slice VG (docs/acceptance/graph-vault.md R270; docs/contracts/v1-graph.md §25; D-3354…D-3357): probes of the labels
// in dot mode, shared by the R270 tests and the existing label checks D-3363 moves to R270. The candidates are worked
// out from the drawn SVG (the drawn edges `data-a` / `data-b`), never from the app's code (D-61). No AC assertions here
// except `must`-based lookups (TS-I1): the checks return lists of violations, empty when R270 holds.
import type { Page } from '@playwright/test';
import { drawnEdges, drawnKeys, graphLabels, nfc, type LabelInfo, type Scope } from './graph-helpers';

type Box = { l: number; t: number; r: number; b: number };
const hit = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/** The drawn neighbours of every drawn node, from the drawn edges (a tag end written `tag:<key>` or `<key>`). */
export async function drawnNeighbours(page: Page, at?: Scope): Promise<Map<string, Set<string>>> {
  const keys = new Set(await drawnKeys(page, at));
  const out = new Map<string, Set<string>>([...keys].map((k) => [k, new Set<string>()]));
  const keyOf = (x: string) => (keys.has(nfc(x)) ? nfc(x) : keys.has(`tag:${nfc(x)}`) ? `tag:${nfc(x)}` : null);
  for (const e of await drawnEdges(page, at)) {
    const a = keyOf(e.a), b = keyOf(e.b);
    if (!a || !b || a === b) continue;
    out.get(a)!.add(b);
    out.get(b)!.add(a);
  }
  return out;
}

/** R270's candidates: the centre's label, and each shown node's (selected, pointed) with its drawn neighbours'. */
export function candidatesOf(nb: Map<string, Set<string>>, o: { centre: string | null; shown: (string | null | undefined)[] }): Set<string> {
  const out = new Set<string>();
  if (o.centre) out.add(nfc(o.centre));
  for (const s of o.shown) {
    if (!s) continue;
    out.add(nfc(s));
    for (const n of nb.get(nfc(s)) ?? []) out.add(n);
  }
  return out;
}

/** The keys whose `[data-graph-label]` has `data-label-shown="true"`, sorted. */
export async function shownLabels(page: Page, at?: Scope): Promise<string[]> {
  return (await graphLabels(page, at)).filter((l) => l.shown === 'true').map((l) => l.k).sort();
}

export type R270 = {
  /** The local graph's centre; null on the vault graph and a view's Graph display. */
  centre: string | null;
  /** The node selected by a click (Mac) or a tap (phone), if any. */
  selected?: string | null;
  /** The node hovered or keyboard-focused, if any. */
  pointed?: string | null;
};

/** R270's invariants (i)…(iv) on the drawn labels; (v) is the caller's, timed. Also: every label stays in the DOM with
 *  its text and `data-label-rank`, and `data-label-shown` is "true" or "false". */
export function r270Violations(ls: LabelInfo[], nb: Map<string, Set<string>>, o: R270): string[] {
  const out: string[] = [];
  if (!ls.length) return ['no [data-graph-label]'];
  for (const l of ls) {
    if (!l.text) out.push(`${l.k}: the label has no text (R270: every label stays in the DOM with its text)`);
    if (l.rank === null) out.push(`${l.k}: no data-label-rank`);
    if (l.shown !== 'true' && l.shown !== 'false') out.push(`${l.k}: data-label-shown is ${JSON.stringify(l.shown)}`);
  }
  const always = [o.centre, o.pointed].filter((x): x is string => !!x).map(nfc);
  const cand = candidatesOf(nb, { centre: o.centre, shown: [o.selected, o.pointed] });
  const on = ls.filter((l) => l.shown === 'true');
  const atRest = !o.selected && !o.pointed;
  // (i) at rest the shown set is exactly {centre} or ∅.
  if (atRest) {
    const want = o.centre ? [nfc(o.centre)] : [];
    const got = on.map((l) => l.k).sort();
    if (JSON.stringify(got) !== JSON.stringify(want)) out.push(`(i) at rest the shown labels are [${got.join(', ')}], not [${want.join(', ')}]`);
  }
  for (const a of always) if (!on.some((l) => l.k === a)) out.push(`${a}: an always-shown label is not shown`);
  // (ii) every shown label belongs to a candidate.
  for (const l of on) if (!cand.has(l.k)) out.push(`(ii) ${l.k} is shown but not a candidate`);
  // (iii) no two shown labels intersect, except two always-shown ones.
  for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
    if (always.includes(on[i].k) && always.includes(on[j].k)) continue;
    if (on[i].box && on[j].box && hit(on[i].box!, on[j].box!)) out.push(`(iii) shown labels overlap: ${on[i].k} / ${on[j].k}`);
  }
  for (const l of on) if (!l.box) out.push(`${l.k}: a shown label has no box`);
  // (iv) every hidden candidate's box intersects a shown label of a lower rank or an always-shown label.
  for (const h of ls.filter((l) => l.shown !== 'true' && cand.has(l.k))) {
    if (!h.box) { out.push(`(iv) ${h.k}: a hidden candidate has no box (laid out but not painted)`); continue; }
    if (!on.some((s) => s.box && hit(s.box, h.box!) && ((s.rank ?? 1e9) < (h.rank ?? -1) || always.includes(s.k)))) {
      out.push(`(iv) ${h.k} (rank ${h.rank}) is a hidden candidate without a shown overlapping label of a lower rank`);
    }
  }
  return out;
}

/** Reads the labels and the drawn edges of a canvas and returns R270's violations. */
export async function r270Check(page: Page, o: R270, at?: Scope): Promise<string[]> {
  const nb = await drawnNeighbours(page, at);
  return r270Violations(await graphLabels(page, at), nb, o);
}

/** Resolves after the next animation frame has been painted (R270 (v): "within one frame"). */
export async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r()))).catch(() => {});
}
