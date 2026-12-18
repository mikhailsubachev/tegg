// Slice GS, L1 / L2: dots take room for their mark only (docs/acceptance/graph-spread.md R276, FR-GRP-01 AC-90 (1)…(4))
// and a shown name stays inside the canvas (FR-GRP-05 AC-21 (1)); docs/contracts/v1-graph.md §26.1, §26.3. The real
// d3-force (`graph/layout.ts` `layoutWithInfo`) on the reference walk of the fake core (app/ui/test/fake-graph.ts) over
// the graph fixture with the hub and Třicítka (graph.md part five "Fixtures"); `graph/room.ts` (`footprint`, `markRect`,
// `labelRect`, unchanged) for the boxes; `graph/labels.ts` `labelShift` for the edge rule. Written from the ACs and the
// contract only (D-61). Modules load inside the tests and a missing export or a thrown error is an assertion failure
// (TS-I1).
//
// Canvases (AC-90 (1)): the full view 900 × 640 (margin 24, cap 150), the panel 212 × 600, 260 × 600 and 452 × 600 (the
// panel's forces, margin 12, cap 60; the panel's Too many (total > 60) isn't drawn there), the phone 360 × 800 and
// 412 × 915 (the full view's options, margin 24, cap 60, D-2947). Labels use the module's fallback measure (no DOM).
//
// AC-90 (3)'s "width the same graph has when every footprint carries its label" is the union width of the layout before
// GS, recorded once from commit 8b9dc375 (the rule before GS) with this file's measure and floored to 0.1 px (`BEFORE`).
//
// Seeds (TS-L2): a fixed seed plus one random seed per run (`QA_SEED` when set, else the clock), printed as `seed = N`;
// `QA_PROPERTY_SCALE` ≥ 100 runs 1,000 cases per property.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import type { GraphEdgeDto, GraphNodeDto, GraphRequestDto, GraphResultDto } from '../ui/src/graph/types';
import { BIN, PLAN, graphFiles } from './graph-data';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
type R = { l: number; t: number; r: number; b: number };
type Size = { width: number; height: number };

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
function holds(seed: number, run: () => void) {
  try { run(); } catch (e) { assert.fail(`seed = ${seed}: ${(e as Error).message}`); }
}
const room = async (n: string[] = []) => has(await load('../ui/src/graph/room.ts', 'ui/src/graph/room.ts'), n, 'graph/room.ts');
const glayout = async (n: string[] = []) => has(await load('../ui/src/graph/layout.ts', 'ui/src/graph/layout.ts'), n, 'graph/layout.ts');
const gmodel = async () => load('../ui/src/graph/graphModel.ts', 'ui/src/graph/graphModel.ts');
const glabels = async (n: string[] = []) => has(await load('../ui/src/graph/labels.ts', 'ui/src/graph/labels.ts'), n, 'graph/labels.ts');
const fakeGraph = async () => load('../ui/test/fake-graph.ts', 'ui/test/fake-graph.ts');

const FIXED_SEED = 20261218;
const scale = Number(process.env.QA_PROPERTY_SCALE ?? '1') || 1;
const random = Number(process.env.QA_SEED ?? '') || Date.now() % 2 ** 31;
const SEEDS = [FIXED_SEED, random];
const RUNS = scale >= 100 ? 1000 : 30;
console.log(`graph GS property: ${SEEDS.map((s) => `seed = ${s}`).join(', ')}`);

// ------------------------------------------------------------------------------------------------ views and graphs

type View = { name: string; scale: 'full' | 'panel'; size: Size; opts: Record<string, unknown>; margin: number; cap: number };
const PANEL_OPTS = { distance: 72, charge: -150, scale: 'panel' as const };
const V: Record<string, View> = {
  full: { name: 'full', scale: 'full', size: { width: 900, height: 640 }, opts: {}, margin: 24, cap: 150 },
  p212: { name: 'p212', scale: 'panel', size: { width: 212, height: 600 }, opts: PANEL_OPTS, margin: 12, cap: 60 },
  p260: { name: 'p260', scale: 'panel', size: { width: 260, height: 600 }, opts: PANEL_OPTS, margin: 12, cap: 60 },
  p452: { name: 'p452', scale: 'panel', size: { width: 452, height: 600 }, opts: PANEL_OPTS, margin: 12, cap: 60 },
  ph360: { name: 'ph360', scale: 'full', size: { width: 360, height: 800 }, opts: {}, margin: 24, cap: 60 },
  ph412: { name: 'ph412', scale: 'full', size: { width: 412, height: 915 }, opts: {}, margin: 24, cap: 60 },
};
const P = { plan: PLAN, uzel01a: 'Pages/Hub/Uzel 01-a.md', tricitka: 'Pages/Třicítka/Třicítka.md', rozcestnik: 'Pages/Hub/Rozcestník.md' };
const GRAPHS: [string, string, 1 | 2 | 3][] = [
  ['plan2', P.plan, 2], ['plan3', P.plan, 3], ['uzel1', P.uzel01a, 1], ['uzel2', P.uzel01a, 2], ['tricitka1', P.tricitka, 1], ['roz1', P.rozcestnik, 1], ['roz2', P.rozcestnik, 2],
];
/** AC-90 (3): the union width (marks and the centre's label box, layout units) before GS, recorded at 8b9dc375. */
const BEFORE: Record<string, number> = {
  'plan2 full': 765.3, 'plan3 full': 771.7, 'uzel1 full': 755.9, 'uzel2 full': 755.9, 'tricitka1 full': 712.5, 'roz1 full': 768.5, 'roz2 full': 802,
  'plan2 p212': 345.6, 'plan3 p212': 350, 'uzel1 p212': 338.5, 'uzel2 p212': 326.7, 'tricitka1 p212': 273.6, 'roz1 p212': 351.1,
  'plan2 p260': 197.7, 'plan3 p260': 191.6, 'uzel1 p260': 163.1, 'uzel2 p260': 172.5, 'tricitka1 p260': 99.8, 'roz1 p260': 175.7,
  'plan2 p452': 370.9, 'plan3 p452': 362.7, 'uzel1 p452': 355.1, 'uzel2 p452': 343.2, 'tricitka1 p452': 290, 'roz1 p452': 367.7,
  'plan2 ph360': 280.2, 'plan3 ph360': 280.2, 'uzel1 ph360': 239.1, 'uzel2 ph360': 248.5, 'tricitka1 ph360': 175.8, 'roz1 ph360': 251.7, 'roz2 ph360': 262,
  'plan2 ph412': 332.2, 'plan3 ph412': 332.2, 'uzel1 ph412': 291.1, 'uzel2 ph412': 300.5, 'tricitka1 ph412': 227.8, 'roz1 ph412': 303.7, 'roz2 ph412': 314,
};

/** Třicítka (graph.md part five "Fixtures"), as part five's L1 tests write it. */
function tricitka(files: Record<string, string>) {
  const title = (n: number) => `Body porady o plánu ${String(n).padStart(2, '0')}`;
  files['Pages/Třicítka/Třicítka.md'.normalize('NFC')] = `---\ntype: page\ntitle: Třicítka\n---\nBody porady: ${Array.from({ length: 29 }, (_, i) => `[[${title(i + 1)}]]`).join(' ')}\n`;
  for (let n = 1; n <= 29; n++) files[`Pages/Třicítka/${title(n)}.md`.normalize('NFC')] = `---\ntype: page\ntitle: ${title(n)}\n---\nBod ${n}.\n`;
}
let VAULT: Record<string, string> | null = null;
function vault(): Record<string, string> {
  if (!VAULT) { VAULT = { ...graphFiles(), ...hubFiles() }; tricitka(VAULT); }
  return VAULT;
}
async function walk(centre: string, depth: 1 | 2 | 3, cap: number): Promise<GraphResultDto> {
  const fg = await fakeGraph();
  const req: GraphRequestDto = { centre: centre.normalize('NFC'), depth, hiddenTypes: [], cap, showAll: false } as GraphRequestDto;
  return call(`graphNeighbourhood(${centre}, ${depth})`, () => fg.graphNeighbourhood(vault(), req, BIN) as GraphResultDto);
}

// ------------------------------------------------------------------------------------------------ oracles (R257, R276)

const roomR = (v: { size: Size; margin: number }): R => ({ l: v.margin, t: v.margin, r: v.size.width - v.margin, b: v.size.height - v.margin });
/** R257's capped room (canvas coordinates); below a 260 px canvas the room's height tall and that ÷ 1.4 wide (AP-2331). */
function cappedR(v: { size: Size; margin: number }): R {
  const rr = roomR(v);
  const W = rr.r - rr.l, H = rr.b - rr.t, cx = (rr.l + rr.r) / 2, cy = (rr.t + rr.b) / 2;
  let w = W, h = H;
  if (v.size.width < 260) { h = H; w = H / 1.4; } else if (W > 1.4 * H) w = 1.4 * H; else if (H > 1.4 * W) h = 1.4 * W;
  return { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
}
const union = (bs: R[]): R => ({ l: Math.min(...bs.map((b) => b.l)), t: Math.min(...bs.map((b) => b.t)), r: Math.max(...bs.map((b) => b.r)), b: Math.max(...bs.map((b) => b.b)) });
const fmt = (x: R) => `{l ${x.l.toFixed(1)}, t ${x.t.toFixed(1)}, r ${x.r.toFixed(1)}, b ${x.b.toFixed(1)}}`;

type Placed = { vm: any; pos: Map<string, Pt>; info: any; marks: Map<string, R>; centreLabel: R | null; centre: string };
async function place(r: GraphResultDto, v: View): Promise<Placed> {
  const gm = await gmodel();
  const vm = call('buildModel', () => gm.buildModel(r, { sizeByLinks: true, scale: v.scale }));
  const lay = await glayout(['layoutWithInfo']);
  const rm = await room(['footprint', 'markRect', 'labelRect']);
  const out = call(`layoutWithInfo (${v.name})`, () => lay.layoutWithInfo(vm, v.size, undefined, v.opts));
  assert.ok(out && out.positions instanceof Map && out.info, `${v.name}: layoutWithInfo returns { positions, info } (§21.4.1)`);
  const marks = new Map<string, R>();
  let centreLabel: R | null = null;
  for (const n of vm.nodes) {
    const at = out.positions.get(n.key);
    assert.ok(at, `${v.name}: ${n.key} has a position`);
    const f = call(`footprint(${n.key})`, () => rm.footprint(n, v.scale));
    marks.set(n.key, call('markRect', () => rm.markRect(at, f) as R));
    if (n.key === vm.centre) centreLabel = call('labelRect', () => rm.labelRect(at, f) as R);
  }
  return { vm, pos: out.positions, info: out.info, marks, centreLabel, centre: vm.centre };
}
/** AC-90 (1): every node other than the centre with its mark box inside the room (below 260 px top and bottom only), and
 *  the centre's mark and label box inside the room (± 0.5). */
function roomProblems(what: string, p: Placed, v: { size: Size; margin: number }): string[] {
  const rr = roomR(v);
  const bad: string[] = [];
  const narrow = v.size.width < 260;
  const inV = (x: R) => x.t >= rr.t - 0.5 && x.b <= rr.b + 0.5;
  const inH = (x: R) => x.l >= rr.l - 0.5 && x.r <= rr.r + 0.5;
  for (const [k, m] of p.marks) {
    if (k === p.centre) continue;
    if (!inV(m) || (!narrow && !inH(m))) bad.push(`${what}: ${k}'s mark box ${fmt(m)} inside the room ${fmt(rr)}${narrow ? ' (top and bottom)' : ''}`);
  }
  const cm = p.marks.get(p.centre), cl = p.centreLabel;
  if (!cm || !inV(cm) || !inH(cm)) bad.push(`${what}: the centre's mark inside the room`);
  if (!cl || !inV(cl) || !inH(cl)) bad.push(`${what}: the centre's label box ${cl ? fmt(cl) : 'null'} inside the room ${fmt(rr)}`);
  return bad;
}
/** The union of every mark box and the centre's label box. */
const unionOf = (p: Placed): R => union([...p.marks.values(), ...(p.centreLabel ? [p.centreLabel] : [])]);
/** AC-90 (2), R257's Fill row: without the fallback (`info.fill` 'capped') the union covers ≥ 80 % of the capped room's
 *  width and height and lies inside it (± 0.5); with it ('room', when the capped room can't take every mark) part five's
 *  measure: ≥ 80 % of the canvas's width and height, inside the room (± 0.5). Below 260 px the height only. */
function fillProblems(what: string, p: Placed, v: { size: Size; margin: number }): string[] {
  const back = p.info.fill === 'room';
  const m = v.margin, room: R = { l: m, t: m, r: v.size.width - m, b: v.size.height - m };
  const cap = back ? room : cappedR(v);
  const u = unionOf(p);
  const w = (u.r - u.l) / (back ? v.size.width : cap.r - cap.l), h = (u.b - u.t) / (back ? v.size.height : cap.b - cap.t);
  const bad: string[] = [];
  if (p.info.fill !== 'capped' && !back) bad.push(`${what}: the fill step ran, info.fill 'capped' or 'room' (got ${JSON.stringify(p.info.fill)})`);
  if (v.size.width < 260) {
    if (!(h >= 0.8 && u.t >= cap.t - 0.5 && u.b <= cap.b + 0.5)) bad.push(`${what}: ≥ 80 % of the ${back ? 'canvas' : 'capped room'}'s height and inside ${back ? 'the room' : 'it'} vertically (${h.toFixed(3)}, union ${fmt(u)}, capped ${fmt(cap)})`);
  } else if (!(w >= 0.8 && h >= 0.8 && u.l >= cap.l - 0.5 && u.t >= cap.t - 0.5 && u.r <= cap.r + 0.5 && u.b <= cap.b + 0.5)) {
    bad.push(`${what}: ≥ 80 % of the ${back ? 'canvas' : 'capped room'} both ways and inside ${back ? 'the room' : 'it'} (${w.toFixed(3)} × ${h.toFixed(3)}, union ${fmt(u)}, capped ${fmt(cap)})`);
  }
  return bad;
}

// ================================================================================================ FR-GRP-01 AC-90

test('fr_grp_01_ac90_dots_take_room_for_their_mark_only', async () => {
  const bad: string[] = [];
  let cases = 0;
  // (1), (2), (3) on the fixture's graphs in every view.
  for (const v of Object.values(V)) for (const [g, centre, depth] of GRAPHS) {
    const r = await walk(centre, depth, v.cap);
    if (v.scale === 'panel' && r.total > 60) continue; // the panel's Too many: nothing is drawn
    const what = `${g} ${v.name} ${v.size.width}×${v.size.height}`;
    const p = await place(r, v);
    if (p.vm.nodes.length <= 14 || !p.vm.nodes.every((n: any) => n.mode === 'dot')) { bad.push(`${what}: setup, more than 14 drawn nodes, all dots (${p.vm.nodes.length})`); continue; }
    cases++;
    bad.push(...roomProblems(`(1) ${what}`, p, v));
    bad.push(...fillProblems(`(2) ${what}`, p, v));
    const want = BEFORE[`${g} ${v.name}`];
    const u = unionOf(p);
    if (want === undefined) bad.push(`(3) ${what}: setup, a recorded width before GS`);
    else if (u.r - u.l < want - 0.5) bad.push(`(3) ${what}: the union is at least as wide as before GS (${(u.r - u.l).toFixed(1)} < ${want})`);
  }
  assert.equal(cases, Object.keys(BEFORE).length, `setup: ${Object.keys(BEFORE).length} cases (the panel's Too many left out)`);
  assert.deepEqual(bad, [], 'R276: dots other than the centre take room for their mark only; the drawing fills the capped room without the fallback and never narrows');

  // (4) L2: random results of 15…60 nodes, titles of 1…40 characters, canvases 260…900 × 600…915, the full view's or the
  // panel's options.
  const gm = await gmodel();
  const lay = await glayout(['layoutWithInfo']);
  const rm = await room(['footprint', 'markRect', 'labelRect']);
  const TITLE_CHARS = 'aábcčdďeéěfghiíjklmnňoópqrřsštťuúůvwxyýzžAÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ ';
  const titleArb = fc.array(fc.constantFrom(...TITLE_CHARS), { minLength: 1, maxLength: 40 }).map((a) => a.join('').trim() || 'ž');
  const caseArb = fc.record({
    n: fc.integer({ min: 15, max: 60 }), titles: fc.array(titleArb, { minLength: 60, maxLength: 60 }), deep: fc.array(fc.nat(), { minLength: 60, maxLength: 60 }),
    w: fc.integer({ min: 260, max: 900 }), h: fc.integer({ min: 600, max: 915 }), panel: fc.boolean(),
  });
  for (const seed of SEEDS) {
    holds(seed, () => fc.assert(fc.property(caseArb, (c) => {
      const mk = (i: number, depth: number): GraphNodeDto => ({
        id: { path: `Pages/Uzel ${i}.md` }, objectId: `01JBGS0000000000000000${String(i).padStart(4, '0')}`, path: `Pages/Uzel ${i}.md`, title: c.titles[i] ?? `Uzel ${i}`,
        typeKey: 'page', depth, degree: 1 + (c.deep[i] % 7), tagKey: null, color: null,
      } as GraphNodeDto);
      const nodes: GraphNodeDto[] = [mk(0, 0)];
      const edges: GraphEdgeDto[] = [];
      for (let i = 1; i < c.n; i++) {
        const parent = i <= 4 || c.deep[i] % 3 === 0 ? 0 : 1 + (c.deep[i] % Math.max(1, Math.min(i - 1, 6)));
        const node = mk(i, parent === 0 ? 1 : 2);
        nodes.push(node);
        edges.push({ a: nodes[parent].id, b: node.id, style: 'link', ways: [{ kind: 'link', from: nodes[parent].id, key: null }] } as GraphEdgeDto);
      }
      // R121's order: the centre, then depth, then degree descending.
      const ordered = [nodes[0], ...nodes.slice(1).sort((a, b) => a.depth - b.depth || b.degree - a.degree || (a.path! < b.path! ? -1 : 1))];
      const r: GraphResultDto = { nodes: ordered, edges, total: c.n, unfiltered: c.n, hidden: 0, truncated: false, typeCounts: [['page', c.n]] } as GraphResultDto;
      const v: View = c.panel
        ? { name: `panel ${c.w}×${c.h}`, scale: 'panel', size: { width: c.w, height: c.h }, opts: PANEL_OPTS, margin: 12, cap: 60 }
        : { name: `full ${c.w}×${c.h}`, scale: 'full', size: { width: c.w, height: c.h }, opts: {}, margin: 24, cap: 150 };
      const vm = gm.buildModel(r, { sizeByLinks: true, scale: v.scale });
      if (!vm.nodes.every((n: any) => n.mode === 'dot')) throw new Error(`n = ${c.n}: setup, every node a dot`);
      const out = lay.layoutWithInfo(vm, v.size, undefined, v.opts);
      const marks = new Map<string, R>();
      let centreLabel: R | null = null;
      for (const n of vm.nodes) {
        const f = rm.footprint(n, v.scale);
        const at = out.positions.get(n.key);
        if (!at) throw new Error(`n = ${c.n}: ${n.key} has a position`);
        marks.set(n.key, rm.markRect(at, f));
        if (n.key === vm.centre) centreLabel = rm.labelRect(at, f);
      }
      const p: Placed = { vm, pos: out.positions, info: out.info, marks, centreLabel, centre: vm.centre };
      const problems = [...roomProblems(`(4) n = ${c.n} ${v.name}`, p, v), ...fillProblems(`(4) n = ${c.n} ${v.name}`, p, v)];
      if (problems.length) throw new Error(problems.slice(0, 3).join('; '));
      return true;
    }), { seed, numRuns: RUNS, endOnFailure: true }));
  }
}, 600_000);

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
