// Slice GP, L1 / L2: the pure models of graph polish (docs/acceptance/graph.md part five, R252…R256;
// docs/contracts/v1-graph.md §20.2.3, §20.4, §20.6, §20.10): the panel's stepper limits (`panelModel.stepDepth`), the
// count pill (`panelModel.hiddenTypeCount`), the layout's room (`graph/room.ts`: footprints, the room, the ellipse's
// radii, the fill measure, the glide) with the real d3-force (`graph/layout.ts`) on the golden results, the hub and the
// runtime set Třicítka (the fake core's reference walk `graphNeighbourhood`, app/ui/test/fake-graph.ts), the stored
// state's next value without `preset` (`viewState.nextGraphState`) and which live changes concern the graph
// (`viewState.graphRelevant`). Written from the ACs and the contract only (D-61). Modules load inside the tests and a
// thrown error is an assertion failure (TS-I1).
//
// Canvas sizes (L1): the full view's canvas is measured from the DOM at 1,440 × 980 in L5; here it is 900 × 640 (the
// size §20.4.3 rule 9 names), the panel's 260 × 600 (graph-panel.md's 288 px panel), and for the panel widths 240 and
// 480 px 212 × 600 and 452 × 600.
//
// Seeds (TS-L2): a fixed seed plus one random seed per run (`QA_SEED` when set, else the clock), printed as `seed = N`;
// `QA_PROPERTY_SCALE` ≥ 100 runs 1,000 cases per property.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import type { GraphEdgeDto, GraphNodeDto, GraphRequestDto, GraphResultDto } from '../ui/src/graph/types';
import { BIN, PLAN, graphFiles, scenario } from './graph-data';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
type R = { l: number; t: number; r: number; b: number };
type Size = { width: number; height: number };

async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads (v1-graph §20)`);
  return m!;
}
function has(m: Mod, names: string[], what: string): Mod {
  for (const n of names) assert.ok(m[n] !== undefined, `${what} exports ${n} (v1-graph §20)`);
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
const panelModel = async () => load('../ui/src/graph/panelModel.ts', 'ui/src/graph/panelModel.ts');
const viewState = async () => load('../ui/src/graph/viewState.ts', 'ui/src/graph/viewState.ts');
const gmodel = async () => load('../ui/src/graph/graphModel.ts', 'ui/src/graph/graphModel.ts');
const glayout = async () => load('../ui/src/graph/layout.ts', 'ui/src/graph/layout.ts');
const glabels = async () => load('../ui/src/graph/labels.ts', 'ui/src/graph/labels.ts');
const fakeGraph = async () => load('../ui/test/fake-graph.ts', 'ui/test/fake-graph.ts');

const FIXED_SEED = 20261210;
const scale = Number(process.env.QA_PROPERTY_SCALE ?? '1') || 1;
const random = Number(process.env.QA_SEED ?? '') || Date.now() % 2 ** 31;
const SEEDS = [FIXED_SEED, random];
const RUNS = scale >= 100 ? 1000 : 40;
console.log(`graph GP property: ${SEEDS.map((s) => `seed = ${s}`).join(', ')}`);

const FULL: Size = { width: 900, height: 640 };
const PANEL: Size = { width: 260, height: 600 };
const PANEL_240: Size = { width: 212, height: 600 };
const PANEL_480: Size = { width: 452, height: 600 };
const MARGIN = { full: 24, panel: 12 } as const;
const PANEL_OPTS = { distance: 72, charge: -150, scale: 'panel' as const };

const P = {
  plan: PLAN, rozpocet: 'Projekty/Rozpočet 2027.md', zapis: 'Schůzky/Zápis z porady.md', shrnuti: 'Pages/Shrnutí.md', graf: 'Images/Graf výdajů.md',
  ukol: 'Tasks/Zaplatit fakturu.md', den: 'Daily/2026-10-07.md', recept: 'Pages/Recept na koláč.md', jana: 'Osoby/Jana Nováková.md',
  vydaje: 'Pages/Výdaje 2026.md', petr: 'Osoby/Petr Dvořák.md', smlouva: 'PDFs/Smlouva.md', bez: 'Pages/Bez hlavičky.md', chybna: 'Pages/Chybná hlavička.md',
  nakup: 'Pages/Nákupní seznam.md', osamela: 'Pages/Osamělá.md', ucty: 'Tags/Účty.md',
  rozcestnik: 'Pages/Hub/Rozcestník.md', paprsek01: 'Pages/Hub/Paprsek 01.md', uzel01a: 'Pages/Hub/Uzel 01-a.md',
  tricitka: 'Pages/Třicítka/Třicítka.md',
};
const nodeIdKey = (id: { path: string } | { tag: string }) => ('path' in id ? id.path.normalize('NFC') : `tag:${id.tag.normalize('NFC')}`);

/** Třicítka (graph.md part five "Fixtures"), as the L5 helper writes it. */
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
/** The reference walk's answer for `centre` at `depth` (cap 150 in the full view, 60 in the panel). */
async function walk(centre: string, depth: 1 | 2 | 3, o: { cap?: number; hiddenTypes?: string[]; files?: Record<string, string> } = {}): Promise<GraphResultDto> {
  const fg = await fakeGraph();
  const req: GraphRequestDto = { centre: centre.normalize('NFC'), depth, hiddenTypes: o.hiddenTypes ?? [], cap: o.cap ?? 150, showAll: false } as GraphRequestDto;
  return call(`graphNeighbourhood(${centre}, ${depth})`, () => fg.graphNeighbourhood(o.files ?? vault(), req, BIN) as GraphResultDto);
}
type Placed = { pos: Map<string, Pt>; vm: any; r: GraphResultDto };
async function place(r: GraphResultDto, view: 'full' | 'panel', size: Size, previous?: Map<string, Pt>): Promise<Placed> {
  const gm = await gmodel();
  const vm = call('buildModel', () => gm.buildModel(r, { sizeByLinks: true, scale: view }));
  const lay = await glayout();
  const pos = call(`layout (${view} ${size.width}×${size.height})`, () => lay.layout(vm, size, previous, view === 'panel' ? PANEL_OPTS : {}) as Map<string, Pt>);
  return { pos, vm, r };
}
const keyOf = (vm: any, path: string) => vm.nodes.find((n: any) => nodeIdKey(n.node.id) === path.normalize('NFC'))?.key as string;
const toLabelRect = (x: R) => ({ left: x.l, top: x.t, right: x.r, bottom: x.b });
const hit = (a: R, b: R) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const empty = (x: R) => x.r - x.l <= 0 || x.b - x.t <= 0;
const deg = (rad: number) => (rad * 180) / Math.PI;

/** Slice GS (R276, D-3401; v1-graph.md §26.1; AC-Test-Change approved by the owner): the layout's footprint of a node. In
 *  dot mode a node other than the centre has its mark box alone (lw = lbelow = 0); in tile mode, and for the centre,
 *  `room.footprint` (mark and label). */
function layoutFoot(rm: Mod, n: any, view: 'full' | 'panel') {
  const f = call(`footprint(${n.key})`, () => rm.footprint(n, view));
  return n.mode === 'dot' && !n.centre ? { ...f, lw: 0, lbelow: 0 } : f;
}
/** The boxes of §20.4.3 rule 10: every mark and the labels `labelPlan` shows (ranks from `labelRanks`, the centre always).
 *  Slice GS (R276; AC-Test-Change approved by the owner): only R270's candidates at rest (`labelCandidates` with nothing
 *  selected or pointed: in dot mode the centre alone) go to `labelPlan`, as `GraphCanvas` does (v1-graph.md §25.2). */
async function shownBoxes(p: Placed, view: 'full' | 'panel'): Promise<{ marks: Map<string, R>; labels: Map<string, R>; shown: Set<string> }> {
  const rm = await room(['footprint', 'markRect', 'labelRect']);
  const lb = await glabels();
  const marks = new Map<string, R>(), labels = new Map<string, R>();
  for (const n of p.vm.nodes) {
    const f = call(`footprint(${n.key})`, () => rm.footprint(n, view));
    const at = p.pos.get(n.key);
    assert.ok(at, `setup: ${n.key} has a position`);
    marks.set(n.key, call('markRect', () => rm.markRect(at, f) as R));
    labels.set(n.key, call('labelRect', () => rm.labelRect(at, f) as R));
  }
  const ranks = call('labelRanks', () => lb.labelRanks({ model: p.vm, centre: p.vm.centre, selected: null, hovered: null, order: lb.tieOrder }) as Map<string, number>);
  const cand = call('labelCandidates', () => lb.labelCandidates(p.vm, { centre: p.vm.centre, selected: null, pointed: null }) as Set<string> | null);
  const items = [...ranks.entries()].filter(([k]) => !empty(labels.get(k)!) && (cand === null || cand.has(k))).map(([key, rank]) => ({ key, rank, box: toLabelRect(labels.get(key)!) }));
  const shown = call('labelPlan', () => lb.labelPlan(items, p.vm.centre ? [p.vm.centre] : []) as Set<string>);
  return { marks, labels, shown };
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-67 (L1)

test('fr_grp_01_ac67_panel_depth_stepper', async () => {
  const pm = await panelModel();
  assert.equal(typeof pm.stepDepth, 'function', 'panelModel.ts exports stepDepth (§20.2.3)');
  const cases: [1 | 2 | 3, -1 | 1, number | null][] = [[1, -1, null], [1, 1, 2], [2, 1, 3], [3, 1, null], [3, -1, 2], [2, -1, 1]];
  for (const [d, dir, want] of cases) {
    assert.equal(call(`stepDepth(${d}, ${dir})`, () => pm.stepDepth(d, dir)), want, `stepDepth(${d}, ${dir}) is ${want} (D-2911: one step, null at the limits 1 and 3)`);
  }
  assert.equal(pm.triggerText, undefined, 'triggerText is removed (§20.2.3)');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-44 (L1: the count)

test('fr_grp_02_ac44_filter_button_and_types_popover', async () => {
  const pm = await panelModel();
  assert.equal(typeof pm.hiddenTypeCount, 'function', 'panelModel.ts exports hiddenTypeCount (§20.2.3)');
  const counts = scenario('plan-d1').typeCounts as [string, number][];
  assert.deepEqual(counts.map(([k]) => k), ['page', 'task', 'quick-note', 'daily-note', 'cesta', 'osoba', 'projekt', 'schůzka', 'image', 'pdf', 'tag', 'recept'], 'setup: the popover\'s 12 rows');
  const k = (hidden: string[]) => call(`hiddenTypeCount(${JSON.stringify(hidden)})`, () => pm.hiddenTypeCount(counts, hidden));
  assert.equal(k([]), 0, 'nothing hidden: 0 (no pill)');
  assert.equal(k(['tag']), 1, 'Tags hidden: 1');
  assert.equal(k(['tag', 'projekt']), 2, 'Tags and Projekty: 2');
  assert.equal(k(counts.map(([x]) => x)), 12, 'None: every listed type, 12');
  assert.equal(k(['tag', 'kniha']), 1, 'a stored key that isn\'t a row (kniha, D-977) doesn\'t count');
  assert.equal(k(['recept']), 1, 'an undefined `type` value listed as a row (recept) counts (AP-2293)');
  assert.equal(k(['schůzka'.normalize('NFD'), 'tag']), 2, 'an NFD stored key counts by its NFC form');
  assert.equal(k(['tag', 'tag']), 1, 'a repeated key counts once (rows are counted)');
  const withKniha: [string, number][] = [...counts, ['kniha', 0]];
  assert.equal(call('hiddenTypeCount', () => pm.hiddenTypeCount(withKniha, ['tag', 'kniha'])), 2, 'once `kniha` is a row, it counts (FR-GRP-02 AC-44 (5))');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-71 (L1: footprints and the room)

test('fr_grp_01_ac71_spacing_leaves_room_for_labels', async () => {
  const rm = await room(['footprint', 'markRect', 'labelRect', 'footRect', 'roomOf', 'ROOM_MARGIN']);
  assert.deepEqual(rm.ROOM_MARGIN, { full: 24, panel: 12 }, 'the fit margins 24 / 12 (R254)');
  assert.deepEqual(call('roomOf', () => rm.roomOf(FULL, 24)), { l: 24, t: 24, r: 876, b: 616 }, 'roomOf(900 × 640, 24)');
  assert.deepEqual(call('roomOf', () => rm.roomOf(PANEL, 12)), { l: 12, t: 12, r: 248, b: 588 }, 'roomOf(260 × 600, 12)');

  // Footprints: the mark box and the label box below it (R243's cut, shown or not). Slice GL (R257, R260, D-2982;
  // AC-Test-Change approved by the owner): a tag node's footprint is its mark and its label, as every node's.
  const d1 = await place(scenario('plan-d1'), 'full', FULL);
  for (const n of d1.vm.nodes) {
    const f = call(`footprint(${n.key})`, () => rm.footprint(n, 'full'));
    for (const k of ['w', 'top', 'bottom', 'lw', 'lbelow']) assert.equal(typeof f[k], 'number', `${n.key}: footprint.${k} is a number`);
    const p = { x: 100, y: 200 };
    const m = call('markRect', () => rm.markRect(p, f) as R), l = call('labelRect', () => rm.labelRect(p, f) as R), u = call('footRect', () => rm.footRect(p, f) as R);
    assert.ok(Math.abs(m.r - m.l - f.w) <= 0.01 && Math.abs((m.l + m.r) / 2 - p.x) <= 0.01, `${n.key}: markRect is w wide, centred on x`);
    assert.ok(Math.abs(m.t - (p.y - f.top)) <= 0.01 && Math.abs(m.b - (p.y + f.bottom)) <= 0.01, `${n.key}: markRect spans top above and bottom below the point`);
    {
      assert.ok(f.lw > 0 && f.lbelow > 0, `${n.key}: every node, tag nodes included, has a label box (lw ${f.lw}, lbelow ${f.lbelow})`);
      assert.ok(Math.abs(l.r - l.l - f.lw) <= 0.01 && Math.abs((l.l + l.r) / 2 - p.x) <= 0.01, `${n.key}: labelRect is lw wide, centred on x`);
      assert.ok(l.t >= m.b - 0.01 && Math.abs(l.b - (p.y + f.bottom + f.lbelow)) <= 0.01, `${n.key}: the label lies below the mark, ending lbelow under it`);
    }
    const want = empty(l) ? m : { l: Math.min(m.l, l.l), t: Math.min(m.t, l.t), r: Math.max(m.r, l.r), b: Math.max(m.b, l.b) };
    assert.ok((['l', 't', 'r', 'b'] as const).every((s) => Math.abs(u[s] - want[s]) <= 0.01), `${n.key}: footRect is markRect ∪ labelRect`);
  }
  // A longer title gives a wider label: Dvě otázky's cut label (22 characters) is wider than Den's.
  const gm = await gmodel();
  const files = { ...vault(), 'Pages/Dvě otázky před rozhodnutím o rozpočtu.md': '---\ntype: page\ntitle: Dvě otázky před rozhodnutím o rozpočtu\n---\nSouvisí s [[Plán čtvrtletí]].\n' };
  const withDve = await walk(P.plan, 1, { files });
  const vmDve = call('buildModel', () => gm.buildModel(withDve, { sizeByLinks: true, scale: 'full' }));
  const fDve = call('footprint', () => rm.footprint(vmDve.nodes.find((n: any) => nodeIdKey(n.node.id) === 'Pages/Dvě otázky před rozhodnutím o rozpočtu.md'.normalize('NFC')), 'full'));
  const fDen = call('footprint', () => rm.footprint(vmDve.nodes.find((n: any) => nodeIdKey(n.node.id) === P.den), 'full'));
  assert.ok(fDve.lw > fDen.lw, `Dvě otázky's label (${fDve.lw}) is wider than 2026-10-07's (${fDen.lw})`);

  // The target lists (R254): no shown label meets another node's mark; no two shown labels meet; marks ≥ 2 px apart;
  // the centre at the canvas's centre; every footprint inside the room.
  const targets: [string, 'full' | 'panel', Size, () => Promise<GraphResultDto>][] = [
    ['Plán d1', 'full', FULL, () => walk(P.plan, 1)], ['Plán d2', 'full', FULL, () => walk(P.plan, 2)], ['Plán d3', 'full', FULL, () => walk(P.plan, 3)],
    ['Plán d1 with Dvě otázky', 'full', FULL, () => Promise.resolve(withDve)], ['#účty d1', 'full', FULL, () => walk(P.ucty, 1)], ['#účty d2', 'full', FULL, () => walk(P.ucty, 2)],
    ['Den d1', 'full', FULL, () => walk(P.den, 1)], ['Den d2', 'full', FULL, () => walk(P.den, 2)], ['Rozpočet d1', 'full', FULL, () => walk(P.rozpocet, 1)],
    ['Paprsek 01 d1', 'full', FULL, () => walk(P.paprsek01, 1)], ['Uzel 01-a d1', 'full', FULL, () => walk(P.uzel01a, 1)], ['Uzel 01-a d2', 'full', FULL, () => walk(P.uzel01a, 2)],
    ['Třicítka d1', 'full', FULL, () => walk(P.tricitka, 1)],
    // D-2938 BP-21: "panel Plán d1" is left out here: under the 0.55 em fallback measure Recept's label can't clear the
    // centre's mark in a 260 px canvas; the WebKit check with real fonts keeps it.
    ['panel Plán d2', 'panel', PANEL, () => walk(P.plan, 2, { cap: 60 })],
    ['panel Plán d3', 'panel', PANEL, () => walk(P.plan, 3, { cap: 60 })], ['panel Rozpočet d1', 'panel', PANEL, () => walk(P.rozpocet, 1, { cap: 60 })],
    ['panel #účty d2', 'panel', PANEL, () => walk(P.ucty, 2, { cap: 60 })], ['panel Den d2', 'panel', PANEL, () => walk(P.den, 2, { cap: 60 })],
    ['panel Paprsek 01 d1', 'panel', PANEL, () => walk(P.paprsek01, 1, { cap: 60 })], ['panel Uzel 01-a d1', 'panel', PANEL, () => walk(P.uzel01a, 1, { cap: 60 })],
    ['panel Uzel 01-a d2', 'panel', PANEL, () => walk(P.uzel01a, 2, { cap: 60 })],
  ];
  const problems: string[] = [];
  for (const [name, view, size, get] of targets) {
    const p = await place(await get(), view, size);
    const c = p.pos.get(p.vm.centre);
    if (!c || Math.abs(c.x - size.width / 2) > 0.5 || Math.abs(c.y - size.height / 2) > 0.5) problems.push(`${name}: the centre at (${size.width / 2}, ${size.height / 2}) ± 0.5 (got ${JSON.stringify(c)})`);
    const { marks, labels, shown } = await shownBoxes(p, view);
    const rr = call('roomOf', () => rm.roomOf(size, MARGIN[view]) as R);
    // Slice GS (R276, D-3401; AC-Test-Change approved by the owner): the layout's footprints, a dot other than the centre
    // by its mark alone; its hidden label gets no room, so only labels with room or shown are checked against marks.
    const roomed = new Set<string>();
    for (const n of p.vm.nodes) {
      const f = layoutFoot(rm, n, view);
      if (f.lw > 0) roomed.add(n.key);
      const u = rm.footRect(p.pos.get(n.key), f) as R;
      if (u.l < rr.l - 0.5 || u.t < rr.t - 0.5 || u.r > rr.r + 0.5 || u.b > rr.b + 0.5) problems.push(`${name}: ${n.key}'s footprint leaves the room (§20.4.3 rule 3)`);
    }
    const keys = [...marks.keys()];
    for (const a of keys) {
      const la = labels.get(a)!;
      if (empty(la) || !(roomed.has(a) || shown.has(a))) continue;
      for (const b of keys) if (a !== b && hit(la, marks.get(b)!)) problems.push(`${name}: ${a}'s label meets ${b}'s mark`);
    }
    // Slice GT (AC-Test-Change approved by the owner): the names the app shows, as AC-71 says ("no two shown labels intersect").
    const objs = keys.filter((k) => shown.has(k) && !empty(labels.get(k)!));
    for (let i = 0; i < objs.length; i++) for (let j = i + 1; j < objs.length; j++) {
      if (hit(labels.get(objs[i])!, labels.get(objs[j])!)) problems.push(`${name}: the labels of ${objs[i]} and ${objs[j]} meet (§20.4.3 rule 9)`);
    }
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const a = marks.get(keys[i])!, b = marks.get(keys[j])!;
      const gap = Math.max(a.l - b.r, b.l - a.r, a.t - b.b, b.t - a.b);
      if (gap < 2 - 1e-6) problems.push(`${name}: marks ${keys[i]} / ${keys[j]} ${gap.toFixed(2)} px apart (< 2)`);
    }
    // Slice GL (R260, D-2984; AC-Test-Change approved by the owner): a tag centre has its `#name` label like any centre
    // (D-2937 BP-2's pill exemption goes).
    if (!shown.has(p.vm.centre)) problems.push(`${name}: the centre's label is shown`);
  }
  assert.deepEqual(problems, [], 'R254 label room on both target lists');

  // L2 (§20.4.3 rule 9): 5…30 drawn nodes, titles of 1…40 characters, 900 × 640: no label meets another node's mark.
  const TITLE_CHARS = 'aábcčdďeéěfghiíjklmnňoópqrřsštťuúůvwxyýzž ';
  const titleArb = fc.array(fc.constantFrom(...TITLE_CHARS), { minLength: 1, maxLength: 40 }).map((a) => a.join('').trim() || 'x');
  const caseArb = fc.record({ n: fc.integer({ min: 5, max: 30 }), titles: fc.array(titleArb, { minLength: 30, maxLength: 30 }), deep: fc.array(fc.nat(), { minLength: 30, maxLength: 30 }) });
  const lay = await glayout();
  for (const seed of SEEDS) {
    holds(seed, () => fc.assert(fc.property(caseArb, (c) => {
      const mk = (i: number, depth: number): GraphNodeDto => ({
        id: { path: `Pages/N${i}.md` }, objectId: `01JBGP0000000000000000${String(i).padStart(4, '0')}`, path: `Pages/N${i}.md`, title: c.titles[i] ?? `N${i}`,
        typeKey: 'page', depth, degree: 1 + (c.deep[i] % 5), tagKey: null, color: null,
      } as GraphNodeDto);
      const nodes: GraphNodeDto[] = [mk(0, 0)];
      const edges: GraphEdgeDto[] = [];
      for (let i = 1; i < c.n; i++) {
        const parent = i <= 3 || c.deep[i] % 3 === 0 ? 0 : 1 + (c.deep[i] % Math.max(1, Math.min(i - 1, 3)));
        const node = mk(i, parent === 0 ? 1 : 2);
        nodes.push(node);
        edges.push({ a: nodes[parent].id, b: node.id, style: 'link', ways: [{ kind: 'link', from: nodes[parent].id, key: null }] } as GraphEdgeDto);
      }
      const r: GraphResultDto = { nodes, edges, total: c.n, unfiltered: c.n, hidden: 0, truncated: false, typeCounts: [['page', c.n]] } as GraphResultDto;
      const vm = gm.buildModel(r, { sizeByLinks: true, scale: 'full' });
      const pos = lay.layout(vm, FULL) as Map<string, Pt>;
      // Slice GS (R276; AC-Test-Change approved by the owner): above 14 a dot other than the centre has no label room.
      const rects = vm.nodes.map((n: any) => { const f = layoutFoot(rm, n, 'full'); const at = pos.get(n.key)!; return { k: n.key as string, m: rm.markRect(at, f) as R, l: rm.labelRect(at, f) as R }; });
      for (const a of rects) {
        if (empty(a.l)) continue;
        for (const b of rects) if (a.k !== b.k && hit(a.l, b.m)) throw new Error(`n = ${c.n}: ${a.k}'s label meets ${b.k}'s mark`);
      }
      return true;
    }), { seed, numRuns: RUNS, endOnFailure: true }));
  }
}, 60_000); // D-2939 BP-28: the real layout over many graphs takes longer than vitest's 5 s default

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-69 (L1: the fill on the real layout)

// Slice GL (D-2959; graph.md part six "Existing criteria GL retires or changes"): no fill is measured up to 14 drawn
// nodes; above 14 R257's Fill row: inside the capped room, ≥ 80 % of it both ways, or part five's measure after the
// fallback (`info.fill` 'room', AP-2332); below 288 px of panel width the height of the capped room only (AP-2331). The
// 75 % rule and the "4 or fewer" sentence are gone.
/** R257's capped room (canvas coordinates): the room centred, its longer side cut to 1.4 × the shorter; below a 260 px
 *  canvas the room's height tall and that ÷ 1.4 wide. */
function cappedRoom(size: Size, margin: number): R {
  const W = size.width - 2 * margin, H = size.height - 2 * margin, cx = size.width / 2, cy = size.height / 2;
  let w = W, h = H;
  if (size.width < 260) { w = H / 1.4; } else if (W > 1.4 * H) w = 1.4 * H; else if (H > 1.4 * W) h = 1.4 * W;
  return { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
}
async function placeInfo(r: GraphResultDto, view: 'full' | 'panel', size: Size): Promise<Placed & { info: any }> {
  const gm = await gmodel();
  const vm = call('buildModel', () => gm.buildModel(r, { sizeByLinks: true, scale: view }));
  const lay = await glayout();
  const out = call(`layoutWithInfo (${view} ${size.width}×${size.height})`, () => lay.layoutWithInfo(vm, size, undefined, view === 'panel' ? PANEL_OPTS : {}));
  assert.ok(out && out.positions instanceof Map && out.info, 'layoutWithInfo returns { positions, info } (v1-graph §21.4.1)');
  return { pos: out.positions, vm, r, info: out.info };
}

test('fr_grp_01_ac69_drawing_fills_the_canvas', async () => {
  const rm = await room(['fillOf', 'FILL_MIN', 'roomOf', 'footprint']);
  // Slice GS (R276, D-3401, D-3378 reversed; AC-Test-Change approved by the owner): the fill counts every mark and the
  // labels shown at rest (R270's candidates: in dot mode the centre's alone, `shownBoxes`).
  assert.equal(rm.FILL_MIN, 0.8, 'FILL_MIN is 0.8 (D-2912)');
  // fillOf by hand.
  const canvas = { l: 0, t: 0, r: 900, b: 640 };
  const f1 = call('fillOf', () => rm.fillOf([{ l: 24, t: 24, r: 100, b: 100 }, { l: 800, t: 500, r: 876, b: 616 }], canvas, 24));
  assert.ok(Math.abs(f1.width - 852 / 900) <= 1e-6 && Math.abs(f1.height - 592 / 640) <= 1e-6 && f1.inside === true, `fillOf: the union's share of each side, inside the margin (${JSON.stringify(f1)})`);
  const f2 = call('fillOf', () => rm.fillOf([{ l: 10, t: 300, r: 40, b: 320 }], canvas, 24));
  assert.equal(f2.inside, false, 'fillOf: a box in the margin is not inside');
  const f3 = call('fillOf', () => rm.fillOf([{ l: 23.6, t: 24, r: 876.4, b: 616 }], canvas, 24));
  assert.equal(f3.inside, true, 'fillOf: ± 0.5 px tolerance');

  // Above 14 drawn nodes only (Plán at depths 2 and 3, Uzel 01-a at depths 1 and 2, Třicítka, Rozcestník at depths 1
  // and 2); the ring graphs (Plán and Rozpočet at depth 1, #účty and Den at depth 2, Paprsek 01 at depth 1) left the list.
  const cases: [string, 'full' | 'panel', Size, () => Promise<GraphResultDto>][] = [];
  for (const [n, get] of [
    ['Plán d2', () => walk(P.plan, 2)], ['Plán d3', () => walk(P.plan, 3)], ['Uzel 01-a d1', () => walk(P.uzel01a, 1)], ['Uzel 01-a d2', () => walk(P.uzel01a, 2)],
    ['Třicítka d1', () => walk(P.tricitka, 1)], ['Rozcestník d1', () => walk(P.rozcestnik, 1)], ['Rozcestník d2', () => walk(P.rozcestnik, 2)],
  ] as const) cases.push([n, 'full', FULL, get]);
  for (const size of [PANEL_240, PANEL, PANEL_480]) for (const [n, get] of [
    ['Plán d2', () => walk(P.plan, 2, { cap: 60 })], ['Plán d3', () => walk(P.plan, 3, { cap: 60 })],
    ['Uzel 01-a d1', () => walk(P.uzel01a, 1, { cap: 60 })], ['Uzel 01-a d2', () => walk(P.uzel01a, 2, { cap: 60 })], ['Rozcestník d1', () => walk(P.rozcestnik, 1, { cap: 60 })],
  ] as const) cases.push([`panel ${size.width} ${n}`, 'panel', size, get]);
  const bad: string[] = [];
  for (const [name, view, size, get] of cases) {
    const r = await get();
    const p = await placeInfo(r, view, size);
    if (p.vm.nodes.length <= 14) { bad.push(`${name}: setup: ${p.vm.nodes.length} drawn nodes (≤ 14)`); continue; }
    const { marks, labels, shown } = await shownBoxes(p, view);
    const boxes = [...marks.values(), ...[...shown].map((k) => labels.get(k)!).filter((x) => x && !empty(x))];
    const u = { l: Math.min(...boxes.map((b) => b.l)), t: Math.min(...boxes.map((b) => b.t)), r: Math.max(...boxes.map((b) => b.r)), b: Math.max(...boxes.map((b) => b.b)) };
    const cap = cappedRoom(size, MARGIN[view]);
    const inCap = u.l >= cap.l - 0.5 && u.t >= cap.t - 0.5 && u.r <= cap.r + 0.5 && u.b <= cap.b + 0.5;
    if (size.width < 260) {
      // AP-2331: the height of the capped room only, inside it vertically.
      const h = (u.b - u.t) / (cap.b - cap.t);
      if (!(p.info.fill === 'capped' && h >= 0.8 && u.t >= cap.t - 0.5 && u.b <= cap.b + 0.5)) bad.push(`${name}: below 260 px the height of the capped room (${h.toFixed(3)}, fill ${p.info.fill})`);
      continue;
    }
    if (p.info.fill === 'capped') {
      const w = (u.r - u.l) / (cap.r - cap.l), h = (u.b - u.t) / (cap.b - cap.t);
      if (!(w >= 0.8 && h >= 0.8 && inCap)) bad.push(`${name}: in the capped room, ${w.toFixed(3)} × ${h.toFixed(3)} of it, inside ${inCap}`);
    } else if (p.info.fill === 'room') {
      const f = call(`fillOf ${name}`, () => rm.fillOf(boxes, { l: 0, t: 0, r: size.width, b: size.height }, MARGIN[view]));
      if (!(f.width >= 0.8 && f.height >= 0.8 && f.inside)) bad.push(`${name}: after the fallback ${f.width.toFixed(3)} × ${f.height.toFixed(3)}, inside ${f.inside}`);
    } else bad.push(`${name}: info.fill 'capped' or 'room' above 14 (got ${JSON.stringify(p.info.fill)})`);
  }
  assert.deepEqual(bad, [], 'R257 Fill above 14: the capped room ≥ 80 % both ways, or part five\'s measure after the fallback; below 260 px the height only');
}, 120_000);

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-70 (L1, real d3-force)

// Slice GL (D-2959): (1), (3), (4) keep their angles and order, the radii follow R257 (a circle where no cap binds), (3)
// reads `RING_SHARE` as a cap; (2) is retired; (5) re-spaces on the radii a fresh layout gives for 10 (D-2958).
test('fr_grp_01_ac70_ring_on_an_ellipse', async () => {
  const rm = await room(['roomOf', 'footprint', 'RING_SHARE']);
  const gm = await gmodel();
  assert.equal(rm.RING_SHARE, 0.75, 'RING_SHARE is 0.75, a cap share with deeper nodes drawn (R257, R259)');

  const ring = async (name: string, r: GraphResultDto, view: 'full' | 'panel', size: Size, previous?: Map<string, Pt>) => {
    const vm = call('buildModel', () => gm.buildModel(r, { sizeByLinks: true, scale: view }));
    const lay = await glayout();
    const out = call(`layoutWithInfo ${name}`, () => lay.layoutWithInfo(vm, size, previous, view === 'panel' ? PANEL_OPTS : {}));
    assert.ok(out && out.positions instanceof Map && out.info, `${name}: layoutWithInfo returns { positions, info } (v1-graph §21.4.1)`);
    const p: Placed = { pos: out.positions, vm, r };
    const ri = out.info.ring;
    assert.ok(ri, `${name}: info.ring is reported for a ring graph`);
    const c = p.pos.get(p.vm.centre)!;
    assert.ok(c && Math.abs(c.x - size.width / 2) <= 0.5 && Math.abs(c.y - size.height / 2) <= 0.5, `${name}: the centre at the canvas's centre`);
    const ones = r.nodes.filter((n) => n.depth === 1);
    for (const [k, n] of ones.entries()) {
      const th = ((-90 + (k * 360) / ones.length) * Math.PI) / 180;
      const q = p.pos.get(gm.nodeKey(n))!;
      assert.ok(Math.abs(q.x - (c.x + ri.rx * Math.cos(th))) <= 1 && Math.abs(q.y - (c.y + ri.ry * Math.sin(th))) <= 1,
        `${name}: ${nodeIdKey(n.id)} at (cx + rx·cos ${deg(th).toFixed(0)}°, cy + ry·sin ${deg(th).toFixed(0)}°) with rx ${ri.rx.toFixed(1)}, ry ${ri.ry.toFixed(1)} ± 1 (got ${q.x.toFixed(1)}, ${q.y.toFixed(1)})`);
    }
    // R257: a circle of the natural radius where no cap binds.
    if (ri.r <= ri.capX + 0.01 && ri.r <= ri.capY + 0.01) assert.ok(Math.abs(ri.rx - ri.r) <= 1 && Math.abs(ri.ry - ri.r) <= 1, `${name}: no cap binds, so rx = ry = r (${ri.rx}, ${ri.ry}, ${ri.r})`);
    // The caps: 0.13.1's values from the room and the ring's footprints, × RING_SHARE with deeper nodes drawn.
    const fs = ones.map((n) => rm.footprint(p.vm.nodes.find((m: any) => m.key === gm.nodeKey(n)), view));
    const rr = rm.roomOf(size, MARGIN[view]);
    const s = r.nodes.some((n) => n.depth >= 2) ? rm.RING_SHARE : 1;
    const capX = ((rr.r - rr.l) / 2 - Math.max(...fs.map((f: any) => Math.max(f.w, f.lw))) / 2) * s;
    const capY = ((rr.b - rr.t) / 2 - Math.max(...fs.map((f: any) => Math.max(f.top, f.bottom + f.lbelow)))) * s;
    assert.ok(Math.abs(ri.capX - capX) <= 0.5 && Math.abs(ri.capY - capY) <= 0.5, `${name}: capX ${capX.toFixed(1)}, capY ${capY.toFixed(1)} (× ${s}; got ${ri.capX}, ${ri.capY})`);
    return { p, c, rx: ri.rx as number, ry: ri.ry as number };
  };
  // (1) Plán at depth 1 in the full view: 9 at 40° steps in R121's order.
  const d1 = scenario('plan-d1');
  assert.deepEqual(d1.nodes.filter((n) => n.depth === 1).map((n) => nodeIdKey(n.id)), [P.rozpocet, P.zapis, P.shrnuti, 'tag:účty', P.den, 'tag:nápad', P.graf, P.recept, P.ukol], 'setup: R121 order');
  await ring('Plán d1 (full)', d1, 'full', FULL);
  await ring('Plán d1 (panel)', d1, 'panel', PANEL);
  // (3) Depth 2 with Tags hidden (14 nodes): 7 on the ellipse, the deeper ones outside it.
  const b = await ring('Plán d2 without Tags', scenario('plan-b-tags-type-off-d2'), 'full', FULL);
  for (const path of [P.jana, P.vydaje, P.petr, P.smlouva, P.bez, P.chybna]) {
    const q = b.p.pos.get(keyOf(b.p.vm, path))!;
    const e = ((q.x - b.c.x) / b.rx) ** 2 + ((q.y - b.c.y) / b.ry) ** 2;
    assert.ok(e > 1, `${path} lies outside the ellipse (${e.toFixed(3)} > 1)`);
  }
  // (4) Den at depth 1: Plán at −90°, Nákup at 90°.
  const den = scenario('den-d1');
  const dn = await ring('Den d1', den, 'full', FULL);
  const pl = dn.p.pos.get(keyOf(dn.p.vm, P.plan))!, nk = dn.p.pos.get(keyOf(dn.p.vm, P.nakup))!;
  assert.ok(pl.y < dn.c.y - 1 && Math.abs(pl.x - dn.c.x) <= 1, 'Den: Plán at the top (−90°)');
  assert.ok(nk.y > dn.c.y + 1 && Math.abs(nk.x - dn.c.x) <= 1, 'Den: Nákup at the bottom (90°)');
  // (5) A live update adds Osamělá: the ring of 10 at 36° steps on the radii a fresh layout gives for 10 (D-2958).
  const files = { ...vault() };
  files[P.osamela.normalize('NFC')] = `${files[P.osamela.normalize('NFC')]}\nViz [[Plán čtvrtletí]].\n`;
  const ten = await walk(P.plan, 1, { files });
  assert.equal(ten.nodes.filter((n) => n.depth === 1).length, 10, 'setup: 10 depth-1 nodes with Osamělá');
  const before = await ring('Plán d1 (before the edit)', d1, 'full', FULL);
  const freshTen = await ring('Plán d1 + Osamělá (fresh)', ten, 'full', FULL);
  const live = await ring('Plán d1 + Osamělá (live, previous positions)', ten, 'full', FULL, before.p.pos);
  assert.ok(Math.abs(live.rx - freshTen.rx) <= 1 && Math.abs(live.ry - freshTen.ry) <= 1, `(5) the live ring's radii are a fresh layout's for 10 (${live.rx}, ${live.ry} vs ${freshTen.rx}, ${freshTen.ry})`);
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-72 (L1: seeded per size; the glide)

test('fr_grp_01_ac72_seeded_per_size_and_relaid_on_resize', async () => {
  const rm = await room(['glide', 'RELAYOUT_DELAY', 'GLIDE_MS', 'fillOf']);
  assert.equal(rm.RELAYOUT_DELAY, 150, 'the relayout runs 150 ms after the last size change (D-2924)');
  assert.ok(rm.GLIDE_MS > 0 && rm.GLIDE_MS <= 300, `the glide lasts at most 300 ms (${rm.GLIDE_MS})`);
  const from = { x: 10, y: 20 }, to = { x: 110, y: -80 };
  assert.deepEqual(call('glide(0)', () => rm.glide(from, to, 0)), from, 'glide at 0 ms: the start');
  assert.deepEqual(call('glide(GLIDE_MS)', () => rm.glide(from, to, rm.GLIDE_MS)), to, 'glide at GLIDE_MS: the end');
  assert.deepEqual(call('glide(GLIDE_MS + 100)', () => rm.glide(from, to, rm.GLIDE_MS + 100)), to, 'glide after GLIDE_MS: the end');
  const half = call('glide(half)', () => rm.glide(from, to, rm.GLIDE_MS / 2));
  assert.ok(half.x > 60 && half.x < 110 && half.y < -30 && half.y > -80, `ease-out: past halfway at half the time (${JSON.stringify(half)})`);
  let last = -Infinity;
  for (let ms = 0; ms <= rm.GLIDE_MS; ms += 10) { const g = rm.glide(from, to, ms); assert.ok(g.x >= last - 1e-9, `glide moves one way (${ms} ms)`); last = g.x; }

  // (1) Two layouts at the same size: the same positions (± 0.01), in the full view and in the panel.
  for (const [view, size] of [['full', FULL], ['panel', PANEL]] as const) {
    const r = await walk(P.plan, 2, { cap: view === 'panel' ? 60 : 150 });
    const a = await place(r, view, size), b = await place(r, view, size);
    for (const [k, p] of a.pos) {
      const q = b.pos.get(k);
      assert.ok(q && Math.abs(p.x - q.x) <= 0.01 && Math.abs(p.y - q.y) <= 0.01, `${view}: ${k} the same on a second layout`);
    }
  }
  // (2) A new size gives the layout of that size, which fills it (AC-69 at 480 px). Slice GS (R276; AC-Test-Change approved
  // by the owner): with R276's footprints, the marks and the labels shown at rest (`shownBoxes`).
  const r = await walk(P.plan, 2, { cap: 60 });
  const at480 = await place(r, 'panel', PANEL_480);
  const { marks, labels, shown } = await shownBoxes(at480, 'panel');
  const boxes = [...marks.values(), ...[...shown].map((k) => labels.get(k)!).filter((x) => x && !empty(x))];
  const f = call('fillOf', () => rm.fillOf(boxes, { l: 0, t: 0, r: PANEL_480.width, b: PANEL_480.height }, 12));
  assert.ok(f.width >= 0.8 && f.height >= 0.8 && f.inside, `the 480 px panel's fresh layout fills it (${f.width.toFixed(3)} × ${f.height.toFixed(3)})`);
  const at288 = await place(r, 'panel', PANEL);
  assert.ok([...at288.pos].some(([k, p]) => { const q = at480.pos.get(k)!; return Math.abs(p.x - q.x) > 1 || Math.abs(p.y - q.y) > 1; }), 'the 480 px layout differs from the 288 px one');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-48 (L1: nextGraphState drops preset)

test('fr_grp_02_ac48_latest_setup_per_graph_across_restarts', async () => {
  const vs = await viewState();
  assert.equal(typeof vs.nextGraphState, 'function', 'viewState.ts exports nextGraphState (§20.6)');
  const prev = { depth: 2, preset: 'Bez štítků', hiddenTypes: ['tag', 'kniha'], view: 'list', hiddenKinds: ['relation'], budoucí: 'klíč' };
  assert.deepEqual(call('nextGraphState', () => vs.nextGraphState(prev, { depth: 3 })), { depth: 3, hiddenTypes: ['tag', 'kniha'], budoucí: 'klíč' },
    'the next state drops preset (D-2930), view and hiddenKinds, keeps the stored types and unknown keys, applies the patch');
  assert.deepEqual(call('nextGraphState(panel)', () => vs.nextGraphState({ preset: 'Jen vztahy' }, { hiddenTypes: ['tag'] })), { hiddenTypes: ['tag'] },
    'the panel\'s `{ preset: "Jen vztahy" }` becomes `{ hiddenTypes: ["tag"] }`');
  assert.deepEqual(call('nextGraphState(size)', () => vs.nextGraphState({ depth: 2, preset: 'X' }, { sizeByLinks: false })), { depth: 2, sizeByLinks: false }, 'size off, preset dropped');
  assert.ok(!('preset' in (call('nextGraphState', () => vs.nextGraphState({}, { preset: 'Y' } as any)) as object)), 'a `preset` in the patch isn\'t stored either');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-03 AC-50 (L1: graphRelevant)

test('fr_syn_03_ac50_graph_yml_changes_from_outside_do_nothing', async () => {
  const vs = await viewState();
  assert.equal(typeof vs.graphRelevant, 'function', 'viewState.ts exports graphRelevant (§20.4.6)');
  const rel = (paths: string[]) => call(`graphRelevant(${JSON.stringify(paths)})`, () => vs.graphRelevant(paths));
  assert.equal(rel(['.tegg/graph.yml']), false, '.tegg/graph.yml alone: nothing to re-ask');
  assert.equal(rel(['.tegg/graph 2.yml']), false, '.tegg/graph 2.yml alone: nothing');
  assert.equal(rel(['.tegg/graph.yml', '.tegg/vault.yml', '.tegg/queries/porady.yml', '.tegg/.graph.yml.1a2b.tegg-tmp']), false, 'only .tegg/ paths outside .tegg/types/: nothing');
  assert.equal(rel(['.tegg/types/kniha.yml']), true, 'a type file re-asks (a new `Types` row, FR-GRP-02 AC-44 (5))');
  assert.equal(rel(['Pages/Osamělá.md']), true, 'a note re-asks');
  assert.equal(rel(['.tegg/graph.yml', 'Projekty/Rozpočet 2027.md']), true, 'a note among .tegg/ paths re-asks');
  assert.equal(rel(['Pages/Třicítka/Body porady o plánu 01.md'.normalize('NFD')]), true, 'an NFD note path re-asks');
});
