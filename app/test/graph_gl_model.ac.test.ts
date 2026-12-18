// Slice GL, L1 / L2: the graph's layout (docs/acceptance/graph.md part six, R257…R259; docs/contracts/v1-graph.md §21.2…
// §21.8): `graph/room.ts` (ringMin, the box gap, the capped room, the natural radius, the caps and the aspect limit) and
// `graph/layout.ts` (the heavy rule, the force configuration, `layoutWithInfo` with the real d3-force) on the graph
// fixture, the hub and Třicítka (make-hub.mjs, part five), the overlay tests/fixtures/vaults/graph-hubs and its runtime
// sets Souhvězdí and Přístav, hand-built models (`Střed`, `Bod číslo NN`, the quota and tie tables), and the 0.13.1
// golden file tests/fixtures/vaults/graph-hubs/expected/layout-0131.json. Written from the ACs and the contract only
// (D-61). Modules load inside the tests and a thrown error is an assertion failure (TS-I1).
//
// Canvas sizes (L1, R259): the full view 900 × 640 (W × 640), the tall panel 372 × 1,250, the panel at 240, 288 and
// 480 px 212 × 600, 260 × 600 and 452 × 600, the phone 412 × 915, 360 × 800 and 915 × 412 (the phone passes the full
// view's options, D-2947). Labels are measured at 0.55 em per UTF-16 unit (no DOM, D-2938 BP-21): every rule is
// evaluated with that measure, and no radius is compared with another layer's.
//
// Positions are canvas coordinates, the centre at (W/2, H/2) (§21.4.5). The oracles here (ringMin, the room, the capped
// room, the caps, the box gap, the heavy rule, the slot order) are written from R257…R259, not taken from the module.
//
// Seeds (TS-L2): a fixed seed plus one random seed per run (`QA_SEED` when set, else the clock), printed as `seed = N`;
// `QA_PROPERTY_SCALE` ≥ 100 runs 1,000 cases per property.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import type { GraphEdgeDto, GraphNodeDto, GraphRequestDto, GraphResultDto } from '../ui/src/graph/types';
import { BIN, PLAN, REPO, graphFiles, hubsFiles, pristavFiles, souhvezdiFiles } from './graph-data';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';

type Mod = Record<string, any>;
type Pt = { x: number; y: number };
type R = { l: number; t: number; r: number; b: number };
type Size = { width: number; height: number };
type F = { w: number; top: number; bottom: number; lw: number; lbelow: number };

async function load(path: string, what: string): Promise<Mod> {
  let m: Mod | null = null;
  try { m = (await import(/* @vite-ignore */ path)) as Mod; } catch { m = null; }
  assert.ok(m, `${what} loads (v1-graph §21)`);
  return m!;
}
function has(m: Mod, names: string[], what: string): Mod {
  for (const n of names) assert.ok(m[n] !== undefined, `${what} exports ${n} (v1-graph §21)`);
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
const glabels = async () => load('../ui/src/graph/labels.ts', 'ui/src/graph/labels.ts');
const gmarks = async () => load('../ui/src/graph/marks.ts', 'ui/src/graph/marks.ts');
const fakeGraph = async () => load('../ui/test/fake-graph.ts', 'ui/test/fake-graph.ts');

const FIXED_SEED = 20261211;
const scale = Number(process.env.QA_PROPERTY_SCALE ?? '1') || 1;
const random = Number(process.env.QA_SEED ?? '') || Date.now() % 2 ** 31;
const SEEDS = [FIXED_SEED, random];
const RUNS = scale >= 100 ? 1000 : 40;
console.log(`graph GL property: ${SEEDS.map((s) => `seed = ${s}`).join(', ')}`);

// ------------------------------------------------------------------------------------------------ views (R259)

type View = { name: string; scale: 'full' | 'panel'; size: Size; opts: Record<string, unknown>; margin: number; cap: number; distance: number; charge: number };
const PANEL_OPTS = { distance: 72, charge: -150, scale: 'panel' as const };
const full = (w: number, h: number, name = `full ${w}×${h}`): View => ({ name, scale: 'full', size: { width: w, height: h }, opts: {}, margin: 24, cap: 150, distance: 140, charge: -520 });
const panel = (w: number, h: number, name: string): View => ({ name, scale: 'panel', size: { width: w, height: h }, opts: PANEL_OPTS, margin: 12, cap: 60, distance: 72, charge: -150 });
const phone = (w: number, h: number): View => ({ name: `phone ${w}×${h}`, scale: 'full', size: { width: w, height: h }, opts: {}, margin: 24, cap: 60, distance: 140, charge: -520 });
const V = {
  full: full(900, 640, 'full view 900×640'),
  tall: panel(372, 1250, 'tall panel 372×1250'),
  p288: panel(260, 600, 'panel 288 (260×600)'),
  p480: panel(452, 600, 'panel 480 (452×600)'),
  p240: panel(212, 600, 'panel 240 (212×600)'),
  ph412: phone(412, 915),
  ph360: phone(360, 800),
  phL: phone(915, 412),
};

// ------------------------------------------------------------------------------------------------ the vault

const P = {
  plan: PLAN, rozpocet: 'Projekty/Rozpočet 2027.md', zapis: 'Schůzky/Zápis z porady.md', shrnuti: 'Pages/Shrnutí.md', den: 'Daily/2026-10-07.md',
  nakup: 'Pages/Nákupní seznam.md', osamela: 'Pages/Osamělá.md', ucty: 'Tags/Účty.md', faktury: 'Pages/Faktury.md',
  rozcestnik: 'Pages/Hub/Rozcestník.md', siroky: 'Pages/Hub/Široký rozcestník.md', paprsek01: 'Pages/Hub/Paprsek 01.md', uzel01a: 'Pages/Hub/Uzel 01-a.md',
  tricitka: 'Pages/Třicítka/Třicítka.md',
  domacnost: 'Pages/Domácnost/Domácnost.md', tri: 'Pages/Tři sousedé/Tři sousedé.md', sklep: 'Pages/Tři sousedé/Sklep.md',
  pud: 'Pages/Tři sousedé/Půda.md', balkon: 'Pages/Tři sousedé/Balkon.md',
  souhvezdi: 'Pages/Souhvězdí/Souhvězdí.md', pristav: 'Pages/Přístav/Přístav.md', kotva: 'Pages/Přístav/Kotva.md', majak: 'Pages/Přístav/Maják.md',
};
const D = (name: string) => `Pages/Domácnost/${name}.md`;
const HUBS = ['Zahrada', 'Dílna', 'Knihovna', 'Kuchyně', 'Garáž'];
const LEAVES: Record<string, number> = { Zahrada: 8, Dílna: 7, Knihovna: 9, Kuchyně: 6, Garáž: 6 };
const nfc = (s: string) => s.normalize('NFC');
const nodeIdKey = (id: { path: string } | { tag: string }) => ('path' in id ? id.path.normalize('NFC') : `tag:${id.tag.normalize('NFC')}`);

/** Třicítka (graph.md part five "Fixtures"), as part five's L1 tests and the golden generator write it. */
function tricitka(files: Record<string, string>) {
  const title = (n: number) => `Body porady o plánu ${String(n).padStart(2, '0')}`;
  files[nfc('Pages/Třicítka/Třicítka.md')] = `---\ntype: page\ntitle: Třicítka\n---\nBody porady: ${Array.from({ length: 29 }, (_, i) => `[[${title(i + 1)}]]`).join(' ')}\n`;
  for (let n = 1; n <= 29; n++) files[nfc(`Pages/Třicítka/${title(n)}.md`)] = `---\ntype: page\ntitle: ${title(n)}\n---\nBod ${n}.\n`;
}
let BASE: Record<string, string> | null = null;
/** The golden generator's vault (§21.8): graph/ with the hub and Třicítka. */
function base(): Record<string, string> {
  if (!BASE) { BASE = { ...graphFiles(), ...hubFiles() }; tricitka(BASE); }
  return BASE;
}
let VAULT: Record<string, string> | null = null;
/** Part six's vault: graph/, then the overlay graph-hubs/, plus the hub, Třicítka, Souhvězdí and Přístav. */
function vault(): Record<string, string> {
  if (!VAULT) VAULT = { ...base(), ...hubsFiles(), ...souhvezdiFiles(), ...pristavFiles() };
  return VAULT;
}
async function walk(centre: string, depth: 1 | 2 | 3, o: { cap?: number; hiddenTypes?: string[]; files?: Record<string, string> } = {}): Promise<GraphResultDto> {
  const fg = await fakeGraph();
  const req: GraphRequestDto = { centre: nfc(centre), depth, hiddenTypes: o.hiddenTypes ?? [], cap: o.cap ?? 150, showAll: false } as GraphRequestDto;
  return call(`graphNeighbourhood(${centre}, ${depth})`, () => fg.graphNeighbourhood(o.files ?? vault(), req, BIN) as GraphResultDto);
}
const withLine = (files: Record<string, string>, path: string, line: string) => {
  const f = { ...files };
  const k = nfc(path);
  assert.ok(f[k] !== undefined, `setup: ${path} in the vault`);
  f[k] = `${f[k].trimEnd()}\n${line}\n`;
  return f;
};

// ------------------------------------------------------------------------------------------------ placing

type Info = { fill: string; hubMode: boolean; heavy: string[]; ring: null | { r: number; capX: number; capY: number; rx: number; ry: number; slots: string[] }; hubRing: null | { radius: number; slots: string[] } };
/** `fp`: `room.footprint` (mark and label, the label as drawn). `lf`: the layout's footprint since slice GS (R276, D-3401;
 *  v1-graph.md §26.1; AC-Test-Change approved by the owner): in dot mode a node other than the centre has its mark box
 *  alone (lw = lbelow = 0); in tile mode, and for the centre, `fp`. */
type Placed = { r: GraphResultDto; vm: any; pos: Map<string, Pt>; info: Info; view: View; key: (path: string) => string; path: (key: string) => string; fp: (key: string) => F; lf: (key: string) => F };
async function model(r: GraphResultDto, view: View) {
  const gm = await gmodel();
  return call('buildModel', () => gm.buildModel(r, { sizeByLinks: true, scale: view.scale }));
}
async function place(r: GraphResultDto, view: View, previous?: Map<string, Pt>, extra: Record<string, unknown> = {}): Promise<Placed> {
  const vm = await model(r, view);
  const lay = await glayout(['layoutWithInfo']);
  const rm = await room(['footprint']);
  const out = call(`layoutWithInfo (${view.name})`, () => lay.layoutWithInfo(vm, view.size, previous, { ...view.opts, ...extra }) as { positions: Map<string, Pt>; info: Info });
  assert.ok(out && out.positions instanceof Map && out.info && typeof out.info === 'object', `${view.name}: layoutWithInfo returns { positions, info } (§21.4.1)`);
  const byPath = new Map<string, string>(vm.nodes.map((n: any) => [nodeIdKey(n.node.id), n.key as string]));
  const byKey = new Map<string, any>(vm.nodes.map((n: any) => [n.key as string, n]));
  return {
    r, vm, pos: out.positions, info: out.info, view,
    key: (p) => { const k = byPath.get(nfc(p)); assert.ok(k, `setup: ${p} is drawn`); return k!; },
    path: (k) => nodeIdKey(byKey.get(k)?.node.id ?? { path: k }),
    fp: (k) => call(`footprint(${k})`, () => rm.footprint(byKey.get(k), view.scale) as F),
    lf: (k) => {
      const n = byKey.get(k);
      const f = call(`footprint(${k})`, () => rm.footprint(n, view.scale) as F);
      return n && n.mode === 'dot' && !n.centre ? { ...f, lw: 0, lbelow: 0 } : f;
    },
  };
}

// ------------------------------------------------------------------------------------------------ oracles (R257…R259)

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ringMinOf = (s: Size) => clamp(0.25 * Math.min(s.width, s.height), 90, 140);
const roomR = (v: View): R => ({ l: v.margin, t: v.margin, r: v.size.width - v.margin, b: v.size.height - v.margin });
/** R257's capped room (canvas coordinates); below a 260 px canvas the room's height tall, that ÷ 1.4 wide (AP-2331). */
function cappedR(v: View): R {
  const rr = roomR(v);
  const W = rr.r - rr.l, H = rr.b - rr.t, cx = (rr.l + rr.r) / 2, cy = (rr.t + rr.b) / 2;
  let w = W, h = H;
  if (v.size.width < 260) { h = H; w = H / 1.4; } else if (W > 1.4 * H) w = 1.4 * H; else if (H > 1.4 * W) h = 1.4 * W;
  return { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
}
const gapOf = (a: R, b: R) => Math.max(b.l - a.r, a.l - b.r, b.t - a.b, a.t - b.b);
const hit = (a: R, b: R) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const empty = (x: R) => x.r - x.l <= 0 || x.b - x.t <= 0;
const inside = (x: R, c: R, tol = 0.5) => x.l >= c.l - tol && x.t >= c.t - tol && x.r <= c.r + tol && x.b <= c.b + tol;
const union = (bs: R[]): R => ({ l: Math.min(...bs.map((b) => b.l)), t: Math.min(...bs.map((b) => b.t)), r: Math.max(...bs.map((b) => b.r)), b: Math.max(...bs.map((b) => b.b)) });
const theta = (k: number, n: number) => ((-90 + (k * 360) / n) * Math.PI) / 180;
const deg = (rad: number) => (rad * 180) / Math.PI;
const near = (a: Pt | undefined, b: Pt | undefined, tol: number) => !!a && !!b && Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;

/** Each drawn node's drawn degree (edges with both ends drawn, one per pair, D-902). */
function degreesOf(vm: any): Map<string, number> {
  const keyOfId = new Map<string, string>(vm.nodes.map((n: any) => [nodeIdKey(n.node.id), n.key as string]));
  const d = new Map<string, number>(vm.nodes.map((n: any) => [n.key as string, 0]));
  const seen = new Set<string>();
  for (const e of vm.edges as GraphEdgeDto[]) {
    const a = keyOfId.get(nodeIdKey(e.a)), b = keyOfId.get(nodeIdKey(e.b));
    if (!a || !b || a === b) continue;
    const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(pair)) continue;
    seen.add(pair);
    d.set(a, d.get(a)! + 1); d.set(b, d.get(b)! + 1);
  }
  return d;
}
/** R258 Heavy (D-2951), on the drawn model; R121's order is the model's node order. */
function heavyOracle(vm: any): string[] {
  const N = vm.nodes.length;
  if (N <= 1) return [];
  const d = degreesOf(vm);
  const order = (vm.nodes as any[]).map((n, i) => ({ k: n.key as string, i })).filter((x) => x.k !== vm.centre);
  order.sort((a, b) => d.get(b.k)! - d.get(a.k)! || a.i - b.i);
  const q = Math.max(1, Math.ceil(0.1 * (N - 1)));
  return order.slice(0, q).filter((x) => d.get(x.k)! >= 6).map((x) => x.k);
}
/** R257 Order: the depth-1 nodes in R121's order, heavy ones (h ≥ 2) in slots ⌊j·n/h⌋. */
function slotsOracle(vm: any): string[] {
  const ones = (vm.nodes as any[]).filter((n) => n.node.depth === 1).map((n) => n.key as string);
  const heavy = new Set(heavyOracle(vm));
  const hv = ones.filter((k) => heavy.has(k));
  if (hv.length < 2) return ones;
  const n = ones.length, h = hv.length;
  const slots: (string | null)[] = Array(n).fill(null);
  hv.forEach((k, j) => { slots[Math.floor((j * n) / h)] = k; });
  const rest = ones.filter((k) => !heavy.has(k));
  for (let i = 0; i < n; i++) if (slots[i] === null) slots[i] = rest.shift()!;
  return slots as string[];
}
/** R257 Caps: 0.13.1's values from the room and the ring's footprints (× 0.75 with deeper nodes); none across below 260 px. */
function capsOracle(v: View, ring: F[], deeper: boolean): { capX: number; capY: number } {
  const rr = roomR(v);
  const s = deeper ? 0.75 : 1;
  const capX = v.size.width < 260 ? Infinity : Math.max(0, ((rr.r - rr.l) / 2 - Math.max(...ring.map((f) => Math.max(f.w, f.lw))) / 2) * s);
  const capY = Math.max(0, ((rr.b - rr.t) / 2 - Math.max(...ring.map((f) => Math.max(f.top, f.bottom + f.lbelow)))) * s);
  return { capX, capY };
}
/** The box gaps of a ring (adjacent depth-1 footprints, and each with the centre's) at radii rx, ry. */
async function ringGaps(ring: F[], centre: F, rx: number, ry: number): Promise<{ adjacent: number; centre: number }> {
  const rm = await room(['footRect']);
  const n = ring.length;
  const at = (k: number): R => rm.footRect({ x: rx * Math.cos(theta(k, n)), y: ry * Math.sin(theta(k, n)) }, ring[k]);
  let adjacent = Infinity, toCentre = Infinity;
  const c = rm.footRect({ x: 0, y: 0 }, centre) as R;
  for (let k = 0; k < n; k++) {
    if (n >= 2 && !(n === 2 && k === 1)) adjacent = Math.min(adjacent, gapOf(at(k), at((k + 1) % n)));
    toCentre = Math.min(toCentre, gapOf(at(k), c));
  }
  return { adjacent, centre: toCentre };
}
/** The boxes R257's Fill row measures: every mark and every shown label (ranks from `labelRanks`, the centre always).
 *  Slice GS (R276, D-3401, D-3378 reversed; AC-Test-Change approved by the owner): only R270's candidates at rest
 *  (`labelCandidates`, nothing selected or pointed: in dot mode the centre alone) go to `labelPlan`, as `GraphCanvas`
 *  does (v1-graph.md §25.2); `foot` is the layout's footprint (`lf`). */
async function shownBoxes(p: Placed): Promise<{ marks: Map<string, R>; labels: Map<string, R>; shown: Set<string>; foot: Map<string, R> }> {
  const rm = await room(['markRect', 'labelRect', 'footRect']);
  const lb = await glabels();
  const marks = new Map<string, R>(), labels = new Map<string, R>(), foot = new Map<string, R>();
  for (const n of p.vm.nodes) {
    const at = p.pos.get(n.key);
    assert.ok(at, `${p.view.name}: ${n.key} has a position`);
    const f = p.fp(n.key);
    marks.set(n.key, rm.markRect(at, f) as R);
    labels.set(n.key, rm.labelRect(at, f) as R);
    foot.set(n.key, rm.footRect(at, p.lf(n.key)) as R);
  }
  const ranks = call('labelRanks', () => lb.labelRanks({ model: p.vm, centre: p.vm.centre, selected: null, hovered: null, order: lb.tieOrder }) as Map<string, number>);
  const cand = call('labelCandidates', () => lb.labelCandidates(p.vm, { centre: p.vm.centre, selected: null, pointed: null }) as Set<string> | null);
  const items = [...ranks.entries()].filter(([k]) => !empty(labels.get(k)!) && (cand === null || cand.has(k))).map(([key, rank]) => ({ key, rank, box: { left: labels.get(key)!.l, top: labels.get(key)!.t, right: labels.get(key)!.r, bottom: labels.get(key)!.b } }));
  const shown = call('labelPlan', () => lb.labelPlan(items, p.vm.centre ? [p.vm.centre] : []) as Set<string>);
  return { marks, labels, shown, foot };
}
/** Least-squares rx, ry for the slots around the centre (AC-70's fit, D-2936 RT-9) and the worst distance. */
function ringFit(pos: Map<string, Pt>, c: Pt, slots: string[]) {
  const n = slots.length;
  const th = slots.map((_, k) => theta(k, n));
  const sc = th.reduce((a, t) => a + Math.cos(t) ** 2, 0), ss = th.reduce((a, t) => a + Math.sin(t) ** 2, 0);
  const pts = slots.map((k) => pos.get(k) ?? { x: NaN, y: NaN });
  const rx = sc > 1e-9 ? pts.reduce((a, p, i) => a + (p.x - c.x) * Math.cos(th[i]), 0) / sc : NaN;
  const ry = ss > 1e-9 ? pts.reduce((a, p, i) => a + (p.y - c.y) * Math.sin(th[i]), 0) / ss : NaN;
  const worst = Math.max(...pts.map((p, i) => Math.hypot(p.x - (c.x + (Number.isNaN(rx) ? 0 : rx) * Math.cos(th[i])), p.y - (c.y + (Number.isNaN(ry) ? 0 : ry) * Math.sin(th[i])))));
  return { rx, ry, worst };
}
const centreOf = (p: Placed): Pt => p.pos.get(p.vm.centre) ?? { x: NaN, y: NaN };
const canvasCentre = (v: View): Pt => ({ x: v.size.width / 2, y: v.size.height / 2 });

/** The ring checks of R257 for one placed ring graph (≤ 14 drawn nodes); returns problems (empty when it holds). */
async function ringProblems(name: string, p: Placed): Promise<string[]> {
  const bad: string[] = [];
  const v = p.view;
  const c = centreOf(p), cc = canvasCentre(v);
  if (!near(c, cc, 0.5)) bad.push(`${name}: the centre at the canvas's centre (${JSON.stringify(c)})`);
  const ring = p.info.ring;
  if (!ring) return [...bad, `${name}: info.ring is reported for a ring graph (§21.4.1; got ${JSON.stringify(p.info.ring)})`];
  const want = slotsOracle(p.vm);
  if (JSON.stringify(ring.slots) !== JSON.stringify(want)) bad.push(`${name}: slots ${JSON.stringify(ring.slots.map(p.path))}, want R257's order ${JSON.stringify(want.map(p.path))}`);
  const slots = want;
  const n = slots.length;
  for (const [k, key] of slots.entries()) {
    const q = p.pos.get(key);
    const e = { x: c.x + ring.rx * Math.cos(theta(k, n)), y: c.y + ring.ry * Math.sin(theta(k, n)) };
    if (!near(q, e, 1)) bad.push(`${name}: ${p.path(key)} in slot ${k} at (cx + rx·cos ${deg(theta(k, n)).toFixed(1)}°, cy + ry·sin …) ± 1 (got ${JSON.stringify(q)}, want ${JSON.stringify(e)})`);
  }
  const fit = ringFit(p.pos, c, slots);
  if (n >= 3 && (Math.abs(fit.rx - ring.rx) > 1 || Math.abs(fit.ry - ring.ry) > 1)) bad.push(`${name}: the fitted radii ${fit.rx.toFixed(1)}, ${fit.ry.toFixed(1)} equal the reported ${ring.rx.toFixed(1)}, ${ring.ry.toFixed(1)} (± 1)`);
  const fps = slots.map((k) => p.fp(k));
  const deeper = p.r.nodes.some((x) => x.depth >= 2);
  const caps = capsOracle(v, fps, deeper);
  const capOk = (a: number, b: number) => (a === Infinity && b === Infinity) || Math.abs(a - b) <= 0.5;
  if (!capOk(ring.capX, caps.capX) || !capOk(ring.capY, caps.capY)) bad.push(`${name}: caps ${ring.capX}, ${ring.capY}, want R257's ${caps.capX.toFixed(1)}, ${caps.capY.toFixed(1)} (± 0.5)`);
  // Natural radius (R257; AC-74 (3)): at r every gap ≥ 8 (± 0.5); above the lower bounds, at r − 1 one is below 8.
  const hv = heavyOracle(p.vm).filter((k) => slots.includes(k)).length;
  const lower = Math.max(ringMinOf(v.size), hv >= 2 ? (hv * 2.2 * v.distance) / (2 * Math.PI) : 0);
  const fc0 = p.fp(p.vm.centre);
  const g = await ringGaps(fps, fc0, ring.r, ring.r);
  if (ring.r < lower - 0.5) bad.push(`${name}: r ${ring.r.toFixed(2)} is at least its lower bound ${lower.toFixed(2)}`);
  if (g.adjacent < 8 - 0.5 || g.centre < 8 - 0.5) bad.push(`${name}: at r ${ring.r.toFixed(2)} every gap ≥ 8 (adjacent ${g.adjacent.toFixed(2)}, centre ${g.centre.toFixed(2)})`);
  if (ring.r > lower + 0.5) {
    const g1 = await ringGaps(fps, fc0, ring.r - 1, ring.r - 1);
    if (!(g1.adjacent < 8 || g1.centre < 8)) bad.push(`${name}: r ${ring.r.toFixed(2)} is the smallest: at r − 1 some gap is below 8 (adjacent ${g1.adjacent.toFixed(2)}, centre ${g1.centre.toFixed(2)})`);
  }
  // Caps and aspect (R257; AC-75 (1)).
  if (v.size.width >= 260 && ring.rx > caps.capX + 1) bad.push(`${name}: rx ${ring.rx.toFixed(1)} ≤ capX ${caps.capX.toFixed(1)}`);
  if (ring.ry > caps.capY + 1) bad.push(`${name}: ry ${ring.ry.toFixed(1)} ≤ capY ${caps.capY.toFixed(1)}`);
  if (ring.r <= caps.capX + 0.01 && ring.r <= caps.capY + 0.01) {
    if (Math.abs(ring.rx - ring.r) > 1 || Math.abs(ring.ry - ring.r) > 1) bad.push(`${name}: no cap binds, so a circle rx = ry = r (${ring.rx.toFixed(1)}, ${ring.ry.toFixed(1)}, r ${ring.r.toFixed(1)})`);
  } else {
    const lo = Math.min(ring.rx, ring.ry), hi = Math.max(ring.rx, ring.ry);
    if (hi > 1.4 * lo + 1) {
      const shortIsX = ring.rx <= ring.ry;
      const shortCap = shortIsX ? caps.capX : caps.capY, longCap = shortIsX ? caps.capY : caps.capX;
      const ga = await ringGaps(fps, fc0, ring.rx, ring.ry);
      const ga1 = await ringGaps(fps, fc0, shortIsX ? ring.rx : ring.rx - 1, shortIsX ? ring.ry - 1 : ring.ry);
      const shortCapped = Math.abs(lo - shortCap) <= 1;
      // RT-2: R257 lets the longer radius grow "up to its own cap"; at its cap the labels give way by R243.
      const longSmallest = (ga.adjacent >= 8 - 0.5 && ga1.adjacent < 8) || Math.abs(hi - longCap) <= 1;
      if (!(shortCapped && longSmallest)) bad.push(`${name}: past 1.4 (${ring.rx.toFixed(1)} × ${ring.ry.toFixed(1)}) only when the shorter radius is at its cap (${shortCapped}) and the longer the smallest that keeps adjacent footprints 8 px apart (adjacent ${ga.adjacent.toFixed(2)}, at − 1 ${ga1.adjacent.toFixed(2)})`);
    }
  }
  if (p.info.fill !== 'none') bad.push(`${name}: no fill step for a ring (D-2950): info.fill 'none' (got ${p.info.fill})`);
  return bad;
}
/** Every footprint inside the room (± 0.5; AC-75 (6)). */
async function footprintsInRoom(name: string, p: Placed): Promise<string[]> {
  const { foot } = await shownBoxes(p);
  const rr = roomR(p.view);
  return [...foot].filter(([, f]) => !inside(f, rr)).map(([k]) => `${name}: ${p.path(k)}'s footprint leaves the room`);
}

// ------------------------------------------------------------------------------------------------ hand-built models

const HB = (title: string) => `Pages/Ručně/${title}.md`;
let hbN = 0;
function hbNode(title: string, depth: number, degree: number): GraphNodeDto {
  hbN++;
  return { id: { path: HB(title) }, objectId: `01JBGL0000000000000000H${String(hbN).padStart(3, '0')}`, path: HB(title), title, typeKey: 'page', depth, degree, tagKey: null, color: null } as GraphNodeDto;
}
const link = (a: GraphNodeDto, b: GraphNodeDto): GraphEdgeDto => ({ a: a.id, b: b.id, style: 'link', ways: [{ kind: 'link', from: a.id, key: null }] } as GraphEdgeDto);
/** A result from nodes in R121's order (depth, vault-wide degree descending, sort key) and edges. */
function result(nodes: GraphNodeDto[], edges: GraphEdgeDto[]): GraphResultDto {
  const n = nodes.length;
  return { nodes, edges, total: n, unfiltered: n, hidden: 0, truncated: false, typeCounts: [['page', n]] } as GraphResultDto;
}
/** Sorts non-centre nodes into R121's order and puts the centre first. */
function r121(centre: GraphNodeDto, rest: GraphNodeDto[]): GraphNodeDto[] {
  return [centre, ...[...rest].sort((a, b) => a.depth - b.depth || b.degree - a.degree || ((a.path ?? '') < (b.path ?? '') ? -1 : (a.path ?? '') > (b.path ?? '') ? 1 : 0))];
}

// ================================================================================================ FR-GRP-01 AC-74

test('fr_grp_01_ac74_small_graphs_keep_a_natural_size', async () => {
  const rm = await room(['ringMin', 'RING_MIN_SHARE', 'RING_MIN_LO', 'RING_MIN_HI', 'LABEL_CLEAR', 'boxGap', 'ringClear', 'naturalRadius', 'ringRadii']);
  // R259: the constants and ringMin's examples (D-2947).
  assert.deepEqual([rm.RING_MIN_SHARE, rm.RING_MIN_LO, rm.RING_MIN_HI, rm.LABEL_CLEAR], [0.25, 90, 140, 8], 'R259: RING_MIN_SHARE 0.25, RING_MIN_LO 90, RING_MIN_HI 140, LABEL_CLEAR 8');
  for (const [w, h, want] of [[260, 600, 90], [372, 1250, 93], [452, 600, 113], [900, 640, 140], [412, 915, 103], [360, 800, 90], [915, 412, 103], [212, 600, 90]] as const) {
    assert.ok(Math.abs(call(`ringMin(${w}×${h})`, () => rm.ringMin({ width: w, height: h })) - want) <= 1e-9, `ringMin(${w} × ${h}) = ${want} (R259)`);
  }
  // The box gap (graph.md part six): max(B.l − A.r, A.l − B.r, B.t − A.b, A.t − B.b).
  assert.equal(call('boxGap', () => rm.boxGap({ l: 0, t: 0, r: 10, b: 10 }, { l: 18, t: 4, r: 30, b: 8 })), 8, 'boxGap: 8 px apart across');
  assert.equal(call('boxGap', () => rm.boxGap({ l: 0, t: 0, r: 10, b: 10 }, { l: 5, t: 13, r: 9, b: 20 })), 3, 'boxGap: 3 px apart vertically');
  assert.equal(call('boxGap', () => rm.boxGap({ l: 0, t: 0, r: 10, b: 10 }, { l: 5, t: 5, r: 20, b: 20 })), -5, 'boxGap: overlapping boxes have a negative gap');

  // (3) For every ring graph of AC-75 (1), at each of its sizes, the natural-radius rule with the measure in use.
  const bad: string[] = [];
  for (const [name, get, view] of ringCases()) {
    const p = await place(await get(view), view);
    bad.push(...(await ringProblems(`${name} (${view.name})`, p)));
    // §21.2: the module's own ringClear and naturalRadius agree with the placed ring.
    if (p.info.ring) {
      const fps = p.info.ring.slots.map((k) => p.fp(k));
      if (!call('ringClear', () => rm.ringClear(fps, p.info.ring!.r, p.info.ring!.r, p.fp(p.vm.centre)))) bad.push(`${name} (${view.name}): ringClear holds at the natural radius`);
    }
  }
  assert.deepEqual(bad, [], 'R257 Ring, Natural radius, Caps and Aspect on every ring graph of AC-75 (1)');

  // (4) Growth (hand-built): Střed with n = 1…13 nodes `Bod číslo NN`, on 900 × 640 (full) and 260 × 600 (panel).
  for (const view of [V.full, V.p288]) {
    const rs: number[] = [];
    for (let n = 1; n <= 13; n++) {
      const c = hbNode('Střed', 0, n);
      const ones = Array.from({ length: n }, (_, i) => hbNode(`Bod číslo ${String(i + 1).padStart(2, '0')}`, 1, 1));
      const p = await place(result(r121(c, ones), ones.map((o) => link(c, o))), view);
      assert.ok(p.info.ring, `${view.name}: Střed with ${n}: info.ring is reported`);
      rs.push(p.info.ring!.r);
    }
    // D-2974 (BP-1): r(n) may dip by at most 3 px from one count to the next (12 slots clear slightly tighter than 11).
    for (let i = 1; i < rs.length; i++) assert.ok(rs[i] >= rs[i - 1] - 3 - 1e-6, `${view.name}: r(n) never decreases by more than 3 px (r(${i}) ${rs[i - 1].toFixed(2)}, r(${i + 1}) ${rs[i].toFixed(2)})`);
    const rmin = ringMinOf(view.size);
    assert.ok(Math.abs(rs[0] - rmin) <= 0.5 && Math.abs(rs[1] - rmin) <= 0.5, `${view.name}: r(1) = r(2) = ringMin ${rmin} (got ${rs[0]}, ${rs[1]})`);
    if (view === V.full) assert.ok(rs[12] > 140, `900 × 640: r(13) is above 140, the ring grows with the count (got ${rs[12]})`);
  }

  // (5) Plán at depth 1 in the full view: a circle of the natural radius, Rozpočet at the top, R121's order clockwise,
  // and r below capY.
  const plan = await place(await walk(P.plan, 1), V.full);
  assert.ok(plan.info.ring, 'Plán d1: info.ring');
  const pr = plan.info.ring!;
  assert.ok(Math.abs(pr.rx - pr.ry) <= 1 && Math.abs(pr.rx - pr.r) <= 1, `Plán d1: a circle of the natural radius (rx ${pr.rx}, ry ${pr.ry}, r ${pr.r})`);
  assert.equal(plan.path(pr.slots[0]), nfc(P.rozpocet), 'Plán d1: Rozpočet at the top');
  assert.deepEqual(pr.slots, plan.r.nodes.filter((n) => n.depth === 1).map((n) => plan.key(nodeIdKey(n.id))), 'Plán d1: R121\'s order clockwise');
  assert.ok(pr.r < pr.capY, `Plán d1: r ${pr.r.toFixed(1)} below capY ${pr.capY.toFixed(1)} (the ring no longer reaches the top and bottom)`);
  assert.deepEqual(await ringProblems('Plán d1 (full)', plan), [], 'Plán d1: R257 holds');
}, 120_000);

/** AC-75 (1)'s ring graphs and sizes. */
function ringCases(): [string, (v: View) => Promise<GraphResultDto>, View][] {
  const graphs: [string, (v: View) => Promise<GraphResultDto>][] = [
    ['Plán d1', (v) => walk(P.plan, 1, { cap: v.cap })], ['Plán d2 without Tags', (v) => walk(P.plan, 2, { cap: v.cap, hiddenTypes: ['tag'] })],
    ['#účty d1', (v) => walk(P.ucty, 1, { cap: v.cap })], ['#účty d2', (v) => walk(P.ucty, 2, { cap: v.cap })],
    ['Den d1', (v) => walk(P.den, 1, { cap: v.cap })], ['Den d2', (v) => walk(P.den, 2, { cap: v.cap })], ['Rozpočet d1', (v) => walk(P.rozpocet, 1, { cap: v.cap })],
    ['Paprsek 01 d1', (v) => walk(P.paprsek01, 1, { cap: v.cap })], ['Domácnost d1', (v) => walk(P.domacnost, 1, { cap: v.cap })],
    ['Tři sousedé d1', (v) => walk(P.tri, 1, { cap: v.cap })], ['Přístav d1', (v) => walk(P.pristav, 1, { cap: v.cap })],
  ];
  const out: [string, (v: View) => Promise<GraphResultDto>, View][] = [];
  for (const view of [V.tall, V.p288, V.p480, V.p240, V.full, V.ph412, V.ph360]) for (const [n, g] of graphs) out.push([n, g, view]);
  return out;
}

// ================================================================================================ FR-GRP-01 AC-75

/** AC-75 (3)'s force graphs; the panel's Too many (total > 60) isn't drawn there. */
const FORCE: [string, (cap: number) => Promise<GraphResultDto>][] = [
  ['Rozcestník d1', (cap) => walk(P.rozcestnik, 1, { cap })], ['Rozcestník d2', (cap) => walk(P.rozcestnik, 2, { cap })],
  ['Uzel 01-a d1', (cap) => walk(P.uzel01a, 1, { cap })], ['Uzel 01-a d2', (cap) => walk(P.uzel01a, 2, { cap })], ['Třicítka d1', (cap) => walk(P.tricitka, 1, { cap })],
  ['Plán d2', (cap) => walk(P.plan, 2, { cap })], ['Plán d3', (cap) => walk(P.plan, 3, { cap })], ['Domácnost d2', (cap) => walk(P.domacnost, 2, { cap })],
  ['Souhvězdí d2', (cap) => walk(P.souhvezdi, 2, { cap })],
];
const drawnIn = (v: View, r: GraphResultDto) => !(v.scale === 'panel' && r.total > 60);

/** R257 Fill on a placed force layout; returns problems. */
async function fillProblems(name: string, p: Placed): Promise<string[]> {
  const bad: string[] = [];
  const v = p.view;
  const { marks, labels, shown } = await shownBoxes(p);
  const boxes = [...marks.values(), ...[...shown].map((k) => labels.get(k)!).filter((x) => x && !empty(x))];
  const u = union(boxes);
  const cap = cappedR(v);
  if (v.size.width < 260) {
    if (p.info.fill !== 'capped') bad.push(`${name}: below 260 px the fill is 'capped' (got ${p.info.fill})`);
    const h = (u.b - u.t) / (cap.b - cap.t);
    if (!(h >= 0.8 && u.t >= cap.t - 0.5 && u.b <= cap.b + 0.5)) bad.push(`${name}: height only, ≥ 80 % of the capped room's height and inside it vertically (${h.toFixed(3)}, ${u.t.toFixed(1)}…${u.b.toFixed(1)} in ${cap.t.toFixed(1)}…${cap.b.toFixed(1)})`);
    return bad;
  }
  if (p.info.fill === 'capped') {
    const w = (u.r - u.l) / (cap.r - cap.l), h = (u.b - u.t) / (cap.b - cap.t);
    if (!(w >= 0.8 && h >= 0.8 && inside(u, cap))) bad.push(`${name}: without the fallback the drawing lies inside the capped room and covers ≥ 80 % both ways (${w.toFixed(3)} × ${h.toFixed(3)}, union ${JSON.stringify(u)}, capped ${JSON.stringify(cap)})`);
  } else if (p.info.fill === 'room') {
    const cv: R = { l: 0, t: 0, r: v.size.width, b: v.size.height };
    const w = (u.r - u.l) / v.size.width, h = (u.b - u.t) / v.size.height;
    const m: R = { l: cv.l + v.margin, t: cv.t + v.margin, r: cv.r - v.margin, b: cv.b - v.margin };
    if (!(w >= 0.8 && h >= 0.8 && inside(u, m))) bad.push(`${name}: after the fallback part five's measure (${w.toFixed(3)} × ${h.toFixed(3)} of the canvas, inside the margin ${inside(u, m)})`);
  } else bad.push(`${name}: a fresh force layout reports whether the fallback ran: info.fill 'capped' or 'room' (got ${JSON.stringify(p.info.fill)})`);
  return bad;
}

test('fr_grp_01_ac75_aspect_limit_for_rings_and_force_layouts', async () => {
  const rm = await room(['ASPECT_MAX', 'NARROW_WIDTH', 'cappedRoom', 'roomOf', 'RING_SHARE']);
  assert.deepEqual([rm.ASPECT_MAX, rm.NARROW_WIDTH, rm.RING_SHARE], [1.4, 260, 0.75], 'R259: ASPECT_MAX 1.4, NARROW_WIDTH 260, RING_SHARE 0.75 (a cap share)');
  // R259's capped rooms (canvas coordinates), and the room itself within 1.4 : 1 (§21.2).
  for (const v of [V.full, V.p288, V.tall, V.ph412, V.p240, full(820, 640)]) {
    const got = call(`cappedRoom(${v.name})`, () => rm.cappedRoom(rm.roomOf(v.size, v.margin), v.size) as R);
    const want = cappedR(v);
    assert.ok((['l', 't', 'r', 'b'] as const).every((s) => Math.abs(got[s] - want[s]) <= 0.01), `cappedRoom (${v.name}) = ${JSON.stringify(want)} (got ${JSON.stringify(got)})`);
  }
  const w288 = cappedR(V.p288), wt = cappedR(V.tall), w412 = cappedR(V.ph412);
  assert.ok(Math.abs(w288.r - w288.l - 236) < 0.5 && Math.abs(w288.b - w288.t - 330.4) < 0.5, 'oracle: 236 × 330 at 288 px (R259)');
  assert.ok(Math.abs(wt.r - wt.l - 348) < 0.5 && Math.abs(wt.b - wt.t - 487.2) < 0.5, 'oracle: 348 × 487 in the tall panel (R259)');
  assert.ok(Math.abs(w412.r - w412.l - 364) < 0.5 && Math.abs(w412.b - w412.t - 509.6) < 0.5, 'oracle: 364 × 509 at 412 px (R259)');

  const bad: string[] = [];
  // (1), (5) for rings and (6): every ring graph at every size, incl. 212 px without the width cap.
  for (const [name, get, view] of ringCases()) {
    const p = await place(await get(view), view);
    bad.push(...(await ringProblems(`(1) ${name} (${view.name})`, p)));
    if (view !== V.p240) bad.push(...(await footprintsInRoom(`(6) ${name} (${view.name})`, p)));
  }
  // (2) In the panel at 288 px, Plán and Rozpočet at depth 1 are capped across and taller than 1.4 × rx (AP-2325).
  for (const c of [P.plan, P.rozpocet]) {
    const p = await place(await walk(c, 1, { cap: 60 }), V.p288);
    const ring = p.info.ring;
    if (!ring) { bad.push(`(2) ${c}: info.ring`); continue; }
    if (Math.abs(ring.rx - ring.capX) > 1) bad.push(`(2) ${c} at 288 px: capped across (rx ${ring.rx.toFixed(1)}, capX ${ring.capX.toFixed(1)})`);
    if (!(ring.ry > 1.4 * ring.rx)) bad.push(`(2) ${c} at 288 px: taller than 1.4 × rx (rx ${ring.rx.toFixed(1)}, ry ${ring.ry.toFixed(1)})`);
  }
  // (3) Force layouts in the full view, the tall panel, the panel at 288 and 480 px and on the phone at 412 × 915.
  let forced = 0;
  for (const view of [V.full, V.tall, V.p288, V.p480, V.ph412]) {
    for (const [name, get] of FORCE) {
      const r = await get(view.cap);
      if (!drawnIn(view, r)) continue;
      const what = `(3) ${name} (${view.name})`;
      const p = await place(r, view);
      bad.push(...(await fillProblems(what, p)));
      bad.push(...(await footprintsInRoom(`(6) ${name} (${view.name})`, p)));
      const c = centreOf(p);
      if (!near(c, canvasCentre(view), 0.5)) bad.push(`${what}: the centre pinned at the canvas's centre (${JSON.stringify(c)})`);
      const never = await place(r, view, undefined, { fallback: 'never' });
      const always = await place(r, view, undefined, { fallback: 'always' });
      if (never.info.fill !== 'capped') bad.push(`${what}: fallback 'never' reports 'capped' (got ${never.info.fill})`);
      if (always.info.fill !== 'room') bad.push(`${what}: fallback 'always' reports 'room' (got ${always.info.fill})`);
      if (p.info.fill === 'room') {
        // The fallback runs only when it must: kept in the capped room, a label meets a mark or leaves it. Slice GS (R276;
        // AC-Test-Change approved by the owner): only a label the layout gives room (`lf`) can lose it.
        forced++;
        const { marks, labels, foot } = await shownBoxes(never);
        const cap = cappedR(view);
        const keys = [...marks.keys()];
        const lost = keys.some((a) => !empty(labels.get(a)!) && never.lf(a).lw > 0 && keys.some((b) => a !== b && hit(labels.get(a)!, marks.get(b)!))) || keys.some((k) => !inside(foot.get(k)!, cap));
        if (!lost) bad.push(`${what}: the fallback ran, but 'never' gives no label meeting a mark and no footprint leaving the capped room`);
      }
    }
  }
  console.log(`FR-GRP-01 AC-75 (3): ${forced} force layouts fell back to the room`);
  // (4) The tall panel, Rozcestník at depth 1 (41): unless the fallback ran, at most 487 px tall and centred vertically.
  {
    const p = await place(await walk(P.rozcestnik, 1, { cap: 60 }), V.tall);
    if (p.info.fill === 'capped') {
      const { marks, labels, shown } = await shownBoxes(p);
      const u = union([...marks.values(), ...[...shown].map((k) => labels.get(k)!).filter((x) => x && !empty(x))]);
      if (u.b - u.t > 487.2 + 1) bad.push(`(4) tall Rozcestník d1: at most 487 px tall (got ${(u.b - u.t).toFixed(1)})`);
      // RT-1: "centred vertically on the canvas's centre (± 0.5 px)" read as the capped room it lies in being centred.
      const cap = cappedR(V.tall);
      if (Math.abs((cap.t + cap.b) / 2 - 625) > 0.5 || !inside(u, cap)) bad.push(`(4) tall Rozcestník d1: inside the capped room centred on y = 625 (union ${JSON.stringify(u)})`);
    } else if (p.info.fill !== 'room') bad.push(`(4) tall Rozcestník d1: info.fill 'capped' or 'room' (got ${p.info.fill})`);
  }
  // (5) Below a 260 px canvas (the panel at 240 px): force layouts measured on the height of the capped room.
  for (const [name, get] of FORCE) {
    const r = await get(60);
    if (!drawnIn(V.p240, r)) continue;
    const p = await place(r, V.p240);
    // fillProblems also requires info.fill 'capped' here: below 260 px the fallback never runs (CP-2).
    bad.push(...(await fillProblems(`(5) ${name} (${V.p240.name})`, p)));
  }
  assert.deepEqual(bad, [], 'R257 Aspect, Above 14, Fill, Room and camera (AC-75 (1)…(6))');
}, 600_000);

// ================================================================================================ FR-GRP-01 AC-76

test('fr_grp_01_ac76_heavy_nodes_and_hub_mode', async () => {
  const lay = await glayout(['heavyNodes', 'drawnDegrees', 'forceConfig', 'HEAVY_MIN_LINKS', 'HEAVY_SHARE', 'CHARGE_MAX', 'HUB_LINK', 'LEAF_LINK', 'LEAF_STRENGTH', 'LINK_STRENGTH', 'HUB_ARC_SHARE']);
  assert.deepEqual([lay.HEAVY_MIN_LINKS, lay.HEAVY_SHARE, lay.CHARGE_MAX, lay.HUB_LINK, lay.LEAF_LINK, lay.LEAF_STRENGTH, lay.LINK_STRENGTH, lay.HUB_ARC_SHARE],
    [6, 0.1, 4, 2.5, 0.6, 0.9, 0.6, 2.2], 'R259: HEAVY_MIN_LINKS 6, HEAVY_SHARE 0.1, CHARGE_MAX 4, HUB_LINK 2.5, LEAF_LINK 0.6, LEAF_STRENGTH 0.9, LINK_STRENGTH 0.6, HUB_ARC_SHARE 2.2');
  const heavyPaths = async (r: GraphResultDto, v: View = V.full) => {
    const vm = await model(r, v);
    const byKey = new Map<string, string>(vm.nodes.map((n: any) => [n.key, nodeIdKey(n.node.id)]));
    const deg = call('drawnDegrees', () => lay.drawnDegrees(vm) as Map<string, number>);
    const want = degreesOf(vm);
    assert.deepEqual([...want].filter(([k, d]) => deg.get(k) !== d).map(([k, d]) => `${byKey.get(k)}: ${deg.get(k)} (want ${d})`), [], 'drawnDegrees: the drawn model\'s edges, one per pair, at both ends');
    return { vm, heavy: (call('heavyNodes', () => lay.heavyNodes(vm)) as string[]).map((k) => byKey.get(k)), cfg: call('forceConfig', () => lay.forceConfig(vm, v.opts)) };
  };
  // (1) and (3): the fixture's drawn models.
  const table: [string, () => Promise<GraphResultDto>, string[]][] = [
    ['Domácnost d1', () => walk(P.domacnost, 1), []],
    ['Domácnost d2', () => walk(P.domacnost, 2), ['Zahrada', 'Dílna', 'Knihovna', 'Garáž', 'Kuchyně'].map(D)],
    ['Tři sousedé d1', () => walk(P.tri, 1), []], ['Tři sousedé d2', () => walk(P.tri, 2), []], ['Tři sousedé d3', () => walk(P.tri, 3), []],
    ['Plán d1', () => walk(P.plan, 1), []], ['Plán d2', () => walk(P.plan, 2), [P.rozpocet, P.zapis]], ['Plán d3', () => walk(P.plan, 3), [P.rozpocet, P.zapis]],
    ['Plán d2 without Tags', () => walk(P.plan, 2, { hiddenTypes: ['tag'] }), []],
    ['#účty d2', () => walk(P.ucty, 2), [P.plan, P.rozpocet]], ['Den d1', () => walk(P.den, 1), []], ['Den d2', () => walk(P.den, 2), [P.plan]],
    ['Rozcestník d1', () => walk(P.rozcestnik, 1), []], ['Rozcestník d2', () => walk(P.rozcestnik, 2), []], ['Široký d1', () => walk(P.siroky, 1), []],
    ['Uzel 01-a d1', () => walk(P.uzel01a, 1), []], ['Uzel 01-a d2', () => walk(P.uzel01a, 2), []], ['Paprsek 01 d1', () => walk(P.paprsek01, 1), []],
    ['Třicítka d1', () => walk(P.tricitka, 1), []],
    ['Souhvězdí d1', () => walk(P.souhvezdi, 1), []],
    ['Souhvězdí d2', () => walk(P.souhvezdi, 2), Array.from({ length: 10 }, (_, i) => `Pages/Souhvězdí/Hvězda ${String(i + 1).padStart(2, '0')}.md`)],
    ['Přístav d1', () => walk(P.pristav, 1), [P.kotva, P.majak]],
  ];
  const sizes: Record<string, number> = { 'Domácnost d1': 8, 'Domácnost d2': 47, 'Plán d2 without Tags': 14, 'Souhvězdí d2': 150, 'Přístav d1': 12, 'Den d2': 11 };
  for (const [name, get, want] of table) {
    const r = await get();
    if (sizes[name]) assert.equal(r.nodes.length, sizes[name], `setup: ${name} has ${sizes[name]} drawn nodes`);
    const { heavy, cfg, vm } = await heavyPaths(r);
    // Heavy nodes are returned in the sorted order (drawn degree descending, ties R121); compare as sets where the
    // table lists them by name, and the exact order against the oracle.
    assert.deepEqual([...heavy].sort(), want.map(nfc).sort(), `(1) ${name}: heavy = ${JSON.stringify(want)}`);
    const byKey = new Map<string, string>(vm.nodes.map((n: any) => [n.key, nodeIdKey(n.node.id)]));
    assert.deepEqual(heavy, heavyOracle(vm).map((k) => byKey.get(k)), `(1) ${name}: in the order drawn degree descending, ties by R121's order`);
    assert.equal(cfg.hubMode, want.length > 0, `(3) ${name}: hub mode ${want.length > 0 ? 'on' : 'off'} (D-2954)`);
    assert.deepEqual((cfg.heavy as string[]).map((k) => byKey.get(k)), heavy, `(3) ${name}: forceConfig.heavy = heavyNodes`);
  }
  // (2) Hand-built: q for N = 2, 11, 12, 21, 22, 150 (a clique of K nodes of drawn degree ≥ 6 shows q).
  const quota = async (N: number, K: number) => {
    const c = hbNode('Střed', 0, N - 1);
    const core = Array.from({ length: K }, (_, i) => hbNode(`Uzel ${String(i + 1).padStart(3, '0')}`, 1, 100 - i));
    const rest = Array.from({ length: N - 1 - K }, (_, i) => hbNode(`List ${String(i + 1).padStart(3, '0')}`, 1, 1));
    const edges = [...core, ...rest].map((x) => link(c, x));
    for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) edges.push(link(core[i], core[j]));
    const { heavy } = await heavyPaths(result(r121(c, [...core, ...rest]), edges));
    return heavy;
  };
  assert.deepEqual(await quota(2, 0), [], '(2) N = 2: nothing heavy (q = 1, no drawn degree ≥ 6)');
  for (const [N, q, K] of [[11, 1, 6], [12, 2, 6], [21, 2, 6], [22, 3, 6], [150, 15, 17]] as const) {
    const h = await quota(N, K);
    assert.equal(h.length, q, `(2) N = ${N}: q = ${q} (${K} nodes of drawn degree ≥ 6, ${h.length} heavy)`);
    assert.deepEqual(h, Array.from({ length: q }, (_, i) => HB(`Uzel ${String(i + 1).padStart(3, '0')}`)), `(2) N = ${N}: the first ${q} in R121's order`);
  }
  {
    // N = 32 (q = 4): a, b, c, d, e with drawn degrees 9, 8, 7, 7, 7 in R121's order; e loses the tie.
    const c = hbNode('Střed', 0, 18);
    const five = ['a', 'b', 'c', 'd', 'e'].map((t, i) => hbNode(t, 1, [9, 8, 7, 7, 7][i]));
    const extra = [4, 3, 2, 2, 2];
    const leaves: GraphNodeDto[] = [];
    const edges = five.map((x) => link(c, x));
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) edges.push(link(five[i], five[j]));
    five.forEach((x, i) => { for (let j = 0; j < extra[i]; j++) { const l = hbNode(`${x.title}-list ${j + 1}`, 2, 1); leaves.push(l); edges.push(link(x, l)); } });
    const fill = Array.from({ length: 32 - 1 - 5 - leaves.length }, (_, i) => hbNode(`Výplň ${String(i + 1).padStart(2, '0')}`, 1, 1));
    for (const f of fill) edges.push(link(c, f));
    const r = result(r121(c, [...five, ...fill, ...leaves]), edges);
    assert.equal(r.nodes.length, 32, 'setup: N = 32');
    const { heavy } = await heavyPaths(r);
    assert.deepEqual(heavy, ['a', 'b', 'c', 'd'].map((t) => HB(t)), '(2) heavy = a, b, c, d (e loses the tie by R121\'s order)');
  }
  for (const [links, want] of [[5, false], [6, true]] as const) {
    // N = 12 (q = 2): a node inside the quota with 5 or 6 drawn links.
    const c = hbNode('Střed', 0, 11);
    const a = hbNode('Kandidát', 1, links);
    const mine = Array.from({ length: links - 1 }, (_, i) => hbNode(`Kandidát-list ${i + 1}`, 2, 1));
    const fill = Array.from({ length: 12 - 2 - mine.length }, (_, i) => hbNode(`Ostatní ${String(i + 1).padStart(2, '0')}`, 1, 1));
    const edges = [link(c, a), ...mine.map((m) => link(a, m)), ...fill.map((f) => link(c, f))];
    const { heavy } = await heavyPaths(result(r121(c, [a, ...fill, ...mine]), edges));
    assert.deepEqual(heavy, want ? [HB('Kandidát')] : [], `(2) a node inside the quota with ${links} drawn links is ${want ? '' : 'not '}heavy`);
  }
  {
    // N = 31 (q = 3): the centre with drawn degree 30 takes no place in q.
    const c = hbNode('Střed', 0, 30);
    const core = Array.from({ length: 6 }, (_, i) => hbNode(`Jádro ${i + 1}`, 1, 20 - i));
    const rest = Array.from({ length: 24 }, (_, i) => hbNode(`Okraj ${String(i + 1).padStart(2, '0')}`, 1, 1));
    const edges = [...core, ...rest].map((x) => link(c, x));
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) edges.push(link(core[i], core[j]));
    const { heavy } = await heavyPaths(result(r121(c, [...core, ...rest]), edges));
    assert.deepEqual(heavy, [1, 2, 3].map((i) => HB(`Jádro ${i}`)), '(2) a centre with drawn degree 30 is never heavy and takes no place in q');
  }
  // (4) The forces in hub mode: Domácnost at depth 2 with the full view's options and with the panel's.
  for (const v of [V.full, V.p288]) {
    const { vm, cfg } = await heavyPaths(await walk(P.domacnost, 2, { cap: v.cap }), v);
    const byKey = new Map<string, string>(vm.nodes.map((n: any) => [n.key, nodeIdKey(n.node.id)]));
    const keyOf = new Map<string, string>([...byKey].map(([k, p]) => [p, k]));
    assert.equal(cfg.distance, v.distance, `(4) ${v.name}: distance ${v.distance}`);
    assert.equal(cfg.charge, v.charge, `(4) ${v.name}: charge ${v.charge}`);
    const strength = (name: string, f: number) => {
      const got = cfg.strength.get(keyOf.get(nfc(D(name))));
      assert.ok(typeof got === 'number' && Math.abs(got - v.charge * f) <= 1e-6 * Math.abs(v.charge * f), `(4) ${v.name}: ${name}'s strength charge × ${f.toFixed(3)} (got ${got})`);
    };
    for (const h of ['Zahrada', 'Dílna', 'Knihovna']) strength(h, Math.sqrt(11));
    strength('Garáž', Math.sqrt(10)); strength('Kuchyně', 3); strength('Domácnost', Math.sqrt(7)); strength('Katalog', Math.sqrt(3));
    strength('Bylinky', Math.sqrt(2)); strength('Nářadí', Math.sqrt(2)); strength('Adresa', 1); strength('Zahrada 01', 1);
    const linkOf = (x: string, y: string) => (cfg.links as { a: string; b: string; distance: number; strength: number }[]).find((l) => {
      const a = byKey.get(l.a), b = byKey.get(l.b);
      return (a === nfc(D(x)) && b === nfc(D(y))) || (a === nfc(D(y)) && b === nfc(D(x)));
    });
    const expectLink = (x: string, y: string, dist: number, s: number) => {
      const l = linkOf(x, y);
      assert.ok(l && Math.abs(l.distance - dist) <= 1e-6 && Math.abs(l.strength - s) <= 1e-9, `(4) ${v.name}: ${x}–${y} at ${dist} px, strength ${s} (got ${JSON.stringify(l)})`);
    };
    for (const h of HUBS) expectLink('Domácnost', h, 2.5 * v.distance, 0.6);
    expectLink('Zahrada', 'Kuchyně', 2.5 * v.distance, 0.6); expectLink('Dílna', 'Garáž', 2.5 * v.distance, 0.6);
    for (const h of HUBS) for (let i = 1; i <= LEAVES[h]; i++) expectLink(h, `${h} ${String(i).padStart(2, '0')}`, 0.6 * v.distance, 0.9);
    expectLink('Domácnost', 'Adresa', 0.6 * v.distance, 0.9); expectLink('Domácnost', 'Klíče', 0.6 * v.distance, 0.9);
    for (const [x, y] of [['Bylinky', 'Zahrada'], ['Bylinky', 'Kuchyně'], ['Nářadí', 'Dílna'], ['Nářadí', 'Garáž'], ['Katalog', 'Knihovna'], ['Katalog', 'Dílna'], ['Katalog', 'Garáž']]) expectLink(x, y, v.distance, 0.6);
    assert.equal(cfg.links.length, 52, `(4) ${v.name}: one link per drawn edge (52)`);
  }
  // (6) Hub room (hand-built): two heavy depth-1 nodes with 1-character titles on 360 × 540 with the full view's options.
  {
    const c = hbNode('S', 0, 5);
    const A = hbNode('Á', 1, 6), B = hbNode('Ý', 1, 6);
    const ones = ['Č', 'Ř', 'Š'].map((t) => hbNode(t, 1, 1));
    const la = ['a', 'b', 'c', 'd'].map((t) => hbNode(t, 2, 1)), lb = ['e', 'f', 'g', 'h'].map((t) => hbNode(t, 2, 1));
    const edges = [A, B, ...ones].map((x) => link(c, x)).concat([link(A, B)], la.map((x) => link(A, x)), lb.map((x) => link(B, x)));
    const r = result(r121(c, [A, B, ...ones, ...la, ...lb]), edges);
    assert.equal(r.nodes.length, 14, 'setup: 14 drawn nodes (q = 2)');
    const p = await place(r, full(360, 540));
    assert.deepEqual(p.info.heavy.map(p.path).sort(), [HB('Á'), HB('Ý')].sort(), '(6) Á and Ý are heavy');
    assert.ok(p.info.ring, '(6) info.ring');
    assert.ok(p.info.ring!.r >= (2 * 308) / (2 * Math.PI) - 0.5, `(6) r ≥ 2 × 308 / 2π = 98.0 although ringMin is 90 (got ${p.info.ring!.r})`);
    const fit = ringFit(p.pos, centreOf(p), p.info.ring!.slots);
    assert.ok(fit.rx >= 97.5 && fit.ry >= 97.5, `(6) the drawn ring has radii ≥ 98.0 (± 0.5): ${fit.rx.toFixed(2)}, ${fit.ry.toFixed(2)}`);
  }
  // (7) L2: random drawn models of 2…150 nodes, random degrees, a random R121 order.
  const gm = await gmodel();
  const caseArb = fc.record({ n: fc.integer({ min: 2, max: 150 }), ones: fc.integer({ min: 1, max: 149 }), extra: fc.array(fc.tuple(fc.nat(), fc.nat()), { maxLength: 400 }), deg: fc.array(fc.nat({ max: 50 }), { minLength: 150, maxLength: 150 }), parent: fc.array(fc.nat(), { minLength: 150, maxLength: 150 }) });
  for (const seed of SEEDS) {
    holds(seed, () => fc.assert(fc.property(caseArb, (c) => {
      const k1 = Math.min(c.ones, c.n - 1);
      const mk = (i: number, depth: number): GraphNodeDto => ({ id: { path: `Pages/L2/N${String(i).padStart(3, '0')}.md` }, objectId: `01JBGL0000000000000000L${String(i).padStart(3, '0')}`, path: `Pages/L2/N${String(i).padStart(3, '0')}.md`, title: `N${i}`, typeKey: 'page', depth, degree: c.deg[i], tagKey: null, color: null } as GraphNodeDto);
      const centre = mk(0, 0);
      const rest = Array.from({ length: c.n - 1 }, (_, i) => mk(i + 1, i + 1 <= k1 ? 1 : 2));
      const ones = rest.filter((x) => x.depth === 1);
      const edges: GraphEdgeDto[] = [];
      const pairs = new Set<string>();
      const add = (a: GraphNodeDto, b: GraphNodeDto) => { const k = (a.path ?? '') < (b.path ?? '') ? `${a.path}|${b.path}` : `${b.path}|${a.path}`; if (a !== b && !pairs.has(k)) { pairs.add(k); edges.push(link(a, b)); } };
      for (const o of ones) add(centre, o);
      rest.filter((x) => x.depth === 2).forEach((x, i) => add(ones[c.parent[i] % ones.length], x));
      for (const [i, j] of c.extra) add(rest[i % rest.length], rest[j % rest.length]);
      const r = result(r121(centre, rest), edges);
      const vm = gm.buildModel(r, { sizeByLinks: true, scale: 'full' });
      const heavy = lay.heavyNodes(vm) as string[];
      const d = degreesOf(vm);
      const N = vm.nodes.length, q = Math.max(1, Math.ceil(0.1 * (N - 1)));
      if (heavy.length > q) throw new Error(`N = ${N}: ${heavy.length} heavy > q ${q}`);
      if (heavy.includes(vm.centre)) throw new Error(`N = ${N}: the centre is heavy`);
      for (const k of heavy) if (d.get(k)! < 6) throw new Error(`N = ${N}: ${k} heavy with drawn degree ${d.get(k)}`);
      const order = (vm.nodes as any[]).map((x, i) => ({ k: x.key as string, i })).filter((x) => x.k !== vm.centre).sort((a, b) => d.get(b.k)! - d.get(a.k)! || a.i - b.i).map((x) => x.k);
      const hs = new Set(heavy);
      const lastHeavy = Math.max(-1, ...heavy.map((k) => order.indexOf(k)));
      for (let i = 0; i < lastHeavy; i++) if (!hs.has(order[i])) throw new Error(`N = ${N}: ${order[i]} (not heavy) comes before a heavy node`);
      if (JSON.stringify(heavy) !== JSON.stringify(heavyOracle(vm))) throw new Error(`N = ${N}: heavy ${JSON.stringify(heavy)} ≠ R258's ${JSON.stringify(heavyOracle(vm))}`);
      return true;
    }), { seed, numRuns: RUNS, endOnFailure: true }));
  }
}, 120_000);

// ================================================================================================ FR-GRP-01 AC-77

/** AC-77 (a)…(c) and (4) on Domácnost at depth 2; returns problems. */
function hubProblems(name: string, p: Placed, o: { apart: boolean; distance: number; panel?: boolean }): string[] {
  const bad: string[] = [];
  const at = (n: string) => p.pos.get(p.key(D(n)))!;
  const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  if (o.apart) {
    for (let i = 0; i < HUBS.length; i++) for (let j = i + 1; j < HUBS.length; j++) {
      const d = dist(at(HUBS[i]), at(HUBS[j]));
      if (d < 1.5 * o.distance) bad.push(`${name} (a): ${HUBS[i]}–${HUBS[j]} ${d.toFixed(1)} px apart (< ${1.5 * o.distance})`);
    }
  }
  for (const h of HUBS) for (let i = 1; i <= LEAVES[h]; i++) {
    const leaf = `${h} ${String(i).padStart(2, '0')}`;
    const own = dist(at(leaf), at(h));
    const other = HUBS.filter((x) => x !== h).find((x) => dist(at(leaf), at(x)) <= own);
    if (other) bad.push(`${name} (b): ${leaf} is nearer ${other} than its own hub ${h}`);
  }
  const zk = dist(at('Zahrada'), at('Kuchyně'));
  if (!(dist(at('Bylinky'), at('Zahrada')) < zk && dist(at('Bylinky'), at('Kuchyně')) < zk)) bad.push(`${name} (c): Bylinky nearer Zahrada and Kuchyně than they are to each other`);
  const dg = dist(at('Dílna'), at('Garáž'));
  if (!(dist(at('Nářadí'), at('Dílna')) < dg && dist(at('Nářadí'), at('Garáž')) < dg)) bad.push(`${name} (c): Nářadí nearer Dílna and Garáž than they are to each other`);
  const three = ['Knihovna', 'Dílna', 'Garáž'];
  const closest = Math.min(dist(at(three[0]), at(three[1])), dist(at(three[0]), at(three[2])), dist(at(three[1]), at(three[2])));
  // D-2975 (BP-2): in the panels the fallback's stretch can make Katalog's three-hub rule unreachable: printed, not required.
  if (o.panel) { for (const h of three) if (!(dist(at('Katalog'), at(h)) < closest)) console.log(`FR-GRP-01 AC-77 (c), printed: ${name}: Katalog ${dist(at('Katalog'), at(h)).toFixed(1)} from ${h}, closest two ${closest.toFixed(1)}`); }
  else for (const h of three) if (!(dist(at('Katalog'), at(h)) < closest)) bad.push(`${name} (c): Katalog nearer ${h} (${dist(at('Katalog'), at(h)).toFixed(1)}) than the closest two of the three (${closest.toFixed(1)})`);
  // (4) the hub ring: Dílna directly above, then Knihovna, Zahrada, Garáž, Kuchyně clockwise.
  bad.push(...clockwise(name, p, ['Dílna', 'Knihovna', 'Zahrada', 'Garáž', 'Kuchyně'].map(D)));
  return bad;
}
/** The first is directly above the centre and the angles run clockwise in the given order (R258 Hub ring). */
function clockwise(name: string, p: Placed, paths: string[]): string[] {
  const bad: string[] = [];
  const c = centreOf(p);
  if (!near(c, canvasCentre(p.view), 0.5)) bad.push(`${name} (4): the centre at the canvas's centre (${JSON.stringify(c)})`);
  const pts = paths.map((x) => p.pos.get(p.key(x))!);
  if (!(Math.abs(pts[0].x - c.x) <= 1 && pts[0].y < c.y)) bad.push(`${name} (4): ${paths[0]} directly above the centre (|x − cx| ≤ 1, y < cy): ${JSON.stringify(pts[0])} vs ${JSON.stringify(c)}`);
  const a0 = deg(Math.atan2(pts[0].y - c.y, pts[0].x - c.x));
  const rel = pts.map((q) => (deg(Math.atan2(q.y - c.y, q.x - c.x)) - a0 + 360) % 360);
  for (let i = 1; i < rel.length; i++) if (!(rel[i] > rel[i - 1])) bad.push(`${name} (4): ${paths[i]} follows ${paths[i - 1]} clockwise (${rel.map((x) => x.toFixed(1)).join(', ')})`);
  return bad;
}
async function marksApart(name: string, p: Placed): Promise<string[]> {
  const { marks } = await shownBoxes(p);
  const ks = [...marks.keys()];
  const bad: string[] = [];
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
    const g = gapOf(marks.get(ks[i])!, marks.get(ks[j])!);
    if (g < 2 - 1e-6) bad.push(`${name}: marks ${p.path(ks[i])} / ${p.path(ks[j])} ${g.toFixed(2)} px apart (< 2, AC-54)`);
  }
  return bad;
}

test('fr_grp_01_ac77_hubs_keep_apart', async () => {
  const bad: string[] = [];
  for (const [view, apart] of [[V.full, true], [V.tall, true], [V.p288, false], [V.ph412, false], [V.ph360, false]] as const) {
    const r = await walk(P.domacnost, 2, { cap: view.cap });
    assert.equal(r.nodes.length, 47, `setup: Domácnost d2 has 47 drawn nodes (${view.name})`);
    const p = await place(r, view);
    if (!p.info.hubMode) bad.push(`${view.name}: hub mode on`);
    const hr = p.info.hubRing;
    const order = ['Dílna', 'Knihovna', 'Zahrada', 'Garáž', 'Kuchyně'].map((x) => p.key(D(x)));
    if (!hr) bad.push(`${view.name}: info.hubRing is reported (h = 5)`);
    else {
      if (JSON.stringify(hr.slots) !== JSON.stringify(order)) bad.push(`${view.name}: the hub ring's slots Dílna, Knihovna, Zahrada, Garáž, Kuchyně (got ${JSON.stringify(hr.slots.map(p.path))})`);
      // R = min(R_h, capX', capY') (CP-3): the caps on the capped room for the hubs' footprints, × 0.75. Slice GS (R276,
      // D-3401; AC-Test-Change approved by the owner): the hubs are dots (47 drawn), so their mark boxes alone (`lf`).
      const cap = cappedR(view);
      const fps = order.map((k) => p.lf(k));
      const capX = ((cap.r - cap.l) / 2 - Math.max(...fps.map((f) => Math.max(f.w, f.lw))) / 2) * 0.75;
      const capY = ((cap.b - cap.t) / 2 - Math.max(...fps.map((f) => Math.max(f.top, f.bottom + f.lbelow)))) * 0.75;
      const Rh = Math.max(ringMinOf(view.size), (5 * 2.2 * view.distance) / (2 * Math.PI));
      const want = Math.min(Rh, Math.max(0, capX), Math.max(0, capY));
      if (Math.abs(hr.radius - want) > 0.5) bad.push(`${view.name}: the hub ring's radius min(R_h ${Rh.toFixed(1)}, capX' ${capX.toFixed(1)}, capY' ${capY.toFixed(1)}) = ${want.toFixed(1)} (got ${hr.radius})`);
    }
    bad.push(...hubProblems(view.name, p, { apart, distance: view.distance, panel: view === V.tall || view === V.p288 }));
    bad.push(...(await marksApart(`${view.name} (4)`, p)));
    // (6) two layouts at one size: the same positions (± 0.01).
    const again = await place(r, view);
    const moved = [...p.pos].filter(([k, q]) => !near(q, again.pos.get(k), 0.01)).map(([k]) => p.path(k));
    if (moved.length) bad.push(`${view.name} (6): ${moved.length} nodes differ on a second layout (${moved.slice(0, 3).join(', ')})`);
  }
  // (5) Souhvězdí at depth 2 in the full view: Hvězda 02 directly above, the ten hubs clockwise in R121's order.
  {
    const r = await walk(P.souhvezdi, 2);
    assert.equal(r.nodes.length, 150, 'setup: Souhvězdí d2 has 150 drawn nodes');
    const p = await place(r, V.full);
    const hv = (n: number) => `Pages/Souhvězdí/Hvězda ${String(n).padStart(2, '0')}.md`;
    const order = [2, 3, 4, 5, 6, 7, 8, 9, 1, 10].map(hv);
    bad.push(...clockwise('Souhvězdí d2', p, order));
    bad.push(...(await marksApart('Souhvězdí d2', p)));
    if (!p.info.hubRing || JSON.stringify(p.info.hubRing.slots.map(p.path)) !== JSON.stringify(order.map(nfc))) bad.push(`Souhvězdí d2: the hub ring's slots in R121's order (got ${JSON.stringify(p.info.hubRing?.slots.map(p.path))})`);
    const at = (x: string) => p.pos.get(p.key(x))!;
    const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
    let minHub = Infinity, wrong = 0;
    for (let i = 1; i <= 10; i++) for (let j = i + 1; j <= 10; j++) minHub = Math.min(minHub, d(at(hv(i)), at(hv(j))));
    for (let nn = 1; nn <= 10; nn++) for (let mm = 1; mm <= 13; mm++) {
      const leaf = at(`Pages/Souhvězdí/Hvězda ${String(nn).padStart(2, '0')}-${String(mm).padStart(2, '0')}.md`);
      const own = d(leaf, at(hv(nn)));
      if ([...Array(10).keys()].some((i) => i + 1 !== nn && d(leaf, at(hv(i + 1))) <= own)) wrong++;
    }
    console.log(`FR-GRP-01 AC-77 (5), printed: Souhvězdí d2 closest hubs ${minHub.toFixed(1)} px (1.5 × distance = 210), ${wrong} of 130 leaves nearer another hub`);
  }
  assert.deepEqual(bad, [], 'AC-77 (a) in the full view and the tall panel, (b), (c), (4), (5), (6) at every view\'s size');
}, 300_000);

// ================================================================================================ FR-GRP-01 AC-78

type Golden = { source: string; cases: { graph: string; centre: string; depth: 1 | 2 | 3; view: 'full' | 'panel'; size: Size; cap: number; opts: Record<string, unknown>; nodes: number; edges: number; positions: Record<string, [number, number]> }[]; skipped: unknown[] };

test('fr_grp_01_ac78_no_heavy_node_keeps_the_old_forces', async () => {
  const lay = await glayout(['forceConfig']);
  const mk = await gmarks();
  // (1) The force configuration of every no-heavy graph above 14 is 0.13.1's.
  for (const v of [V.full, V.p288]) {
    for (const [name, centre, depth] of [['Rozcestník d1', P.rozcestnik, 1], ['Rozcestník d2', P.rozcestnik, 2], ['Široký d1', P.siroky, 1], ['Uzel 01-a d1', P.uzel01a, 1], ['Uzel 01-a d2', P.uzel01a, 2], ['Třicítka d1', P.tricitka, 1]] as const) {
      const vm = await model(await walk(centre, depth, { cap: 150 }), v);
      const cfg = call(`forceConfig(${name})`, () => lay.forceConfig(vm, v.opts));
      const what = `(1) ${name} (${v.name})`;
      assert.equal(cfg.hubMode, false, `${what}: hub mode off`);
      assert.deepEqual(cfg.heavy, [], `${what}: no heavy node`);
      assert.equal(cfg.links.length, vm.edges.length, `${what}: one link per drawn edge, in the model's edge order`);
      const offLinks = (cfg.links as any[]).filter((l) => l.distance !== v.distance || l.strength !== 0.6);
      assert.deepEqual(offLinks.slice(0, 3), [], `${what}: every link at distance ${v.distance} and strength 0.6`);
      const offNodes = vm.nodes.filter((n: any) => cfg.strength.get(n.key) !== v.charge).map((n: any) => n.key);
      assert.deepEqual(offNodes.slice(0, 3), [], `${what}: every node's strength is charge ${v.charge}`);
      const offCollide = vm.nodes.filter((n: any) => Math.abs(cfg.collide.get(n.key) - mk.collideRadius(n, v.scale)) > 1e-9).map((n: any) => n.key);
      assert.deepEqual(offCollide.slice(0, 3), [], `${what}: collide radii collideRadius(n, scale), unchanged`);
      assert.ok(Number.isInteger(cfg.ticks) && cfg.ticks > 0, `${what}: a tick count (${cfg.ticks})`);
    }
  }
  // (2) The 0.13.1 golden positions on canvases whose capped room equals the room (AP-2330, D-2965; §21.8).
  const g = JSON.parse(readFileSync(join(REPO, 'tests/fixtures/vaults/graph-hubs/expected/layout-0131.json'), 'utf8')) as Golden;
  assert.equal(g.source, '700f9ec9', 'setup: the golden file is 700f9ec9\'s');
  assert.equal(g.cases.length, 10, 'setup: 10 golden cases');
  const gm = await gmodel();
  const fg = await fakeGraph();
  for (const c of g.cases) {
    const what = `(2) ${c.graph} d${c.depth} ${c.view} ${c.size.width}×${c.size.height}`;
    const r = call('graphNeighbourhood', () => fg.graphNeighbourhood(base(), { centre: nfc(c.centre), depth: c.depth, hiddenTypes: [], cap: c.cap, showAll: false }, BIN) as GraphResultDto);
    const vm = call('buildModel', () => gm.buildModel(r, { sizeByLinks: true, scale: c.view }));
    assert.equal(vm.nodes.length, c.nodes, `${what}: ${c.nodes} nodes`);
    const out = call(`layoutWithInfo ${what}`, () => lay.layoutWithInfo(vm, c.size, undefined, c.opts));
    assert.ok(out && out.positions instanceof Map, `${what}: layoutWithInfo returns positions`);
    const off: string[] = [];
    for (const n of vm.nodes) {
      const want = c.positions[nodeIdKey(n.node.id)];
      const got = out.positions.get(n.key);
      if (!want || !got || Math.abs(got.x - want[0]) > 0.01 || Math.abs(got.y - want[1]) > 0.01) off.push(`${nodeIdKey(n.node.id)}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`);
    }
    assert.deepEqual(off.slice(0, 5), [], `${what}: every position equals 0.13.1's (± 0.01 px)`);
    assert.equal(out.info.hubMode, false, `${what}: info.hubMode false`);
    assert.equal(out.info.fill, 'capped', `${what}: info.fill 'capped' (the capped room is the room)`);
  }
  // (3) In hub mode only R258's rules change the forces: Plán–Shrnutí on Plán at depth 2 stays at distance and 0.6.
  {
    const vm = await model(await walk(P.plan, 2), V.full);
    const cfg = call('forceConfig(Plán d2)', () => lay.forceConfig(vm, {}));
    assert.equal(cfg.hubMode, true, '(3) Plán d2: hub mode on');
    const byKey = new Map<string, string>(vm.nodes.map((n: any) => [n.key, nodeIdKey(n.node.id)]));
    const l = (cfg.links as any[]).find((x) => new Set([byKey.get(x.a), byKey.get(x.b)]).has(nfc(P.plan)) && new Set([byKey.get(x.a), byKey.get(x.b)]).has(nfc(P.shrnuti)));
    assert.ok(l && l.distance === 140 && l.strength === 0.6, `(3) Plán–Shrnutí at 140 px, strength 0.6 (got ${JSON.stringify(l)})`);
  }
}, 300_000);

// ================================================================================================ FR-GRP-01 AC-79

test('fr_grp_01_ac79_live_updates_and_resizes_on_the_new_layout', async () => {
  const bad: string[] = [];
  /** A ring re-spaced with `previous` sits on a fresh layout's ring (radii, slots, pins; ± 1 px). */
  const sameRing = (name: string, live: Placed, fresh: Placed) => {
    if (!fresh.info.ring) { bad.push(`${name}: the fresh layout reports info.ring`); return; }
    const slots = fresh.info.ring.slots;
    if (!live.info.ring || JSON.stringify(live.info.ring.slots) !== JSON.stringify(slots)) bad.push(`${name}: the live ring takes the fresh slots (${JSON.stringify(live.info.ring?.slots.map(live.path))} vs ${JSON.stringify(slots.map(fresh.path))})`);
    for (const k of [live.vm.centre, ...slots]) if (!near(live.pos.get(k), fresh.pos.get(k), 1)) bad.push(`${name}: ${live.path(k)} at the fresh layout's place (± 1 px): ${JSON.stringify(live.pos.get(k))} vs ${JSON.stringify(fresh.pos.get(k))}`);
    if (!near(centreOf(live), canvasCentre(live.view), 0.5)) bad.push(`${name}: the centre stays at the canvas's centre`);
  };
  // (1) Domácnost at depth 1, full view and panel at 288 px: Sklep joins, then leaves.
  const withSklep = withLine(vault(), P.sklep, 'Viz [[Domácnost]].');
  for (const v of [V.full, V.p288]) {
    const before = await place(await walk(P.domacnost, 1, { cap: v.cap }), v);
    const r8 = await walk(P.domacnost, 1, { cap: v.cap, files: withSklep });
    assert.equal(r8.nodes.length, 9, `setup: Domácnost d1 with Sklep has 9 nodes (${v.name})`);
    const live = await place(r8, v, before.pos);
    const fresh = await place(r8, v);
    sameRing(`(1) ${v.name} + Sklep`, live, fresh);
    const want = ['Dílna', 'Knihovna', 'Zahrada', 'Garáž', 'Kuchyně'].map(D).concat([P.sklep, D('Adresa'), D('Klíče')]).map(nfc);
    if (JSON.stringify(fresh.info.ring?.slots.map(fresh.path)) !== JSON.stringify(want)) bad.push(`(1) ${v.name}: 8 at 45° in the order ${want.join(', ')} (got ${JSON.stringify(fresh.info.ring?.slots.map(fresh.path))})`);
    const back = await place(await walk(P.domacnost, 1, { cap: v.cap }), v, live.pos);
    sameRing(`(1) ${v.name} − Sklep`, back, await place(await walk(P.domacnost, 1, { cap: v.cap }), v));
  }
  // (2) Plán at depth 1: Osamělá joins; the ring of 10 at 36° on a fresh layout's radii (full view and panel).
  const withOsamela = withLine(vault(), P.osamela, 'Viz [[Plán čtvrtletí]].');
  for (const v of [V.full, V.p288]) {
    const before = await place(await walk(P.plan, 1, { cap: v.cap }), v);
    const r10 = await walk(P.plan, 1, { cap: v.cap, files: withOsamela });
    assert.equal(r10.nodes.filter((n) => n.depth === 1).length, 10, 'setup: 10 depth-1 nodes with Osamělá');
    sameRing(`(2) ${v.name} Plán + Osamělá`, await place(r10, v, before.pos), await place(r10, v));
  }
  // (3) Den at depth 2: Osamělá joins depth 1; kept deeper nodes (AP-2327).
  {
    const v = V.full;
    const before = await place(await walk(P.den, 2), v);
    const rn = await walk(P.den, 2, { files: withLine(vault(), P.osamela, 'Viz [[2026-10-07]].') });
    const live = await place(rn, v, before.pos);
    const fresh = await place(rn, v);
    sameRing('(3) Den d2 + Osamělá', live, fresh);
    const order = fresh.info.ring?.slots.map(fresh.path);
    if (JSON.stringify(order) !== JSON.stringify([P.plan, P.nakup, P.osamela].map(nfc))) bad.push(`(3) the ring Plán, Nákup, Osamělá at −90°, 30°, 150° (got ${JSON.stringify(order)})`);
    const ring = fresh.info.ring;
    if (ring) {
      const c = centreOf(live);
      const rm = await room(['footRect']);
      const ringFoot = ring.slots.map((k) => rm.footRect(live.pos.get(k), live.fp(k)) as R);
      for (const n of live.vm.nodes.filter((x: any) => x.node.depth >= 2)) {
        const q = live.pos.get(n.key)!;
        if (((q.x - c.x) / ring.rx) ** 2 + ((q.y - c.y) / ring.ry) ** 2 <= 1) bad.push(`(3) ${live.path(n.key)} outside the new ellipse`);
        const old = before.pos.get(n.key);
        if (!old) continue;
        const outside = ((old.x - c.x) / ring.rx) ** 2 + ((old.y - c.y) / ring.ry) ** 2 > 1;
        const oldFoot = rm.footRect(old, live.fp(n.key)) as R;
        const clear = ringFoot.every((f) => gapOf(oldFoot, f) >= 8);
        if (outside && clear && !near(q, old, 0.5)) bad.push(`(3) ${live.path(n.key)} was outside the new ellipse and 8 px from every ring footprint, so it keeps its position (± 0.5): ${JSON.stringify(q)} vs ${JSON.stringify(old)}`);
      }
      bad.push(...(await marksApart('(3) Den d2 + Osamělá', live)));
    }
  }
  // (5) Size changes: Tři sousedé in the panel at 480 px (452 × 600) lays out fresh at ringMin 113; Domácnost at
  // depth 2 in a smaller full view (760 × 560 here, for the 1,200 × 900 window) lays out fresh and keeps (b), (c), (4).
  {
    const p = await place(await walk(P.tri, 1, { cap: 60 }), V.p480);
    const fit = ringFit(p.pos, centreOf(p), p.info.ring?.slots ?? []);
    if (!p.info.ring || Math.abs(p.info.ring.r - 113) > 1 || Math.abs(fit.rx - 113) > 1 || Math.abs(fit.ry - 113) > 1) bad.push(`(5) Tři sousedé at 452 px: radius ringMin 113 (± 1): ${JSON.stringify(p.info.ring)} ${JSON.stringify(fit)}`);
    const small = full(760, 560);
    const d2 = await place(await walk(P.domacnost, 2), small);
    bad.push(...hubProblems(`(5) ${small.name}`, d2, { apart: false, distance: 140 }));
  }
  assert.deepEqual(bad, [], 'R257 Live updates: a fresh layout\'s ring; kept deeper nodes (AP-2327); fresh after a size change');
}, 300_000);

// ================================================================================================ FR-GRP-01 AC-80

test('fr_grp_01_ac80_phone_draws_the_new_layout', async () => {
  const lay = await glayout(['layout', 'layoutWithInfo']);
  const bad: string[] = [];
  for (const v of [V.ph412, V.ph360, V.phL]) {
    for (const [name, centre, depth] of [['Tři sousedé d1', P.tri, 1], ['Domácnost d1', P.domacnost, 1], ['Domácnost d2', P.domacnost, 2], ['Plán d1', P.plan, 1], ['Plán d2', P.plan, 2], ['Přístav d1', P.pristav, 1]] as const) {
      const r = await walk(centre, depth, { cap: 60 });
      const vm = await model(r, v);
      const plain = call('layout', () => lay.layout(vm, v.size) as Map<string, Pt>);
      const p = await place(r, v);
      const diff = [...plain].filter(([k, q]) => !near(q, p.pos.get(k), 0.01)).map(([k]) => p.path(k));
      if (diff.length) bad.push(`${name} (${v.name}): layout() equals layoutWithInfo().positions with no phone option (${diff.slice(0, 3).join(', ')})`);
      const { marks } = await shownBoxes(p);
      const m: R = { l: 24, t: 24, r: v.size.width - 24, b: v.size.height - 24 };
      const out = [...marks].filter(([, b]) => !inside(b, m)).map(([k]) => p.path(k));
      if (out.length) bad.push(`${name} (${v.name}): every mark inside the canvas with a 24 px margin (${out.slice(0, 3).join(', ')})`);
      if (name === 'Tři sousedé d1') {
        const want = ringMinOf(v.size);
        const fit = ringFit(p.pos, centreOf(p), slotsOracle(p.vm));
        if (Math.abs(fit.rx - want) > 1 || Math.abs(fit.ry - want) > 1 || fit.worst > 1) bad.push(`Tři sousedé (${v.name}): a circle of radius ringMin ${want} (± 1): ${JSON.stringify(fit)}`);
      }
      if (name === 'Domácnost d2' && v !== V.phL) bad.push(...hubProblems(`Domácnost d2 (${v.name})`, p, { apart: false, distance: 140 }));
    }
  }
  assert.deepEqual(bad, [], 'the phone\'s sizes with the full view\'s options: R257, R258 hold (AC-80)');
}, 300_000);
