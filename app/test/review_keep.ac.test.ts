// Review from a Wall card, L1: the pure module of docs/contracts/v1-views.md part seven §66 (`app/ui/src/views/reviewKeep.ts`:
// `filtersOnReview(def)`, D-3482: any filter item whose key is `review`, at any depth, with any operator;
// `keepReviewed(prev, next, kept)`: a kept path missing from `next` comes back at its old lane and index).
// docs/acceptance/inbox.md FR-INB-02 AC-22 (the card stays in place after the write; the write's bytes are those of
// FR-INB-02 AC-1, already tested at L1, and are checked at L5 in app/webkit/inbox_wall_review.ac.test.ts), AC-24 (a query
// that doesn't filter on review keeps nothing). Fixture: tests/fixtures/vaults/inbox/ (Q1). Written from the ACs and the
// contract only (D-61). Modules load inside the tests; a thrown error is an assertion failure (TS-I1).
import { test } from 'vitest';
import assert from 'node:assert/strict';

type Mod = Record<string, any>;
const KEEP = '../ui/src/views/reviewKeep.ts';
async function keep(): Promise<{ filtersOnReview: (d: unknown) => boolean; keepReviewed: (p: unknown, n: unknown, k: Set<string>) => any }> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ KEEP)) as Mod; } catch { m = null; }
  assert.ok(m, 'ui/src/views/reviewKeep.ts loads (v1-views part seven §66)');
  for (const n of ['filtersOnReview', 'keepReviewed']) assert.equal(typeof m![n], 'function', `reviewKeep.ts exports ${n}`);
  return m as any;
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String(e)}`); }
}

const V = { mtimeNs: '1', size: 1, hash: 'h' };
const f = (key: string, op = 'is', value: unknown = 'unreviewed') => ({ kind: 'filter', key, op, value, src: null });
const def = (filters: unknown[]) => ({
  title: 'Ke kontrole', types: [], match: 'all', filters, sort: [{ by: 'title', order: 'asc' }], limit: 50, view: 'wall', groupBy: null, lanes: 'columns',
  laneOrder: null, columns: [], groupPeriod: false, doneLane: null,
});
const row = (path: string) => ({
  path, id: null, title: path.split('/').pop()!.replace(/\.md$/, ''), type: 'quick-note', created: null, modified: null, values: {}, links: [], task: null, version: V,
  excerpt: '', readOnly: false, tags: [], taskRow: null, card: null,
});
const lane = (id: string, rows: number[]) => ({ id, kind: 'none', value: null, label: id, color: null, target: null, excluded: false, dropTarget: false, cards: rows.map((r) => ({ row: r, raw: [] })), days: [], doneWithin: null });
const result = (paths: string[], lanes: [string, number[]][] | null) => ({
  form: 'reference', name: 'Ke kontrole', lookup: 'ok', line: null, version: V, def: def([f('review')]), state: 'ok', broken: [], targets: [], usesRelative: false,
  total: paths.length, rows: paths.map(row), indexReady: true,
  group: lanes ? { key: 'tags', kind: 'tags', multiple: true, name: 'Tags', lanes: lanes.map(([id, r]) => lane(id, r)), dateTime: false } : null, usage: null, taskDefs: null,
});
const Q1 = 'Quick Notes/Koupit mléko.md';
const Q2 = 'Quick Notes/Nápad na článek.md';
const Q6 = 'Quick Notes/Žluťoučký kůň.md';

test('fr_inb_02_ac22_wall_card_pill_is_a_button', async () => {
  const m = await keep();
  // Q1 marked reviewed: the next run (filter `review: unreviewed`) no longer has it; the view keeps it in place.
  const prev = result([Q6, Q1, Q2], null);
  const next = result([Q6, Q2], null);
  const kept = call('keepReviewed', () => m.keepReviewed(prev, next, new Set([Q1])));
  assert.deepEqual(kept.rows.map((r: any) => r.path), [Q6, Q1, Q2], 'Q1 comes back at its old index (D-3459)');
  // In a grouped Wall: back in its old lane, at its old index there.
  const gp = result([Q6, Q1, Q2], [['tag:nákup', [1]], ['none', [0, 2]]]);
  const gn = result([Q6, Q2], [['none', [0, 1]]]);
  const gk = call('keepReviewed (grouped)', () => m.keepReviewed(gp, gn, new Set([Q1])));
  const lanes = (gk.group?.lanes ?? []).map((l: any) => [l.id, l.cards.map((c: any) => gk.rows[c.row].path)]);
  assert.deepEqual(lanes, [['tag:nákup', [Q1]], ['none', [Q6, Q2]]], 'Q1 in its old lane `#nákup`, the lane order kept');
  // A kept path that is still in `next`, or a path that was never shown, changes nothing.
  assert.deepEqual(call('keepReviewed (nothing to keep)', () => m.keepReviewed(prev, prev, new Set([Q1]))).rows.map((r: any) => r.path), [Q6, Q1, Q2], 'nothing added twice');
  assert.deepEqual(call('keepReviewed (unknown)', () => m.keepReviewed(prev, next, new Set(['Pages/Jiná.md']))).rows.map((r: any) => r.path), [Q6, Q2], 'an unknown path is not invented');
});

test('fr_inb_02_ac24_pill_without_a_review_filter', async () => {
  const m = await keep();
  assert.equal(call('filtersOnReview', () => m.filtersOnReview(def([]))), false, 'no filters: not filtering on review');
  assert.equal(call('filtersOnReview', () => m.filtersOnReview(def([f('tags', 'is', 'nákup')]))), false, 'another key');
  assert.equal(call('filtersOnReview', () => m.filtersOnReview(def([f('review')]))), true, 'a top-level `review: unreviewed`');
  assert.equal(call('filtersOnReview', () => m.filtersOnReview(def([f('review', 'is not', 'reviewed')]))), true, 'any operator (D-3482): `review is not reviewed`');
  const nested = { kind: 'group', match: 'any', filters: [f('tags', 'is', 'x'), { kind: 'group', match: 'all', filters: [f('review', 'is any of', ['unreviewed'])], src: null }], src: null };
  assert.equal(call('filtersOnReview', () => m.filtersOnReview(def([nested]))), true, 'inside a group, at any depth (D-3482)');
});
