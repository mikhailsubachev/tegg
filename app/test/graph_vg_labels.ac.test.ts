// Slice VG, L1 / L2: no titles at rest on dots (docs/acceptance/graph-vault.md R270, FR-GRP-05 AC-18;
// docs/contracts/v1-graph.md §25; D-3354…D-3357). `graph/labels.ts`'s new `labelCandidates(model, { centre, selected,
// pointed })`: `null` in tile mode (≤ 14 drawn nodes), in dot mode the centre, the selected node and its neighbours, the
// pointed (hovered or keyboard-focused) node and its neighbours. Composed as §25.2 says (`labelPlan` over the candidates'
// items only, `always` the centre and the pointed node, ranks from `labelRanks` unchanged), R270's invariants (i)…(iv)
// hold for random dot-mode models, positions, titles, selections and hovers. Inputs: the golden results of
// tests/fixtures/vaults/graph-golden/expected.json and the hub-shaped synthetic result of graph-data.ts. Written from the
// criteria and the contract only (D-61); modules load inside the tests and a thrown error is an assertion failure (TS-I1).
//
// Seeds (TS-L2): a fixed seed plus one random seed per run (`QA_SEED` when set, else the clock), printed as `seed = N`;
// `QA_PROPERTY_SCALE` ≥ 100 runs 1,000 cases per property.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import type { GraphEdgeDto, GraphNodeDto, GraphResultDto, NodeIdDto } from '../ui/src/graph/types';
import { PLAN, hubLike, scenario } from './graph-data';

type Mod = Record<string, any>;
async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads (v1-graph §25)`);
  return m!;
}
function call<T>(what: string, f: () => T): T {
  try { return f(); } catch (e) { assert.fail(`${what} threw ${String((e as Error)?.message ?? e)}`); }
}
function holds(seed: number, run: () => void) {
  try { run(); } catch (e) { assert.fail(`seed = ${seed}: ${(e as Error).message}`); }
}
async function labels(): Promise<Mod> {
  const m = await load('../ui/src/graph/labels.ts', 'ui/src/graph/labels.ts');
  for (const n of ['labelCandidates', 'labelRanks', 'labelPlan', 'tieOrder']) assert.equal(typeof m[n], 'function', `graph/labels.ts exports ${n} (v1-graph §25.1, §19.4)`);
  return m;
}
const gmodel = async () => load('../ui/src/graph/graphModel.ts', 'ui/src/graph/graphModel.ts');

const FIXED_SEED = 20261218;
const scale = Number(process.env.QA_PROPERTY_SCALE ?? '1') || 1;
const random = Number(process.env.QA_SEED ?? '') || Date.now() % 2 ** 31;
const SEEDS = [FIXED_SEED, random];
const RUNS = scale >= 100 ? 1000 : 60;
console.log(`graph VG labels property: ${SEEDS.map((s) => `seed = ${s}`).join(', ')}`);

const P = {
  plan: PLAN, rozpocet: 'Projekty/Rozpočet 2027.md', zapis: 'Schůzky/Zápis z porady.md', jana: 'Osoby/Jana Nováková.md',
  vydaje: 'Pages/Výdaje 2026.md', petr: 'Osoby/Petr Dvořák.md',
};
const idKey = (id: NodeIdDto) => ('path' in id ? id.path.normalize('NFC') : `tag:${id.tag.normalize('NFC')}`);
type VM = { centre: string | null; nodes: { key: string; node: GraphNodeDto; centre: boolean }[]; edges: GraphEdgeDto[] };
async function modelOf(r: GraphResultDto): Promise<VM> {
  const m = await gmodel();
  return call('buildModel', () => m.buildModel(r, { sizeByLinks: true, scale: 'full' })) as VM;
}
/** The model key of a README key (a path, or `tag:<key>`). */
function keyOf(vm: VM, k: string): string {
  const n = vm.nodes.find((x) => idKey(x.node.id) === k.normalize('NFC'));
  assert.ok(n, `setup: ${k} in the model`);
  return n!.key;
}
/** The drawn neighbours of a node, from the model's edges (the test's oracle). */
function neighbours(vm: VM, k: string): Set<string> {
  const byId = new Map(vm.nodes.map((n) => [idKey(n.node.id), n.key]));
  const out = new Set<string>();
  for (const e of vm.edges) {
    const a = byId.get(idKey(e.a)), b = byId.get(idKey(e.b));
    if (!a || !b || a === b) continue;
    if (a === k) out.add(b);
    if (b === k) out.add(a);
  }
  return out;
}
/** R270's candidates (the oracle): the centre, and each of selected and pointed with its neighbours. */
function oracle(vm: VM, at: { centre: string | null; selected: string | null; pointed: string | null }): string[] {
  const out = new Set<string>();
  if (at.centre) out.add(at.centre);
  for (const s of [at.selected, at.pointed]) if (s) { out.add(s); for (const n of neighbours(vm, s)) out.add(n); }
  return [...out].sort();
}
const sorted = (s: unknown) => (s instanceof Set ? [...s].map(String).sort() : s);
/** The same model without a centre: the vault graph and a view's Graph display (R270 "no centre"). */
const centreless = (vm: VM): VM => ({ ...vm, centre: null, nodes: vm.nodes.map((n) => ({ ...n, centre: false })) });

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-18 (L1)

test('fr_grp_05_ac18_no_titles_on_dots_full_view_candidates', async () => {
  const lb = await labels();
  const cands = (vm: VM, at: { centre: string | null; selected: string | null; pointed: string | null }) =>
    call(`labelCandidates(${JSON.stringify(at)})`, () => lb.labelCandidates(vm, at));

  // Plán at depth 2 (21 drawn: dot mode).
  const d2 = await modelOf(scenario('plan-d2'));
  assert.equal(d2.nodes.length, 21, 'setup: Plán d2 draws 21 nodes');
  const k = (p: string) => keyOf(d2, p);
  const plan = k(P.plan), roz = k(P.rozpocet), petr = k(P.petr);
  assert.deepEqual(sorted(cands(d2, { centre: plan, selected: null, pointed: null })), [plan], '(1) at rest: only the centre (D-3355)');
  const rozSet = [P.plan, P.rozpocet, P.jana, P.vydaje, 'tag:účty', 'tag:finance', P.zapis].map(k).sort();
  assert.deepEqual(oracle(d2, { centre: plan, selected: null, pointed: roz }), rozSet, 'setup: Rozpočet\'s neighbours at depth 2 are Plán, Jana, Výdaje, #účty, #finance, Zápis');
  assert.deepEqual(sorted(cands(d2, { centre: plan, selected: null, pointed: roz })), rozSet,
    '(2) hovering Rozpočet: Plán, Rozpočet, Jana, Výdaje, #účty, #finance, Zápis');
  assert.deepEqual(sorted(cands(d2, { centre: plan, selected: roz, pointed: null })), rozSet, '(3) Rozpočet selected: the same set');
  assert.deepEqual(sorted(cands(d2, { centre: plan, selected: roz, pointed: petr })), oracle(d2, { centre: plan, selected: roz, pointed: petr }),
    'a selection and a hover on another node: both sets are candidates');
  assert.deepEqual(sorted(cands(d2, { centre: plan, selected: roz, pointed: roz })), rozSet, 'the selected node hovered: its set once');

  // Plán at depth 3 (23 drawn).
  const d3 = await modelOf(scenario('plan-d3'));
  assert.equal(d3.nodes.length, 23, 'setup: Plán d3 draws 23 nodes');
  assert.deepEqual(sorted(cands(d3, { centre: keyOf(d3, P.plan), selected: null, pointed: null })), [keyOf(d3, P.plan)], '(1) Plán d3 at rest: only the centre');

  // (4) Rozcestník at depth 2 (hub-shaped, 161): only Rozcestník; hovering Paprsek 01: Rozcestník, Paprsek 01, Uzel 01-a…c.
  const hub = await modelOf(hubLike());
  const hk = (t: string) => keyOf(hub, `Pages/Hub/${t}.md`);
  assert.deepEqual(sorted(cands(hub, { centre: hk('Rozcestník'), selected: null, pointed: null })), [hk('Rozcestník')], '(4) Rozcestník d2 at rest: only the centre');
  assert.deepEqual(sorted(cands(hub, { centre: hk('Rozcestník'), selected: null, pointed: hk('Paprsek 01') })),
    ['Rozcestník', 'Paprsek 01', 'Uzel 01-a', 'Uzel 01-b', 'Uzel 01-c'].map(hk).sort(), '(4) hovering Paprsek 01: Rozcestník, Paprsek 01, Uzel 01-a, 01-b, 01-c');

  // (5) Tile mode (≤ 14 drawn): null, every label a candidate (R243 unchanged).
  for (const name of ['plan-d1', 'rozpocet-d1', 'ucty-d2']) {
    const vm = await modelOf(scenario(name));
    assert.ok(vm.nodes.length <= 14, `setup: ${name} draws ≤ 14 nodes (${vm.nodes.length})`);
    const c = vm.centre;
    assert.equal(cands(vm, { centre: c, selected: null, pointed: null }), null, `(5) ${name} (tiles): null at rest`);
    assert.equal(cands(vm, { centre: c, selected: vm.nodes[1].key, pointed: vm.nodes[2].key }), null, `(5) ${name} (tiles): null with a selection and a hover`);
  }

  // No centre (the vault graph, a view's Graph display): at rest no candidate; a hover gives the node and its neighbours.
  const free = centreless(d2);
  assert.deepEqual(sorted(cands(free, { centre: null, selected: null, pointed: null })), [], 'no centre, at rest: no candidate (R270)');
  assert.deepEqual(sorted(cands(free, { centre: null, selected: null, pointed: roz })), oracle(free, { centre: null, selected: null, pointed: roz }), 'no centre, hovering Rozpočet: it and its neighbours');
});

test('fr_grp_05_ac18_no_titles_on_dots_full_view_plan', async () => {
  // §25.2 composed by hand on Plán d2: ranks unchanged (R243), labelPlan over the candidates only, always the centre and
  // the pointed node. At rest only Plán's label; hovering Rozpočet shows Rozpočet and only labels of its set.
  const lb = await labels();
  const d2 = await modelOf(scenario('plan-d2'));
  const k = (p: string) => keyOf(d2, p);
  const plan = k(P.plan), roz = k(P.rozpocet);
  const ranks = (selected: string | null, hovered: string | null) =>
    call('labelRanks', () => lb.labelRanks({ model: d2, centre: plan, selected, hovered, order: lb.tieOrder }) as Map<string, number>);
  assert.equal(ranks(null, null).get(plan), 1, 'ranks unchanged: the centre has rank 1 (R243)');
  // Every label far from every other one: the plan shows every candidate, and nothing else.
  const boxes = new Map(d2.nodes.map((n, i) => [n.key, { left: i * 200, top: 0, right: i * 200 + 80, bottom: 14 }]));
  const plan1 = (selected: string | null, pointed: string | null) => {
    const cand = call('labelCandidates', () => lb.labelCandidates(d2, { centre: plan, selected, pointed })) as Set<string> | null;
    assert.ok(cand instanceof Set, 'dot mode: labelCandidates gives a Set');
    const items = [...ranks(selected, pointed).entries()].filter(([key]) => cand!.has(key)).map(([key, rank]) => ({ key, rank, box: boxes.get(key)! }));
    return [...(call('labelPlan', () => lb.labelPlan(items, [plan, pointed].filter(Boolean) as string[])) as Set<string>)].sort();
  };
  assert.deepEqual(plan1(null, null), [plan], 'at rest: only Plán\'s label is shown');
  assert.deepEqual(plan1(null, roz), [P.plan, P.rozpocet, P.jana, P.vydaje, 'tag:účty', 'tag:finance', P.zapis].map(k).sort(), 'hovering Rozpočet: its candidates, room for each');
  assert.deepEqual(plan1(roz, null), [P.plan, P.rozpocet, P.jana, P.vydaje, 'tag:účty', 'tag:finance', P.zapis].map(k).sort(), 'Rozpočet selected: the same labels');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-18 (L2)

const CZ = ['Plán', 'Rozpočet', 'Žluťoučký kůň', 'Úterní zápis', 'Ďábelská čtvrť', 'Šťastná řeka', 'Čtyři ťuhýci', 'Ňadra hor', 'Ó', 'Ěmise'];
/** A random dot-mode result (15…48 nodes): node 0 at depth 0, edges random, titles with Czech diacritics. */
const resultArb = fc.integer({ min: 15, max: 48 }).chain((n) => fc.record({
  n: fc.constant(n),
  titles: fc.array(fc.tuple(fc.constantFrom(...CZ), fc.nat({ max: 999 })), { minLength: n, maxLength: n }),
  parent: fc.array(fc.nat(), { minLength: n, maxLength: n }),
  extra: fc.array(fc.tuple(fc.nat({ max: n - 1 }), fc.nat({ max: n - 1 })), { maxLength: n }),
  pos: fc.array(fc.record({ x: fc.integer({ min: 0, max: 600 }), y: fc.integer({ min: 0, max: 400 }), w: fc.integer({ min: 20, max: 140 }) }), { minLength: n, maxLength: n }),
  selected: fc.option(fc.nat({ max: n - 1 }), { nil: null }),
  pointed: fc.option(fc.nat({ max: n - 1 }), { nil: null }),
  local: fc.boolean(),
}));
function resultOf(c: { n: number; titles: [string, number][]; parent: number[]; extra: [number, number][] }): GraphResultDto {
  const nodes: GraphNodeDto[] = [];
  for (let i = 0; i < c.n; i++) {
    const title = `${c.titles[i][0]} ${c.titles[i][1]}`;
    const path = `Pages/Uzel ${String(i).padStart(3, '0')} ${c.titles[i][0]}.md`.normalize('NFC');
    nodes.push({ id: { path }, objectId: `01JBVG0000000000000000${String(i).padStart(4, '0')}`, path, title, typeKey: 'page', depth: i === 0 ? 0 : 1, degree: 0, tagKey: null, color: null });
  }
  const pairs = new Set<string>();
  const edges: GraphEdgeDto[] = [];
  const link = (a: number, b: number) => {
    if (a === b) return;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (pairs.has(key)) return;
    pairs.add(key);
    edges.push({ a: nodes[a].id, b: nodes[b].id, style: 'link', ways: [{ kind: 'link', from: nodes[a].id, key: null }] });
  };
  for (let i = 1; i < c.n; i++) link(i, c.parent[i] % i); // a tree from node 0, so every node is reached
  for (const [a, b] of c.extra) link(a, b);
  const deg = new Map<number, number>();
  for (const k of pairs) for (const x of k.split('|')) deg.set(Number(x), (deg.get(Number(x)) ?? 0) + 1);
  nodes.forEach((n, i) => { n.degree = deg.get(i) ?? 0; });
  return { nodes, edges, total: c.n, unfiltered: c.n, hidden: 0, truncated: false, typeCounts: [['page', c.n]] };
}
const hit = (a: { left: number; top: number; right: number; bottom: number }, b: { left: number; top: number; right: number; bottom: number }) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('fr_grp_05_ac18_no_titles_on_dots_full_view_invariants', async () => {
  const lb = await labels();
  const m = await gmodel();
  for (const seed of SEEDS) {
    holds(seed, () => fc.assert(fc.property(resultArb, (c) => {
      const r = resultOf(c);
      const built = m.buildModel(r, { sizeByLinks: true, scale: 'full' }) as VM;
      const vm = c.local ? built : centreless(built);
      const keys = vm.nodes.map((n) => n.key);
      const byPath = new Map(vm.nodes.map((n) => [n.node.path, n.key]));
      const keyAt = (i: number | null) => (i === null ? null : byPath.get(r.nodes[i].path) ?? null);
      const centre = c.local ? keyAt(0) : null;
      const selected = keyAt(c.selected), pointed = keyAt(c.pointed);
      const at = { centre, selected, pointed };
      const cand = lb.labelCandidates(vm, at) as Set<string> | null;
      if (!(cand instanceof Set)) throw new Error(`dot mode (${keys.length} nodes): labelCandidates gives a Set, got ${String(cand)}`);
      const want = oracle(vm, at);
      if (JSON.stringify([...cand].sort()) !== JSON.stringify(want)) throw new Error(`candidates ${JSON.stringify([...cand].sort())} are R270's ${JSON.stringify(want)}`);
      const ranks = lb.labelRanks({ model: vm, centre, selected, hovered: pointed, order: lb.tieOrder }) as Map<string, number>;
      // Label boxes from random positions and widths; edges on .5 so no two boxes touch exactly.
      const box = new Map(vm.nodes.map((n, i) => {
        const p = c.pos[i];
        return [n.key, { left: p.x + 0.5, top: p.y + 0.5, right: p.x + p.w + 0.5, bottom: p.y + 14.5 }];
      }));
      const items = [...ranks.entries()].filter(([key]) => cand.has(key)).map(([key, rank]) => ({ key, rank, box: box.get(key)! }));
      const always = [centre, pointed].filter((x): x is string => !!x);
      const shown = lb.labelPlan(items, always) as Set<string>;
      // (i) at rest the shown set is exactly {centre} or ∅.
      if (!selected && !pointed && JSON.stringify([...shown].sort()) !== JSON.stringify(centre ? [centre] : [])) throw new Error(`(i) at rest shown ${JSON.stringify([...shown])}`);
      // (ii) every shown label belongs to a candidate.
      for (const s of shown) if (!cand.has(s)) throw new Error(`(ii) ${s} shown, not a candidate`);
      for (const a of always) if (!shown.has(a)) throw new Error(`${a}: an always-shown label not shown`);
      // (iii) no two shown labels intersect, except two always-shown ones.
      const on = [...shown];
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
        if (always.includes(on[i]) && always.includes(on[j])) continue;
        if (hit(box.get(on[i])!, box.get(on[j])!)) throw new Error(`(iii) ${on[i]} / ${on[j]} overlap`);
      }
      // (iv) every hidden candidate's box intersects a shown label of a lower rank or an always-shown label.
      for (const h of [...cand].filter((x) => !shown.has(x))) {
        if (!on.some((s) => hit(box.get(s)!, box.get(h)!) && ((ranks.get(s) ?? 1e9) < (ranks.get(h) ?? -1) || always.includes(s)))) throw new Error(`(iv) ${h} hidden without a reason`);
      }
      return true;
    }), { seed, numRuns: RUNS, endOnFailure: true }));
  }
});
