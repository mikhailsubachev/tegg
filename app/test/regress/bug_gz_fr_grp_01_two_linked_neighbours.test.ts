// Owner, 2026-12-27: "Note1 -> Book; Note2 -> Book, Note1 -> Note2: when I display graph from Note1 I do not see links between
// Note2 and Book" (FR-GRP-01 AC-6, D-974; D-3600; v1-graph §21.4.2). The two notes of a ring of two were opposite each other, so
// the link between them ran along their links to the centre and behind its mark.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { buildModel } from '../../ui/src/graph/graphModel';
import { layoutWithInfo, type LayoutOpts, type Point } from '../../ui/src/graph/layout';
import { panelFit } from '../../ui/src/graph/panelModel';
import { footprint, labelRect, markRect, type Rect } from '../../ui/src/graph/room';
import type { GraphResultDto } from '../../ui/src/graph/types';
import { CANVAS } from '../graph-clusters-data';

type Canvas = 'full' | 'panel';
const NOTE1 = 'Pages/Note1.md', NOTE2 = 'Pages/Note2.md', BOOK = 'Books/Book.md', FAR = 'Pages/Far.md';
const OPTS: Record<Canvas, LayoutOpts> = { full: {}, panel: { distance: 72, charge: -150, scale: 'panel' } };
const SIZES: [Canvas, { width: number; height: number }][] = [['full', CANVAS.full], ['panel', CANVAS.panel], ['panel', { width: 260, height: 640 }]];

/** Note1 in the middle, linked to Note2 and Book; `linked`: Note2 links to Book; `far`: a note further out, linked to Book. */
function model(canvas: Canvas, { linked = true, far = false, titles = ['Note1', 'Note2', 'Book'] } = {}) {
  const keys = [NOTE1, NOTE2, BOOK, ...(far ? [FAR] : [])];
  const edges = [[NOTE1, NOTE2], [NOTE1, BOOK], ...(linked ? [[NOTE2, BOOK]] : []), ...(far ? [[BOOK, FAR]] : [])];
  const nodes = keys.map((key, i) => ({ id: { path: key }, objectId: null, path: key, title: titles[i] ?? 'Far', typeKey: 'page', depth: [0, 1, 1, 2][i], degree: edges.filter((e) => e.includes(key)).length, tagKey: null, color: null }));
  const r = { nodes, edges: edges.map(([a, b]) => ({ a: { path: a }, b: { path: b }, style: 'link', ways: [] })), total: keys.length, unfiltered: keys.length, hidden: 0, truncated: false, typeCounts: [] };
  return buildModel(r as unknown as GraphResultDto, { sizeByLinks: true, scale: canvas });
}
const hits = (a: Point, b: Point, r: Rect) => Array.from({ length: 401 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / 400, y: a.y + ((b.y - a.y) * i) / 400 })).some((p) => p.x > r.l && p.x < r.r && p.y > r.t && p.y < r.b);
/** The link Note2 – Book is a line of its own: clear of the centre's mark, and no name lies under another mark. */
function seen(m: ReturnType<typeof model>, p: Map<string, Point>, canvas: Canvas, what: string) {
  const box = m.nodes.map((n) => ({ key: n.key, mark: markRect(p.get(n.key)!, footprint(n, canvas)), name: labelRect(p.get(n.key)!, footprint(n, canvas)) }));
  assert.ok(!hits(p.get(NOTE2)!, p.get(BOOK)!, box.find((b) => b.key === NOTE1)!.mark), `${what}: the link doesn't run behind the centre`);
  const covered = box.flatMap((a) => box.filter((b) => b !== a && a.name.l < b.mark.r && b.mark.l < a.name.r && a.name.t < b.mark.b && b.mark.t < a.name.b).map((b) => `${a.key} under ${b.key}`));
  assert.deepEqual(covered, [], `${what}: every name is clear of the other marks`);
}

test('bug_gz_fr_grp_01_the_link_between_two_neighbours_is_seen', () => {
  for (const [canvas, size] of SIZES) for (const far of [false, true]) for (const titles of [undefined, ['Plán čtvrtletí a rozpočet', 'Zápis z dlouhé porady', 'Kniha o plánování']]) {
    const m = model(canvas, { far, titles });
    seen(m, layoutWithInfo(m, size, undefined, OPTS[canvas]).positions, canvas, `${canvas} ${size.width}${far ? ', a note further out' : ''}${titles ? ', long names' : ''}`);
  }
});

test('bug_gz_fr_grp_01_the_link_is_seen_when_it_is_added_while_the_graph_is_open', () => {
  for (const [canvas, size] of SIZES) {
    const before = layoutWithInfo(model(canvas, { linked: false }), size, undefined, OPTS[canvas]).positions, m = model(canvas);
    const now = layoutWithInfo(m, size, before, { ...OPTS[canvas], sameDrawing: true });
    seen(m, now.positions, canvas, `${canvas} ${size.width}`);
    // and from then on a live update keeps every place (D-2992)
    const again = layoutWithInfo(m, size, now.positions, { ...OPTS[canvas], sameDrawing: true });
    assert.deepEqual(again.positions, now.positions);
    for (const k of ['rx', 'ry'] as const) assert.ok(Math.abs(again.info.ring![k] - now.info.ring![k]) < 0.5, `${canvas}: the same ring is reported`);
  }
});

test('bug_gz_fr_grp_01_two_neighbours_without_a_link_stay_opposite', () => {
  for (const [canvas, size] of SIZES) {
    const p = layoutWithInfo(model(canvas, { linked: false }), size, undefined, OPTS[canvas]).positions, [c, a, b] = [NOTE1, NOTE2, BOOK].map((k) => p.get(k)!);
    assert.ok(Math.abs(a.x + b.x - 2 * c.x) < 0.01 && Math.abs(a.y + b.y - 2 * c.y) < 0.01, canvas);
  }
});

// Names as wide as a real font makes them (here through emoji, two code units each) leave less room beside the centre than the
// second note's name wants: the name gives way (labelShift), not the link.
test('bug_gz_fr_grp_01_ac6_the_link_is_seen_beside_very_wide_names', () => {
  for (const width of [212, 260, 288, 300, 360]) for (const wide of [2, 4, 8, 22]) {
    const title = '📚'.repeat(wide) + 'x'.repeat(22 - wide), m = model('panel', { titles: ['Note1', title, title] });
    const p = layoutWithInfo(m, { width, height: 640 }, undefined, OPTS.panel).positions;
    const c = markRect(p.get(NOTE1)!, footprint(m.nodes.find((n) => n.key === NOTE1)!, 'panel'));
    assert.ok(!hits(p.get(NOTE2)!, p.get(BOOK)!, { l: c.l - 1, t: c.t - 1, r: c.r + 1, b: c.b + 1 }), `${width} px, ${wide} wide letters: the link passes beside the centre's mark`);
  }
});

test('bug_gz_fr_grp_01_ac6_long_names_do_not_shrink_the_first_view', () => {
  for (const width of [260, 288, 300, 360]) for (let n = 1; n <= 22; n++) {
    const m = model('panel', { titles: ['Note1', 'x'.repeat(n), 'x'.repeat(n)] }), size = { width, height: 640 };
    const p = layoutWithInfo(m, size, undefined, OPTS.panel).positions;
    assert.equal(panelFit(p, new Map(m.nodes.map((x) => [x.key, footprint(x, 'panel')])), size), 1, `${width} px, names of ${n} letters: at 100 %`);
  }
});
